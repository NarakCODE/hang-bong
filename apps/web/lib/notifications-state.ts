import type {
  NotificationItem,
  NotificationListMeta,
} from "@hangbong/contracts"

export type NotificationsState = {
  items: NotificationItem[]
  unreadCount: number
  lastSeenSeq: number
  hasMore: boolean
  nextCursor: string | null
}

export const EMPTY_NOTIFICATIONS_STATE: NotificationsState = {
  items: [],
  unreadCount: 0,
  lastSeenSeq: 0,
  hasMore: false,
  nextCursor: null,
}

function dedupeAndSortDesc(items: NotificationItem[]): NotificationItem[] {
  const byId = new Map<string, NotificationItem>()
  for (const item of items) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item)
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.seq - a.seq)
}

export function applyInitialSnapshot(
  data: NotificationItem[],
  meta: NotificationListMeta
): NotificationsState {
  return {
    items: dedupeAndSortDesc(data),
    unreadCount: Math.max(0, meta.unreadCount),
    lastSeenSeq: Math.max(0, meta.latestSeq),
    hasMore: meta.hasMore,
    nextCursor: meta.nextCursor,
  }
}

export function appendNotificationsPage(
  state: NotificationsState,
  data: NotificationItem[],
  meta: NotificationListMeta
): NotificationsState {
  return {
    items: dedupeAndSortDesc([...state.items, ...data]),
    unreadCount: Math.max(0, meta.unreadCount),
    lastSeenSeq: Math.max(state.lastSeenSeq, meta.latestSeq),
    hasMore: meta.hasMore,
    nextCursor: meta.nextCursor,
  }
}

export function mergeBackfillNotifications(
  state: NotificationsState,
  incoming: NotificationItem[],
  meta: NotificationListMeta
): NotificationsState {
  if (meta.truncated) {
    return {
      items: dedupeAndSortDesc(incoming),
      unreadCount: Math.max(0, meta.unreadCount),
      lastSeenSeq: Math.max(state.lastSeenSeq, meta.latestSeq),
      hasMore: meta.hasMore,
      nextCursor: meta.nextCursor,
    }
  }

  return {
    items: dedupeAndSortDesc([...state.items, ...incoming]),
    unreadCount: Math.max(0, meta.unreadCount),
    lastSeenSeq: Math.max(state.lastSeenSeq, meta.latestSeq),
    hasMore: state.hasMore,
    nextCursor: state.nextCursor,
  }
}

export function applyLiveNotification(
  state: NotificationsState,
  item: NotificationItem
): NotificationsState {
  const nextSeq = Math.max(state.lastSeenSeq, item.seq)
  if (state.items.some((existing) => existing.id === item.id)) {
    if (nextSeq === state.lastSeenSeq) return state
    return {
      ...state,
      lastSeenSeq: nextSeq,
    }
  }

  return {
    ...state,
    items: dedupeAndSortDesc([item, ...state.items]),
    unreadCount: state.unreadCount + (item.readAt === null ? 1 : 0),
    lastSeenSeq: nextSeq,
  }
}

export function applyReadEvent(
  state: NotificationsState,
  event: { id: string; readAt: string }
): NotificationsState {
  let matchedUnread = false
  let changed = false

  const items = state.items.map((item) => {
    if (item.id !== event.id) return item
    if (item.readAt !== null) return item
    matchedUnread = true
    changed = true
    return {
      ...item,
      readAt: event.readAt,
    }
  })

  if (!changed) return state

  return {
    ...state,
    items,
    unreadCount: matchedUnread
      ? Math.max(0, state.unreadCount - 1)
      : state.unreadCount,
  }
}

/** Puts back a notification that was marked read before the save failed. */
export function applyUnreadEvent(
  state: NotificationsState,
  id: string
): NotificationsState {
  if (!state.items.some((item) => item.id === id && item.readAt !== null)) {
    return state
  }
  return {
    ...state,
    items: state.items.map((item) =>
      item.id === id ? { ...item, readAt: null } : item
    ),
    unreadCount: state.unreadCount + 1,
  }
}

export function applyReadAllEvent(
  state: NotificationsState,
  event: { upToSeq: number; storeId: string | null; readAt: string }
): NotificationsState {
  let newlyMarked = 0

  const items = state.items.map((item) => {
    if (item.readAt !== null) return item
    if (item.seq > event.upToSeq) return item
    if (event.storeId !== null && item.storeId !== event.storeId) return item
    newlyMarked += 1
    return {
      ...item,
      readAt: event.readAt,
    }
  })

  // Older unread items may not be loaded, so counting loaded ones isn't enough.
  const coversEverything =
    event.storeId === null && event.upToSeq >= state.lastSeenSeq
  const unreadCount = coversEverything
    ? 0
    : Math.max(0, state.unreadCount - newlyMarked)

  if (newlyMarked === 0 && unreadCount === state.unreadCount) return state

  return {
    ...state,
    items,
    unreadCount,
  }
}

export function computeBackoffMs(
  attempt: number,
  random: () => number = Math.random
): number {
  const safeAttempt = Number.isFinite(attempt) ? Math.max(0, attempt) : 0
  const cap = Math.min(30_000, 1_000 * 2 ** safeAttempt)
  const raw = random()
  const clamped = Number.isFinite(raw)
    ? Math.min(0.999999999, Math.max(0, raw))
    : 0
  return Math.max(250, Math.floor(clamped * cap))
}
