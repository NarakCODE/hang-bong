"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import {
  wsServerFrameSchema,
  type NotificationItem,
  type WsClientFrame,
  type WsServerFrame,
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
  WsServerFrame,
  { type: "order.changed" }
>["event"]

export type InboxWsFrame = Extract<
  WsServerFrame,
  {
    type:
      | "inbox.subscribed"
      | "inbox.unsubscribed"
      | "inbox.message.created"
      | "inbox.message.status_changed"
      | "inbox.conversation.updated"
      | "payment.verified"
      | "inbox.payment_request.updated"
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

const POLL_INTERVAL_MS = 30_000
const POLL_WS_RETRY_MS = 120_000
const MAX_WS_ATTEMPTS_BEFORE_POLLING = 3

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
  const loadingMoreRef = React.useRef(false)
  const wsRef = React.useRef<WebSocket | null>(null)
  const authOkRef = React.useRef(false)
  const attemptRef = React.useRef(0)
  const stoppedRef = React.useRef(false)
  const unmountedRef = React.useRef(false)
  const backfillingRef = React.useRef(false)
  const bufferedFramesRef = React.useRef<NotificationItem[]>([])
  const reconnectTimerRef = React.useRef<number | null>(null)
  const pollTimerRef = React.useRef<number | null>(null)
  const wsRetryTimerRef = React.useRef<number | null>(null)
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
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
    if (wsRetryTimerRef.current !== null) {
      window.clearTimeout(wsRetryTimerRef.current)
      wsRetryTimerRef.current = null
    }
  }, [])

  const sendFrame = React.useCallback((frame: WsClientFrame): boolean => {
    const ws = wsRef.current
    if (!ws || ws.readyState !== WebSocket.OPEN) return false
    try {
      ws.send(JSON.stringify(frame))
      return true
    } catch {
      return false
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

  const connectWsRef = React.useRef<() => Promise<void>>(async () => {})

  const handleDisconnect = React.useCallback(() => {
    if (unmountedRef.current || stoppedRef.current) return

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      clearTimers()
      setConnectionState("offline")
      return
    }

    attemptRef.current += 1

    if (attemptRef.current >= MAX_WS_ATTEMPTS_BEFORE_POLLING) {
      setConnectionState("polling")
      if (pollTimerRef.current === null) {
        pollTimerRef.current = window.setInterval(() => {
          void runBackfill(lastSeenSeqRef.current)
        }, POLL_INTERVAL_MS)
      }
      if (wsRetryTimerRef.current !== null) {
        window.clearTimeout(wsRetryTimerRef.current)
      }
      wsRetryTimerRef.current = window.setTimeout(() => {
        wsRetryTimerRef.current = null
        void connectWsRef.current()
      }, POLL_WS_RETRY_MS)
      return
    }

    setConnectionState("reconnecting")
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current)
    }
    const delayMs = computeBackoffMs(attemptRef.current - 1)
    reconnectTimerRef.current = window.setTimeout(() => {
      reconnectTimerRef.current = null
      void connectWsRef.current()
    }, delayMs)
  }, [clearTimers, runBackfill])

  const connectWs = React.useCallback(async () => {
    if (unmountedRef.current || stoppedRef.current) return

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      clearTimers()
      setConnectionState("offline")
      return
    }

    const existing = wsRef.current
    if (
      existing &&
      (existing.readyState === WebSocket.OPEN ||
        existing.readyState === WebSocket.CONNECTING)
    ) {
      return
    }

    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }

    if (attemptRef.current < MAX_WS_ATTEMPTS_BEFORE_POLLING) {
      setConnectionState(attemptRef.current > 0 ? "reconnecting" : "connecting")
    }

    let ticketRes: Response
    try {
      ticketRes = await fetch("/api/ws/ticket", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
      })
    } catch {
      handleDisconnect()
      return
    }

    if (unmountedRef.current || stoppedRef.current) return

    if (ticketRes.status === 401) {
      stoppedRef.current = true
      clearTimers()
      router.replace("/session/end")
      return
    }

    if (!ticketRes.ok) {
      handleDisconnect()
      return
    }

    let ticketPayload: unknown
    try {
      ticketPayload = await ticketRes.json()
    } catch {
      handleDisconnect()
      return
    }

    if (
      !ticketPayload ||
      typeof ticketPayload !== "object" ||
      !("ticket" in ticketPayload) ||
      !("wsUrl" in ticketPayload) ||
      typeof (ticketPayload as { ticket: unknown }).ticket !== "string" ||
      typeof (ticketPayload as { wsUrl: unknown }).wsUrl !== "string"
    ) {
      handleDisconnect()
      return
    }

    const { ticket, wsUrl } = ticketPayload as {
      ticket: string
      wsUrl: string
    }

    if (unmountedRef.current || stoppedRef.current) return

    let ws: WebSocket
    try {
      ws = new WebSocket(wsUrl)
    } catch {
      handleDisconnect()
      return
    }

    wsRef.current = ws
    authOkRef.current = false

    ws.addEventListener("open", () => {
      if (unmountedRef.current || wsRef.current !== ws) {
        ws.close(1000)
        return
      }
      sendFrame({ type: "auth", ticket })
    })

    ws.addEventListener("message", (event) => {
      if (unmountedRef.current || wsRef.current !== ws) return
      let raw: unknown
      try {
        raw = JSON.parse(String(event.data))
      } catch {
        return
      }
      const parsed = wsServerFrameSchema.safeParse(raw)
      if (!parsed.success) return

      const frame = parsed.data
      switch (frame.type) {
        case "auth.ok": {
          authOkRef.current = true
          attemptRef.current = 0
          clearTimers()
          setConnectionState("connected")

          for (const [sid, entries] of storeListenersRef.current.entries()) {
            let impersonationSessionId: string | undefined
            for (const entry of entries) {
              if (entry.impersonationSessionId) {
                impersonationSessionId = entry.impersonationSessionId
                break
              }
            }
            sendFrame({
              type: "subscribe_store",
              storeId: sid,
              ...(impersonationSessionId ? { impersonationSessionId } : {}),
            })
          }

          for (const [sid, entries] of inboxListenersRef.current.entries()) {
            let impersonationSessionId: string | undefined
            for (const entry of entries) {
              if (entry.impersonationSessionId) {
                impersonationSessionId = entry.impersonationSessionId
                break
              }
            }
            sendFrame({
              type: "subscribe_inbox",
              storeId: sid,
              ...(impersonationSessionId ? { impersonationSessionId } : {}),
            })
          }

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
        case "inbox.subscribed":
        case "inbox.unsubscribed":
        case "inbox.message.created":
        case "inbox.message.status_changed":
        case "inbox.conversation.updated":
        case "payment.verified":
        case "inbox.payment_request.updated": {
          notifyInboxListeners(frame)
          break
        }
        case "store.subscribed":
        case "store.unsubscribed":
        case "pong":
        case "error":
          break
      }
    })

    ws.addEventListener("close", (event) => {
      if (wsRef.current === ws) {
        wsRef.current = null
      }
      authOkRef.current = false
      if (unmountedRef.current || stoppedRef.current) return

      if (event.code === 4001) {
        stoppedRef.current = true
        clearTimers()
        router.replace("/session/end")
        return
      }
      if (event.code === 4003) {
        stoppedRef.current = true
        clearTimers()
        setConnectionState("offline")
        return
      }

      handleDisconnect()
    })
  }, [
    clearTimers,
    commitState,
    handleDisconnect,
    markRead,
    notifyInboxListeners,
    notifyStoreListeners,
    router,
    runBackfill,
    sendFrame,
  ])

  React.useEffect(() => {
    connectWsRef.current = connectWs
  }, [connectWs])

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
          void connectWsRef.current()
        }
      }
    })()

    const onOnline = () => {
      if (unmountedRef.current || stoppedRef.current) return
      attemptRef.current = 0
      clearTimers()
      const ws = wsRef.current
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        void connectWsRef.current()
      }
    }

    const onOffline = () => {
      clearTimers()
      setConnectionState("offline")
      const ws = wsRef.current
      if (ws && ws.readyState !== WebSocket.CLOSED) {
        ws.close(1000)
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
      const ws = wsRef.current
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        clearTimers()
        attemptRef.current = 0
        void connectWsRef.current()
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
      const ws = wsRef.current
      wsRef.current = null
      if (ws && ws.readyState !== WebSocket.CLOSED) {
        ws.close(1000)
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

      if (isFirstForStore && authOkRef.current) {
        sendFrame({
          type: "subscribe_store",
          storeId,
          ...(impersonationSessionId ? { impersonationSessionId } : {}),
        })
      }

      return () => {
        const currentSet = storeListenersRef.current.get(storeId)
        if (!currentSet) return
        currentSet.delete(entry)
        if (currentSet.size === 0) {
          storeListenersRef.current.delete(storeId)
          if (authOkRef.current) {
            sendFrame({ type: "unsubscribe_store", storeId })
          }
        }
      }
    },
    [sendFrame]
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

      if (isFirstForStore && authOkRef.current) {
        sendFrame({
          type: "subscribe_inbox",
          storeId,
          ...(impersonationSessionId ? { impersonationSessionId } : {}),
        })
      }

      return () => {
        const currentSet = inboxListenersRef.current.get(storeId)
        if (!currentSet) return
        currentSet.delete(entry)
        if (currentSet.size === 0) {
          inboxListenersRef.current.delete(storeId)
          if (authOkRef.current) {
            sendFrame({ type: "unsubscribe_inbox", storeId })
          }
        }
      }
    },
    [sendFrame]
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
