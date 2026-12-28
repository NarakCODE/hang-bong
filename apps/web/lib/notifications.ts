import type { NotificationItem, NotificationType } from "@hangbong/contracts"

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

export type NotificationCategory =
  | "order"
  | "payment"
  | "stock"
  | "message"
  | "team"
  | "billing"
  | "store"
  | "system"

const CATEGORY_BY_TYPE: Record<NotificationType, NotificationCategory> = {
  "order.created": "order",
  "order.expired": "order",
  "order.awaiting_verification": "payment",
  "order.paid": "payment",
  "payment_proof.submitted": "payment",
  "inventory.low_stock": "stock",
  "inbox.needs_human": "message",
  "live_comment.captured": "message",
  "planned_post.reminder": "store",
  "planned_post.stopped": "store",
  "team.invite_accepted": "team",
  "user.registration_pending": "team",
  "auth.new_login": "team",
  "subscription.payment_submitted": "billing",
  "subscription.upgrade_requested": "billing",
  "subscription.approved": "billing",
  "subscription.rejected": "billing",
  "subscription.expiring_soon": "billing",
  "subscription.past_due": "billing",
  "subscription.expired": "billing",
  "kyc.submitted": "store",
  "kyc.approved": "store",
  "kyc.rejected": "store",
  "store.suspended": "store",
  "store.reactivated": "store",
  "system.announcement": "system",
}

export function notificationCategory(
  type: NotificationType
): NotificationCategory {
  return CATEGORY_BY_TYPE[type]
}

/** In-app destination. Order alerts are sent with the list's link, so point them at the order itself. */
export function resolveNotificationHref(
  item: Pick<NotificationItem, "href" | "entityType" | "entityId">
): string | null {
  const { href } = item
  if (!href || !href.startsWith("/") || href.startsWith("//")) return null
  if (
    href === "/dashboard/orders" &&
    item.entityType === "order" &&
    item.entityId
  ) {
    return `${href}/${encodeURIComponent(item.entityId)}`
  }
  return href
}

export function formatNotificationTime(
  iso: string,
  nowMs: number | null,
  isKm = false
): string {
  const ts = Date.parse(iso)
  if (Number.isNaN(ts) || nowMs === null) return ""
  const age = Math.max(0, nowMs - ts)
  if (age < MINUTE_MS) return isKm ? "ឥឡូវនេះ" : "Just now"
  if (age < HOUR_MS) {
    const minutes = Math.floor(age / MINUTE_MS)
    return isKm ? `${minutes} នាទីមុន` : `${minutes}m ago`
  }
  if (age < DAY_MS) {
    const hours = Math.floor(age / HOUR_MS)
    return isKm ? `${hours} ម៉ោងមុន` : `${hours}h ago`
  }
  if (age < 7 * DAY_MS) {
    const days = Math.floor(age / DAY_MS)
    return isKm ? `${days} ថ្ងៃមុន` : `${days}d ago`
  }
  return new Date(ts).toLocaleDateString(isKm ? "km-KH" : "en-US", {
    month: "short",
    day: "numeric",
  })
}

export type NotificationPeriod = "today" | "yesterday" | "week" | "earlier"

export type NotificationGroup = {
  period: NotificationPeriod
  items: NotificationItem[]
}

/** Groups by the viewer's calendar days and keeps the given order. */
export function groupNotificationsByPeriod(
  items: readonly NotificationItem[],
  nowMs: number
): NotificationGroup[] {
  const now = new Date(nowMs)
  const startOfDay = (daysAgo: number) =>
    new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - daysAgo
    ).getTime()
  const today = startOfDay(0)
  const yesterday = startOfDay(1)
  const week = startOfDay(6)

  const groups: NotificationGroup[] = []
  for (const item of items) {
    const ts = Date.parse(item.createdAt)
    const period: NotificationPeriod =
      ts >= today
        ? "today"
        : ts >= yesterday
          ? "yesterday"
          : ts >= week
            ? "week"
            : "earlier"
    const group = groups.find((entry) => entry.period === period)
    if (group) group.items.push(item)
    else groups.push({ period, items: [item] })
  }
  return groups
}

/**
 * Unread tab contents: everything unread, plus what was read since the tab
 * opened so rows don't vanish under the pointer.
 */
export function selectUnreadView(
  unreadFeed: readonly NotificationItem[],
  recent: readonly NotificationItem[],
  hiddenIds: ReadonlySet<string>
): NotificationItem[] {
  const byId = new Map<string, NotificationItem>()
  for (const item of recent) {
    if (item.readAt === null) byId.set(item.id, item)
  }
  for (const item of unreadFeed) {
    if (item.readAt === null || !hiddenIds.has(item.id)) byId.set(item.id, item)
  }
  return [...byId.values()].sort((a, b) => b.seq - a.seq)
}
