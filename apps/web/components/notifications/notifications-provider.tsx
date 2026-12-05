"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import {
  realtimeSseEventSchema,
  type NotificationItem,
  type RealtimeSseEvent,
} from "@hangbong/contracts"
import { toast } from "@workspace/ui/components/ui/toast"
import { runServerAction } from "@/hooks"
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/api/notifications"
import {
  appendNotificationsPage,
  applyInitialSnapshot,
  applyLiveNotification,
  applyReadAllEvent,
  applyReadEvent,
  computeBackoffMs,
  EMPTY_NOTIFICATIONS_STATE,
  mergeBackfillNotifications,
  type NotificationsState,
} from "@/lib/notifications-state"

export type NotificationsConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "polling"
  | "offline"

export type OrderChangedEvent = Extract<
  RealtimeSseEvent,
  { type: "order.changed" }
>["event"]

export type InboxWsFrame = Extract<
  RealtimeSseEvent,
  {
    type:
      | "inbox.connected"
      | "inbox.subscribed"
      | "inbox.unsubscribed"
      | "inbox.message.created"
      | "inbox.message.status_changed"
      | "inbox.conversation.updated"
      | "inbox.unread_count"
      | "payment.verified"
      | "inbox.payment_request.updated"
      | "channel.connection.updated"
      | "inbox.resync_required"
      | "inbox.access_revoked"
  }
>

type StoreOrderListener = (event?: OrderChangedEvent) => void
type InboxFrameListener = (frame: InboxWsFrame) => void

type StoreSubscriptionEntry = {
  storeId: string
  impersonationSessionId?: string
  onOrderEvent: StoreOrderListener
}

type InboxSubscriptionEntry = {
  storeId: string
  impersonationSessionId?: string
  onInboxFrame: InboxFrameListener
}

type NotificationsContextValue = {
  items: NotificationItem[]
  unreadCount: number
  lastSeenSeq: number
  hasMore: boolean
  loading: boolean
  loadingMore: boolean
  connectionState: NotificationsConnectionState
  markRead: (id: string) => Promise<boolean>
  markAllRead: (storeId?: string) => Promise<boolean>
  loadMore: () => Promise<void>
  refresh: () => Promise<void>
  subscribeStore: (
    storeId: string,
    impersonationSessionId: string | undefined,
    onOrderEvent: StoreOrderListener
  ) => () => void
  subscribeInbox: (
    storeId: string,
    impersonationSessionId: string | undefined,
    onInboxFrame: InboxFrameListener
  ) => () => void
}

const SSE_STREAM_SYNC_DEBOUNCE_MS = 25
const SSE_EVENT_NAMES = [
  "auth.ok",
  "notification.created",
  "notification.read",
  "notification.read_all",
  "order.changed",
  "store.subscribed",
  "store.unsubscribed",
  "inbox.connected",
  "inbox.subscribed",
  "inbox.unsubscribed",
  "inbox.message.created",
  "inbox.message.status_changed",
  "inbox.conversation.updated",
  "inbox.unread_count",
  "payment.verified",
  "inbox.payment_request.updated",
  "channel.connection.updated",
  "inbox.resync_required",
  "inbox.access_revoked",
  "session.revoked",
  "error",
] as const

const NotificationsContext =
  React.createContext<NotificationsContextValue | null>(null)

function isSafeInternalHref(href: string | null): href is string {
  return Boolean(href && href.startsWith("/") && !href.startsWith("//"))
}

function maybeToastNotification(
  notification: NotificationItem,
  onViewHref?: (notification: NotificationItem, href: string) => void
): void {
  if (notification.type === "order.created") return

  const duration =
    notification.severity === "warning" || notification.severity === "critical"
      ? 6000
      : 4000
  const href = isSafeInternalHref(notification.href) ? notification.href : null
  const payload = {
    id: `notification:${notification.id}`,
    heading: notification.title,
    description: notification.body,
    duration,
    ...(href && onViewHref
      ? {
          action: {
            label: "View",
            onClick: () => onViewHref(notification, href),
          },
          actionPlacement: "inline" as const,
        }
      : {}),
  }
  switch (notification.severity) {
    case "critical":
      toast.error(payload)
      break
    case "warning":
      toast.warning(payload)
      break
    case "success":
      toast.success(payload)
      break
    case "info":
    default:
      toast.info(payload)
      break
  }
}

function pickFirstStoreSubscription<T extends { impersonationSessionId?: string }>(
  map: Map<string, Set<T>>
): { storeId: string; impersonationSessionId?: string } | null {
  for (const [storeId, entries] of map.entries()) {
    if (entries.size === 0) continue
    let impersonationSessionId: string | undefined
    for (const entry of entries) {
      if (entry.impersonationSessionId) {
        impersonationSessionId = entry.impersonationSessionId
        break
      }
    }
    return { storeId, impersonationSessionId }
  }
  return null
}

export function NotificationsProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const router = useRouter()
  const [state, setState] = React.useState<NotificationsState>(
    EMPTY_NOTIFICATIONS_STATE
  )
  const [loading, setLoading] = React.useState(true)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [connectionState, setConnectionState] =
    React.useState<NotificationsConnectionState>("connecting")

  const stateRef = React.useRef<NotificationsState>(EMPTY_NOTIFICATIONS_STATE)
  const lastSeenSeqRef = React.useRef(0)
  const lastInboxSeqRef = React.useRef(0)
  const lastEventIdRef = React.useRef<string | null>(null)
  const loadingMoreRef = React.useRef(false)
  const esRef = React.useRef<EventSource | null>(null)
  const activeStreamKeyRef = React.useRef<string | null>(null)
  const connectSeqRef = React.useRef(0)
  const forceProxyFallbackRef = React.useRef(false)
  const attemptRef = React.useRef(0)
  const stoppedRef = React.useRef(false)
  const unmountedRef = React.useRef(false)
  const backfillingRef = React.useRef(false)
  const bufferedFramesRef = React.useRef<NotificationItem[]>([])
  const reconnectTimerRef = React.useRef<number | null>(null)
  const syncTimerRef = React.useRef<number | null>(null)
  const storeListenersRef = React.useRef<
    Map<string, Set<StoreSubscriptionEntry>>
  >(new Map())
  const inboxListenersRef = React.useRef<
    Map<string, Set<InboxSubscriptionEntry>>
  >(new Map())

  const commitState = React.useCallback(
    (updater: (prev: NotificationsState) => NotificationsState) => {
      setState((prev) => {
        const next = updater(prev)
        stateRef.current = next
        lastSeenSeqRef.current = next.lastSeenSeq
        return next
      })
    },
    []
  )

  const clearTimers = React.useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current)
      syncTimerRef.current = null
    }
  }, [])

  const notifyStoreListeners = React.useCallback(
    (storeId: string | null, event?: OrderChangedEvent) => {
      if (storeId !== null) {
        const entries = storeListenersRef.current.get(storeId)
        if (!entries) return
        for (const entry of entries) {
          entry.onOrderEvent(event)
        }
        return
      }
      for (const entries of storeListenersRef.current.values()) {
        for (const entry of entries) {
          entry.onOrderEvent(event)
        }
      }
    },
    []
  )

  const notifyInboxListeners = React.useCallback((frame: InboxWsFrame) => {
    const entries = inboxListenersRef.current.get(frame.storeId)
    if (!entries) return
    for (const entry of entries) {
      entry.onInboxFrame(frame)
    }
  }, [])

  const runBackfill = React.useCallback(
    async (afterSeq: number) => {
      if (unmountedRef.current || backfillingRef.current) return
      backfillingRef.current = true
      bufferedFramesRef.current = []

      try {
        const res = await runServerAction(() =>
          listNotifications({ afterSeq, limit: 100 })
        )
        if (!res.ok || unmountedRef.current) return

        let hasOrderNotification = false
        const affectedStoreIds = new Set<string>()
        let sawNullStoreOrder = false

        if (res.data.meta.truncated) {
          const fresh = await runServerAction(() =>
            listNotifications({ limit: 20 })
          )
          if (fresh.ok && !unmountedRef.current) {
            commitState(() =>
              applyInitialSnapshot(fresh.data.data, fresh.data.meta)
            )
          }
          hasOrderNotification = true
          sawNullStoreOrder = true
        } else {
          for (const item of res.data.data) {
            if (item.type.startsWith("order.")) {
              hasOrderNotification = true
              if (item.storeId) affectedStoreIds.add(item.storeId)
              else sawNullStoreOrder = true
            }
          }
          commitState((prev) =>
            mergeBackfillNotifications(prev, res.data.data, res.data.meta)
          )
        }

        const flushed = bufferedFramesRef.current
        bufferedFramesRef.current = []
        for (const item of flushed) {
          commitState((prev) => applyLiveNotification(prev, item))
          if (item.type.startsWith("order.")) {
            hasOrderNotification = true
            if (item.storeId) affectedStoreIds.add(item.storeId)
            else sawNullStoreOrder = true
          }
        }

        if (hasOrderNotification) {
          if (sawNullStoreOrder) {
            notifyStoreListeners(null)
          } else {
            for (const sid of affectedStoreIds) {
              notifyStoreListeners(sid)
            }
          }
        }
      } finally {
        backfillingRef.current = false
      }
    },
    [commitState, notifyStoreListeners]
  )

  const markRead = React.useCallback(
    async (id: string): Promise<boolean> => {
      const res = await runServerAction(() => markNotificationRead(id))
      if (!res.ok) return false
      commitState((prev) =>
        applyReadEvent(prev, {
          id: res.data.id,
          readAt: res.data.readAt ?? new Date().toISOString(),
        })
      )
      return true
    },
    [commitState]
  )

  const computeSubscriptionDescriptor = React.useCallback(() => {
    const storeSub = pickFirstStoreSubscription(storeListenersRef.current)
    const inboxSub = pickFirstStoreSubscription(inboxListenersRef.current)
    const impersonationSessionId =
      inboxSub?.impersonationSessionId ?? storeSub?.impersonationSessionId
    const key = `${storeSub?.storeId ?? ""}|${inboxSub?.storeId ?? ""}|${impersonationSessionId ?? ""}`
    return {
      key,
      storeId: storeSub?.storeId,
      inboxStoreId: inboxSub?.storeId,
      impersonationSessionId,
    }
  }, [])

  const connectSseRef = React.useRef<() => void>(() => {})

  const scheduleReconnect = React.useCallback(() => {
    if (unmountedRef.current || stoppedRef.current) return
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      clearTimers()
      setConnectionState("offline")
      return
    }
    attemptRef.current += 1
    setConnectionState("reconnecting")
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current)
    }
    const delayMs = computeBackoffMs(attemptRef.current - 1)
    reconnectTimerRef.current = window.setTimeout(() => {
      reconnectTimerRef.current = null
      connectSseRef.current()
    }, delayMs)
  }, [clearTimers])

  const connectSse = React.useCallback(() => {
    if (unmountedRef.current || stoppedRef.current) return
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      clearTimers()
      setConnectionState("offline")
      return
    }

    const desc = computeSubscriptionDescriptor()
    if (
      esRef.current &&
      esRef.current.readyState !== EventSource.CLOSED &&
      activeStreamKeyRef.current === desc.key
    ) {
      return
    }

    if (esRef.current) {
      esRef.current.close()
      esRef.current = null
    }

    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }

    const attemptToken = connectSeqRef.current + 1
    connectSeqRef.current = attemptToken

    activeStreamKeyRef.current = desc.key
    setConnectionState(attemptRef.current > 0 ? "reconnecting" : "connecting")

    const params = new URLSearchParams()
    if (lastSeenSeqRef.current > 0) {
      params.set("afterSeq", String(lastSeenSeqRef.current))
    }
    if (desc.storeId) {
      params.set("storeId", desc.storeId)
    }
    if (desc.inboxStoreId) {
      params.set("inboxStoreId", desc.inboxStoreId)
      if (lastInboxSeqRef.current > 0) {
        params.set("afterInboxSeq", String(lastInboxSeqRef.current))
      }
      if (lastEventIdRef.current) {
        params.set("lastEventId", lastEventIdRef.current)
      }
    }
    if (desc.impersonationSessionId) {
      params.set("impersonationSessionId", desc.impersonationSessionId)
    }

    const openEventSource = (url: string, usingDirectTicket: boolean) => {
      if (
        unmountedRef.current ||
        stoppedRef.current ||
        connectSeqRef.current !== attemptToken
      ) {
        return
      }
      let opened = false
      const es = new EventSource(url, { withCredentials: !usingDirectTicket })
      esRef.current = es

      const handleFrameEvent = (event: MessageEvent<string>) => {
        if (unmountedRef.current || esRef.current !== es) return
        if (event.lastEventId) {
          lastEventIdRef.current = event.lastEventId
        }
        let raw: unknown
        try {
          raw = JSON.parse(event.data)
        } catch {
          return
        }
        const parsed = realtimeSseEventSchema.safeParse(raw)
        if (!parsed.success) return

        const frame = parsed.data
        switch (frame.type) {
          case "auth.ok": {
            attemptRef.current = 0
            setConnectionState("connected")
            if (frame.latestSeq > lastSeenSeqRef.current) {
              void runBackfill(lastSeenSeqRef.current)
            } else {
              commitState((prev) =>
                prev.unreadCount === frame.unreadCount
                  ? prev
                  : { ...prev, unreadCount: frame.unreadCount }
              )
            }
            break
          }
          case "notification.created": {
            if (backfillingRef.current) {
              bufferedFramesRef.current.push(frame.notification)
              break
            }
            commitState((prev) => applyLiveNotification(prev, frame.notification))
            maybeToastNotification(frame.notification, (item, href) => {
              if (item.readAt === null) {
                void markRead(item.id)
              }
              router.push(href)
            })
            break
          }
          case "notification.read": {
            commitState((prev) =>
              applyReadEvent(prev, { id: frame.id, readAt: frame.readAt })
            )
            break
          }
          case "notification.read_all": {
            commitState((prev) =>
              applyReadAllEvent(prev, {
                upToSeq: frame.upToSeq,
                storeId: frame.storeId,
                readAt: frame.readAt,
              })
            )
            break
          }
          case "order.changed": {
            notifyStoreListeners(frame.storeId, frame.event)
            break
          }
          case "inbox.connected": {
            attemptRef.current = 0
            setConnectionState("connected")
            if (frame.latestSeq > lastInboxSeqRef.current) {
              lastInboxSeqRef.current = frame.latestSeq
            }
            notifyInboxListeners(frame)
            break
          }
          case "inbox.message.created": {
            if (frame.message.seq > lastInboxSeqRef.current) {
              lastInboxSeqRef.current = frame.message.seq
            }
            notifyInboxListeners(frame)
            break
          }
          case "inbox.subscribed":
          case "inbox.unsubscribed":
          case "inbox.message.status_changed":
          case "inbox.conversation.updated":
          case "inbox.unread_count":
          case "payment.verified":
          case "inbox.payment_request.updated":
          case "channel.connection.updated":
          case "inbox.resync_required": {
            notifyInboxListeners(frame)
            break
          }
          case "inbox.access_revoked": {
            notifyInboxListeners(frame)
            break
          }
          case "session.revoked": {
            stoppedRef.current = true
            clearTimers()
            es.close()
            if (esRef.current === es) esRef.current = null
            router.replace("/session/end")
            break
          }
          case "store.subscribed":
          case "store.unsubscribed":
          case "heartbeat":
          case "error":
            break
        }
      }

      for (const name of SSE_EVENT_NAMES) {
        es.addEventListener(name, handleFrameEvent as EventListener)
      }

      es.addEventListener("open", () => {
        if (unmountedRef.current || esRef.current !== es) return
        opened = true
        if (usingDirectTicket) {
          forceProxyFallbackRef.current = false
        }
        attemptRef.current = 0
        setConnectionState("connected")
      })

      es.addEventListener("error", () => {
        if (unmountedRef.current || stoppedRef.current || esRef.current !== es) {
          return
        }
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          es.close()
          esRef.current = null
          clearTimers()
          setConnectionState("offline")
          return
        }
        if (usingDirectTicket) {
          es.close()
          esRef.current = null
          if (!opened) {
            forceProxyFallbackRef.current = true
            connectSseRef.current()
            return
          }
          void runServerAction(() => listNotifications({ limit: 1 })).then((res) => {
            if (unmountedRef.current || stoppedRef.current) return
            if (!res.ok && res.code === "UNAUTHENTICATED") {
              stoppedRef.current = true
              clearTimers()
              router.replace("/session/end")
              return
            }
            scheduleReconnect()
          })
          return
        }
        if (es.readyState === EventSource.CONNECTING) {
          // Browser EventSource is automatically reconnecting with Last-Event-ID.
          setConnectionState("reconnecting")
          return
        }
        es.close()
        esRef.current = null
        void runServerAction(() => listNotifications({ limit: 1 })).then((res) => {
          if (unmountedRef.current || stoppedRef.current) return
          if (!res.ok && res.code === "UNAUTHENTICATED") {
            stoppedRef.current = true
            clearTimers()
            router.replace("/session/end")
            return
          }
          scheduleReconnect()
        })
      })
    }

    const proxyQs = params.toString()
    const proxyUrl = proxyQs
      ? `/api/realtime/events?${proxyQs}`
      : "/api/realtime/events"

    if (forceProxyFallbackRef.current) {
      openEventSource(proxyUrl, false)
      return
    }

    void (async () => {
      try {
        const res = await fetch("/api/realtime/ticket", {
          method: "POST",
          cache: "no-store",
          credentials: "same-origin",
        })
        if (
          unmountedRef.current ||
          stoppedRef.current ||
          connectSeqRef.current !== attemptToken
        ) {
          return
        }
        if (res.status === 401) {
          stoppedRef.current = true
          clearTimers()
          router.replace("/session/end")
          return
        }
        if (res.ok) {
          const payload = (await res.json().catch(() => null)) as {
            ticket?: string | null
            streamOrigin?: string | null
          } | null
          if (payload?.ticket && payload?.streamOrigin) {
            const directParams = new URLSearchParams(params)
            directParams.set("ticket", payload.ticket)
            openEventSource(
              `${payload.streamOrigin}/api/v1/realtime/events?${directParams.toString()}`,
              true
            )
            return
          }
        }
      } catch {
        // Fall back to same-origin Next.js SSE proxy cleanly.
      }
      openEventSource(proxyUrl, false)
    })()
  }, [
    clearTimers,
    commitState,
    computeSubscriptionDescriptor,
    markRead,
    notifyInboxListeners,
    notifyStoreListeners,
    router,
    runBackfill,
    scheduleReconnect,
  ])

  React.useEffect(() => {
    connectSseRef.current = connectSse
  }, [connectSse])

  const scheduleStreamSync = React.useCallback(() => {
    if (unmountedRef.current || stoppedRef.current) return
    const desc = computeSubscriptionDescriptor()
    if (desc.key === activeStreamKeyRef.current && esRef.current) return
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current)
    }
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null
      connectSseRef.current()
    }, SSE_STREAM_SYNC_DEBOUNCE_MS)
  }, [computeSubscriptionDescriptor])

  const refresh = React.useCallback(async () => {
    const res = await runServerAction(() => listNotifications({ limit: 20 }))
    if (res.ok && !unmountedRef.current) {
      commitState(() => applyInitialSnapshot(res.data.data, res.data.meta))
    }
  }, [commitState])

  React.useEffect(() => {
    unmountedRef.current = false
    stoppedRef.current = false

    let active = true
    void (async () => {
      setLoading(true)
      try {
        const res = await runServerAction(() =>
          listNotifications({ limit: 20 })
        )
        if (!active || unmountedRef.current) return
        if (res.ok) {
          commitState(() => applyInitialSnapshot(res.data.data, res.data.meta))
        }
      } finally {
        if (active && !unmountedRef.current) {
          setLoading(false)
          connectSseRef.current()
        }
      }
    })()

    const onOnline = () => {
      if (unmountedRef.current || stoppedRef.current) return
      attemptRef.current = 0
      clearTimers()
      const es = esRef.current
      if (!es || es.readyState === EventSource.CLOSED) {
        connectSseRef.current()
      }
    }

    const onOffline = () => {
      clearTimers()
      setConnectionState("offline")
      const es = esRef.current
      esRef.current = null
      if (es && es.readyState !== EventSource.CLOSED) {
        es.close()
      }
    }

    const onVisibilityChange = () => {
      if (
        document.visibilityState !== "visible" ||
        unmountedRef.current ||
        stoppedRef.current
      ) {
        return
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) return
      const es = esRef.current
      if (!es || es.readyState === EventSource.CLOSED) {
        clearTimers()
        attemptRef.current = 0
        connectSseRef.current()
      }
    }

    window.addEventListener("online", onOnline)
    window.addEventListener("offline", onOffline)
    document.addEventListener("visibilitychange", onVisibilityChange)

    return () => {
      active = false
      unmountedRef.current = true
      clearTimers()
      window.removeEventListener("online", onOnline)
      window.removeEventListener("offline", onOffline)
      document.removeEventListener("visibilitychange", onVisibilityChange)
      const es = esRef.current
      esRef.current = null
      if (es && es.readyState !== EventSource.CLOSED) {
        es.close()
      }
    }
  }, [clearTimers, commitState])

  const markAllRead = React.useCallback(
    async (storeId?: string): Promise<boolean> => {
      const upToSeq = lastSeenSeqRef.current
      const res = await runServerAction(() =>
        markAllNotificationsRead({
          upToSeq,
          ...(storeId ? { storeId } : {}),
        })
      )
      if (!res.ok) return false
      commitState((prev) =>
        applyReadAllEvent(prev, {
          upToSeq,
          storeId: storeId ?? null,
          readAt: res.data.readAt,
        })
      )
      return true
    },
    [commitState]
  )

  const loadMore = React.useCallback(async () => {
    const snapshot = stateRef.current
    if (loadingMoreRef.current || !snapshot.hasMore || !snapshot.nextCursor) {
      return
    }
    const beforeSeq = Number(snapshot.nextCursor)
    if (!Number.isInteger(beforeSeq) || beforeSeq <= 0) return

    loadingMoreRef.current = true
    setLoadingMore(true)
    try {
      const res = await runServerAction(() =>
        listNotifications({ beforeSeq, limit: 20 })
      )
      if (res.ok && !unmountedRef.current) {
        commitState((prev) =>
          appendNotificationsPage(prev, res.data.data, res.data.meta)
        )
      }
    } finally {
      loadingMoreRef.current = false
      if (!unmountedRef.current) {
        setLoadingMore(false)
      }
    }
  }, [commitState])

  const subscribeStore = React.useCallback(
    (
      storeId: string,
      impersonationSessionId: string | undefined,
      onOrderEvent: StoreOrderListener
    ) => {
      const entry: StoreSubscriptionEntry = {
        storeId,
        impersonationSessionId,
        onOrderEvent,
      }
      let set = storeListenersRef.current.get(storeId)
      const isFirstForStore = !set || set.size === 0
      if (!set) {
        set = new Set()
        storeListenersRef.current.set(storeId, set)
      }
      set.add(entry)
      if (isFirstForStore) {
        scheduleStreamSync()
      }

      return () => {
        const currentSet = storeListenersRef.current.get(storeId)
        if (!currentSet) return
        currentSet.delete(entry)
        if (currentSet.size === 0) {
          storeListenersRef.current.delete(storeId)
          scheduleStreamSync()
        }
      }
    },
    [scheduleStreamSync]
  )

  const subscribeInbox = React.useCallback(
    (
      storeId: string,
      impersonationSessionId: string | undefined,
      onInboxFrame: InboxFrameListener
    ) => {
      const entry: InboxSubscriptionEntry = {
        storeId,
        impersonationSessionId,
        onInboxFrame,
      }
      let set = inboxListenersRef.current.get(storeId)
      const isFirstForStore = !set || set.size === 0
      if (!set) {
        set = new Set()
        inboxListenersRef.current.set(storeId, set)
      }
      set.add(entry)
      if (isFirstForStore) {
        lastInboxSeqRef.current = 0
        lastEventIdRef.current = null
        scheduleStreamSync()
      }

      return () => {
        const currentSet = inboxListenersRef.current.get(storeId)
        if (!currentSet) return
        currentSet.delete(entry)
        if (currentSet.size === 0) {
          inboxListenersRef.current.delete(storeId)
          scheduleStreamSync()
        }
      }
    },
    [scheduleStreamSync]
  )

  const value = React.useMemo<NotificationsContextValue>(
    () => ({
      items: state.items,
      unreadCount: state.unreadCount,
      lastSeenSeq: state.lastSeenSeq,
      hasMore: state.hasMore,
      loading,
      loadingMore,
      connectionState,
      markRead,
      markAllRead,
      loadMore,
      refresh,
      subscribeStore,
      subscribeInbox,
    }),
    [
      connectionState,
      loadMore,
      loading,
      loadingMore,
      markAllRead,
      markRead,
      refresh,
      state.hasMore,
      state.items,
      state.lastSeenSeq,
      state.unreadCount,
      subscribeInbox,
      subscribeStore,
    ]
  )

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  )
}

export function useNotifications() {
  const ctx = React.useContext(NotificationsContext)
  if (!ctx) {
    throw new Error(
      "useNotifications must be used within a NotificationsProvider."
    )
  }
  return ctx
}
