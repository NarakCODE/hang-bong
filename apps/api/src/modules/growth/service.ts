import { randomBytes } from "node:crypto"
import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import { and, desc, eq, gte, isNotNull, isNull, sql } from "drizzle-orm"

import {
  BOT_FLOW_TEMPLATES,
  ERROR_CODES,
  defaultGrowthConfig,
  defaultPrintConfig,
  formatMinor,
  storeGrowthConfigSchema,
  storePrintConfigSchema,
  type ApplyBotFlowTemplateBody,
  type CreateStoreWebhookBody,
  type CustomerAcquisitionDto,
  type KeywordRule,
  type PublicOrderTrackingDto,
  type StoreGrowthConfig,
  type StoreWebhookCreatedDto,
  type StoreWebhookDeliveryDto,
  type StoreWebhookDto,
  type StoreWebhookEvent,
  type UpdateStoreGrowthConfigBody,
  type UpdateStoreWebhookBody,
} from "@hangbong/contracts"
import {
  channelConnections,
  channelContacts,
  createStoreWebhookDeliveriesForEvent,
  customers,
  deriveUnifiedOrderStatus,
  encryptSecretWithVersion,
  findPublicOrderTrackingByToken,
  getDb,
  orders,
  storeMembers,
  storeWebhookDeliveries,
  storeWebhooks,
  stores,
} from "@hangbong/db"

import { env } from "../../env.js"
import { AppError } from "../../lib/errors.js"
import { resolveMediaUrl } from "../../lib/media.js"
import { enqueueTelegramBulk, enqueueWebhookDeliveryBulk } from "../../queues.js"
import { emitStoreNotifications } from "../notifications/service.js"

const db = getDb()

export function normalizeStoreGrowthConfig(raw: unknown): StoreGrowthConfig {
  const parsed = storeGrowthConfigSchema.safeParse(raw ?? {})
  return parsed.success ? parsed.data : defaultGrowthConfig()
}

export async function getStoreGrowthSettings(
  storeId: string
): Promise<StoreGrowthConfig> {
  const [store] = await db
    .select({ growthConfigJson: stores.growthConfigJson })
    .from(stores)
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .limit(1)
  if (!store) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  return normalizeStoreGrowthConfig(store.growthConfigJson)
}

export async function updateStoreGrowthSettings(
  storeId: string,
  patch: UpdateStoreGrowthConfigBody
): Promise<StoreGrowthConfig> {
  const [store] = await db
    .select({
      growthConfigJson: stores.growthConfigJson,
      printConfigJson: stores.printConfigJson,
    })
    .from(stores)
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .limit(1)
  if (!store) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  const current = normalizeStoreGrowthConfig(store.growthConfigJson)
  const merged = storeGrowthConfigSchema.parse({
    autoPrint80mmOnPaid:
      patch.autoPrint80mmOnPaid ?? current.autoPrint80mmOnPaid,
    unpaidReminder: {
      ...current.unpaidReminder,
      ...(patch.unpaidReminder ?? {}),
    },
    liveCommentCapture: {
      ...current.liveCommentCapture,
      ...(patch.liveCommentCapture ?? {}),
    },
    securityAlerts: {
      ...current.securityAlerts,
      ...(patch.securityAlerts ?? {}),
    },
    keywordRules: patch.keywordRules ?? current.keywordRules,
  })

  const updateSet: {
    growthConfigJson: StoreGrowthConfig
    printConfigJson?: ReturnType<typeof defaultPrintConfig>
    updatedAt: Date
  } = {
    growthConfigJson: merged,
    updatedAt: new Date(),
  }
  if (patch.autoPrint80mmOnPaid !== undefined) {
    const parsedPrint = storePrintConfigSchema.safeParse(
      store.printConfigJson ?? {}
    )
    const currentPrint = parsedPrint.success
      ? parsedPrint.data
      : defaultPrintConfig()
    updateSet.printConfigJson = storePrintConfigSchema.parse({
      ...currentPrint,
      autoPrint80mmOnPaid: merged.autoPrint80mmOnPaid,
    })
  }

  await db.update(stores).set(updateSet).where(eq(stores.id, storeId))

  return merged
}

export async function applyBotFlowTemplate(
  storeId: string,
  body: ApplyBotFlowTemplateBody
): Promise<StoreGrowthConfig> {
  const template = BOT_FLOW_TEMPLATES.find((t) => t.id === body.templateId)
  if (!template) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Starter template not found")
  }
  const [store] = await db
    .select({
      growthConfigJson: stores.growthConfigJson,
      botUiConfigJson: stores.botUiConfigJson,
    })
    .from(stores)
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .limit(1)
  if (!store) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }

  const current = normalizeStoreGrowthConfig(store.growthConfigJson)
  let nextRules: KeywordRule[]
  if (body.overwriteRules) {
    nextRules = [...template.keywordRules]
  } else {
    const existingIds = new Set(current.keywordRules.map((r) => r.id))
    const merged = [...current.keywordRules]
    for (const rule of template.keywordRules) {
      if (!existingIds.has(rule.id)) {
        merged.push(rule)
      }
    }
    nextRules = merged.slice(0, 50)
  }

  const nextGrowth = storeGrowthConfigSchema.parse({
    ...current,
    keywordRules: nextRules,
  })
  const nextBotUi = body.updateWelcomeMessage
    ? { ...store.botUiConfigJson, welcomeMessage: template.welcomeMessage }
    : store.botUiConfigJson

  await db
    .update(stores)
    .set({
      growthConfigJson: nextGrowth,
      botUiConfigJson: nextBotUi,
      updatedAt: new Date(),
    })
    .where(eq(stores.id, storeId))

  return nextGrowth
}

export { matchKeywordAutoReply } from "./pure.js"

export async function getCustomerAcquisitionStats(
  storeId: string
): Promise<CustomerAcquisitionDto> {
  const now = new Date()
  const d7 = new Date(now.getTime() - 7 * 86_400_000)
  const d30 = new Date(now.getTime() - 30 * 86_400_000)
  const d14 = new Date(now.getTime() - 13 * 86_400_000)
  d14.setUTCHours(0, 0, 0, 0)

  const [
    [totals],
    [repeatRow],
    channelRows,
    sourceRows,
    dailyRows,
  ] = await Promise.all([
    db
      .select({
        totalCustomers: sql<number>`count(*)::int`,
        newLast7Days: sql<number>`count(*) filter (where ${customers.createdAt} >= ${d7})::int`,
        newLast30Days: sql<number>`count(*) filter (where ${customers.createdAt} >= ${d30})::int`,
      })
      .from(customers)
      .where(eq(customers.storeId, storeId)),
    db
      .select({
        repeatBuyers: sql<number>`count(*)::int`,
      })
      .from(
        db
          .select({ customerId: orders.customerId })
          .from(orders)
          .where(
            and(
              eq(orders.storeId, storeId),
              sql`${orders.paymentStatus} IN ('paid', 'partially_refunded')`
            )
          )
          .groupBy(orders.customerId)
          .having(sql`count(*) >= 2`)
          .as("repeat_customers")
      ),
    db
      .select({
        channel: channelConnections.provider,
        count: sql<number>`count(distinct ${channelContacts.customerId})::int`,
      })
      .from(channelContacts)
      .innerJoin(
        channelConnections,
        and(
          eq(channelConnections.id, channelContacts.connectionId),
          isNull(channelConnections.deletedAt)
        )
      )
      .where(eq(channelContacts.storeId, storeId))
      .groupBy(channelConnections.provider),
    db
      .select({
        source: orders.origin,
        count: sql<number>`count(distinct ${orders.customerId})::int`,
      })
      .from(orders)
      .where(eq(orders.storeId, storeId))
      .groupBy(orders.origin),
    db
      .select({
        day: sql<string>`to_char(${customers.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
        count: sql<number>`count(*)::int`,
      })
      .from(customers)
      .where(and(eq(customers.storeId, storeId), gte(customers.createdAt, d14)))
      .groupBy(sql`to_char(${customers.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`),
  ])

  const dailyMap = new Map(dailyRows.map((row) => [row.day, row.count]))
  const dailyGrowth: Array<{ date: string; count: number }> = []
  for (let i = 0; i < 14; i += 1) {
    const dayDate = new Date(d14.getTime() + i * 86_400_000)
    const key = dayDate.toISOString().slice(0, 10)
    dailyGrowth.push({ date: key, count: dailyMap.get(key) ?? 0 })
  }

  return {
    totalCustomers: totals?.totalCustomers ?? 0,
    newLast7Days: totals?.newLast7Days ?? 0,
    newLast30Days: totals?.newLast30Days ?? 0,
    repeatBuyers: repeatRow?.repeatBuyers ?? 0,
    byChannel: channelRows.map((r) => ({ channel: r.channel, count: r.count })),
    bySource: sourceRows.map((r) => ({ source: r.source, count: r.count })),
    dailyGrowth,
  }
}

export async function getPublicOrderTracking(
  trackingToken: string
): Promise<PublicOrderTrackingDto> {
  const clean = trackingToken.trim()
  if (clean.length < 16 || clean.length > 128) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order tracking link not found")
  }
  const found = await findPublicOrderTrackingByToken(clean)
  if (!found) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order tracking link not found")
  }
  const logoUrl = await resolveMediaUrl(found.store.logoUrl).catch(() => null)
  const { order } = found

  return {
    trackingToken: order.trackingToken,
    orderNumber: order.orderNumber,
    status: deriveUnifiedOrderStatus(order.paymentStatus, order.fulfillmentStatus),
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    fulfillmentMode: order.fulfillmentMode,
    currency: order.currency,
    subtotalMinor: order.subtotalMinor,
    deliveryFeeMinor: order.deliveryFeeMinor,
    discountMinor: order.discountMinor,
    totalMinor: order.totalMinor,
    totalLabel: formatMinor(order.totalMinor, order.currency),
    trackingNumber: order.trackingNumber ?? null,
    trackingUrl: order.trackingUrl ?? null,
    deliveryProviderName: order.deliveryProviderName ?? null,
    createdAt: order.createdAt.toISOString(),
    paidAt: order.paidAt ? order.paidAt.toISOString() : null,
    updatedAt: order.updatedAt.toISOString(),
    store: {
      name: found.store.name,
      slug: found.store.slug,
      logoUrl,
      supportHandle: found.store.supportHandle ?? null,
    },
    items: found.items.map((item) => ({
      name: item.name,
      variantTitle: item.variantTitle,
      quantity: item.quantity,
      unitPriceMinor: item.unitPriceMinor,
      lineTotalMinor: item.lineTotalMinor,
    })),
    timeline: found.events.map((ev) => ({
      status: deriveUnifiedOrderStatus(ev.toPaymentStatus, ev.toFulfillmentStatus),
      at: ev.createdAt.toISOString(),
    })),
  }
}

function toStoreWebhookDto(row: typeof storeWebhooks.$inferSelect): StoreWebhookDto {
  return {
    id: row.id,
    storeId: row.storeId,
    name: row.name,
    url: row.url,
    events: (Array.isArray(row.eventsJson)
      ? row.eventsJson
      : []) as StoreWebhookEvent[],
    enabled: row.enabled,
    secretHint: row.secretHint,
    lastDeliveredAt: row.lastDeliveredAt
      ? row.lastDeliveredAt.toISOString()
      : null,
    lastStatusCode: row.lastStatusCode ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function listStoreWebhooks(
  storeId: string
): Promise<StoreWebhookDto[]> {
  const rows = await db
    .select()
    .from(storeWebhooks)
    .where(eq(storeWebhooks.storeId, storeId))
    .orderBy(desc(storeWebhooks.createdAt))
  return rows.map(toStoreWebhookDto)
}

function isBlockedPrivateIp(ip: string): boolean {
  const clean = (ip.trim().toLowerCase().split("%")[0] ?? "").replace(
    /^\[|\]$/g,
    ""
  )
  const kind = isIP(clean)
  if (kind === 4) {
    const octets = clean.split(".").map(Number)
    const [a, b, c] = octets
    if (a === undefined || b === undefined || c === undefined) return true
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true
    if (a === 100 && b >= 64 && b <= 127) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 192 && b === 0 && c === 0) return true
    if (a === 198 && (b === 18 || b === 19)) return true
    return false
  }
  if (kind !== 6) return true
  if (clean === "::" || clean === "::1") return true
  if (clean.startsWith("::ffff:")) {
    const rest = clean.slice("::ffff:".length)
    if (isIP(rest) === 4) return isBlockedPrivateIp(rest)
    const hexParts = rest.split(":")
    if (hexParts.length === 2) {
      const hi = Number.parseInt(hexParts[0]!, 16)
      const lo = Number.parseInt(hexParts[1]!, 16)
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        return isBlockedPrivateIp(
          `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
        )
      }
    }
    return true
  }
  if (clean.startsWith("fc") || clean.startsWith("fd")) return true
  if (/^fe[89ab][0-9a-f](:|$)/i.test(clean)) return true
  if (clean.startsWith("ff")) return true
  return false
}

async function assertSafeStoreWebhookUrl(urlStr: string): Promise<void> {
  let parsed: URL
  try {
    parsed = new URL(urlStr)
  } catch {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, "Malformed webhook URL")
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Webhook URL must use http:// or https://"
    )
  }
  if (parsed.username || parsed.password) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Webhook URL must not include credentials"
    )
  }
  const host = parsed.hostname
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^\[|\]$/g, "")
  if (
    !host ||
    host === "169.254.169.254" ||
    host.startsWith("169.254.") ||
    host.startsWith("::ffff:169.254.") ||
    host.startsWith("::ffff:a9fe:") ||
    host === "metadata.google.internal" ||
    host === "metadata.goog"
  ) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Cloud metadata webhook targets are not allowed"
    )
  }
  if (env.APP_ENV === "production") {
    if (parsed.protocol !== "https:") {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "HTTPS is required for production webhooks"
      )
    }
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Private network webhook hosts are not allowed"
      )
    }
    if (isIP(host) !== 0) {
      if (isBlockedPrivateIp(host)) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          400,
          "Private network webhook hosts are not allowed"
        )
      }
      return
    }
    let resolved: Array<{ address: string }>
    try {
      resolved = await lookup(host, { all: true })
    } catch {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Webhook host could not be resolved"
      )
    }
    if (
      resolved.length === 0 ||
      resolved.some((r) => isBlockedPrivateIp(r.address))
    ) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Private network webhook hosts are not allowed"
      )
    }
  }
}

export async function createStoreWebhook(
  storeId: string,
  body: CreateStoreWebhookBody
): Promise<StoreWebhookCreatedDto> {
  await assertSafeStoreWebhookUrl(body.url)
  const signingSecret = `whsec_${randomBytes(24).toString("hex")}`
  const secretHint = `${signingSecret.slice(0, 10)}...${signingSecret.slice(-4)}`
  const { ciphertext } = encryptSecretWithVersion(signingSecret)
  const [created] = await db
    .insert(storeWebhooks)
    .values({
      storeId,
      name: body.name,
      url: body.url,
      eventsJson: body.events,
      signingSecretEncrypted: ciphertext,
      secretHint,
      enabled: body.enabled ?? true,
    })
    .returning()
  if (!created) {
    throw new AppError(ERROR_CODES.INTERNAL, 500, "Failed to create webhook")
  }
  return {
    ...toStoreWebhookDto(created),
    signingSecret,
  }
}

export async function updateStoreWebhook(
  storeId: string,
  webhookId: string,
  body: UpdateStoreWebhookBody
): Promise<StoreWebhookDto> {
  if (body.url !== undefined) {
    await assertSafeStoreWebhookUrl(body.url)
  }
  const [updated] = await db
    .update(storeWebhooks)
    .set({
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.url !== undefined ? { url: body.url } : {}),
      ...(body.events !== undefined ? { eventsJson: body.events } : {}),
      ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(eq(storeWebhooks.id, webhookId), eq(storeWebhooks.storeId, storeId))
    )
    .returning()
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Webhook not found")
  }
  return toStoreWebhookDto(updated)
}

export async function deleteStoreWebhook(
  storeId: string,
  webhookId: string
): Promise<{ deleted: true }> {
  const [deleted] = await db
    .delete(storeWebhooks)
    .where(
      and(eq(storeWebhooks.id, webhookId), eq(storeWebhooks.storeId, storeId))
    )
    .returning({ id: storeWebhooks.id })
  if (!deleted) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Webhook not found")
  }
  return { deleted: true }
}

export async function listStoreWebhookDeliveries(
  storeId: string,
  webhookId: string
): Promise<StoreWebhookDeliveryDto[]> {
  const rows = await db
    .select()
    .from(storeWebhookDeliveries)
    .where(
      and(
        eq(storeWebhookDeliveries.storeId, storeId),
        eq(storeWebhookDeliveries.webhookId, webhookId)
      )
    )
    .orderBy(desc(storeWebhookDeliveries.createdAt))
    .limit(25)

  return rows.map((row) => ({
    id: row.id,
    webhookId: row.webhookId,
    eventType: row.eventType as StoreWebhookEvent,
    status: row.status as "pending" | "delivered" | "failed",
    attempts: row.attempts,
    responseStatus: row.responseStatus ?? null,
    errorMessage: row.errorMessage ?? null,
    deliveredAt: row.deliveredAt ? row.deliveredAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  }))
}

export async function sendTestStoreWebhook(
  storeId: string,
  webhookId: string
): Promise<{ queued: true; deliveryId: string }> {
  const [hook] = await db
    .select({ id: storeWebhooks.id })
    .from(storeWebhooks)
    .where(
      and(eq(storeWebhooks.id, webhookId), eq(storeWebhooks.storeId, storeId))
    )
    .limit(1)
  if (!hook) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Webhook not found")
  }
  const [delivery] = await db
    .insert(storeWebhookDeliveries)
    .values({
      storeId,
      webhookId: hook.id,
      eventType: "order.created",
      payloadJson: {
        test: true,
        orderNumber: "HB-TEST01",
        totalMinor: 1250,
        currency: "USD",
      },
      status: "pending",
    })
    .returning({
      deliveryId: storeWebhookDeliveries.id,
      storeId: storeWebhookDeliveries.storeId,
      webhookId: storeWebhookDeliveries.webhookId,
    })
  if (!delivery) {
    throw new AppError(ERROR_CODES.INTERNAL, 500, "Failed to enqueue test ping")
  }
  await enqueueWebhookDeliveryBulk([delivery])
  return { queued: true, deliveryId: delivery.deliveryId }
}

export async function dispatchStoreWebhookEvent(
  storeId: string,
  eventType: StoreWebhookEvent,
  payload: Record<string, unknown>
): Promise<void> {
  try {
    const jobs = await createStoreWebhookDeliveriesForEvent(
      storeId,
      eventType,
      payload
    )
    if (jobs.length > 0) {
      await enqueueWebhookDeliveryBulk(jobs)
    }
  } catch {
    // Outbound webhook dispatch must never block merchant commerce state transitions.
  }
}

export async function notifyStaffLoginSecurityAlerts(input: {
  userId: string
  displayName: string
  email: string | null
  method: string
}): Promise<void> {
  try {
    const memberships = await db
      .select({
        storeId: storeMembers.storeId,
        storeName: stores.name,
        telegramChatId: storeMembers.telegramChatId,
        growthConfigJson: stores.growthConfigJson,
      })
      .from(storeMembers)
      .innerJoin(
        stores,
        and(
          eq(stores.id, storeMembers.storeId),
          eq(stores.status, "active"),
          isNull(stores.deletedAt)
        )
      )
      .where(eq(storeMembers.userId, input.userId))

    const timestamp = new Date().toISOString().replace("T", " ").slice(0, 19)
    for (const member of memberships) {
      const cfg = normalizeStoreGrowthConfig(member.growthConfigJson)
      if (!cfg.securityAlerts.notifyOnLogin) continue

      let targetChatId = member.telegramChatId
      if (targetChatId === null) {
        const [owner] = await db
          .select({ telegramChatId: storeMembers.telegramChatId })
          .from(storeMembers)
          .where(
            and(
              eq(storeMembers.storeId, member.storeId),
              eq(storeMembers.role, "owner"),
              isNotNull(storeMembers.telegramChatId)
            )
          )
          .limit(1)
        targetChatId = owner?.telegramChatId ?? null
      }

      if (targetChatId !== null) {
        await enqueueTelegramBulk([
          {
            groupKey: member.storeId,
            storeId: member.storeId,
            chatId: targetChatId,
            kind: "text",
            text: `Security alert (${member.storeName}): New dashboard sign-in by ${input.displayName}${input.email ? ` (${input.email})` : ""} via ${input.method} at ${timestamp} UTC.`,
          },
        ])
      }

      await emitStoreNotifications({
        storeId: member.storeId,
        permission: "team:view",
        type: "auth.new_login",
        severity: "info",
        title: `New sign-in · ${input.displayName}`,
        body: `Signed in via ${input.method}${input.email ? ` (${input.email})` : ""}.`,
        href: "/settings/team",
        entityType: "user",
        entityId: input.userId,
      })
    }
  } catch {
    // Security alerts never block authentication.
  }
}
