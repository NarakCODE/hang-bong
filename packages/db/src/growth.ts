import { and, asc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm"

import type { StoreWebhookEvent, UnpaidReminderConfig } from "@hangbong/contracts"

import { getDb } from "./client.js"
import { decryptSecret } from "./crypto.js"
import {
  channelConnections,
  channelContacts,
  customerBroadcastRecipients,
  customerBroadcasts,
  customers,
  orderItems,
  orderStatusEvents,
  orders,
  productVariants,
  products,
  storeWebhookDeliveries,
  storeWebhooks,
  stores,
} from "./schema.js"

export async function claimDueScheduledBroadcasts(limit = 10) {
  const now = new Date()
  const due = await getDb()
    .select()
    .from(customerBroadcasts)
    .where(
      and(
        eq(customerBroadcasts.status, "scheduled"),
        lte(customerBroadcasts.scheduledAt, now)
      )
    )
    .orderBy(asc(customerBroadcasts.scheduledAt))
    .limit(limit)

  const claimed: Array<{
    broadcast: (typeof due)[number]
    recipients: Array<{
      id: string
      externalUserId: string
      firstName: string | null
    }>
  }> = []

  for (const row of due) {
    const [locked] = await getDb()
      .update(customerBroadcasts)
      .set({ status: "queued", updatedAt: now })
      .where(
        and(
          eq(customerBroadcasts.id, row.id),
          eq(customerBroadcasts.status, "scheduled")
        )
      )
      .returning()
    if (!locked) continue
    const recipients = await getDb()
      .select({
        id: customerBroadcastRecipients.id,
        externalUserId: customerBroadcastRecipients.externalUserId,
        firstName: customers.firstName,
      })
      .from(customerBroadcastRecipients)
      // Left join: the name is a bonus, and must never drop a recipient.
      .leftJoin(
        customers,
        and(
          eq(customers.id, customerBroadcastRecipients.customerId),
          eq(customers.storeId, customerBroadcastRecipients.storeId)
        )
      )
      .where(
        and(
          eq(customerBroadcastRecipients.broadcastId, locked.id),
          eq(customerBroadcastRecipients.storeId, locked.storeId),
          eq(customerBroadcastRecipients.status, "pending")
        )
      )
    claimed.push({ broadcast: locked, recipients })
  }
  return claimed
}

export type DueUnpaidReminderRow = {
  orderId: string
  orderNumber: string
  storeId: string
  storeSlug: string
  storeName: string
  currency: "USD" | "KHR"
  totalMinor: number
  trackingToken: string
  customerId: string
  customerFirstName: string | null
  customerLastName: string | null
  telegramChatId: string
  config: UnpaidReminderConfig
}

export async function findDueUnpaidOrderReminders(
  limit = 50
): Promise<DueUnpaidReminderRow[]> {
  const now = new Date()
  const rows = await getDb()
    .select({
      orderId: orders.id,
      orderNumber: orders.orderNumber,
      storeId: orders.storeId,
      storeSlug: stores.slug,
      storeName: stores.name,
      currency: orders.currency,
      totalMinor: orders.totalMinor,
      trackingToken: orders.trackingToken,
      orderCreatedAt: orders.createdAt,
      customerId: orders.customerId,
      customerFirstName: customers.firstName,
      customerLastName: customers.lastName,
      telegramChatId: channelContacts.externalUserId,
      growthConfig: stores.growthConfigJson,
    })
    .from(orders)
    .innerJoin(stores, eq(stores.id, orders.storeId))
    .innerJoin(
      customers,
      and(
        eq(customers.storeId, orders.storeId),
        eq(customers.id, orders.customerId)
      )
    )
    .innerJoin(
      channelContacts,
      and(
        eq(channelContacts.storeId, orders.storeId),
        eq(channelContacts.customerId, orders.customerId)
      )
    )
    .innerJoin(
      channelConnections,
      and(
        eq(channelConnections.id, channelContacts.connectionId),
        eq(channelConnections.provider, "telegram"),
        eq(channelConnections.status, "active")
      )
    )
    .where(
      and(
        eq(stores.status, "active"),
        isNull(stores.deletedAt),
        inArray(orders.paymentStatus, ["unpaid", "awaiting_verification"]),
        eq(orders.fulfillmentStatus, "pending"),
        isNull(orders.reminderSentAt),
        gt(orders.expiresAt, now),
        sql`coalesce((${stores.growthConfigJson}->'unpaidReminder'->>'enabled')::boolean, false) = true`
      )
    )
    .orderBy(asc(orders.createdAt))
    .limit(limit * 2)

  const due: DueUnpaidReminderRow[] = []
  for (const row of rows) {
    const cfg = row.growthConfig?.unpaidReminder
    if (!cfg?.enabled) continue
    const cutoffMs = now.getTime() - (cfg.delayMinutes ?? 30) * 60_000
    if (row.orderCreatedAt.getTime() > cutoffMs) continue
    due.push({
      orderId: row.orderId,
      orderNumber: row.orderNumber,
      storeId: row.storeId,
      storeSlug: row.storeSlug,
      storeName: row.storeName,
      currency: row.currency,
      totalMinor: row.totalMinor,
      trackingToken: row.trackingToken,
      customerId: row.customerId,
      customerFirstName: row.customerFirstName,
      customerLastName: row.customerLastName,
      telegramChatId: row.telegramChatId,
      config: cfg,
    })
    if (due.length >= limit) break
  }
  return due
}

export async function claimOrderReminderSent(
  orderId: string
): Promise<boolean> {
  const now = new Date()
  const [updated] = await getDb()
    .update(orders)
    .set({ reminderSentAt: now, updatedAt: now })
    .where(and(eq(orders.id, orderId), isNull(orders.reminderSentAt)))
    .returning({ id: orders.id })
  return Boolean(updated)
}

export async function findPublicOrderTrackingByToken(trackingToken: string) {
  const db = getDb()
  const [row] = await db
    .select({
      order: orders,
      storeName: stores.name,
      storeSlug: stores.slug,
      storeLogoUrl: stores.logoUrl,
      storeSupportHandle: stores.supportHandle,
    })
    .from(orders)
    .innerJoin(stores, eq(stores.id, orders.storeId))
    .where(and(eq(orders.trackingToken, trackingToken), isNull(stores.deletedAt)))
    .limit(1)
  if (!row) return null

  const [items, events] = await Promise.all([
    db
      .select({
        name: orderItems.name,
        variantTitle: orderItems.variantTitle,
        quantity: orderItems.quantity,
        unitPriceMinor: orderItems.unitPriceMinor,
        lineTotalMinor: orderItems.lineTotalMinor,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, row.order.id)),
    db
      .select({
        toPaymentStatus: orderStatusEvents.toPaymentStatus,
        toFulfillmentStatus: orderStatusEvents.toFulfillmentStatus,
        createdAt: orderStatusEvents.createdAt,
      })
      .from(orderStatusEvents)
      .where(eq(orderStatusEvents.orderId, row.order.id))
      .orderBy(asc(orderStatusEvents.createdAt)),
  ])

  return {
    order: row.order,
    store: {
      name: row.storeName,
      slug: row.storeSlug,
      logoUrl: row.storeLogoUrl,
      supportHandle: row.storeSupportHandle,
    },
    items,
    events,
  }
}

export async function createStoreWebhookDeliveriesForEvent(
  storeId: string,
  eventType: StoreWebhookEvent,
  payload: Record<string, unknown>
): Promise<Array<{ deliveryId: string; storeId: string; webhookId: string }>> {
  const hooks = await getDb()
    .select({
      id: storeWebhooks.id,
      eventsJson: storeWebhooks.eventsJson,
    })
    .from(storeWebhooks)
    .where(
      and(eq(storeWebhooks.storeId, storeId), eq(storeWebhooks.enabled, true))
    )

  const matching = hooks.filter((hook) =>
    Array.isArray(hook.eventsJson) && hook.eventsJson.includes(eventType)
  )
  if (matching.length === 0) return []

  const inserted = await getDb()
    .insert(storeWebhookDeliveries)
    .values(
      matching.map((hook) => ({
        storeId,
        webhookId: hook.id,
        eventType,
        payloadJson: payload,
        status: "pending",
      }))
    )
    .returning({
      deliveryId: storeWebhookDeliveries.id,
      storeId: storeWebhookDeliveries.storeId,
      webhookId: storeWebhookDeliveries.webhookId,
    })

  return inserted
}

export async function loadWebhookDeliveryTarget(deliveryId: string) {
  const [row] = await getDb()
    .select({
      delivery: storeWebhookDeliveries,
      webhook: storeWebhooks,
    })
    .from(storeWebhookDeliveries)
    .innerJoin(
      storeWebhooks,
      eq(storeWebhooks.id, storeWebhookDeliveries.webhookId)
    )
    .where(eq(storeWebhookDeliveries.id, deliveryId))
    .limit(1)
  if (!row) return null
  return {
    delivery: row.delivery,
    webhook: {
      id: row.webhook.id,
      url: row.webhook.url,
      enabled: row.webhook.enabled,
      signingSecret: decryptSecret(row.webhook.signingSecretEncrypted),
    },
  }
}

export async function recordWebhookDeliveryResult(input: {
  deliveryId: string
  webhookId: string
  ok: boolean
  attempts: number
  responseStatus: number | null
  errorMessage: string | null
}) {
  const now = new Date()
  await getDb().transaction(async (tx) => {
    await tx
      .update(storeWebhookDeliveries)
      .set({
        status: input.ok ? "delivered" : "failed",
        attempts: input.attempts,
        responseStatus: input.responseStatus,
        errorMessage: input.errorMessage?.slice(0, 400) ?? null,
        deliveredAt: input.ok ? now : null,
        updatedAt: now,
      })
      .where(eq(storeWebhookDeliveries.id, input.deliveryId))

    await tx
      .update(storeWebhooks)
      .set({
        lastDeliveredAt: now,
        lastStatusCode: input.responseStatus,
        updatedAt: now,
      })
      .where(eq(storeWebhooks.id, input.webhookId))
  })
}

export async function loadStoreLiveCommentSettings(storeId: string) {
  const [store] = await getDb()
    .select({
      id: stores.id,
      slug: stores.slug,
      growthConfigJson: stores.growthConfigJson,
    })
    .from(stores)
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .limit(1)
  return store ?? null
}

export async function findActiveVariantsByLiveCodes(
  storeId: string,
  codes: string[]
): Promise<
  Array<{
    productId: string
    productName: string
    variantId: string
    variantTitle: string
    liveCode: string | null
    sku: string
    priceMinor: number
    currency: "USD" | "KHR"
    availableQty: number
  }>
> {
  if (codes.length === 0) return []
  const upperCodes = Array.from(
    new Set(codes.map((code) => code.trim().toUpperCase()).filter(Boolean))
  )
  if (upperCodes.length === 0) return []

  const rows = await getDb()
    .select({
      productId: products.id,
      productName: products.name,
      variantId: productVariants.id,
      variantTitle: productVariants.title,
      liveCode: productVariants.liveCode,
      sku: productVariants.sku,
      priceMinor: productVariants.priceMinor,
      currency: productVariants.currency,
      stockQty: productVariants.stockQty,
      reservedQty: productVariants.reservedQty,
    })
    .from(productVariants)
    .innerJoin(
      products,
      and(
        eq(products.id, productVariants.productId),
        eq(products.storeId, productVariants.storeId)
      )
    )
    .where(
      and(
        eq(productVariants.storeId, storeId),
        eq(products.active, true),
        isNull(productVariants.archivedAt),
        isNull(products.archivedAt),
        or(
          inArray(sql`upper(${productVariants.liveCode})`, upperCodes),
          inArray(sql`upper(${productVariants.sku})`, upperCodes),
          inArray(sql`upper(${productVariants.barcode})`, upperCodes)
        )
      )
    )

  return rows.map((row) => ({
    productId: row.productId,
    productName: row.productName,
    variantId: row.variantId,
    variantTitle: row.variantTitle,
    liveCode: row.liveCode,
    sku: row.sku,
    priceMinor: row.priceMinor,
    currency: row.currency,
    availableQty: Math.max(0, row.stockQty - row.reservedQty),
  }))
}
