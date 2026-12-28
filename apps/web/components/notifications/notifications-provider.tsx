"use client"

import * as React from "react"
import { onlineManager } from "@tanstack/react-query"
import { useRouter } from "next/navigation"

import {
  realtimeSseEventSchema,
  type NotificationItem,
  type RealtimeSseEvent,
} from "@hangbong/contracts"
import { toast } from "@/lib/toast"
import { useAccess } from "@/components/auth/access-provider"
import { runServerAction, useNotificationsFeed } from "@/hooks"
import { clientReads } from "@/lib/api/client-reads"
import {
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/api/notifications"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  applyInitialSnapshot,
  applyLiveNotification,
  applyReadAllEvent,
  applyReadEvent,
  applyUnreadEvent,
  computeBackoffMs,
  mergeBackfillNotifications,
  type NotificationsState,
} from "@/lib/notifications-state"
import { getBrowserQueryClient } from "@/lib/query/client"
import { useAppQueryClient } from "@/lib/query/hooks"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { queryKeys } from "@/lib/query/keys"
import { resolveNotificationHref } from "@/lib/notifications"
import {
  readNotificationsCache,
  updateNotificationsCache,
} from "@/lib/realtime/query-cache-sync"

export type NotificationsConnectionState =
  "connecting" | "connected" | "reconnecting" | "polling" | "offline"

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
      | "inbox.message.updated"
      | "inbox.conversation.updated"
      | "inbox.unread_count"
      | "payment.verified"
      | "inbox.payment_request.updated"
      | "channel.connection.updated"
      | "live.comment.captured"
      | "live.session.updated"
      | "inbox.resync_required"
      | "inbox.access_revoked"
  }
>

export type ReconnectReason = "sse_reconnected" | "online" | "manual"

export type ReconnectEventInfo = {
  reason: ReconnectReason
  storeId?: string
}

type StoreOrderListener = (event?: OrderChangedEvent) => void
type StoreDeliveryListener = (quoteVersion: number) => void
type InboxFrameListener = (frame: InboxWsFrame) => void
type ReconnectListener = (info: ReconnectEventInfo) => void

type StoreSubscriptionEntry = {
  storeId: string
  impersonationSessionId?: string
  onOrderEvent: StoreOrderListener
  onDeliveryUpdated?: StoreDeliveryListener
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
  lastInboxSeq: number
  hasMore: boolean
  loading: boolean
  loadingMore: boolean
  loadMoreFailed: boolean
  /** Set when the feed could not load and there is nothing to show. */
  error: string | null
  refreshing: boolean
  connectionState: NotificationsConnectionState
  isOnline: boolean
  reconnectAttempt: number
  nextReconnectAt: number | null
  lastConnectedAt: number | null
  lastDisconnectAt: number | null
  lastError: string | null
  markRead: (id: string) => Promise<boolean>
  markAllRead: (storeId?: string) => Promise<boolean>
  loadMore: () => Promise<void>
  refresh: () => Promise<void>
  reconnectNow: () => void
  subscribeStore: (
    storeId: string,
    impersonationSessionId: string | undefined,
    onOrderEvent: StoreOrderListener,
    onDeliveryUpdated?: StoreDeliveryListener
  ) => () => void
  subscribeInbox: (
    storeId: string,
    impersonationSessionId: string | undefined,
    onInboxFrame: InboxFrameListener
  ) => () => void
  subscribeReconnect: (listener: ReconnectListener) => () => void
}

const SSE_STREAM_SYNC_DEBOUNCE_MS = 25
const SSE_EVENT_NAMES = [
  "auth.ok",
  "notification.created",
  "notification.read",
  "notification.read_all",
  "order.changed",
  "store.delivery_updated",
  "store.qr_updated",
  "store.customers_updated",
  "store.broadcasts_updated",
  "store.billing_updated",
  "store.subscribed",
  "store.unsubscribed",
  "inbox.connected",
  "inbox.subscribed",
  "inbox.unsubscribed",
  "inbox.message.created",
  "inbox.message.status_changed",
  "inbox.message.updated",
  "inbox.conversation.updated",
  "inbox.unread_count",
  "payment.verified",
  "inbox.payment_request.updated",
  "channel.connection.updated",
  "live.comment.captured",
  "live.session.updated",
  "inbox.resync_required",
  "inbox.access_revoked",
  "session.revoked",
  "error",
] as const

const NotificationsContext =
  React.createContext<NotificationsContextValue | null>(null)

function maybeToastNotification(
  notification: NotificationItem,
  onViewHref?: (notification: NotificationItem, href: string) => void
): void {
  if (notification.type === "order.created") return

  const duration =
    notification.severity === "warning" || notification.severity === "critical"
      ? 6000
      : 4000
  const href = resolveNotificationHref(notification)
  const payload = {
    id: `notification:${notification.id}`,
    description: notification.body,
    duration,
    ...(href && onViewHref
      ? {
          action: {
            label: "View",
            onClick: () => onViewHref(notification, href),
          },
        }
      : {}),
  }
  switch (notification.severity) {
    case "critical":
      toast.error(notification.title, payload)
      break
    case "warning":
      toast.warning(notification.title, payload)
      break
    case "success":
      toast.success(notification.title, payload)
      break
    case "info":
    default:
      toast.info(notification.title, payload)
      break
  }
}

function pickFirstStoreSubscription<
  T extends { impersonationSessionId?: string },
>(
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

/** Node has a `navigator` without `onLine`, so only an explicit false means offline. */
function isBrowserOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false
}

export function NotificationsProvider({
  principalId: principalIdProp,
  children,
}: {
  principalId?: string
  children: React.ReactNode
}) {
  const router = useRouter()
  const access = useAccess()
  const impersonation = useImpersonationSession()
  const queryClient = useAppQueryClient()
  const effectivePrincipalId = principalIdProp ?? access?.user.id ?? ""
  const feed = useNotificationsFeed({
    principalId: effectivePrincipalId,
    impersonationSessionId: impersonation?.id ?? null,
  })
  const [connectionState, setConnectionState] =
    React.useState<NotificationsConnectionState>("connecting")
  const [isOnline, setIsOnline] = React.useState<boolean>(() =>
    isBrowserOnline()
  )
  const [reconnectAttempt, setReconnectAttempt] = React.useState(0)
  const [nextReconnectAt, setNextReconnectAt] = React.useState<number | null>(
    null
  )
  const [lastConnectedAt, setLastConnectedAt] = React.useState<number | null>(
    null
  )
  const [lastDisconnectAt, setLastDisconnectAt] = React.useState<number | null>(
    null
  )
  const [lastError, setLastError] = React.useState<string | null>(null)
  const [lastInboxSeq, setLastInboxSeq] = React.useState(0)

  const unreadKey = React.useMemo(
    () =>
      queryKeys.notificationsUnread(
        effectivePrincipalId.trim(),
        impersonation?.id ?? null
      ),
    [effectivePrincipalId, impersonation?.id]
  )
  const queryKeyRef = React.useRef(feed.queryKey)
  const unreadKeyRef = React.useRef(unreadKey)
  const setActiveStoreIdRef = React.useRef(access?.setActiveStoreId)
  const lastSeenSeqRef = React.useRef(feed.state.lastSeenSeq)
  const lastInboxSeqRef = React.useRef(0)
  const lastEventIdRef = React.useRef<string | null>(null)
  const esRef = React.useRef<EventSource | null>(null)
  const activeStreamKeyRef = React.useRef<string | null>(null)
  const connectSeqRef = React.useRef(0)
  const forceProxyFallbackRef = React.useRef(false)
  const attemptRef = React.useRef(0)
  const hasConnectedOnceRef = React.useRef(false)
  const connectionStateRef =
    React.useRef<NotificationsConnectionState>("connecting")
  const reconnectOriginRef = React.useRef<ReconnectReason | null>(null)
  const stoppedRef = React.useRef(false)
  const unmountedRef = React.useRef(false)
  const backfillingRef = React.useRef(false)
  const bufferedFramesRef = React.useRef<NotificationItem[]>([])
  const reconnectTimerRef = React.useRef<number | null>(null)
  const syncTimerRef = React.useRef<number | null>(null)
  const directHandshakeTimerRef = React.useRef<number | null>(null)
  const directDropCountRef = React.useRef(0)
  const storeListenersRef = React.useRef<
    Map<string, Set<StoreSubscriptionEntry>>
  >(new Map())
  const inboxListenersRef = React.useRef<
    Map<string, Set<InboxSubscriptionEntry>>
  >(new Map())
  const reconnectListenersRef = React.useRef<Set<ReconnectListener>>(new Set())

  const setStreamConnectionState = React.useCallback(
    (next: NotificationsConnectionState) => {
      connectionStateRef.current = next
      setConnectionState(next)
    },
    []
  )

  const notifyReconnectListeners = React.useCallback(
    (info: ReconnectEventInfo) => {
      for (const listener of reconnectListenersRef.current) {
        listener(info)
      }
    },
    []
  )

  React.useEffect(() => {
    queryKeyRef.current = feed.queryKey
    unreadKeyRef.current = unreadKey
    lastSeenSeqRef.current = feed.state.lastSeenSeq
  }, [feed.queryKey, feed.state.lastSeenSeq, unreadKey])

  React.useEffect(() => {
    setActiveStoreIdRef.current = access?.setActiveStoreId
  }, [access?.setActiveStoreId])

  const commitState = React.useCallback(
    (updater: (prev: NotificationsState) => NotificationsState) => {
      updateNotificationsCache(queryClient, queryKeyRef.current, (prev) => {
        const next = updater(prev)
        lastSeenSeqRef.current = next.lastSeenSeq
        return next
      })
    },
    [queryClient]
  )

  const commitUnreadList = React.useCallback(
    (updater: (prev: NotificationsState) => NotificationsState) => {
      updateNotificationsCache(queryClient, unreadKeyRef.current, updater, {
        onlyIfLoaded: true,
      })
    },
    [queryClient]
  )

  /** Adjusts the count for an older item that only the unread list has loaded. */
  const commitItemChange = React.useCallback(
    (
      id: string,
      delta: 1 | -1,
      updater: (prev: NotificationsState) => NotificationsState
    ) => {
      const unreadList = readNotificationsCache(
        queryClient,
        unreadKeyRef.current
      )
      const changesUnreadList = updater(unreadList) !== unreadList
      commitState((prev) => {
        if (prev.items.some((item) => item.id === id)) return updater(prev)
        return changesUnreadList
          ? { ...prev, unreadCount: Math.max(0, prev.unreadCount + delta) }
          : prev
      })
      commitUnreadList(updater)
    },
    [commitState, commitUnreadList, queryClient]
  )

  const commitRead = React.useCallback(
    (event: { id: string; readAt: string }) =>
      commitItemChange(event.id, -1, (prev) => applyReadEvent(prev, event)),
    [commitItemChange]
  )

  const commitLive = React.useCallback(
    (item: NotificationItem) => {
      commitState((prev) => applyLiveNotification(prev, item))
      commitUnreadList((prev) => applyLiveNotification(prev, item))
    },
    [commitState, commitUnreadList]
  )

  const commitReadAll = React.useCallback(
    (event: { upToSeq: number; storeId: string | null; readAt: string }) => {
      commitState((prev) => applyReadAllEvent(prev, event))
      commitUnreadList((prev) => applyReadAllEvent(prev, event))
    },
    [commitState, commitUnreadList]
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
    if (directHandshakeTimerRef.current !== null) {
      window.clearTimeout(directHandshakeTimerRef.current)
      directHandshakeTimerRef.current = null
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

  const notifyStoreDeliveryListeners = React.useCallback(
    (storeId: string, quoteVersion: number) => {
      const entries = storeListenersRef.current.get(storeId)
      if (!entries) return
      for (const entry of entries) {
        entry.onDeliveryUpdated?.(quoteVersion)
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
          clientReads.listNotifications({ afterSeq, limit: 100 })
        )
        if (!res.ok || unmountedRef.current) return
        void queryClient.invalidateQueries({ queryKey: unreadKeyRef.current })

        let hasOrderNotification = false
        const affectedStoreIds = new Set<string>()
        let sawNullStoreOrder = false

        if (res.data.meta.truncated) {
          const fresh = await runServerAction(() =>
            clientReads.listNotifications({ limit: 20 })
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
          commitLive(item)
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
    [commitLive, commitState, notifyStoreListeners, queryClient]
  )

  const markRead = React.useCallback(
    async (id: string): Promise<boolean> => {
      commitRead({ id, readAt: new Date().toISOString() })
      const res = await runServerAction(() => markNotificationRead(id))
      if (!res.ok) {
        commitItemChange(id, 1, (prev) => applyUnreadEvent(prev, id))
        return false
      }
      return true
    },
    [commitItemChange, commitRead]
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
      setIsOnline(false)
      onlineManager.setOnline(false)
      setNextReconnectAt(null)
      setStreamConnectionState("offline")
      return
    }
    attemptRef.current += 1
    setReconnectAttempt(attemptRef.current)
    setLastDisconnectAt((prev) => prev ?? Date.now())
    setStreamConnectionState("reconnecting")
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current)
    }
    const delayMs = computeBackoffMs(attemptRef.current - 1)
    setNextReconnectAt(Date.now() + delayMs)
    reconnectTimerRef.current = window.setTimeout(() => {
      reconnectTimerRef.current = null
      setNextReconnectAt(null)
      connectSseRef.current()
    }, delayMs)
  }, [clearTimers, setStreamConnectionState])

  const connectSse = React.useCallback(() => {
    if (unmountedRef.current || stoppedRef.current) return
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      clearTimers()
      setIsOnline(false)
      onlineManager.setOnline(false)
      setNextReconnectAt(null)
      setStreamConnectionState("offline")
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
    if (directHandshakeTimerRef.current !== null) {
      window.clearTimeout(directHandshakeTimerRef.current)
      directHandshakeTimerRef.current = null
    }

    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }

    const attemptToken = connectSeqRef.current + 1
    connectSeqRef.current = attemptToken

    activeStreamKeyRef.current = desc.key
    setStreamConnectionState(
      attemptRef.current > 0 ? "reconnecting" : "connecting"
    )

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
      let receivedFrame = false
      const es = new EventSource(url, { withCredentials: !usingDirectTicket })
      esRef.current = es

      const clearDirectHandshakeTimer = () => {
        if (directHandshakeTimerRef.current !== null) {
          window.clearTimeout(directHandshakeTimerRef.current)
          directHandshakeTimerRef.current = null
        }
      }

      if (usingDirectTicket) {
        clearDirectHandshakeTimer()
        directHandshakeTimerRef.current = window.setTimeout(() => {
          directHandshakeTimerRef.current = null
          if (
            unmountedRef.current ||
            stoppedRef.current ||
            esRef.current !== es ||
            receivedFrame
          ) {
            return
          }
          es.close()
          esRef.current = null
          activeStreamKeyRef.current = null
          forceProxyFallbackRef.current = true
          connectSseRef.current()
        }, 6_000)
      }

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

        if (!receivedFrame) {
          receivedFrame = true
          clearDirectHandshakeTimer()
          if (usingDirectTicket) {
            directDropCountRef.current = 0
          }
        }

        const frame = parsed.data
        switch (frame.type) {
          case "auth.ok": {
            const wasConnected = hasConnectedOnceRef.current
            const prevState = connectionStateRef.current
            const origin = reconnectOriginRef.current
            hasConnectedOnceRef.current = true
            reconnectOriginRef.current = null
            attemptRef.current = 0
            setReconnectAttempt(0)
            setNextReconnectAt(null)
            setLastError(null)
            setLastConnectedAt(Date.now())
            setStreamConnectionState("connected")
            if (frame.latestSeq > lastSeenSeqRef.current) {
              void runBackfill(lastSeenSeqRef.current)
            } else {
              commitState((prev) =>
                prev.unreadCount === frame.unreadCount
                  ? prev
                  : { ...prev, unreadCount: frame.unreadCount }
              )
            }
            if (
              wasConnected &&
              (origin !== null || prevState !== "connected")
            ) {
              notifyReconnectListeners({
                reason: origin ?? "sse_reconnected",
                storeId: desc.storeId ?? desc.inboxStoreId,
              })
            }
            break
          }
          case "notification.created": {
            if (backfillingRef.current) {
              bufferedFramesRef.current.push(frame.notification)
              break
            }
            commitLive(frame.notification)
            if (
              frame.notification.type === "subscription.payment_submitted" ||
              frame.notification.type === "subscription.upgrade_requested" ||
              frame.notification.type === "user.registration_pending"
            ) {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.adminRoot(),
              })
            } else if (
              frame.notification.type === "subscription.approved" ||
              frame.notification.type === "subscription.rejected" ||
              frame.notification.type === "subscription.expiring_soon" ||
              frame.notification.type === "subscription.past_due" ||
              frame.notification.type === "subscription.expired"
            ) {
              const targetStoreId = frame.notification.storeId
              void queryClient.invalidateQueries({
                predicate: (q) =>
                  Array.isArray(q.queryKey) &&
                  q.queryKey[0] === "merchant" &&
                  (!targetStoreId || q.queryKey[3] === targetStoreId) &&
                  (q.queryKey[4] === "billing" || q.queryKey[4] === "store"),
              })
            } else if (frame.notification.type === "payment_proof.submitted") {
              const targetStoreId = frame.notification.storeId
              void queryClient.invalidateQueries({
                predicate: (q) =>
                  Array.isArray(q.queryKey) &&
                  q.queryKey[0] === "merchant" &&
                  (!targetStoreId || q.queryKey[3] === targetStoreId) &&
                  (q.queryKey[4] === "orders" || q.queryKey[4] === "inbox"),
              })
            }
            maybeToastNotification(frame.notification, (item, href) => {
              if (item.readAt === null) {
                void markRead(item.id)
              }
              if (item.storeId) setActiveStoreIdRef.current?.(item.storeId)
              router.push(href)
            })
            break
          }
          case "notification.read": {
            commitRead({ id: frame.id, readAt: frame.readAt })
            break
          }
          case "notification.read_all": {
            commitReadAll({
              upToSeq: frame.upToSeq,
              storeId: frame.storeId,
              readAt: frame.readAt,
            })
            break
          }
          case "order.changed": {
            notifyStoreListeners(frame.storeId, frame.event)
            break
          }
          case "store.delivery_updated": {
            notifyStoreDeliveryListeners(frame.storeId, frame.quoteVersion)
            break
          }
          case "store.qr_updated": {
            void queryClient.invalidateQueries({
              predicate: (q) =>
                Array.isArray(q.queryKey) &&
                q.queryKey[0] === "merchant" &&
                q.queryKey[3] === frame.storeId &&
                (q.queryKey[4] === "qr-accounts" || q.queryKey[4] === "store"),
            })
            break
          }
          case "store.customers_updated": {
            void queryClient.invalidateQueries({
              predicate: (q) =>
                Array.isArray(q.queryKey) &&
                q.queryKey[0] === "merchant" &&
                q.queryKey[3] === frame.storeId &&
                q.queryKey[4] === "customers",
            })
            break
          }
          case "store.broadcasts_updated": {
            void queryClient.invalidateQueries({
              predicate: (q) =>
                Array.isArray(q.queryKey) &&
                q.queryKey[0] === "merchant" &&
                q.queryKey[3] === frame.storeId &&
                q.queryKey[4] === "broadcasts",
            })
            break
          }
          case "store.billing_updated": {
            void queryClient.invalidateQueries({
              predicate: (q) =>
                Array.isArray(q.queryKey) &&
                q.queryKey[0] === "merchant" &&
                q.queryKey[3] === frame.storeId &&
                (q.queryKey[4] === "billing" || q.queryKey[4] === "store"),
            })
            break
          }
          case "inbox.connected": {
            attemptRef.current = 0
            setReconnectAttempt(0)
            setNextReconnectAt(null)
            setLastError(null)
            setLastConnectedAt(Date.now())
            setStreamConnectionState("connected")
            if (frame.latestSeq > lastInboxSeqRef.current) {
              lastInboxSeqRef.current = frame.latestSeq
              setLastInboxSeq(frame.latestSeq)
            }
            notifyInboxListeners(frame)
            break
          }
          case "inbox.message.created": {
            if (frame.message.seq > lastInboxSeqRef.current) {
              lastInboxSeqRef.current = frame.message.seq
              setLastInboxSeq(frame.message.seq)
            }
            notifyInboxListeners(frame)
            break
          }
          case "inbox.subscribed":
          case "inbox.unsubscribed":
          case "inbox.message.status_changed":
          case "inbox.message.updated":
          case "inbox.conversation.updated":
          case "inbox.unread_count":
          case "payment.verified":
          case "inbox.payment_request.updated":
          case "channel.connection.updated":
          case "live.comment.captured":
          case "live.session.updated":
          case "inbox.resync_required": {
            notifyInboxListeners(frame)
            break
          }
          case "inbox.access_revoked": {
            notifyInboxListeners(frame)
            break
          }
          case "session.revoked": {
            clearTimers()
            es.close()
            if (esRef.current === es) esRef.current = null
            activeStreamKeyRef.current = null
            // This also arrives in the browser that just changed the password,
            // moments before its new cookie. Check before signing out.
            reconnectTimerRef.current = window.setTimeout(() => {
              reconnectTimerRef.current = null
              void runServerAction(() =>
                clientReads.listNotifications({ limit: 1 })
              ).then((res) => {
                if (unmountedRef.current || stoppedRef.current) return
                if (!res.ok && res.code === "UNAUTHENTICATED") {
                  stoppedRef.current = true
                  clearTimers()
                  resetPrivateQueries(getBrowserQueryClient())
                  router.replace("/session/end")
                  return
                }
                scheduleReconnect()
              })
            }, 1500)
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
        if (!usingDirectTicket) {
          attemptRef.current = 0
          setReconnectAttempt(0)
          setNextReconnectAt(null)
          setLastError(null)
          setLastConnectedAt(Date.now())
          setStreamConnectionState("connected")
        }
      })

      es.addEventListener("error", () => {
        if (
          unmountedRef.current ||
          stoppedRef.current ||
          esRef.current !== es
        ) {
          return
        }
        clearDirectHandshakeTimer()
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          es.close()
          esRef.current = null
          clearTimers()
          setIsOnline(false)
          onlineManager.setOnline(false)
          setNextReconnectAt(null)
          setLastDisconnectAt((prev) => prev ?? Date.now())
          setStreamConnectionState("offline")
          return
        }
        if (usingDirectTicket) {
          es.close()
          esRef.current = null
          activeStreamKeyRef.current = null
          directDropCountRef.current += 1
          if (!receivedFrame || directDropCountRef.current >= 2) {
            forceProxyFallbackRef.current = true
            connectSseRef.current()
            return
          }
          setLastError("Realtime stream disconnected")
          setLastDisconnectAt((prev) => prev ?? Date.now())
          void runServerAction(() =>
            clientReads.listNotifications({ limit: 1 })
          ).then((res) => {
            if (unmountedRef.current || stoppedRef.current) return
            if (!res.ok && res.code === "UNAUTHENTICATED") {
              stoppedRef.current = true
              clearTimers()
              resetPrivateQueries(getBrowserQueryClient())
              router.replace("/session/end")
              return
            }
            if (!res.ok && res.message) {
              setLastError(res.message)
            }
            scheduleReconnect()
          })
          return
        }
        if (es.readyState === EventSource.CONNECTING) {
          // Browser EventSource is automatically reconnecting with Last-Event-ID.
          setStreamConnectionState("reconnecting")
          return
        }
        es.close()
        esRef.current = null
        void runServerAction(() =>
          clientReads.listNotifications({ limit: 1 })
        ).then((res) => {
          if (unmountedRef.current || stoppedRef.current) return
          if (!res.ok && res.code === "UNAUTHENTICATED") {
            stoppedRef.current = true
            clearTimers()
            router.replace("/session/end")
            return
          }
          if (!res.ok && res.message) {
            setLastError(res.message)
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
    commitLive,
    commitRead,
    commitReadAll,
    commitState,
    computeSubscriptionDescriptor,
    markRead,
    notifyInboxListeners,
    notifyReconnectListeners,
    notifyStoreDeliveryListeners,
    notifyStoreListeners,
    queryClient,
    router,
    runBackfill,
    scheduleReconnect,
    setStreamConnectionState,
  ])

  React.useEffect(() => {
    connectSseRef.current = connectSse
  }, [connectSse])

  const reconnectNow = React.useCallback(() => {
    if (unmountedRef.current || stoppedRef.current) return
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOnline(false)
      onlineManager.setOnline(false)
      setStreamConnectionState("offline")
      return
    }
    attemptRef.current = 0
    setReconnectAttempt(0)
    setNextReconnectAt(null)
    clearTimers()
    reconnectOriginRef.current = "manual"
    const es = esRef.current
    if (es && es.readyState !== EventSource.CLOSED) {
      es.close()
    }
    esRef.current = null
    activeStreamKeyRef.current = null
    connectSseRef.current()
    const desc = computeSubscriptionDescriptor()
    notifyReconnectListeners({
      reason: "manual",
      storeId: desc.storeId ?? desc.inboxStoreId,
    })
  }, [
    clearTimers,
    computeSubscriptionDescriptor,
    notifyReconnectListeners,
    setStreamConnectionState,
  ])

  const scheduleStreamSync = React.useCallback(() => {
    if (unmountedRef.current || stoppedRef.current) return
    const desc = computeSubscriptionDescriptor()
    if (
      desc.key === activeStreamKeyRef.current &&
      esRef.current &&
      esRef.current.readyState !== EventSource.CLOSED
    ) {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current)
        syncTimerRef.current = null
      }
      return
    }
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current)
    }
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null
      connectSseRef.current()
    }, SSE_STREAM_SYNC_DEBOUNCE_MS)
  }, [computeSubscriptionDescriptor])

  React.useEffect(() => {
    unmountedRef.current = false
    stoppedRef.current = false
    const initialOnline = isBrowserOnline()
    queueMicrotask(() => {
      if (!unmountedRef.current && !stoppedRef.current) {
        setIsOnline(initialOnline)
      }
    })
    onlineManager.setOnline(initialOnline)
    connectSseRef.current()

    const onOnline = () => {
      if (unmountedRef.current || stoppedRef.current) return
      setIsOnline(true)
      onlineManager.setOnline(true)
      attemptRef.current = 0
      setReconnectAttempt(0)
      setNextReconnectAt(null)
      clearTimers()
      reconnectOriginRef.current = "online"
      const es = esRef.current
      if (!es || es.readyState === EventSource.CLOSED) {
        connectSseRef.current()
      }
      const desc = computeSubscriptionDescriptor()
      notifyReconnectListeners({
        reason: "online",
        storeId: desc.storeId ?? desc.inboxStoreId,
      })
    }

    const onOffline = () => {
      clearTimers()
      setIsOnline(false)
      onlineManager.setOnline(false)
      setNextReconnectAt(null)
      setLastDisconnectAt(Date.now())
      setStreamConnectionState("offline")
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
        setReconnectAttempt(0)
        setNextReconnectAt(null)
        reconnectOriginRef.current = "sse_reconnected"
        connectSseRef.current()
      }
    }

    window.addEventListener("online", onOnline)
    window.addEventListener("offline", onOffline)
    document.addEventListener("visibilitychange", onVisibilityChange)

    return () => {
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
  }, [
    clearTimers,
    computeSubscriptionDescriptor,
    notifyReconnectListeners,
    setStreamConnectionState,
  ])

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
      commitReadAll({
        upToSeq,
        storeId: storeId ?? null,
        readAt: res.data.readAt,
      })
      return true
    },
    [commitReadAll]
  )

  const refresh = feed.refresh
  const loadMore = feed.loadMore

  const subscribeStore = React.useCallback(
    (
      storeId: string,
      impersonationSessionId: string | undefined,
      onOrderEvent: StoreOrderListener,
      onDeliveryUpdated?: StoreDeliveryListener
    ) => {
      const entry: StoreSubscriptionEntry = {
        storeId,
        impersonationSessionId,
        onOrderEvent,
        onDeliveryUpdated,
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
        setLastInboxSeq(0)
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

  const subscribeReconnect = React.useCallback(
    (listener: ReconnectListener) => {
      reconnectListenersRef.current.add(listener)
      return () => {
        reconnectListenersRef.current.delete(listener)
      }
    },
    []
  )

  const value = React.useMemo<NotificationsContextValue>(
    () => ({
      items: feed.state.items,
      unreadCount: feed.state.unreadCount,
      lastSeenSeq: feed.state.lastSeenSeq,
      lastInboxSeq,
      hasMore: feed.state.hasMore,
      loading: feed.loading,
      loadingMore: feed.loadingMore,
      loadMoreFailed: feed.loadMoreFailed,
      error: feed.error,
      refreshing: feed.refreshing,
      connectionState,
      isOnline,
      reconnectAttempt,
      nextReconnectAt,
      lastConnectedAt,
      lastDisconnectAt,
      lastError,
      markRead,
      markAllRead,
      loadMore,
      refresh,
      reconnectNow,
      subscribeStore,
      subscribeInbox,
      subscribeReconnect,
    }),
    [
      connectionState,
      feed.error,
      feed.loadMoreFailed,
      feed.loading,
      feed.loadingMore,
      feed.refreshing,
      feed.state.hasMore,
      feed.state.items,
      feed.state.lastSeenSeq,
      feed.state.unreadCount,
      isOnline,
      lastConnectedAt,
      lastDisconnectAt,
      lastError,
      lastInboxSeq,
      loadMore,
      markAllRead,
      markRead,
      nextReconnectAt,
      reconnectAttempt,
      reconnectNow,
      refresh,
      subscribeInbox,
      subscribeReconnect,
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
