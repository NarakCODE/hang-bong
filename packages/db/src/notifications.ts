import {
  and,
  asc,
  desc,
  eq,
  gt,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm"

import {
  hasPlatformPermission,
  hasStorePermission,
  type NotificationItem,
  type NotificationListMeta,
  type NotificationListQuery,
  type NotificationSeverity,
  type NotificationType,
  type PlatformPermission,
  type StorePermission,
} from "@hangbong/contracts"

import { getDb } from "./client.js"
import {
  notifications,
  storeMembers,
  users,
  type Notification,
} from "./schema.js"

export const PLATFORM_NOTIFICATION_TYPES = [
  "kyc.submitted",
  "subscription.payment_submitted",
  "subscription.upgrade_requested",
  "user.registration_pending",
  "system.announcement",
] as const satisfies readonly NotificationType[]

export interface CreateNotificationPayload {
  storeId?: string | null
  type: NotificationType
  severity?: NotificationSeverity
  title: string
  body: string
  href?: string | null
  entityType?: string | null
  entityId?: string | null
  metadata?: Record<string, unknown>
  dedupeKey?: string | null
}

export function toNotificationItem(row: Notification): NotificationItem {
  return {
    id: row.id,
    seq: row.seq,
    userId: row.userId,
    storeId: row.storeId,
    type: row.type as NotificationType,
    severity: row.severity,
    title: row.title,
    body: row.body,
    href: row.href,
    entityType: row.entityType,
    entityId: row.entityId,
    metadata: row.metadata ?? {},
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  }
}

export function buildVisibleNotificationCondition(
  userId: string,
  options?: { includePlatform?: boolean }
): SQL {
  const userMatch = eq(notifications.userId, userId)
  if (options?.includePlatform === false) {
    return and(
      userMatch,
      or(
        isNotNull(notifications.storeId),
        notInArray(notifications.type, [...PLATFORM_NOTIFICATION_TYPES])
      )
    )!
  }
  return userMatch
}

export async function createNotificationForUsers(
  input: CreateNotificationPayload & { userIds: string[] }
): Promise<NotificationItem[]> {
  const uniqueUserIds = Array.from(new Set(input.userIds))
  if (uniqueUserIds.length === 0) return []

  const rows = await getDb()
    .insert(notifications)
    .values(
      uniqueUserIds.map((userId) => ({
        userId,
        storeId: input.storeId ?? null,
        type: input.type,
        severity: input.severity ?? "info",
        title: input.title,
        body: input.body,
        href: input.href ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        metadata: input.metadata ?? {},
        dedupeKey: input.dedupeKey ?? null,
      }))
    )
    .onConflictDoNothing({
      target: [notifications.userId, notifications.dedupeKey],
      where: sql`${notifications.dedupeKey} IS NOT NULL`,
    })
    .returning()

  return rows.map(toNotificationItem)
}

export async function createNotificationsForStore(
  input: CreateNotificationPayload & {
    storeId: string
    permission: StorePermission
    excludeUserId?: string
  }
): Promise<NotificationItem[]> {
  const members = await getDb()
    .select({
      userId: storeMembers.userId,
      role: storeMembers.role,
    })
    .from(storeMembers)
    .where(eq(storeMembers.storeId, input.storeId))

  const userIds = members
    .filter(
      (member) =>
        member.userId !== input.excludeUserId &&
        hasStorePermission(member.role, input.permission)
    )
    .map((member) => member.userId)

  return createNotificationForUsers({
    userIds,
    storeId: input.storeId,
    type: input.type,
    severity: input.severity,
    title: input.title,
    body: input.body,
    href: input.href,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: input.metadata,
    dedupeKey: input.dedupeKey,
  })
}

export async function createNotificationsForPlatform(
  input: CreateNotificationPayload & {
    permission: PlatformPermission
    excludeUserId?: string
  }
): Promise<NotificationItem[]> {
  const staff = await getDb()
    .select({
      id: users.id,
      platformRole: users.platformRole,
    })
    .from(users)
    .where(ne(users.platformRole, "user"))

  const userIds = staff
    .filter(
      (user) =>
        user.id !== input.excludeUserId &&
        hasPlatformPermission(user.platformRole, input.permission)
    )
    .map((user) => user.id)

  return createNotificationForUsers({
    userIds,
    storeId: input.storeId,
    type: input.type,
    severity: input.severity,
    title: input.title,
    body: input.body,
    href: input.href,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: input.metadata,
    dedupeKey: input.dedupeKey,
  })
}

export async function getUserNotificationSummary(
  userId: string,
  options?: { includePlatform?: boolean }
): Promise<{ latestSeq: number; unreadCount: number }> {
  const [row] = await getDb()
    .select({
      latestSeq: sql<string>`COALESCE(MAX(${notifications.seq}), 0)`,
      unreadCount: sql<string>`COUNT(*) FILTER (WHERE ${notifications.readAt} IS NULL)`,
    })
    .from(notifications)
    .where(buildVisibleNotificationCondition(userId, options))

  return {
    latestSeq: Number(row?.latestSeq ?? 0),
    unreadCount: Number(row?.unreadCount ?? 0),
  }
}

export async function listUserNotifications(
  userId: string,
  query: NotificationListQuery,
  options?: { includePlatform?: boolean }
): Promise<{ data: NotificationItem[]; meta: NotificationListMeta }> {
  const db = getDb()
  const baseCondition = buildVisibleNotificationCondition(userId, options)
  const conditions: SQL[] = [baseCondition]

  if (query.storeId !== undefined) {
    conditions.push(eq(notifications.storeId, query.storeId))
  }
  if (query.unreadOnly) {
    conditions.push(isNull(notifications.readAt))
  }

  const isBackfill = query.afterSeq !== undefined
  if (isBackfill) {
    conditions.push(gt(notifications.seq, query.afterSeq!))
  } else if (query.beforeSeq !== undefined) {
    conditions.push(lt(notifications.seq, query.beforeSeq))
  }

  const [rows, summary] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(and(...conditions))
      .orderBy(isBackfill ? asc(notifications.seq) : desc(notifications.seq))
      .limit(query.limit + 1),
    getUserNotificationSummary(userId, options),
  ])

  const hasMore = rows.length > query.limit
  const sliced = hasMore ? rows.slice(0, query.limit) : rows
  const items = sliced.map(toNotificationItem)

  if (isBackfill) {
    return {
      data: items,
      meta: {
        hasMore,
        nextCursor: null,
        unreadCount: summary.unreadCount,
        latestSeq: summary.latestSeq,
        ...(hasMore ? { truncated: true } : {}),
      },
    }
  }

  const nextCursor =
    hasMore && items.length > 0 ? String(items[items.length - 1]!.seq) : null

  return {
    data: items,
    meta: {
      hasMore,
      nextCursor,
      unreadCount: summary.unreadCount,
      latestSeq: summary.latestSeq,
    },
  }
}

export async function markNotificationRead(
  userId: string,
  notificationId: string
): Promise<NotificationItem | null> {
  const [row] = await getDb()
    .update(notifications)
    .set({
      readAt: sql`COALESCE(${notifications.readAt}, NOW())`,
    })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.userId, userId)
      )
    )
    .returning()

  return row ? toNotificationItem(row) : null
}

export async function markAllNotificationsRead(
  userId: string,
  input: { upToSeq: number; storeId?: string }
): Promise<{ updatedCount: number; readAt: string }> {
  const now = new Date()
  const conditions: SQL[] = [
    eq(notifications.userId, userId),
    isNull(notifications.readAt),
    lte(notifications.seq, input.upToSeq),
  ]
  if (input.storeId !== undefined) {
    conditions.push(eq(notifications.storeId, input.storeId))
  }

  const updated = await getDb()
    .update(notifications)
    .set({ readAt: now })
    .where(and(...conditions))
    .returning({ id: notifications.id })

  return {
    updatedCount: updated.length,
    readAt: now.toISOString(),
  }
}
