import { randomBytes, randomUUID } from "node:crypto"
import sharp from "sharp"
import { Api, GrammyError } from "grammy"
import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm"

import {
  ERROR_CODES,
  MARKET_CAPABILITIES,
  type AdminAuditLogQuery,
  type AdminKycQuery,
  type AdminOverviewDto,
  type AdminPlanActivationStatus,
  type AdminPlanAssignmentInput,
  type AdminPlanDurationMode,
  type AdminTriggerSubscriptionReminderResponse,
  type CountryAccessMode,
  type PaymentConfig,
  type PlatformRole,
  type RevokeImpersonationResultDto,
  type RevokeUserSessionsResultDto,
  type SubscriptionAlertChannel,
  type SubscriptionAlertDeliveryDto,
  type SubscriptionAlertMilestone,
  type SubscriptionBillingCycle,
  type SubscriptionPlanCode,
  type UserApprovalStatus,
} from "@hangbong/contracts"
import {
  activateStoreSubscriptionPlan,
  adminImpersonationSessions,
  channelConnections,
  claimSubscriptionAlertDelivery,
  completeSubscriptionAlertDelivery,
  createNotificationForUsers,
  decryptSecret,
  disconnectTelegramBotChannelConnection,
  getActiveTelegramConnection,
  getDb,
  getTelegramSummaryByStoreIds,
  hashWebhookSecret,
  kycSubmissions,
  listDeadLetterOutboxEvents,
  listStoreSubscriptionAlertDeliveries,
  markSubscriptionLastReminded,
  oauthAccounts,
  orders,
  outboxEvents,
  platformAuditLogs,
  products,
  requeueDeadLetterOutboxEvents,
  resolveStoreSubscriptionAlertContext,
  resolveUserAssignedPlanColumns,
  storeEntitlements,
  storeMembers,
  storeSubscriptions,
  stores,
  subscriptionInvoices,
  subscriptionPaymentSubmissions,
  syncTelegramBotChannelConnection,
  toStoreSubscriptionDto,
  toUserAssignedPlanDto,
  users,
  type Store,
  type StoreEntitlement,
  type User,
} from "@hangbong/db"

import { env } from "../../env.js"
import { decodeCursor, encodeCursor, likeContains } from "../../lib/cursor.js"
import { defaultEmailTransport, type EmailTransport } from "../../lib/email.js"
import { AppError } from "../../lib/errors.js"
import { uploadMedia } from "../../lib/media.js"
import { redis } from "../../lib/redis.js"
import {
  clearCountryPolicyRuntimeOverride,
  getEffectiveCountryPolicyConfig,
  getGeoForwardSecret,
  setCountryPolicyRuntimeOverride,
} from "../../lib/geo-policy.js"
import { issueGeoVerificationToken } from "../../lib/geo-policy-pure.js"
import {
  SUPER_ADMIN_NOTIFY_EMAIL,
  buildSuperAdminMerchantReviewEmail,
  buildUserApprovalEmail,
  validateUserApprovalReviewTarget,
} from "../../lib/user-approval-pure.js"
import { invalidateUserAuthCache } from "../../middleware/auth-merchant.js"
import { invalidateStoreAccess } from "../../middleware/rbac.js"
import { publishStoreBillingUpdatedEvent } from "../../lib/order-events.js"
import {
  publishSessionRevoked,
  publishUserNotifications,
} from "../../lib/ws-hub.js"
import { enqueueTelegram } from "../../queues.js"
import { emitStoreNotifications } from "../notifications/service.js"
import {
  invalidateStoreCache,
  loadStore,
  syncBotLogoFromTelegram,
  toStoreDto,
} from "../stores/service.js"
import {
  aggregateAdminActivity24h,
  aggregateAdminRevenue30d,
  canRevokeImpersonationSession,
  canRevokeUserSessions,
  convertOrderMinorToUsdMinor,
  resolveAdminOverviewScope,
} from "./admin-pure.js"
import { executeManualSubscriptionReminder } from "./subscription-alerts-pure.js"

const db = getDb()
const PAID_ORDER_PAYMENT_STATUSES = ["paid", "partially_refunded"] as const

export async function getAdminOverview(input: {
  role: PlatformRole
}): Promise<AdminOverviewDto> {
  const scope = resolveAdminOverviewScope(input.role)
  const now = new Date()
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  const since30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

  const [
    pendingUsersRows,
    pendingBillingSlipsRows,
    pendingKycRows,
    deadLetterOutboxRows,
    storeStatsRows,
    order24hRows,
    geoPolicyConfig,
    revenue30dRows,
  ] = await Promise.all([
    scope.canManageUsers
      ? db
          .select({ count: sql<number>`count(*)::int` })
          .from(users)
          .where(eq(users.approvalStatus, "pending"))
      : Promise.resolve(null),
    scope.canReadBilling
      ? db
          .select({ count: sql<number>`count(*)::int` })
          .from(subscriptionPaymentSubmissions)
          .where(eq(subscriptionPaymentSubmissions.status, "pending"))
      : Promise.resolve(null),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(kycSubmissions)
      .where(eq(kycSubmissions.status, "pending")),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(outboxEvents)
      .where(eq(outboxEvents.status, "dead_letter")),
    db
      .select({
        total: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${stores.status} = 'active')::int`,
        draft: sql<number>`count(*) filter (where ${stores.status} = 'draft')::int`,
        suspended: sql<number>`count(*) filter (where ${stores.status} = 'suspended')::int`,
        unhealthyWebhooks: sql<number>`count(*) filter (where ${stores.status} <> 'suspended' and not coalesce((
          select ${channelConnections.status} = 'active'
          from ${channelConnections}
          where ${channelConnections.storeId} = ${stores.id}
            and ${channelConnections.provider} = 'telegram'
            and ${channelConnections.status} <> 'disconnected'
            and ${channelConnections.deletedAt} is null
          order by ${channelConnections.createdAt} desc, ${channelConnections.id} desc
          limit 1
        ), false))::int`,
      })
      .from(stores)
      .where(isNull(stores.deletedAt)),
    db
      .select({
        storeId: orders.storeId,
        currency: orders.currency,
        orderCount: sql<number>`count(*)::int`,
        totalMinorSum: sql<string>`coalesce(sum(${orders.totalMinor}), 0)::bigint`,
      })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(
        and(
          isNull(stores.deletedAt),
          inArray(orders.paymentStatus, [...PAID_ORDER_PAYMENT_STATUSES]),
          gte(orders.createdAt, since24h)
        )
      )
      .groupBy(orders.storeId, orders.currency),
    scope.canReadAudit
      ? getEffectiveCountryPolicyConfig()
      : Promise.resolve(null),
    scope.canReadBilling
      ? db
          .select({
            currency: subscriptionInvoices.currency,
            collectedMinor: sql<string>`coalesce(sum(${subscriptionInvoices.amountMinor}), 0)::bigint`,
            approvedCount: sql<number>`count(*)::int`,
          })
          .from(subscriptionInvoices)
          .where(
            and(
              eq(subscriptionInvoices.status, "paid"),
              isNotNull(subscriptionInvoices.paidAt),
              gte(subscriptionInvoices.paidAt, since30d)
            )
          )
          .groupBy(subscriptionInvoices.currency)
      : Promise.resolve(null),
  ])

  const storeStats = storeStatsRows[0]

  return {
    queues: {
      pendingUsers: pendingUsersRows ? (pendingUsersRows[0]?.count ?? 0) : null,
      pendingBillingSlips: pendingBillingSlipsRows
        ? (pendingBillingSlipsRows[0]?.count ?? 0)
        : null,
      pendingKyc: pendingKycRows[0]?.count ?? 0,
      deadLetterOutbox: deadLetterOutboxRows[0]?.count ?? 0,
    },
    stores: {
      total: storeStats?.total ?? 0,
      active: storeStats?.active ?? 0,
      draft: storeStats?.draft ?? 0,
      suspended: storeStats?.suspended ?? 0,
      unhealthyWebhooks: storeStats?.unhealthyWebhooks ?? 0,
    },
    activity24h: aggregateAdminActivity24h(order24hRows),
    geoPolicy: geoPolicyConfig
      ? {
          mode: geoPolicyConfig.mode,
          source: geoPolicyConfig.source,
          allowedCountries: geoPolicyConfig.allowedCountries,
        }
      : null,
    revenue30d: revenue30dRows ? aggregateAdminRevenue30d(revenue30dRows) : null,
    generatedAt: now.toISOString(),
  }
}

async function enrichAdminStores(
  items: Array<{ store: Store; entitlement: StoreEntitlement }>
) {
  if (items.length === 0) return []
  const storeIds = items.map((item) => item.store.id)
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000)

  const [
    productCounts,
    staffCounts,
    ownerRows,
    order24hRows,
    telegramSummary,
    subscriptionRows,
  ] = await Promise.all([
    db
      .select({
        storeId: products.storeId,
        count: sql<number>`count(*)::int`,
      })
      .from(products)
      .where(inArray(products.storeId, storeIds))
      .groupBy(products.storeId),
    db
      .select({
        storeId: storeMembers.storeId,
        count: sql<number>`count(*)::int`,
      })
      .from(storeMembers)
      .where(inArray(storeMembers.storeId, storeIds))
      .groupBy(storeMembers.storeId),
    db
      .select({
        storeId: storeMembers.storeId,
        displayName: users.displayName,
        email: users.email,
      })
      .from(storeMembers)
      .innerJoin(users, eq(users.id, storeMembers.userId))
      .where(
        and(
          inArray(storeMembers.storeId, storeIds),
          eq(storeMembers.role, "owner")
        )
      ),
    db
      .select({
        storeId: orders.storeId,
        currency: orders.currency,
        orderCount: sql<number>`count(*)::int`,
        totalMinorSum: sql<string>`coalesce(sum(${orders.totalMinor}), 0)::bigint`,
      })
      .from(orders)
      .where(
        and(
          inArray(orders.storeId, storeIds),
          inArray(orders.paymentStatus, [...PAID_ORDER_PAYMENT_STATUSES]),
          gte(orders.createdAt, since24h)
        )
      )
      .groupBy(orders.storeId, orders.currency),
    getTelegramSummaryByStoreIds(storeIds),
    db
      .select()
      .from(storeSubscriptions)
      .where(inArray(storeSubscriptions.storeId, storeIds)),
  ])

  const productCountMap = new Map(
    productCounts.map((row) => [row.storeId, row.count])
  )
  const staffCountMap = new Map(
    staffCounts.map((row) => [row.storeId, row.count])
  )
  const ownerMap = new Map(ownerRows.map((row) => [row.storeId, row]))
  const subscriptionMap = new Map(
    subscriptionRows.map((row) => [row.storeId, toStoreSubscriptionDto(row)])
  )
  const orders24hMap = new Map<string, { count: number; gmvMinorUsd: number }>()
  for (const row of order24hRows) {
    const current = orders24hMap.get(row.storeId) ?? {
      count: 0,
      gmvMinorUsd: 0,
    }
    const sumMinor = Number(row.totalMinorSum ?? 0)
    const usdMinor = convertOrderMinorToUsdMinor(row.currency, sumMinor)
    orders24hMap.set(row.storeId, {
      count: current.count + row.orderCount,
      gmvMinorUsd: current.gmvMinorUsd + usdMinor,
    })
  }

  return Promise.all(
    items.map(async ({ store, entitlement }) => {
      const owner = ownerMap.get(store.id)
      const stats = orders24hMap.get(store.id) ?? { count: 0, gmvMinorUsd: 0 }
      return {
        ...(await toStoreDto(
          store,
          entitlement,
          telegramSummary.get(store.id)
        )),
        suspendedReason: store.suspendedReason,
        suspendedAt: store.suspendedAt ? store.suspendedAt.toISOString() : null,
        ownerName: owner?.displayName ?? store.paymentConfigJson.merchantName,
        ownerEmail: owner?.email ?? "",
        productCount: productCountMap.get(store.id) ?? 0,
        staffCount: staffCountMap.get(store.id) ?? 0,
        orders24h: stats.count,
        gmv24hMinorUsd: stats.gmvMinorUsd,
        subscription: subscriptionMap.get(store.id) ?? null,
      }
    })
  )
}

export async function listAdminStores(query: {
  cursor?: string
  limit: number
  q?: string
  status?: "draft" | "active" | "suspended"
}) {
  const cursor = query.cursor ? decodeCursor(query.cursor) : null
  const pattern = query.q ? likeContains(query.q) : null
  const rows = await db
    .select({ store: stores, entitlement: storeEntitlements })
    .from(stores)
    .innerJoin(storeEntitlements, eq(storeEntitlements.storeId, stores.id))
    .where(
      and(
        isNull(stores.deletedAt),
        query.status ? eq(stores.status, query.status) : undefined,
        pattern
          ? or(ilike(stores.name, pattern), ilike(stores.slug, pattern))
          : undefined,
        cursor
          ? or(
              lt(stores.createdAt, cursor.createdAt),
              and(
                eq(stores.createdAt, cursor.createdAt),
                lt(stores.id, cursor.id)
              )
            )
          : undefined
      )
    )
    .orderBy(desc(stores.createdAt), desc(stores.id))
    .limit(query.limit + 1)
  const page = rows.slice(0, query.limit)
  const last = page.at(-1)
  return {
    data: await enrichAdminStores(page),
    meta: {
      hasMore: rows.length > query.limit,
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor(last.store.createdAt, last.store.id)
          : null,
    },
  }
}

export async function adminStore(storeId: string) {
  const row = await loadStore(storeId)
  const [enriched] = await enrichAdminStores([row])
  return enriched ?? toStoreDto(row.store, row.entitlement)
}

export async function suspendStore(input: {
  storeId: string
  actorUserId: string
  reason: string
  requestId: string
}) {
  const { store, entitlement } = await loadStore(input.storeId)
  const activeTelegram = await getActiveTelegramConnection(input.storeId)
  let webhookDeleted = false
  let telegramErrorCode: number | null = null
  if (activeTelegram) {
    try {
      const api = new Api(decryptSecret(activeTelegram.encryptedToken))
      await api.deleteWebhook()
      webhookDeleted = true
    } catch (error) {
      telegramErrorCode = error instanceof GrammyError ? error.error_code : 0
    }
  }
  const now = new Date()
  const [updated] = await db
    .update(stores)
    .set({
      status: "suspended",
      suspendedReason: input.reason,
      suspendedAt: now,
      updatedAt: now,
    })
    .where(eq(stores.id, input.storeId))
    .returning()
  if (!updated)
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  await disconnectTelegramBotChannelConnection(
    input.storeId,
    activeTelegram?.connection.externalAccountId ?? null
  )
  invalidateStoreCache(input.storeId, store.slug)
  await invalidateStoreAccess(input.storeId)
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "store.suspend",
    targetType: "store",
    targetId: input.storeId,
    storeId: input.storeId,
    requestId: input.requestId,
    metadata: {
      reason: input.reason,
      previousStatus: store.status,
      webhookDeleted,
      telegramErrorCode,
    },
  })
  await emitStoreNotifications({
    storeId: input.storeId,
    permission: "settings:billing",
    excludeUserId: input.actorUserId,
    type: "store.suspended",
    severity: "critical",
    title: `Store suspended · ${store.name}`,
    body: input.reason,
    href: "/dashboard/settings",
    entityType: "store",
    entityId: input.storeId,
    metadata: {
      storeId: input.storeId,
      reason: input.reason,
    },
    dedupeKey: `store:suspended:${input.storeId}:${now.getTime()}`,
  })
  return toStoreDto(updated, entitlement, {
    botConnected: false,
    botId: activeTelegram?.connection.externalAccountId ?? null,
    botUsername: activeTelegram?.connection.handle ?? null,
  })
}

export async function reactivateStore(input: {
  storeId: string
  actorUserId: string
  requestId: string
}) {
  const { store, entitlement } = await loadStore(input.storeId)
  const now = new Date()
  const [updated] = await db
    .update(stores)
    .set({
      status: "active",
      suspendedReason: null,
      suspendedAt: null,
      updatedAt: now,
    })
    .where(eq(stores.id, input.storeId))
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  invalidateStoreCache(input.storeId, store.slug)
  await invalidateStoreAccess(input.storeId)
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "store.reactivate",
    targetType: "store",
    targetId: input.storeId,
    storeId: input.storeId,
    requestId: input.requestId,
    metadata: { previousStatus: store.status },
  })
  await emitStoreNotifications({
    storeId: input.storeId,
    permission: "settings:billing",
    excludeUserId: input.actorUserId,
    type: "store.reactivated",
    severity: "success",
    title: `Store reactivated · ${store.name}`,
    body: "Your store has been reactivated and is accepting orders again.",
    href: "/dashboard/settings",
    entityType: "store",
    entityId: input.storeId,
    metadata: {
      storeId: input.storeId,
    },
    dedupeKey: `store:reactivated:${input.storeId}:${now.getTime()}`,
  })
  return toStoreDto(updated, entitlement)
}

export async function resyncStoreWebhook(input: {
  storeId: string
  actorUserId: string
  requestId: string
}) {
  const { store, entitlement } = await loadStore(input.storeId)
  const activeTelegram = await getActiveTelegramConnection(input.storeId)
  if (!activeTelegram) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Store has no connected Telegram bot"
    )
  }
  const webhookSecret = randomBytes(32).toString("hex")
  const webhookUrl = `${env.API_PUBLIC_URL}/webhooks/telegram/${store.id}`
  const botToken = decryptSecret(activeTelegram.encryptedToken)
  const api = new Api(botToken)
  try {
    await api.setWebhook(webhookUrl, {
      secret_token: webhookSecret,
      allowed_updates: ["message", "callback_query", "message_reaction"],
    })
  } catch {
    throw new AppError(
      ERROR_CODES.TELEGRAM_API_ERROR,
      502,
      "Telegram webhook resync failed"
    )
  }
  const botNumericId = activeTelegram.connection.externalAccountId
    ? Number(activeTelegram.connection.externalAccountId)
    : null
  const syncedLogoUrl = await syncBotLogoFromTelegram(
    store.id,
    botNumericId !== null && Number.isSafeInteger(botNumericId)
      ? botNumericId
      : null,
    botToken,
    api
  )
  const [updated] = await db
    .update(stores)
    .set({
      ...(syncedLogoUrl ? { logoUrl: syncedLogoUrl } : {}),
      updatedAt: new Date(),
    })
    .where(eq(stores.id, input.storeId))
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  await syncTelegramBotChannelConnection({
    storeId: updated.id,
    botId: activeTelegram.connection.externalAccountId,
    botUsername: activeTelegram.connection.handle,
    displayName: updated.name,
    botToken,
    webhookSecretHash: hashWebhookSecret(webhookSecret),
    telegramChannelId: updated.telegramChannelId,
  })
  invalidateStoreCache(input.storeId, store.slug)
  await invalidateStoreAccess(input.storeId)
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "store.webhook_resync",
    targetType: "store",
    targetId: input.storeId,
    storeId: input.storeId,
    requestId: input.requestId,
    metadata: {
      botUsername: activeTelegram.connection.handle,
      webhookUrl,
      logoSynced: Boolean(syncedLogoUrl),
    },
  })
  return toStoreDto(updated, entitlement, {
    botConnected: true,
    botId: activeTelegram.connection.externalAccountId,
    botUsername: activeTelegram.connection.handle,
  })
}

export async function syncAdminStoreBotLogo(input: {
  storeId: string
  actorUserId: string
  requestId: string
}) {
  const { store, entitlement } = await loadStore(input.storeId)
  const activeTelegram = await getActiveTelegramConnection(input.storeId)
  if (!activeTelegram) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Store has no connected Telegram bot"
    )
  }
  const botToken = decryptSecret(activeTelegram.encryptedToken)
  const api = new Api(botToken)
  let me
  try {
    me = await api.getMe()
  } catch {
    throw new AppError(
      ERROR_CODES.TELEGRAM_API_ERROR,
      502,
      "Telegram rejected the saved bot token"
    )
  }
  const syncedLogoUrl = await syncBotLogoFromTelegram(
    store.id,
    me.id,
    botToken,
    api
  )
  if (!syncedLogoUrl) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "This Telegram bot has no profile photo set in BotFather"
    )
  }
  const [updated] = await db
    .update(stores)
    .set({
      logoUrl: syncedLogoUrl,
      updatedAt: new Date(),
    })
    .where(eq(stores.id, input.storeId))
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  const nextBotUsername = me.username ?? activeTelegram.connection.handle
  await syncTelegramBotChannelConnection({
    storeId: updated.id,
    botId: String(me.id),
    botUsername: nextBotUsername,
    displayName: updated.name,
    botToken,
    webhookSecretHash: activeTelegram.connection.webhookSecretHash,
    telegramChannelId: updated.telegramChannelId,
  })
  invalidateStoreCache(input.storeId, store.slug)
  await invalidateStoreAccess(input.storeId)
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "store.logo_sync",
    targetType: "store",
    targetId: input.storeId,
    storeId: input.storeId,
    requestId: input.requestId,
    metadata: {
      botUsername: nextBotUsername,
      logoSynced: true,
    },
  })
  return toStoreDto(updated, entitlement, {
    botConnected: true,
    botId: String(me.id),
    botUsername: nextBotUsername,
  })
}

export async function updateAdminStoreCover(input: {
  storeId: string
  actorUserId: string
  requestId: string
  imageBase64: string
  contentType: string
}) {
  const { store, entitlement } = await loadStore(input.storeId)
  const buffer = Buffer.from(input.imageBase64, "base64")
  if (buffer.length < 32) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, "Image file is empty")
  }
  if (buffer.length > 5_000_000) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Image must be 5 MB or smaller"
    )
  }
  let keepPng = input.contentType === "image/png"
  try {
    const metadata = await sharp(buffer, {
      limitInputPixels: 40_000_000,
    }).metadata()
    if (!metadata.width || !metadata.height) {
      throw new Error("Missing dimensions")
    }
    if (metadata.hasAlpha) {
      keepPng = true
    }
  } catch {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Unsupported or corrupted image file"
    )
  }
  const pipeline = sharp(buffer, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
  const normalized = keepPng
    ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
    : await pipeline.jpeg({ quality: 86, mozjpeg: true }).toBuffer()
  const ext = keepPng ? "png" : "jpg"
  const outContentType = keepPng ? "image/png" : "image/jpeg"
  const key = `stores/${store.id}/cover/${randomUUID()}.${ext}`
  const stored = await uploadMedia(key, normalized, outContentType)
  const nextUiConfig = {
    ...store.uiConfigJson,
    coverImageUrl: stored,
  }
  const [updated] = await db
    .update(stores)
    .set({
      uiConfigJson: nextUiConfig,
      updatedAt: new Date(),
    })
    .where(eq(stores.id, store.id))
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  invalidateStoreCache(store.id, store.slug)
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "store.cover_updated",
    targetType: "store",
    targetId: store.id,
    storeId: store.id,
    requestId: input.requestId,
    metadata: { coverUpdated: true },
  })
  return toStoreDto(updated, entitlement)
}

export async function removeAdminStoreCover(input: {
  storeId: string
  actorUserId: string
  requestId: string
}) {
  const { store, entitlement } = await loadStore(input.storeId)
  const nextUiConfig = {
    ...store.uiConfigJson,
    coverImageUrl: null,
  }
  const [updated] = await db
    .update(stores)
    .set({
      uiConfigJson: nextUiConfig,
      updatedAt: new Date(),
    })
    .where(eq(stores.id, store.id))
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  invalidateStoreCache(store.id, store.slug)
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "store.cover_removed",
    targetType: "store",
    targetId: store.id,
    storeId: store.id,
    requestId: input.requestId,
    metadata: { coverRemoved: true },
  })
  return toStoreDto(updated, entitlement)
}

export async function listKycSubmissions(query?: Partial<AdminKycQuery>) {
  const limit = query?.limit ?? 100
  const trimmedQ = query?.q?.trim()
  const pattern = trimmedQ ? likeContains(trimmedQ) : null
  const rows = await db
    .select({
      submission: kycSubmissions,
      storeName: stores.name,
      slug: stores.slug,
      reviewerEmail: users.email,
    })
    .from(kycSubmissions)
    .innerJoin(stores, eq(stores.id, kycSubmissions.storeId))
    .leftJoin(users, eq(users.id, kycSubmissions.reviewedByUserId))
    .where(
      and(
        query?.status ? eq(kycSubmissions.status, query.status) : undefined,
        query?.storeId ? eq(kycSubmissions.storeId, query.storeId) : undefined,
        pattern
          ? or(
              ilike(stores.name, pattern),
              ilike(stores.slug, pattern),
              ilike(kycSubmissions.registrationNo, pattern),
              ilike(kycSubmissions.bakongAccountId, pattern)
            )
          : undefined
      )
    )
    .orderBy(desc(kycSubmissions.submittedAt))
    .limit(limit)

  if (rows.length === 0) return []
  const storeIds = [...new Set(rows.map((r) => r.submission.storeId))]
  const owners = await db
    .select({
      storeId: storeMembers.storeId,
      displayName: users.displayName,
      email: users.email,
    })
    .from(storeMembers)
    .innerJoin(users, eq(users.id, storeMembers.userId))
    .where(
      and(
        inArray(storeMembers.storeId, storeIds),
        eq(storeMembers.role, "owner")
      )
    )
  const ownerMap = new Map(owners.map((row) => [row.storeId, row]))

  return rows.map((row) => {
    const owner = ownerMap.get(row.submission.storeId)
    return {
      id: row.submission.id,
      storeId: row.submission.storeId,
      storeName: row.storeName,
      slug: row.slug,
      ownerName: owner?.displayName ?? row.storeName,
      ownerEmail: owner?.email ?? "",
      businessType: row.submission.businessType,
      registrationNo: row.submission.registrationNo,
      bakongAccountId: row.submission.bakongAccountId,
      bankName: row.submission.bankName,
      submittedAt: row.submission.submittedAt.toISOString(),
      status: row.submission.status,
      reviewedBy: row.reviewerEmail ?? null,
      reviewNote: row.submission.reviewNote ?? null,
      documents: row.submission.documentsJson,
    }
  })
}

export async function reviewKycSubmission(input: {
  submissionId: string
  actorUserId: string
  decision: "approved" | "rejected"
  note?: string
  requestId: string
}) {
  const [existing] = await db
    .select()
    .from(kycSubmissions)
    .where(eq(kycSubmissions.id, input.submissionId))
    .limit(1)
  if (!existing) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "KYC submission not found")
  }
  const now = new Date()
  const [updated] = await db
    .update(kycSubmissions)
    .set({
      status: input.decision,
      reviewedByUserId: input.actorUserId,
      reviewNote: input.note ?? null,
      reviewedAt: now,
      updatedAt: now,
    })
    .where(eq(kycSubmissions.id, input.submissionId))
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "KYC submission not found")
  }
  if (input.decision === "approved") {
    const { store } = await loadStore(existing.storeId)
    await Promise.all([
      db
        .update(storeEntitlements)
        .set({
          khqrTier: "tier2",
          updatedByUserId: input.actorUserId,
          updatedAt: now,
        })
        .where(eq(storeEntitlements.storeId, existing.storeId)),
      db
        .update(stores)
        .set({
          paymentConfigJson: nextPaymentConfig(store.paymentConfigJson, "tier2"),
          updatedAt: now,
        })
        .where(eq(stores.id, existing.storeId)),
    ])
    invalidateStoreCache(existing.storeId, store.slug)
  }
  await writeAudit({
    actorUserId: input.actorUserId,
    action: input.decision === "approved" ? "kyc.approved" : "kyc.rejected",
    targetType: "kyc_submission",
    targetId: existing.id,
    storeId: existing.storeId,
    requestId: input.requestId,
    metadata: {
      bankName: existing.bankName,
      note: input.note ?? null,
    },
  })
  await emitStoreNotifications({
    storeId: existing.storeId,
    permission: "settings:payment",
    excludeUserId: input.actorUserId,
    type: input.decision === "approved" ? "kyc.approved" : "kyc.rejected",
    severity: input.decision === "approved" ? "success" : "warning",
    title:
      input.decision === "approved"
        ? "KYC verification approved"
        : "KYC verification rejected",
    body:
      input.decision === "approved"
        ? "Your store is now approved for Tier 2 dynamic KHQR payments."
        : input.note?.trim()
          ? `KYC rejected: ${input.note.trim()}`
          : "Your KYC submission was rejected. Please review and resubmit.",
    href: "/dashboard/settings",
    entityType: "kyc_submission",
    entityId: existing.id,
    metadata: {
      submissionId: existing.id,
      decision: input.decision,
      note: input.note ?? null,
    },
    dedupeKey: `kyc:reviewed:${existing.id}`,
  })
  return loadKycSubmissionDto(updated.id)
}

async function loadKycSubmissionDto(submissionId: string) {
  const [row] = await db
    .select({
      submission: kycSubmissions,
      storeName: stores.name,
      slug: stores.slug,
      reviewerEmail: users.email,
    })
    .from(kycSubmissions)
    .innerJoin(stores, eq(stores.id, kycSubmissions.storeId))
    .leftJoin(users, eq(users.id, kycSubmissions.reviewedByUserId))
    .where(eq(kycSubmissions.id, submissionId))
    .limit(1)
  if (!row) return null
  const [owner] = await db
    .select({
      displayName: users.displayName,
      email: users.email,
    })
    .from(storeMembers)
    .innerJoin(users, eq(users.id, storeMembers.userId))
    .where(
      and(
        eq(storeMembers.storeId, row.submission.storeId),
        eq(storeMembers.role, "owner")
      )
    )
    .limit(1)
  return {
    id: row.submission.id,
    storeId: row.submission.storeId,
    storeName: row.storeName,
    slug: row.slug,
    ownerName: owner?.displayName ?? row.storeName,
    ownerEmail: owner?.email ?? "",
    businessType: row.submission.businessType,
    registrationNo: row.submission.registrationNo,
    bakongAccountId: row.submission.bakongAccountId,
    bankName: row.submission.bankName,
    submittedAt: row.submission.submittedAt.toISOString(),
    status: row.submission.status,
    reviewedBy: row.reviewerEmail ?? null,
    reviewNote: row.submission.reviewNote ?? null,
    documents: row.submission.documentsJson,
  }
}

export async function overrideEntitlement(input: {
  storeId: string
  actorUserId: string
  requestId: string
  plan: "free" | "starter" | "growth" | "pro"
  maxProducts: number
  khqrTier: "tier1" | "tier2"
  walletEnabled: boolean
  overrides?: Record<string, unknown>
  billingCycle?: SubscriptionBillingCycle
  durationMode?: AdminPlanDurationMode
  durationDays?: number
  subscriptionStatus?: AdminPlanActivationStatus
  extendCurrentPeriod?: boolean
  note?: string
}) {
  const { store, entitlement } = await loadStore(input.storeId)
  const paymentConfig = nextPaymentConfig(
    store.paymentConfigJson,
    input.khqrTier
  )
  const now = new Date()
  const { entitlement: updatedEntitlement, subscription } =
    await activateStoreSubscriptionPlan({
      storeId: input.storeId,
      actorUserId: input.actorUserId,
      planCode: input.plan,
      billingCycle: input.billingCycle,
      durationMode: input.durationMode ?? "no_expiry",
      durationDays: input.durationDays,
      subscriptionStatus: input.subscriptionStatus,
      extendCurrentPeriod: input.extendCurrentPeriod,
      preserveExistingPaidPeriod: input.durationMode === undefined,
      maxProducts: input.maxProducts,
      khqrTier: input.khqrTier,
      walletEnabled: input.walletEnabled,
      overrides: input.overrides ?? entitlement.overridesJson ?? undefined,
      now,
    })
  const [updatedStore] = await db
    .update(stores)
    .set({ paymentConfigJson: paymentConfig, updatedAt: now })
    .where(eq(stores.id, input.storeId))
    .returning()
  if (!updatedStore) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  invalidateStoreCache(input.storeId, store.slug)
  await invalidateStoreAccess(input.storeId).catch(() => {})
  publishStoreBillingUpdatedEvent(input.storeId, {
    planCode: subscription.planCode,
    status: subscription.status,
  })
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "store.entitlement",
    targetType: "store_entitlement",
    targetId: updatedEntitlement.id,
    storeId: input.storeId,
    requestId: input.requestId,
    metadata: {
      plan: input.plan,
      maxProducts: input.maxProducts,
      khqrTier: input.khqrTier,
      walletEnabled: input.walletEnabled,
      billingCycle: subscription.billingCycle,
      subscriptionStatus: subscription.status,
      periodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
      note: input.note?.trim() || null,
    },
  })
  return toStoreDto(updatedStore, updatedEntitlement)
}

export async function activateAdminStorePlan(input: {
  storeId: string
  actorUserId: string
  requestId: string
  planCode: SubscriptionPlanCode
  billingCycle: SubscriptionBillingCycle
  durationMode: AdminPlanDurationMode
  durationDays?: number
  subscriptionStatus?: AdminPlanActivationStatus
  extendCurrentPeriod?: boolean
  maxProducts?: number
  khqrTier?: "tier1" | "tier2"
  walletEnabled?: boolean
  overrides?: Record<string, unknown>
  note?: string
}) {
  const { store, entitlement } = await loadStore(input.storeId)
  const now = new Date()
  const { entitlement: updatedEntitlement, subscription } =
    await activateStoreSubscriptionPlan({
      storeId: input.storeId,
      actorUserId: input.actorUserId,
      planCode: input.planCode,
      billingCycle: input.billingCycle,
      durationMode: input.durationMode,
      durationDays: input.durationDays,
      subscriptionStatus: input.subscriptionStatus,
      extendCurrentPeriod: input.extendCurrentPeriod,
      maxProducts: input.maxProducts,
      khqrTier: input.khqrTier,
      walletEnabled: input.walletEnabled,
      overrides: input.overrides ?? entitlement.overridesJson ?? undefined,
      now,
    })

  const paymentConfig = nextPaymentConfig(
    store.paymentConfigJson,
    updatedEntitlement.khqrTier
  )
  await db
    .update(stores)
    .set({ paymentConfigJson: paymentConfig, updatedAt: now })
    .where(eq(stores.id, input.storeId))

  invalidateStoreCache(input.storeId, store.slug)
  await invalidateStoreAccess(input.storeId).catch(() => {})
  publishStoreBillingUpdatedEvent(input.storeId, {
    planCode: subscription.planCode,
    status: subscription.status,
  })

  await writeAudit({
    actorUserId: input.actorUserId,
    action: "store.plan_activated",
    targetType: "store_subscription",
    targetId: input.storeId,
    storeId: input.storeId,
    requestId: input.requestId,
    metadata: {
      planCode: subscription.planCode,
      billingCycle: subscription.billingCycle,
      subscriptionStatus: subscription.status,
      durationMode: input.durationMode,
      durationDays: input.durationDays ?? null,
      extendCurrentPeriod: Boolean(input.extendCurrentPeriod),
      periodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
      maxProducts: updatedEntitlement.maxProducts,
      khqrTier: updatedEntitlement.khqrTier,
      walletEnabled: updatedEntitlement.walletEnabled,
      note: input.note?.trim() || null,
    },
  })

  const isTrial = subscription.status === "trialing"
  const periodSummary = subscription.currentPeriodEnd
    ? `${isTrial ? "Trial active" : "Active"} until ${subscription.currentPeriodEnd.toISOString().slice(0, 10)}.`
    : subscription.planCode === "free"
      ? "Store switched to the Free plan."
      : "Active with no expiration."
  await emitStoreNotifications({
    storeId: input.storeId,
    permission: "settings:billing",
    excludeUserId: input.actorUserId,
    type: "subscription.approved",
    severity: subscription.planCode === "free" ? "info" : "success",
    title: `${isTrial ? "Trial activated" : "Plan activated"} · ${subscription.planCode.toUpperCase()}`,
    body: input.note?.trim()
      ? `${periodSummary} Note: ${input.note.trim()}`
      : periodSummary,
    href: "/dashboard/billing",
    entityType: "store_subscription",
    entityId: input.storeId,
    metadata: {
      planCode: subscription.planCode,
      billingCycle: subscription.billingCycle,
      subscriptionStatus: subscription.status,
      periodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
      manual: true,
    },
    dedupeKey: `sub:manual:${input.storeId}:${randomUUID()}`,
  })

  return adminStore(input.storeId)
}

export async function listAdminStoreSubscriptionAlerts(
  storeId: string,
  limit = 30
): Promise<{ items: SubscriptionAlertDeliveryDto[] }> {
  const [existing] = await db
    .select({ id: stores.id })
    .from(stores)
    .where(eq(stores.id, storeId))
    .limit(1)
  if (!existing) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  const items = await listStoreSubscriptionAlertDeliveries(storeId, limit)
  return { items }
}

export async function triggerAdminStoreSubscriptionReminder(
  input: {
    storeId: string
    actorUserId: string
    requestId: string
    milestone: SubscriptionAlertMilestone
    channels?: SubscriptionAlertChannel[]
    note?: string
  },
  deps?: {
    emailTransport?: EmailTransport
    logger?: { error: (obj: Record<string, unknown>, msg: string) => void }
  }
): Promise<AdminTriggerSubscriptionReminderResponse> {
  return executeManualSubscriptionReminder(input, {
    appBaseUrl: env.MINI_APP_BASE_URL,
    emailTransport: deps?.emailTransport ?? defaultEmailTransport,
    logger: deps?.logger,
    resolveContext: resolveStoreSubscriptionAlertContext,
    claimDelivery: claimSubscriptionAlertDelivery,
    completeDelivery: completeSubscriptionAlertDelivery,
    createNotificationForUsers,
    publishUserNotifications,
    enqueueTelegram,
    markLastReminded: markSubscriptionLastReminded,
    writeAudit,
  })
}

export async function createImpersonation(input: {
  storeId: string
  actorUserId: string
  requestId: string
  reason?: string
}) {
  await loadStore(input.storeId)
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000)
  const [session] = await db
    .insert(adminImpersonationSessions)
    .values({
      adminUserId: input.actorUserId,
      storeId: input.storeId,
      mode: "read_only",
      expiresAt,
    })
    .returning()
  if (!session) {
    throw new AppError(
      ERROR_CODES.INTERNAL,
      500,
      "Impersonation session was not created"
    )
  }
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "store.impersonate",
    targetType: "admin_impersonation_session",
    targetId: session.id,
    storeId: input.storeId,
    requestId: input.requestId,
    metadata: {
      mode: "read_only",
      expiresAt: expiresAt.toISOString(),
      reason: input.reason?.trim() || null,
    },
  })
  return {
    id: session.id,
    storeId: session.storeId,
    mode: session.mode,
    expiresAt: session.expiresAt.toISOString(),
    header: "X-Impersonation-Session",
  }
}

export async function revokeImpersonation(input: {
  sessionId: string
  actorUserId: string
  actorPlatformRole: PlatformRole
  requestId: string
}): Promise<RevokeImpersonationResultDto> {
  const [session] = await db
    .select()
    .from(adminImpersonationSessions)
    .where(eq(adminImpersonationSessions.id, input.sessionId))
    .limit(1)
  if (!session) {
    throw new AppError(
      ERROR_CODES.NOT_FOUND,
      404,
      "Impersonation session not found"
    )
  }
  if (
    !canRevokeImpersonationSession({
      sessionAdminUserId: session.adminUserId,
      actorUserId: input.actorUserId,
      actorPlatformRole: input.actorPlatformRole,
    })
  ) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Cannot revoke another admin's impersonation session"
    )
  }
  if (session.revokedAt) {
    return {
      id: session.id,
      storeId: session.storeId,
      revokedAt: session.revokedAt.toISOString(),
    }
  }
  const now = new Date()
  const [updated] = await db
    .update(adminImpersonationSessions)
    .set({ revokedAt: now })
    .where(
      and(
        eq(adminImpersonationSessions.id, session.id),
        isNull(adminImpersonationSessions.revokedAt)
      )
    )
    .returning()
  if (!updated) {
    const [current] = await db
      .select()
      .from(adminImpersonationSessions)
      .where(eq(adminImpersonationSessions.id, session.id))
      .limit(1)
    if (!current?.revokedAt) {
      throw new AppError(
        ERROR_CODES.NOT_FOUND,
        404,
        "Impersonation session not found"
      )
    }
    return {
      id: current.id,
      storeId: current.storeId,
      revokedAt: current.revokedAt.toISOString(),
    }
  }
  const revokedAt = (updated.revokedAt ?? now).toISOString()
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "store.impersonate_revoked",
    targetType: "admin_impersonation_session",
    targetId: updated.id,
    storeId: updated.storeId,
    requestId: input.requestId,
    metadata: {
      adminUserId: updated.adminUserId,
      revokedByOtherAdmin: updated.adminUserId !== input.actorUserId,
      revokedAt,
    },
  })
  return {
    id: updated.id,
    storeId: updated.storeId,
    revokedAt,
  }
}

export async function listAuditLogs(query: AdminAuditLogQuery) {
  const cursor = query.cursor ? decodeCursor(query.cursor) : null
  const trimmedQ = query.q?.trim()
  const pattern = trimmedQ ? likeContains(trimmedQ) : null
  const fromDate = query.from ? new Date(query.from) : null
  const toDate = query.to ? new Date(query.to) : null
  const rows = await db
    .select()
    .from(platformAuditLogs)
    .where(
      and(
        query.storeId
          ? eq(platformAuditLogs.storeId, query.storeId)
          : undefined,
        query.actorUserId
          ? eq(platformAuditLogs.actorUserId, query.actorUserId)
          : undefined,
        query.action ? eq(platformAuditLogs.action, query.action) : undefined,
        query.targetType
          ? eq(platformAuditLogs.targetType, query.targetType)
          : undefined,
        fromDate ? gte(platformAuditLogs.createdAt, fromDate) : undefined,
        toDate ? lte(platformAuditLogs.createdAt, toDate) : undefined,
        pattern
          ? or(
              ilike(platformAuditLogs.action, pattern),
              ilike(platformAuditLogs.requestId, pattern),
              ilike(platformAuditLogs.targetId, pattern)
            )
          : undefined,
        cursor
          ? or(
              lt(platformAuditLogs.createdAt, cursor.createdAt),
              and(
                eq(platformAuditLogs.createdAt, cursor.createdAt),
                lt(platformAuditLogs.id, cursor.id)
              )
            )
          : undefined
      )
    )
    .orderBy(desc(platformAuditLogs.createdAt), desc(platformAuditLogs.id))
    .limit(query.limit + 1)
  const page = rows.slice(0, query.limit)
  const last = page.at(-1)
  return {
    data: page.map((row) => ({
      id: row.id,
      actorUserId: row.actorUserId,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      storeId: row.storeId,
      metadata: row.metadata,
      requestId: row.requestId,
      createdAt: row.createdAt.toISOString(),
    })),
    meta: {
      hasMore: rows.length > query.limit,
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor(last.createdAt, last.id)
          : null,
    },
  }
}

export async function listAdminDeadLetterOutbox(query: {
  storeId?: string
  limit: number
  minAttempts?: number
}) {
  return listDeadLetterOutboxEvents(query)
}

export async function requeueAdminDeadLetterOutbox(input: {
  actorUserId: string
  requestId: string
  ids?: string[]
  storeId?: string
  limit: number
}) {
  const requeued = await requeueDeadLetterOutboxEvents({
    ids: input.ids,
    storeId: input.storeId,
    limit: input.limit,
  })
  if (requeued.length > 0) {
    const distinctStores = new Set(requeued.map((event) => event.storeId))
    const storeId =
      input.storeId ?? (distinctStores.size === 1 ? requeued[0]!.storeId : null)
    await writeAudit({
      actorUserId: input.actorUserId,
      action: "outbox.dead_letter.requeue",
      targetType: "outbox_event",
      targetId:
        requeued.length === 1 ? requeued[0]!.id : (input.storeId ?? "batch"),
      storeId,
      requestId: input.requestId,
      metadata: {
        count: requeued.length,
        ids: requeued.map((event) => event.id),
        requestedIds: input.ids ?? null,
        requestedStoreId: input.storeId ?? null,
      },
    })
  }
  return { count: requeued.length, events: requeued }
}

function nextPaymentConfig(
  current: PaymentConfig,
  khqrTier: "tier1" | "tier2"
): PaymentConfig {
  if (khqrTier === "tier2") {
    return { ...current, tier: "tier2", mode: "dynamic_qr_api" }
  }
  return {
    ...current,
    tier: "tier1",
    mode: current.mode === "dynamic_qr_api" ? "emvco_khqr" : current.mode,
  }
}

async function writeAudit(input: {
  actorUserId: string
  action: string
  targetType: string
  targetId: string
  storeId?: string | null
  requestId: string
  metadata: Record<string, unknown>
}) {
  await db.insert(platformAuditLogs).values({
    actorUserId: input.actorUserId,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    storeId: input.storeId ?? null,
    requestId: input.requestId,
    metadata: input.metadata,
  })
}

export async function getCountryAccessPolicyAdmin() {
  const config = await getEffectiveCountryPolicyConfig()
  return {
    config,
    markets: Object.values(MARKET_CAPABILITIES),
  }
}

export async function updateCountryAccessPolicyAdmin(input: {
  actorUserId: string
  requestId: string
  mode?: CountryAccessMode
  allowedCountries?: string[]
}) {
  const config = await setCountryPolicyRuntimeOverride({
    mode: input.mode,
    allowedCountries: input.allowedCountries,
  })
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "country_access.policy_updated",
    targetType: "country_access_policy",
    targetId: "global",
    requestId: input.requestId,
    metadata: {
      mode: config.mode,
      allowedCountries: config.allowedCountries,
      source: config.source,
    },
  })
  return {
    config,
    markets: Object.values(MARKET_CAPABILITIES),
  }
}

export async function resetCountryAccessPolicyAdmin(input: {
  actorUserId: string
  requestId: string
}) {
  const config = await clearCountryPolicyRuntimeOverride()
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "country_access.policy_reset",
    targetType: "country_access_policy",
    targetId: "global",
    requestId: input.requestId,
    metadata: {
      mode: config.mode,
      allowedCountries: config.allowedCountries,
      source: config.source,
    },
  })
  return {
    config,
    markets: Object.values(MARKET_CAPABILITIES),
  }
}

export async function issueCountryAccessVerificationTokenAdmin(input: {
  actorUserId: string
  requestId: string
  countryCode?: string
  ttlSeconds: number
  note?: string
}) {
  const issued = issueGeoVerificationToken(
    {
      countryCode: input.countryCode ?? null,
      ttlSeconds: input.ttlSeconds,
    },
    getGeoForwardSecret()
  )
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "country_access.verification_token_issued",
    targetType: "country_access_policy",
    targetId: issued.countryCode ?? "override",
    requestId: input.requestId,
    metadata: {
      countryCode: issued.countryCode,
      expiresAt: issued.expiresAt,
      ttlSeconds: input.ttlSeconds,
      hasNote: Boolean(input.note),
    },
  })
  return issued
}

async function enrichAdminUsers(rows: User[]) {
  if (rows.length === 0) return []
  const userIds = rows.map((row) => row.id)
  const reviewerIds = [
    ...new Set(
      rows
        .map((row) => row.reviewedByUserId)
        .filter((id): id is string => Boolean(id))
    ),
  ]

  const [storeCountRows, reviewerRows, ownedStoreRows] = await Promise.all([
    db
      .select({
        userId: storeMembers.userId,
        count: sql<number>`count(*)::int`,
      })
      .from(storeMembers)
      .innerJoin(stores, eq(stores.id, storeMembers.storeId))
      .where(and(inArray(storeMembers.userId, userIds), isNull(stores.deletedAt)))
      .groupBy(storeMembers.userId),
    reviewerIds.length > 0
      ? db
          .select({ id: users.id, email: users.email })
          .from(users)
          .where(inArray(users.id, reviewerIds))
      : Promise.resolve([]),
    db
      .select({
        userId: storeMembers.userId,
        id: stores.id,
        name: stores.name,
        slug: stores.slug,
        status: stores.status,
        plan: storeEntitlements.plan,
        maxProducts: storeEntitlements.maxProducts,
        khqrTier: storeEntitlements.khqrTier,
        subscription: storeSubscriptions,
      })
      .from(storeMembers)
      .innerJoin(stores, eq(stores.id, storeMembers.storeId))
      .innerJoin(storeEntitlements, eq(storeEntitlements.storeId, stores.id))
      .leftJoin(storeSubscriptions, eq(storeSubscriptions.storeId, stores.id))
      .where(
        and(
          inArray(storeMembers.userId, userIds),
          eq(storeMembers.role, "owner"),
          isNull(stores.deletedAt)
        )
      )
      .orderBy(desc(stores.createdAt)),
  ])

  const storeCountMap = new Map(
    storeCountRows.map((row) => [row.userId, row.count])
  )
  const reviewerEmailMap = new Map(
    reviewerRows.map((row) => [row.id, row.email])
  )
  const ownedStoresMap = new Map<
    string,
    Array<{
      id: string
      name: string
      slug: string
      status: Store["status"]
      plan: StoreEntitlement["plan"]
      maxProducts: number
      khqrTier: StoreEntitlement["khqrTier"]
      subscription: ReturnType<typeof toStoreSubscriptionDto> | null
    }>
  >()
  for (const row of ownedStoreRows) {
    const list = ownedStoresMap.get(row.userId) ?? []
    list.push({
      id: row.id,
      name: row.name,
      slug: row.slug,
      status: row.status,
      plan: row.plan,
      maxProducts: row.maxProducts,
      khqrTier: row.khqrTier,
      subscription: row.subscription
        ? toStoreSubscriptionDto(row.subscription)
        : null,
    })
    ownedStoresMap.set(row.userId, list)
  }

  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    platformRole: row.platformRole,
    approvalStatus: row.approvalStatus,
    signupCountryCode: row.signupCountryCode,
    reviewedByUserId: row.reviewedByUserId,
    reviewedByEmail: row.reviewedByUserId
      ? (reviewerEmailMap.get(row.reviewedByUserId) ?? null)
      : null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewNote: row.reviewNote,
    mfaEnabled: row.mfaEnabled,
    storeCount: storeCountMap.get(row.id) ?? 0,
    assignedPlan: toUserAssignedPlanDto(row),
    ownedStores: ownedStoresMap.get(row.id) ?? [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }))
}

export async function listAdminUsers(query: {
  cursor?: string
  limit: number
  q?: string
  status?: UserApprovalStatus
}) {
  const cursor = query.cursor ? decodeCursor(query.cursor) : null
  const pattern = query.q ? likeContains(query.q) : null
  const rows = await db
    .select()
    .from(users)
    .where(
      and(
        query.status ? eq(users.approvalStatus, query.status) : undefined,
        pattern
          ? or(ilike(users.email, pattern), ilike(users.displayName, pattern))
          : undefined,
        cursor
          ? or(
              lt(users.createdAt, cursor.createdAt),
              and(
                eq(users.createdAt, cursor.createdAt),
                lt(users.id, cursor.id)
              )
            )
          : undefined
      )
    )
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(query.limit + 1)

  const page = rows.slice(0, query.limit)
  const last = page.at(-1)
  return {
    data: await enrichAdminUsers(page),
    meta: {
      hasMore: rows.length > query.limit,
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor(last.createdAt, last.id)
          : null,
    },
  }
}

export async function reviewUserApproval(
  input: {
    userId: string
    actorUserId: string
    decision: UserApprovalStatus
    note?: string
    assignedPlan?: AdminPlanAssignmentInput | null
    requestId: string
  },
  deps?: {
    emailTransport?: EmailTransport
    logger?: { error: (obj: Record<string, unknown>, msg: string) => void }
  }
) {
  const [target] = await db
    .select()
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1)
  if (!target) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "User not found")
  }

  const targetCheck = validateUserApprovalReviewTarget(
    target,
    input.actorUserId,
    input.decision
  )
  if (!targetCheck.ok) {
    throw new AppError(
      targetCheck.code,
      targetCheck.statusCode,
      targetCheck.message
    )
  }

  const normalizedNote = input.note?.trim() || null
  const now = new Date()
  const assignedCols =
    input.decision === "approved" && input.assignedPlan !== undefined
      ? {
          ...resolveUserAssignedPlanColumns(input.assignedPlan),
          assignedPlanAppliedAt: null,
        }
      : {}
  const [updated] = await db
    .update(users)
    .set({
      approvalStatus: input.decision,
      reviewedByUserId: input.actorUserId,
      reviewedAt: now,
      reviewNote: normalizedNote,
      ...assignedCols,
      updatedAt: now,
    })
    .where(eq(users.id, target.id))
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "User not found")
  }

  invalidateUserAuthCache(target.id)
  await writeAudit({
    actorUserId: input.actorUserId,
    action: `user.approval_${input.decision}`,
    targetType: "user",
    targetId: target.id,
    requestId: input.requestId,
    metadata: {
      previousStatus: target.approvalStatus,
      nextStatus: input.decision,
      note: normalizedNote,
      ...(input.decision === "approved" && input.assignedPlan
        ? { assignedPlan: input.assignedPlan }
        : {}),
    },
  })

  if (input.decision === "approved" && input.assignedPlan) {
    const owned = await db
      .select({ storeId: stores.id })
      .from(storeMembers)
      .innerJoin(stores, eq(stores.id, storeMembers.storeId))
      .where(
        and(
          eq(storeMembers.userId, target.id),
          eq(storeMembers.role, "owner"),
          isNull(stores.deletedAt)
        )
      )
    if (owned.length > 0) {
      for (const item of owned) {
        await activateAdminStorePlan({
          storeId: item.storeId,
          actorUserId: input.actorUserId,
          requestId: input.requestId,
          planCode: input.assignedPlan.planCode,
          billingCycle: input.assignedPlan.billingCycle ?? "monthly",
          durationMode: input.assignedPlan.durationMode ?? "cycle",
          durationDays: input.assignedPlan.durationDays,
          subscriptionStatus: input.assignedPlan.subscriptionStatus ?? "active",
          note: normalizedNote ?? undefined,
        })
      }
      await db
        .update(users)
        .set({ assignedPlanAppliedAt: now, updatedAt: now })
        .where(eq(users.id, target.id))
      const [refreshed] = await db
        .select()
        .from(users)
        .where(eq(users.id, target.id))
        .limit(1)
      if (refreshed) {
        Object.assign(updated, refreshed)
      }
    }
  }

  const emailTransport = deps?.emailTransport ?? defaultEmailTransport
  if (
    (input.decision === "approved" || input.decision === "rejected") &&
    updated.email &&
    emailTransport.isEmailConfigured()
  ) {
    const emailPayload = buildUserApprovalEmail({
      displayName: updated.displayName,
      decision: input.decision,
      note: normalizedNote,
    })
    try {
      await emailTransport.sendEmail({
        to: updated.email,
        subject: emailPayload.subject,
        html: emailPayload.html,
        text: emailPayload.text,
      })
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Unknown error"
      deps?.logger?.error(
        { userId: updated.id, decision: input.decision, error: detail },
        "Failed to send merchant approval status email"
      )
    }
  }

  const [dto] = await enrichAdminUsers([updated])
  return dto!
}

export async function activateUserPlanAdmin(input: {
  userId: string
  actorUserId: string
  requestId: string
  storeId?: string
  planCode: SubscriptionPlanCode
  billingCycle: SubscriptionBillingCycle
  durationMode: AdminPlanDurationMode
  durationDays?: number
  subscriptionStatus?: AdminPlanActivationStatus
  extendCurrentPeriod?: boolean
  note?: string
}) {
  const [target] = await db
    .select()
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1)
  if (!target) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "User not found")
  }

  const owned = await db
    .select({ storeId: stores.id })
    .from(storeMembers)
    .innerJoin(stores, eq(stores.id, storeMembers.storeId))
    .where(
      and(
        eq(storeMembers.userId, target.id),
        eq(storeMembers.role, "owner"),
        isNull(stores.deletedAt)
      )
    )
    .orderBy(desc(stores.createdAt))

  const ownedIds = new Set(owned.map((row) => row.storeId))
  if (input.storeId) {
    if (!ownedIds.has(input.storeId)) {
      throw new AppError(
        ERROR_CODES.NOT_FOUND,
        404,
        "Owned store not found for this merchant"
      )
    }
    await activateAdminStorePlan({
      storeId: input.storeId,
      actorUserId: input.actorUserId,
      requestId: input.requestId,
      planCode: input.planCode,
      billingCycle: input.billingCycle,
      durationMode: input.durationMode,
      durationDays: input.durationDays,
      subscriptionStatus: input.subscriptionStatus,
      extendCurrentPeriod: input.extendCurrentPeriod,
      note: input.note,
    })
    const [dto] = await enrichAdminUsers([target])
    return dto!
  }

  if (owned.length === 1) {
    await activateAdminStorePlan({
      storeId: owned[0]!.storeId,
      actorUserId: input.actorUserId,
      requestId: input.requestId,
      planCode: input.planCode,
      billingCycle: input.billingCycle,
      durationMode: input.durationMode,
      durationDays: input.durationDays,
      subscriptionStatus: input.subscriptionStatus,
      extendCurrentPeriod: input.extendCurrentPeriod,
      note: input.note,
    })
    const [dto] = await enrichAdminUsers([target])
    return dto!
  }

  if (owned.length > 1) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Merchant owns multiple stores; specify which store to activate"
    )
  }

  const now = new Date()
  const assignedCols = resolveUserAssignedPlanColumns({
    planCode: input.planCode,
    billingCycle: input.billingCycle,
    durationMode: input.durationMode,
    durationDays: input.durationDays,
    subscriptionStatus: input.subscriptionStatus,
  })
  const [updated] = await db
    .update(users)
    .set({
      ...assignedCols,
      assignedPlanAppliedAt: null,
      updatedAt: now,
    })
    .where(eq(users.id, target.id))
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "User not found")
  }
  invalidateUserAuthCache(target.id)
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "user.plan_assigned",
    targetType: "user",
    targetId: target.id,
    requestId: input.requestId,
    metadata: {
      planCode: input.planCode,
      billingCycle: assignedCols.assignedPlanCycle,
      subscriptionStatus: assignedCols.assignedPlanStatus,
      durationMode: input.durationMode,
      durationDays: assignedCols.assignedPlanDurationDays,
      note: input.note?.trim() || null,
    },
  })
  const [dto] = await enrichAdminUsers([updated])
  return dto!
}

const SUPER_ADMIN_EMAIL_COOLDOWN_SECONDS = 30

export async function emailSuperAdminMerchantReview(
  input: {
    userId: string
    actorUserId: string
    requestId: string
    cooldownSeconds?: number
    requireNonApproved?: boolean
    requestedByLabel?: string
  },
  deps?: {
    emailTransport?: EmailTransport
    logger?: { error: (obj: Record<string, unknown>, msg: string) => void }
  }
) {
  const emailTransport = deps?.emailTransport ?? defaultEmailTransport
  if (!emailTransport.isEmailConfigured()) {
    throw new AppError(
      ERROR_CODES.INTERNAL,
      503,
      "Email delivery is not configured on the server"
    )
  }

  const [[target], [actor], ownedStores, userOAuthRows] = await Promise.all([
    db.select().from(users).where(eq(users.id, input.userId)).limit(1),
    db
      .select({ email: users.email, displayName: users.displayName })
      .from(users)
      .where(eq(users.id, input.actorUserId))
      .limit(1),
    db
      .select({
        name: stores.name,
        supportHandle: stores.supportHandle,
      })
      .from(storeMembers)
      .innerJoin(stores, eq(stores.id, storeMembers.storeId))
      .where(
        and(
          eq(storeMembers.userId, input.userId),
          eq(storeMembers.role, "owner"),
          isNull(stores.deletedAt)
        )
      ),
    db
      .select({
        provider: oauthAccounts.provider,
        email: oauthAccounts.email,
        username: oauthAccounts.username,
      })
      .from(oauthAccounts)
      .where(eq(oauthAccounts.userId, input.userId)),
  ])

  if (!target) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Merchant account not found")
  }

  if (input.requireNonApproved && target.approvalStatus === "approved") {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Your merchant account is already approved."
    )
  }

  const cooldownSeconds =
    input.cooldownSeconds ?? SUPER_ADMIN_EMAIL_COOLDOWN_SECONDS
  const lockKey = `admin:email_super_admin:${target.id}`
  const acquired = await redis
    .set(lockKey, "1", "EX", cooldownSeconds, "NX")
    .catch(() => "OK")
  if (acquired !== "OK") {
    throw new AppError(
      ERROR_CODES.RATE_LIMITED,
      429,
      "A review email was just sent for this merchant. Please wait a moment before sending again."
    )
  }

  const baseUrl = env.MINI_APP_BASE_URL.replace(/\/$/, "")
  const lookupToken = target.email?.trim() || target.displayName.trim()
  const reviewUrl = lookupToken
    ? `${baseUrl}/admin/approvals?q=${encodeURIComponent(lookupToken)}`
    : `${baseUrl}/admin/approvals`

  const requestedBy =
    input.requestedByLabel ??
    (actor?.email
      ? `${actor.displayName} (${actor.email})`
      : (actor?.displayName ?? input.actorUserId))

  const emailPayload = buildSuperAdminMerchantReviewEmail({
    merchantId: target.id,
    displayName: target.displayName,
    businessNames: ownedStores.map((s) => s.name).filter(Boolean),
    email: target.email,
    signupCountryCode: target.signupCountryCode,
    oauthContacts: userOAuthRows,
    supportHandles: ownedStores
      .map((s) => s.supportHandle)
      .filter((h): h is string => Boolean(h?.trim())),
    submittedAt: target.createdAt.toISOString(),
    approvalStatus: target.approvalStatus,
    reviewNote: target.reviewNote,
    reviewUrl,
    requestedBy,
  })

  try {
    await emailTransport.sendEmail({
      to: SUPER_ADMIN_NOTIFY_EMAIL,
      subject: emailPayload.subject,
      html: emailPayload.html,
      text: emailPayload.text,
    })
  } catch (error) {
    await redis.del(lockKey).catch(() => {})
    const detail = error instanceof Error ? error.message : "Unknown error"
    deps?.logger?.error(
      { userId: target.id, recipient: SUPER_ADMIN_NOTIFY_EMAIL, error: detail },
      "Failed to send super admin merchant review email"
    )
    throw new AppError(
      ERROR_CODES.INTERNAL,
      502,
      "Failed to send review email to Super Admin"
    )
  }

  const sentAt = new Date().toISOString()
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "user.approval_email_super_admin",
    targetType: "user",
    targetId: target.id,
    requestId: input.requestId,
    metadata: {
      recipient: SUPER_ADMIN_NOTIFY_EMAIL,
      approvalStatus: target.approvalStatus,
    },
  })

  return {
    sent: true,
    recipient: SUPER_ADMIN_NOTIFY_EMAIL,
    merchantId: target.id,
    sentAt,
  }
}

export async function revokeUserSessionsAdmin(input: {
  userId: string
  actorUserId: string
  actorPlatformRole: PlatformRole
  requestId: string
}): Promise<RevokeUserSessionsResultDto> {
  const [target] = await db
    .select({
      id: users.id,
      platformRole: users.platformRole,
      sessionVersion: users.sessionVersion,
    })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1)
  if (!target) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "User not found")
  }
  if (
    !canRevokeUserSessions({
      targetPlatformRole: target.platformRole,
      actorPlatformRole: input.actorPlatformRole,
    })
  ) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Only a super admin can revoke sessions for a super admin"
    )
  }
  const now = new Date()
  const [updated] = await db
    .update(users)
    .set({
      sessionVersion: sql`${users.sessionVersion} + 1`,
      updatedAt: now,
    })
    .where(eq(users.id, target.id))
    .returning({
      id: users.id,
      sessionVersion: users.sessionVersion,
    })
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "User not found")
  }
  invalidateUserAuthCache(target.id)
  publishSessionRevoked(updated.id, updated.sessionVersion)
  const revokedAt = now.toISOString()
  await writeAudit({
    actorUserId: input.actorUserId,
    action: "user.sessions_revoked",
    targetType: "user",
    targetId: target.id,
    requestId: input.requestId,
    metadata: {
      previousSessionVersion: target.sessionVersion,
      sessionVersion: updated.sessionVersion,
      targetPlatformRole: target.platformRole,
      revokedAt,
    },
  })
  return {
    userId: updated.id,
    sessionVersion: updated.sessionVersion,
    revokedAt,
  }
}
