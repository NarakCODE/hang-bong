import { randomBytes, randomInt, randomUUID } from "node:crypto"
import { and, desc, eq, inArray } from "drizzle-orm"

import type {
  CommerceCartLine,
  CommerceQuoteItem,
  CommerceSessionQuote,
  Currency,
} from "@hangbong/contracts"

import { ChatCommerceError } from "./chat-commerce.js"
import { getDb } from "./client.js"
import {
  RESERVATION_TTL_MS,
  deriveUnifiedOrderStatus,
  insertOrderItems,
  insertReservations,
  recordOrderStatusEvent,
  reserveLines,
} from "./commerce.js"
import { getStorePaywayCredentials } from "./finance.js"
import {
  orders,
  outboxEvents,
  paymentRequests,
  paymentTransactions,
  products,
  productVariants,
  stores,
} from "./schema.js"

function generateOrderNumber(): string {
  const d = new Date()
  const yy = String(d.getUTCFullYear()).slice(-2)
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0")
  const dd = String(d.getUTCDate()).padStart(2, "0")
  const rand = String(randomInt(1000, 9999))
  return `HB-${yy}${mm}${dd}-${rand}`
}

export async function priceChannelCart(input: {
  storeId: string
  items: readonly CommerceCartLine[]
}): Promise<
  | { ok: true; quote: CommerceSessionQuote }
  | { ok: false; code: string; reason: string }
> {
  if (input.items.length === 0) {
    return { ok: false, code: "EMPTY_CART", reason: "Your cart is empty." }
  }

  const db = getDb()
  const [store] = await db
    .select({
      id: stores.id,
      status: stores.status,
      currency: stores.currency,
      paymentConfigJson: stores.paymentConfigJson,
    })
    .from(stores)
    .where(eq(stores.id, input.storeId))
    .limit(1)

  if (!store || store.status !== "active") {
    return {
      ok: false,
      code: "STORE_NOT_SHOPPABLE",
      reason: "This store is not accepting orders right now.",
    }
  }

  const merged = new Map<string, number>()
  for (const item of input.items) {
    if (!Number.isInteger(item.qty) || item.qty < 1) {
      return { ok: false, code: "VALIDATION_ERROR", reason: "Invalid item quantity." }
    }
    merged.set(item.variantId, Math.min(99, (merged.get(item.variantId) ?? 0) + item.qty))
  }

  const variantIds = [...merged.keys()]
  const rows = await db
    .select({
      variantId: productVariants.id,
      productId: products.id,
      productName: products.name,
      productActive: products.active,
      variantTitle: productVariants.title,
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
        eq(productVariants.storeId, input.storeId),
        inArray(productVariants.id, variantIds)
      )
    )

  const byId = new Map(rows.map((r) => [r.variantId, r]))
  const quotedItems: CommerceQuoteItem[] = []
  let subtotalMinor = 0

  for (const [variantId, qty] of merged.entries()) {
    const row = byId.get(variantId)
    if (!row || !row.productActive) {
      return {
        ok: false,
        code: "PRODUCT_UNAVAILABLE",
        reason: "One or more items in your cart are no longer available.",
      }
    }
    if (row.currency !== store.currency) {
      return {
        ok: false,
        code: "CURRENCY_MISMATCH",
        reason: "Item currency does not match the store currency.",
      }
    }
    const available = row.stockQty - row.reservedQty
    if (available < qty) {
      return {
        ok: false,
        code: "INSUFFICIENT_STOCK",
        reason: `${row.productName} (${row.variantTitle}) only has ${Math.max(0, available)} left in stock.`,
      }
    }
    const lineTotalMinor = row.priceMinor * qty
    subtotalMinor += lineTotalMinor
    quotedItems.push({
      variantId: row.variantId,
      productId: row.productId,
      name: row.productName,
      variantTitle: row.variantTitle,
      qty,
      unitPriceMinor: row.priceMinor,
      lineTotalMinor,
    })
  }

  const deliveryFeeMinor = store.paymentConfigJson.deliveryFeeMinor ?? 0
  return {
    ok: true,
    quote: {
      quoteId: randomBytes(12).toString("base64url"),
      subtotalMinor,
      deliveryFeeMinor,
      totalMinor: subtotalMinor + deliveryFeeMinor,
      currency: store.currency as Currency,
      cartRevision: 0,
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      items: quotedItems,
    },
  }
}

export type ChannelCheckoutResult = {
  orderId: string
  orderNumber: string
  paymentRequestId: string
  publicToken: string
  subtotalMinor: number
  deliveryFeeMinor: number
  totalMinor: number
  currency: Currency
  expiresAt: string
  deduplicated: boolean
}

export async function createChannelCheckoutWithPaymentRequest(input: {
  storeId: string
  customerId: string
  conversationId?: string | null
  items: readonly CommerceCartLine[]
  idempotencyKey: string
  note?: string | null
}): Promise<ChannelCheckoutResult> {
  if (input.items.length === 0) {
    throw new ChatCommerceError("VALIDATION_ERROR", "Cart is empty", 400)
  }

  const db = getDb()
  const dedupeKey = `channel:checkout:${input.storeId}:${input.idempotencyKey}`

  const [existingReceipt] = await db
    .select({ payload: outboxEvents.payload })
    .from(outboxEvents)
    .where(eq(outboxEvents.dedupeKey, dedupeKey))
    .limit(1)

  if (existingReceipt?.payload) {
    const p = existingReceipt.payload as Partial<ChannelCheckoutResult>
    if (p.orderId && p.paymentRequestId && p.publicToken) {
      return {
        orderId: p.orderId,
        orderNumber: p.orderNumber ?? "",
        paymentRequestId: p.paymentRequestId,
        publicToken: p.publicToken,
        subtotalMinor: Number(p.subtotalMinor ?? 0),
        deliveryFeeMinor: Number(p.deliveryFeeMinor ?? 0),
        totalMinor: Number(p.totalMinor ?? 0),
        currency: (p.currency as Currency) ?? "USD",
        expiresAt: p.expiresAt ?? new Date(Date.now() + RESERVATION_TTL_MS).toISOString(),
        deduplicated: true,
      }
    }
  }

  const [store] = await db
    .select()
    .from(stores)
    .where(eq(stores.id, input.storeId))
    .limit(1)

  if (!store || store.status !== "active") {
    throw new ChatCommerceError(
      "STORE_NOT_SHOPPABLE",
      "This store is not accepting orders right now",
      403
    )
  }

  const paymentConfig = store.paymentConfigJson
  const paywayCreds = await getStorePaywayCredentials(input.storeId)
  const staticQrImageUrl =
    paymentConfig.mode === "static_qr"
      ? paymentConfig.staticQrImageUrl?.trim() || null
      : null
  const paywayReady =
    paywayCreds.environment !== "production" ||
    Boolean(paywayCreds.merchantId && paywayCreds.apiKey)

  const paymentMethod: "aba_payway" | "khqr_direct" = paywayReady
    ? "aba_payway"
    : staticQrImageUrl
      ? "khqr_direct"
      : (() => {
          throw new ChatCommerceError(
            "PAYMENT_NOT_CONFIGURED",
            "Store payment method is not configured for chat checkout",
            409
          )
        })()

  return db.transaction(async (tx) => {
    const [txExisting] = await tx
      .select({ payload: outboxEvents.payload })
      .from(outboxEvents)
      .where(eq(outboxEvents.dedupeKey, dedupeKey))
      .limit(1)
    if (txExisting?.payload) {
      const p = txExisting.payload as Partial<ChannelCheckoutResult>
      if (p.orderId && p.paymentRequestId && p.publicToken) {
        return {
          orderId: p.orderId,
          orderNumber: p.orderNumber ?? "",
          paymentRequestId: p.paymentRequestId,
          publicToken: p.publicToken,
          subtotalMinor: Number(p.subtotalMinor ?? 0),
          deliveryFeeMinor: Number(p.deliveryFeeMinor ?? 0),
          totalMinor: Number(p.totalMinor ?? 0),
          currency: (p.currency as Currency) ?? "USD",
          expiresAt: p.expiresAt ?? new Date(Date.now() + RESERVATION_TTL_MS).toISOString(),
          deduplicated: true,
        }
      }
    }

    const lines = await reserveLines(tx, {
      storeId: input.storeId,
      lines: input.items.map((item) => ({ variantId: item.variantId, qty: item.qty })),
    })
    if (lines.some((line) => line.currency !== store.currency)) {
      throw new ChatCommerceError(
        "VALIDATION_ERROR",
        "Variant currency does not match the store",
        400
      )
    }

    const subtotalMinor = lines.reduce(
      (sum, line) => sum + line.unitPriceMinor * line.qty,
      0
    )
    const deliveryFeeMinor = paymentConfig.deliveryFeeMinor ?? 0
    const totalMinor = subtotalMinor + deliveryFeeMinor
    const orderId = randomUUID()
    const orderNumber = generateOrderNumber()
    const expiresAt = new Date(Date.now() + RESERVATION_TTL_MS)

    const [order] = await tx
      .insert(orders)
      .values({
        id: orderId,
        storeId: input.storeId,
        customerId: input.customerId,
        orderNumber,
        paymentStatus: "unpaid",
        fulfillmentStatus: "pending",
        origin: "inbox",
        paymentMethod,
        currency: store.currency,
        subtotalMinor,
        deliveryFeeMinor,
        totalMinor,
        exchangeRateKhr: paywayCreds.usdToKhrRate,
        checkoutNote: input.note?.trim() || null,
        expiresAt,
      })
      .returning()

    if (!order) {
      throw new ChatCommerceError("INTERNAL_ERROR", "Order insert failed", 500)
    }

    await recordOrderStatusEvent(tx, {
      storeId: input.storeId,
      orderId,
      fromPaymentStatus: null,
      toPaymentStatus: "unpaid",
      fromFulfillmentStatus: null,
      toFulfillmentStatus: "pending",
      reason: "channel_checkout_created",
    })

    await insertOrderItems(tx, { storeId: input.storeId, orderId, lines })
    await insertReservations(tx, {
      storeId: input.storeId,
      orderId,
      expiresAt,
      lines,
    })

    const publicToken = randomBytes(18).toString("base64url")
    const [pr] = await tx
      .insert(paymentRequests)
      .values({
        storeId: input.storeId,
        conversationId: input.conversationId ?? null,
        customerId: input.customerId,
        orderId,
        createdByUserId: null,
        publicToken,
        amountMinor: totalMinor,
        currency: store.currency,
        exchangeRateKhr: paywayCreds.usdToKhrRate,
        title: `Order ${orderNumber}`,
        note: input.note?.trim() || null,
        khqrTier: paymentConfig.tier,
        recipientBakongAccountId: paymentConfig.bakongAccountId.trim() || "store",
        recipientMerchantName: paymentConfig.merchantName.trim() || store.name,
        recipientMerchantCity: paymentConfig.merchantCity.trim() || "Phnom Penh",
        khqrImageUrl: paymentMethod === "khqr_direct" ? staticQrImageUrl : null,
        expiresAt,
      })
      .returning({ id: paymentRequests.id, publicToken: paymentRequests.publicToken })

    if (!pr) {
      throw new ChatCommerceError(
        "INTERNAL_ERROR",
        "Payment request insert failed",
        500
      )
    }

    if (paymentMethod === "khqr_direct") {
      await tx.insert(paymentTransactions).values({
        storeId: input.storeId,
        orderId,
        paymentRequestId: pr.id,
        customerId: input.customerId,
        purpose: "order",
        method: "khqr_direct",
        provider: "khqr_direct",
        environment: paywayCreds.environment,
        paymentOption: "abapay_khqr",
        exchangeRateKhr: paywayCreds.usdToKhrRate,
        tier: paymentConfig.tier,
        amountMinor: totalMinor,
        currency: store.currency,
        status: "pending",
        khqrImageUrl: staticQrImageUrl,
        expiresAt,
      })
    }

    const result: ChannelCheckoutResult = {
      orderId,
      orderNumber,
      paymentRequestId: pr.id,
      publicToken: pr.publicToken,
      subtotalMinor,
      deliveryFeeMinor,
      totalMinor,
      currency: store.currency as Currency,
      expiresAt: expiresAt.toISOString(),
      deduplicated: false,
    }

    await tx.insert(outboxEvents).values({
      storeId: input.storeId,
      eventType: "channel.checkout.created",
      aggregateType: "payment_request",
      aggregateId: pr.id,
      dedupeKey,
      payload: result,
      status: "processed",
      processedAt: new Date(),
    })

    return result
  })
}

export async function listCustomerChannelOrders(input: {
  storeId: string
  customerId: string
  reference?: string
  limit?: number
}): Promise<
  Array<{
    id: string
    orderNumber: string
    status: string
    totalMinor: number
    currency: Currency
    createdAt: string
  }>
> {
  const normalizedRef = input.reference?.trim().toUpperCase()
  const rows = await getDb()
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      paymentStatus: orders.paymentStatus,
      fulfillmentStatus: orders.fulfillmentStatus,
      totalMinor: orders.totalMinor,
      currency: orders.currency,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(
      and(
        eq(orders.storeId, input.storeId),
        eq(orders.customerId, input.customerId),
        normalizedRef ? eq(orders.orderNumber, normalizedRef) : undefined
      )
    )
    .orderBy(desc(orders.createdAt))
    .limit(Math.min(5, Math.max(1, input.limit ?? 5)))

  return rows.map((r) => ({
    id: r.id,
    orderNumber: r.orderNumber,
    status: deriveUnifiedOrderStatus(r.paymentStatus, r.fulfillmentStatus),
    totalMinor: r.totalMinor,
    currency: r.currency as Currency,
    createdAt: r.createdAt.toISOString(),
  }))
}
