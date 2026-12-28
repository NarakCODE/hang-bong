import { and, asc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm"

import type {
  Currency,
  OrderFulfillmentStatus,
  OrderPaymentStatus,
  OrderStatusFilter,
} from "@hangbong/contracts"

import type { Transaction } from "./client.js"
import { getDb } from "./client.js"
import { pruneStoreSyncActions } from "./sync-actions.js"
import {
  adminImpersonationSessions,
  customerWallets,
  customers,
  digitalStockItems,
  idempotencyKeys,
  notifications,
  orderItems,
  orderNotificationDeliveries,
  orderStatusEvents,
  orders,
  passwordResetTokens,
  paymentTransactions,
  productVariants,
  products,
  stockAdjustmentLogs,
  stockReservations,
  storeInvitations,
  stores,
  walletTransactions,
  type Order,
  type PaymentTransaction,
} from "./schema.js"

const PAID_PAYMENT_STATUSES = new Set<OrderPaymentStatus>([
  "paid",
  "partially_refunded",
  "refunded",
])
const PAYABLE_PAYMENT_STATUSES = new Set<OrderPaymentStatus>([
  "unpaid",
  "awaiting_verification",
  "partially_paid",
])

export function deriveUnifiedOrderStatus(
  paymentStatus: OrderPaymentStatus,
  fulfillmentStatus: OrderFulfillmentStatus
): OrderStatusFilter {
  if (paymentStatus === "refunded") return "refunded"
  if (paymentStatus === "partially_refunded") return "partially_refunded"
  if (paymentStatus === "expired") return "expired"
  if (paymentStatus === "rejected") return "rejected"
  if (paymentStatus === "failed") return "cancelled"
  if (fulfillmentStatus === "cancelled") return "cancelled"
  if (
    fulfillmentStatus === "preparing" ||
    fulfillmentStatus === "shipped" ||
    fulfillmentStatus === "ready_for_pickup" ||
    fulfillmentStatus === "completed"
  ) {
    return fulfillmentStatus
  }
  if (paymentStatus === "awaiting_verification") return "awaiting_verification"
  if (paymentStatus === "partially_paid") return "partially_paid"
  if (paymentStatus === "unpaid") return "pending_payment"
  return "paid"
}

export async function recordOrderStatusEvent(
  tx: Transaction,
  input: {
    storeId: string
    orderId: string
    fromPaymentStatus: OrderPaymentStatus | null
    toPaymentStatus: OrderPaymentStatus
    fromFulfillmentStatus: OrderFulfillmentStatus | null
    toFulfillmentStatus: OrderFulfillmentStatus
    actorUserId?: string | null
    reason?: string | null
    metadata?: Record<string, unknown>
  }
): Promise<void> {
  await tx.insert(orderStatusEvents).values({
    storeId: input.storeId,
    orderId: input.orderId,
    fromPaymentStatus: input.fromPaymentStatus,
    toPaymentStatus: input.toPaymentStatus,
    fromFulfillmentStatus: input.fromFulfillmentStatus,
    toFulfillmentStatus: input.toFulfillmentStatus,
    actorUserId: input.actorUserId ?? null,
    reason: input.reason ?? null,
    metadataJson: input.metadata ?? {},
  })
}

export class CommerceError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: unknown
  ) {
    super(message)
    this.name = "CommerceError"
  }
}

export const RESERVATION_TTL_MS = 15 * 60 * 1000

export async function lockVariant(
  tx: Transaction,
  storeId: string,
  variantId: string
) {
  const [variant] = await tx
    .select()
    .from(productVariants)
    .where(
      and(
        eq(productVariants.id, variantId),
        eq(productVariants.storeId, storeId)
      )
    )
    .for("update")
  return variant ?? null
}

export async function adjustVariantStock(
  tx: Transaction,
  input: {
    storeId: string
    variantId: string
    delta: number
    reason: string
    note?: string
    actorUserId: string
  }
) {
  const variant = await lockVariant(tx, input.storeId, input.variantId)
  if (!variant) {
    throw new CommerceError("NOT_FOUND", "Variant not found")
  }
  const [product] = await tx
    .select({ fulfillmentType: products.fulfillmentType })
    .from(products)
    .where(eq(products.id, variant.productId))
  if (product?.fulfillmentType === "digital_key") {
    throw new CommerceError(
      "CONFLICT",
      "Digital key stock changes only through key import"
    )
  }
  const nextStock = variant.stockQty + input.delta
  if (nextStock < variant.reservedQty || nextStock < 0) {
    throw new CommerceError(
      "INSUFFICIENT_STOCK",
      "Adjustment would drop stock below reserved quantity",
      {
        stockQty: variant.stockQty,
        reservedQty: variant.reservedQty,
        delta: input.delta,
      }
    )
  }
  const now = new Date()
  await tx
    .update(productVariants)
    .set({ stockQty: nextStock, updatedAt: now })
    .where(eq(productVariants.id, variant.id))
  const resultingAvailable = nextStock - variant.reservedQty
  const [log] = await tx
    .insert(stockAdjustmentLogs)
    .values({
      storeId: input.storeId,
      variantId: variant.id,
      productId: variant.productId,
      delta: input.delta,
      resultingAvailable,
      reason: input.reason,
      note: input.note,
      actorUserId: input.actorUserId,
    })
    .returning()
  if (!log) {
    throw new CommerceError("INTERNAL", "Stock adjustment was not recorded")
  }
  return { variantId: variant.id, stockQty: nextStock, resultingAvailable, log }
}

export async function addDigitalKeyStock(
  tx: Transaction,
  input: {
    storeId: string
    variantId: string
    encryptedPayloads: string[]
  }
) {
  const variant = await lockVariant(tx, input.storeId, input.variantId)
  if (!variant) throw new CommerceError("NOT_FOUND", "Variant not found")
  const [product] = await tx
    .select({ fulfillmentType: products.fulfillmentType })
    .from(products)
    .where(eq(products.id, variant.productId))
  if (product?.fulfillmentType !== "digital_key") {
    throw new CommerceError("CONFLICT", "Variant is not a digital key product")
  }
  if (input.encryptedPayloads.length === 0) {
    throw new CommerceError("VALIDATION_ERROR", "No keys to import")
  }
  await tx.insert(digitalStockItems).values(
    input.encryptedPayloads.map((payloadEncrypted) => ({
      storeId: input.storeId,
      variantId: variant.id,
      payloadEncrypted,
      status: "available" as const,
    }))
  )
  const nextStock = variant.stockQty + input.encryptedPayloads.length
  await tx
    .update(productVariants)
    .set({ stockQty: nextStock, updatedAt: new Date() })
    .where(eq(productVariants.id, variant.id))
  return {
    productId: variant.productId,
    inserted: input.encryptedPayloads.length,
    stockQty: nextStock,
  }
}

type LockedLine = {
  variantId: string
  productId: string
  name: string
  variantTitle: string
  fulfillmentType: "physical" | "digital_key" | "service"
  qty: number
  unitPriceMinor: number
  currency: Currency
  digitalItemIds: string[]
  itemNote?: string | null
}

export async function reserveLines(
  tx: Transaction,
  input: {
    storeId: string
    lines: Array<{ variantId: string; qty: number; note?: string | null }>
  }
): Promise<LockedLine[]> {
  const merged = new Map<string, number>()
  const notesByVariant = new Map<string, string[]>()
  for (const line of input.lines) {
    merged.set(line.variantId, (merged.get(line.variantId) ?? 0) + line.qty)
    const cleanNote = line.note?.trim()
    if (cleanNote) {
      const existing = notesByVariant.get(line.variantId) ?? []
      if (!existing.includes(cleanNote)) existing.push(cleanNote)
      notesByVariant.set(line.variantId, existing)
    }
  }
  const variantIds = [...merged.keys()].sort()
  const locked: LockedLine[] = []
  for (const variantId of variantIds) {
    const qty = merged.get(variantId)
    if (!qty) continue
    const variant = await lockVariant(tx, input.storeId, variantId)
    if (!variant) {
      throw new CommerceError("NOT_FOUND", "Variant not found", { variantId })
    }
    const [product] = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.id, variant.productId),
          eq(products.storeId, input.storeId)
        )
      )
    if (!product || !product.active) {
      throw new CommerceError("NOT_FOUND", "Product is not available", {
        variantId,
      })
    }
    const available = variant.stockQty - variant.reservedQty
    if (product.fulfillmentType !== "service" && available < qty) {
      throw new CommerceError("INSUFFICIENT_STOCK", "Not enough stock", {
        variantId,
        available,
        requested: qty,
      })
    }
    const digitalItemIds: string[] = []
    if (product.fulfillmentType === "digital_key") {
      const keys = await tx
        .select({ id: digitalStockItems.id })
        .from(digitalStockItems)
        .where(
          and(
            eq(digitalStockItems.storeId, input.storeId),
            eq(digitalStockItems.variantId, variant.id),
            eq(digitalStockItems.status, "available")
          )
        )
        .orderBy(asc(digitalStockItems.createdAt))
        .limit(qty)
        .for("update", { skipLocked: true })
      if (keys.length < qty) {
        throw new CommerceError(
          "INSUFFICIENT_STOCK",
          "Not enough digital keys",
          {
            variantId,
            available: keys.length,
            requested: qty,
          }
        )
      }
      digitalItemIds.push(...keys.map((key) => key.id))
    }
    const now = new Date()
    if (product.fulfillmentType !== "service") {
      const [reservedVariant] = await tx
        .update(productVariants)
        .set({
          reservedQty: sql`${productVariants.reservedQty} + ${qty}`,
          updatedAt: now,
        })
        .where(
          and(
            eq(productVariants.storeId, input.storeId),
            eq(productVariants.id, variant.id),
            sql`${productVariants.stockQty} - ${productVariants.reservedQty} >= ${qty}`
          )
        )
        .returning({ id: productVariants.id })
      if (!reservedVariant) {
        throw new CommerceError("INSUFFICIENT_STOCK", "Not enough stock", {
          variantId: variant.id,
          available: variant.stockQty - variant.reservedQty,
          requested: qty,
        })
      }
    }
    const mergedNotes = notesByVariant.get(variant.id)
    locked.push({
      variantId: variant.id,
      productId: product.id,
      name: product.name,
      variantTitle: variant.title,
      fulfillmentType: product.fulfillmentType,
      qty,
      unitPriceMinor: variant.priceMinor,
      currency: variant.currency,
      digitalItemIds,
      itemNote: mergedNotes?.length ? mergedNotes.join("; ").slice(0, 240) : null,
    })
  }
  return locked
}

export async function insertReservations(
  tx: Transaction,
  input: {
    storeId: string
    orderId: string
    expiresAt: Date
    lines: LockedLine[]
  }
) {
  const rows: Array<{
    storeId: string
    orderId: string
    variantId: string
    digitalStockItemId?: string
    qty: number
    status: "active"
    expiresAt: Date
  }> = []
  for (const line of input.lines) {
    if (line.fulfillmentType === "service") continue
    if (line.fulfillmentType === "digital_key") {
      for (const digitalStockItemId of line.digitalItemIds) {
        rows.push({
          storeId: input.storeId,
          orderId: input.orderId,
          variantId: line.variantId,
          digitalStockItemId,
          qty: 1,
          status: "active",
          expiresAt: input.expiresAt,
        })
      }
    } else {
      rows.push({
        storeId: input.storeId,
        orderId: input.orderId,
        variantId: line.variantId,
        qty: line.qty,
        status: "active",
        expiresAt: input.expiresAt,
      })
    }
  }
  if (rows.length === 0) return
  await tx.insert(stockReservations).values(rows)
  if (input.lines.some((line) => line.digitalItemIds.length > 0)) {
    const ids = input.lines.flatMap((line) => line.digitalItemIds)
    await tx
      .update(digitalStockItems)
      .set({ status: "reserved", reservedOrderId: input.orderId })
      .where(inArray(digitalStockItems.id, ids))
  }
}

export async function insertOrderItems(
  tx: Transaction,
  input: { storeId: string; orderId: string; lines: LockedLine[] }
) {
  await tx.insert(orderItems).values(
    input.lines.map((line) => ({
      storeId: input.storeId,
      orderId: input.orderId,
      productId: line.productId,
      variantId: line.variantId,
      name: line.name,
      variantTitle: line.variantTitle,
      fulfillmentType: line.fulfillmentType,
      quantity: line.qty,
      unitPriceMinor: line.unitPriceMinor,
      lineTotalMinor: line.unitPriceMinor * line.qty,
      itemNote: line.itemNote ?? null,
    }))
  )
}

async function lockOrder(
  tx: Transaction,
  orderId: string
): Promise<Order | null> {
  const [order] = await tx
    .select()
    .from(orders)
    .where(eq(orders.id, orderId))
    .for("update")
  return order ?? null
}

export async function commitOrderReservations(
  tx: Transaction,
  order: Order,
  now: Date = new Date()
): Promise<void> {
  const reservations = await tx
    .select()
    .from(stockReservations)
    .where(
      and(
        eq(stockReservations.storeId, order.storeId),
        eq(stockReservations.orderId, order.id),
        eq(stockReservations.status, "active")
      )
    )
    .for("update")
  if (reservations.length === 0) return

  const qtyByVariant = new Map<string, number>()
  const digitalItemIds: string[] = []
  const reservationIds: string[] = []
  for (const reservation of reservations) {
    qtyByVariant.set(
      reservation.variantId,
      (qtyByVariant.get(reservation.variantId) ?? 0) + reservation.qty
    )
    if (reservation.digitalStockItemId) {
      digitalItemIds.push(reservation.digitalStockItemId)
    }
    reservationIds.push(reservation.id)
  }
  const sortedVariantIds = [...qtyByVariant.keys()].sort()
  for (const variantId of sortedVariantIds) {
    const qty = qtyByVariant.get(variantId) ?? 0
    const variant = await lockVariant(tx, order.storeId, variantId)
    if (!variant) {
      throw new CommerceError("NOT_FOUND", "Reserved variant is missing")
    }
    if (variant.reservedQty < qty || variant.stockQty < qty) {
      throw new CommerceError("INSUFFICIENT_STOCK", "Stock invariant failed", {
        variantId: variant.id,
      })
    }
    await tx
      .update(productVariants)
      .set({
        stockQty: variant.stockQty - qty,
        reservedQty: variant.reservedQty - qty,
        updatedAt: now,
      })
      .where(eq(productVariants.id, variant.id))
  }
  if (digitalItemIds.length > 0) {
    await tx
      .update(digitalStockItems)
      .set({
        status: "delivered",
        deliveredOrderId: order.id,
        deliveredAt: now,
      })
      .where(inArray(digitalStockItems.id, digitalItemIds))
  }
  await tx
    .update(stockReservations)
    .set({ status: "committed" })
    .where(inArray(stockReservations.id, reservationIds))
}

export async function commitOrderPayment(
  tx: Transaction,
  orderId: string,
  source: {
    externalRef?: string
    expectedAmountMinor?: number
    expectedCurrency?: Currency
    actorUserId?: string | null
  }
): Promise<{ alreadyPaid: boolean; order: Order }> {
  const order = await lockOrder(tx, orderId)
  if (!order) throw new CommerceError("NOT_FOUND", "Order not found")
  if (
    source.expectedCurrency !== undefined &&
    source.expectedCurrency !== order.currency
  ) {
    throw new CommerceError("PAYMENT_CURRENCY_MISMATCH", "Currency mismatch", {
      expected: order.currency,
      actual: source.expectedCurrency,
    })
  }
  if (
    source.expectedAmountMinor !== undefined &&
    source.expectedAmountMinor < order.totalMinor - order.paidMinor
  ) {
    throw new CommerceError("PAYMENT_AMOUNT_MISMATCH", "Amount mismatch", {
      expectedMinor: order.totalMinor - order.paidMinor,
      actualMinor: source.expectedAmountMinor,
    })
  }
  if (PAID_PAYMENT_STATUSES.has(order.paymentStatus)) {
    return { alreadyPaid: true, order }
  }
  if (!PAYABLE_PAYMENT_STATUSES.has(order.paymentStatus)) {
    throw new CommerceError("ORDER_NOT_PAYABLE", "Order cannot be paid", {
      paymentStatus: order.paymentStatus,
      fulfillmentStatus: order.fulfillmentStatus,
    })
  }
  const now = new Date()
  await commitOrderReservations(tx, order, now)
  const [updated] = await tx
    .update(orders)
    .set({
      paymentStatus: "paid",
      paidAt: order.paidAt ?? now,
      paidMinor: Math.max(order.paidMinor, order.totalMinor),
      updatedAt: now,
    })
    .where(eq(orders.id, orderId))
    .returning()
  await recordOrderStatusEvent(tx, {
    storeId: order.storeId,
    orderId: order.id,
    fromPaymentStatus: order.paymentStatus,
    toPaymentStatus: "paid",
    fromFulfillmentStatus: order.fulfillmentStatus,
    toFulfillmentStatus: order.fulfillmentStatus,
    actorUserId: source.actorUserId ?? null,
    reason: "payment_settled",
  })
  await tx
    .update(paymentTransactions)
    .set({
      status: "succeeded",
      settledAt: now,
      externalRef: source.externalRef,
      updatedAt: now,
    })
    .where(
      and(
        eq(paymentTransactions.storeId, order.storeId),
        eq(paymentTransactions.orderId, orderId),
        eq(paymentTransactions.status, "pending")
      )
    )
  if (!updated) throw new CommerceError("INTERNAL", "Order update failed")
  return { alreadyPaid: false, order: updated }
}

export async function releaseOrder(
  tx: Transaction,
  orderId: string,
  nextStatus: "expired" | "rejected" | "cancelled",
  reason?: string
): Promise<{ released: boolean; order: Order | null }> {
  const order = await lockOrder(tx, orderId)
  if (!order) return { released: false, order: null }
  if (PAID_PAYMENT_STATUSES.has(order.paymentStatus)) {
    return { released: false, order }
  }
  if (
    order.paymentStatus === "expired" ||
    order.paymentStatus === "rejected" ||
    order.paymentStatus === "failed" ||
    order.fulfillmentStatus === "cancelled"
  ) {
    return { released: false, order }
  }
  const now = new Date()
  const reservations = await tx
    .select()
    .from(stockReservations)
    .where(
      and(
        eq(stockReservations.storeId, order.storeId),
        eq(stockReservations.orderId, orderId),
        eq(stockReservations.status, "active")
      )
    )
    .for("update")
  if (reservations.length > 0) {
    const qtyByVariant = new Map<string, number>()
    const digitalItemIds: string[] = []
    const reservationIds: string[] = []
    for (const reservation of reservations) {
      qtyByVariant.set(
        reservation.variantId,
        (qtyByVariant.get(reservation.variantId) ?? 0) + reservation.qty
      )
      if (reservation.digitalStockItemId) {
        digitalItemIds.push(reservation.digitalStockItemId)
      }
      reservationIds.push(reservation.id)
    }
    const sortedVariantIds = [...qtyByVariant.keys()].sort()
    for (const variantId of sortedVariantIds) {
      const qty = qtyByVariant.get(variantId) ?? 0
      const variant = await lockVariant(tx, order.storeId, variantId)
      if (!variant) continue
      const nextReserved = variant.reservedQty - qty
      if (nextReserved < 0) {
        throw new CommerceError(
          "INSUFFICIENT_STOCK",
          "Reserved quantity underflow",
          {
            variantId: variant.id,
          }
        )
      }
      await tx
        .update(productVariants)
        .set({ reservedQty: nextReserved, updatedAt: now })
        .where(eq(productVariants.id, variant.id))
    }
    if (digitalItemIds.length > 0) {
      await tx
        .update(digitalStockItems)
        .set({ status: "available", reservedOrderId: null })
        .where(
          and(
            inArray(digitalStockItems.id, digitalItemIds),
            eq(digitalStockItems.status, "reserved")
          )
        )
    }
    await tx
      .update(stockReservations)
      .set({ status: "released" })
      .where(inArray(stockReservations.id, reservationIds))
  }
  const nextPaymentStatus: OrderPaymentStatus =
    nextStatus === "expired"
      ? "expired"
      : nextStatus === "rejected"
        ? "rejected"
        : "failed"
  const [updated] = await tx
    .update(orders)
    .set({
      paymentStatus: nextPaymentStatus,
      fulfillmentStatus: "cancelled",
      rejectionReason: reason,
      updatedAt: now,
    })
    .where(eq(orders.id, orderId))
    .returning()
  await recordOrderStatusEvent(tx, {
    storeId: order.storeId,
    orderId: order.id,
    fromPaymentStatus: order.paymentStatus,
    toPaymentStatus: nextPaymentStatus,
    fromFulfillmentStatus: order.fulfillmentStatus,
    toFulfillmentStatus: "cancelled",
    reason: reason ?? nextStatus,
  })
  await tx
    .update(paymentTransactions)
    .set({
      status: nextStatus === "rejected" ? "rejected" : "failed",
      updatedAt: now,
    })
    .where(
      and(
        eq(paymentTransactions.storeId, order.storeId),
        eq(paymentTransactions.orderId, orderId),
        eq(paymentTransactions.status, "pending")
      )
    )
  return { released: true, order: updated ?? order }
}

export async function debitWallet(
  tx: Transaction,
  input: {
    storeId: string
    customerId: string
    currency: Currency
    amountMinor: number
    orderId: string
    dedupeKey?: string
    actorUserId?: string | null
  }
) {
  const [wallet] = await tx
    .select()
    .from(customerWallets)
    .where(
      and(
        eq(customerWallets.storeId, input.storeId),
        eq(customerWallets.customerId, input.customerId),
        eq(customerWallets.currency, input.currency)
      )
    )
    .for("update")
  if (!wallet) {
    throw new CommerceError("INSUFFICIENT_WALLET", "Wallet balance is too low", {
      balanceMinor: 0,
      amountMinor: input.amountMinor,
    })
  }
  const effectiveDedupe = input.dedupeKey ?? `order_purchase:${input.orderId}`
  const [existingTx] = await tx
    .select({ balanceAfterMinor: walletTransactions.balanceAfterMinor })
    .from(walletTransactions)
    .where(
      and(
        eq(walletTransactions.storeId, input.storeId),
        eq(walletTransactions.dedupeKey, effectiveDedupe)
      )
    )
    .limit(1)
  if (existingTx) {
    return {
      walletId: wallet.id,
      balanceAfterMinor: existingTx.balanceAfterMinor,
      deduplicated: true,
    }
  }
  if (wallet.balanceMinor < input.amountMinor) {
    throw new CommerceError(
      "INSUFFICIENT_WALLET",
      "Wallet balance is too low",
      {
        balanceMinor: wallet.balanceMinor,
        amountMinor: input.amountMinor,
      }
    )
  }
  const balanceAfter = wallet.balanceMinor - input.amountMinor
  await tx
    .update(customerWallets)
    .set({ balanceMinor: balanceAfter, updatedAt: new Date() })
    .where(eq(customerWallets.id, wallet.id))
  await tx.insert(walletTransactions).values({
    storeId: input.storeId,
    walletId: wallet.id,
    customerId: input.customerId,
    type: "purchase",
    amountMinor: -input.amountMinor,
    balanceAfterMinor: balanceAfter,
    currency: input.currency,
    orderId: input.orderId,
    dedupeKey: effectiveDedupe,
    actorUserId: input.actorUserId ?? null,
    note: "Order payment",
  })
  return { walletId: wallet.id, balanceAfterMinor: balanceAfter, deduplicated: false }
}

export async function creditWallet(
  tx: Transaction,
  input: {
    walletId: string
    amountMinor: number
    paymentTransactionId: string
    note: string
    dedupeKey?: string
    actorUserId?: string | null
  }
) {
  const [wallet] = await tx
    .select()
    .from(customerWallets)
    .where(eq(customerWallets.id, input.walletId))
    .for("update")
  if (!wallet) throw new CommerceError("NOT_FOUND", "Wallet not found")
  const effectiveDedupe =
    input.dedupeKey ?? `payment_topup:${input.paymentTransactionId}`
  const [existingTx] = await tx
    .select({ balanceAfterMinor: walletTransactions.balanceAfterMinor })
    .from(walletTransactions)
    .where(
      and(
        eq(walletTransactions.storeId, wallet.storeId),
        eq(walletTransactions.dedupeKey, effectiveDedupe)
      )
    )
    .limit(1)
  if (existingTx) {
    return {
      balanceAfterMinor: existingTx.balanceAfterMinor,
      customerId: wallet.customerId,
      storeId: wallet.storeId,
      deduplicated: true,
    }
  }
  const balanceAfter = wallet.balanceMinor + input.amountMinor
  await tx
    .update(customerWallets)
    .set({ balanceMinor: balanceAfter, updatedAt: new Date() })
    .where(eq(customerWallets.id, wallet.id))
  await tx.insert(walletTransactions).values({
    storeId: wallet.storeId,
    walletId: wallet.id,
    customerId: wallet.customerId,
    type: "topup",
    amountMinor: input.amountMinor,
    balanceAfterMinor: balanceAfter,
    currency: wallet.currency,
    paymentTransactionId: input.paymentTransactionId,
    dedupeKey: effectiveDedupe,
    actorUserId: input.actorUserId ?? null,
    note: input.note,
  })
  return {
    balanceAfterMinor: balanceAfter,
    customerId: wallet.customerId,
    storeId: wallet.storeId,
    deduplicated: false,
  }
}

export async function ensureWallet(
  tx: Transaction,
  input: { storeId: string; customerId: string; currency: Currency }
) {
  await tx
    .insert(customerWallets)
    .values({
      storeId: input.storeId,
      customerId: input.customerId,
      currency: input.currency,
      balanceMinor: 0,
    })
    .onConflictDoNothing({
      target: [
        customerWallets.storeId,
        customerWallets.customerId,
        customerWallets.currency,
      ],
    })
  const [wallet] = await tx
    .select()
    .from(customerWallets)
    .where(
      and(
        eq(customerWallets.storeId, input.storeId),
        eq(customerWallets.customerId, input.customerId),
        eq(customerWallets.currency, input.currency)
      )
    )
    .limit(1)
  if (!wallet) throw new CommerceError("INTERNAL", "Wallet was not created")
  return wallet
}

export async function expireStalePayments(limit = 200): Promise<number> {
  const db = getDb()
  const now = new Date()
  const stale = await db
    .select({ id: paymentTransactions.id })
    .from(paymentTransactions)
    .where(
      and(
        eq(paymentTransactions.status, "pending"),
        eq(paymentTransactions.purpose, "wallet_topup"),
        isNotNull(paymentTransactions.expiresAt),
        lt(paymentTransactions.expiresAt, now)
      )
    )
    .limit(limit)
  if (stale.length === 0) return 0
  const updated = await db
    .update(paymentTransactions)
    .set({ status: "failed", updatedAt: now })
    .where(
      and(
        inArray(
          paymentTransactions.id,
          stale.map((row) => row.id)
        ),
        eq(paymentTransactions.status, "pending")
      )
    )
    .returning({ id: paymentTransactions.id })
  return updated.length
}

export async function expireDueReservations(limit = 50): Promise<Order[]> {
  const db = getDb()
  const due = await db
    .select({ orderId: stockReservations.orderId })
    .from(stockReservations)
    .innerJoin(orders, eq(orders.id, stockReservations.orderId))
    .where(
      and(
        eq(stockReservations.status, "active"),
        isNotNull(stockReservations.orderId),
        lt(stockReservations.expiresAt, new Date()),
        sql`${orders.paymentMethod} <> 'cod'`
      )
    )
    .limit(limit)
  const orderIds = [
    ...new Set(
      due
        .map((row) => row.orderId)
        .filter((id): id is string => Boolean(id))
    ),
  ]
  const expired: Order[] = []
  for (const orderId of orderIds) {
    const result = await db.transaction(async (tx) =>
      releaseOrder(tx, orderId, "expired")
    )
    if (result.released && result.order) expired.push(result.order)
  }
  await expireStalePayments()
  return expired
}

export async function claimOrderNotificationDelivery(input: {
  storeId: string
  orderId: string
  statusKey: string
  channel?: string
  recipient: string
}): Promise<boolean> {
  const [inserted] = await getDb()
    .insert(orderNotificationDeliveries)
    .values({
      storeId: input.storeId,
      orderId: input.orderId,
      statusKey: input.statusKey,
      channel: input.channel ?? "telegram",
      recipient: input.recipient,
    })
    .onConflictDoNothing({
      target: [
        orderNotificationDeliveries.orderId,
        orderNotificationDeliveries.statusKey,
        orderNotificationDeliveries.channel,
      ],
    })
    .returning({ id: orderNotificationDeliveries.id })
  return Boolean(inserted)
}

export async function claimCustomerReviewPrompt(input: {
  storeId: string
  customerId: string
  cooldownDays: number
  now?: Date
}): Promise<boolean> {
  const now = input.now ?? new Date()
  const cutoff = new Date(
    now.getTime() - Math.max(1, input.cooldownDays) * 24 * 60 * 60 * 1000
  )
  const [updated] = await getDb()
    .update(customers)
    .set({ lastReviewPromptedAt: now, updatedAt: now })
    .where(
      and(
        eq(customers.storeId, input.storeId),
        eq(customers.id, input.customerId),
        or(
          isNull(customers.lastReviewPromptedAt),
          lt(customers.lastReviewPromptedAt, cutoff)
        )
      )
    )
    .returning({ id: customers.id })
  return Boolean(updated)
}

export async function loadOrderReviewPromptTarget(input: {
  storeId: string
  orderId: string
  customerId: string
}) {
  const db = getDb()
  const [[order], [store], [customer]] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(
        and(eq(orders.id, input.orderId), eq(orders.storeId, input.storeId))
      )
      .limit(1),
    db
      .select({
        id: stores.id,
        name: stores.name,
        status: stores.status,
        botUiConfigJson: stores.botUiConfigJson,
      })
      .from(stores)
      .where(and(eq(stores.id, input.storeId), isNull(stores.deletedAt)))
      .limit(1),
    db
      .select({ id: customers.id, languageCode: customers.languageCode })
      .from(customers)
      .where(
        and(
          eq(customers.id, input.customerId),
          eq(customers.storeId, input.storeId)
        )
      )
      .limit(1),
  ])
  return {
    order: order ?? null,
    store: store ?? null,
    customer: customer ?? null,
  }
}

export async function pruneOperationalRecords(options?: {
  retentionDays?: number
  unreadNotificationRetentionDays?: number
  syncActionRetentionDays?: number
  batchSize?: number
}): Promise<{
  stockReservations: number
  passwordResetTokens: number
  adminImpersonationSessions: number
  storeInvitations: number
  notifications: number
  storeSyncActions: number
}> {
  const retentionDays = Math.max(1, options?.retentionDays ?? 30)
  const unreadNotificationRetentionDays = Math.max(
    1,
    options?.unreadNotificationRetentionDays ?? 90
  )
  const syncActionRetentionDays = Math.max(
    1,
    options?.syncActionRetentionDays ?? 14
  )
  const batchSize = Math.min(5_000, Math.max(1, options?.batchSize ?? 1_000))
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000)
  const unreadCutoff = new Date(
    Date.now() - unreadNotificationRetentionDays * 24 * 60 * 60 * 1000
  )
  const syncActionCutoff = new Date(
    Date.now() - syncActionRetentionDays * 24 * 60 * 60 * 1000
  )
  const db = getDb()

  const [
    deletedReservations,
    deletedResetTokens,
    deletedImpersonations,
    deletedInvitations,
    deletedNotifications,
    deletedIdempotencyKeys,
    deletedSyncActions,
  ] = await Promise.all([
    db
      .delete(stockReservations)
      .where(
        inArray(
          stockReservations.id,
          db
            .select({ id: stockReservations.id })
            .from(stockReservations)
            .where(
              and(
                inArray(stockReservations.status, ["committed", "released"]),
                lt(stockReservations.expiresAt, cutoff)
              )
            )
            .limit(batchSize)
        )
      )
      .returning({ id: stockReservations.id }),
    db
      .delete(passwordResetTokens)
      .where(
        inArray(
          passwordResetTokens.id,
          db
            .select({ id: passwordResetTokens.id })
            .from(passwordResetTokens)
            .where(lt(passwordResetTokens.expiresAt, cutoff))
            .limit(batchSize)
        )
      )
      .returning({ id: passwordResetTokens.id }),
    db
      .delete(adminImpersonationSessions)
      .where(
        inArray(
          adminImpersonationSessions.id,
          db
            .select({ id: adminImpersonationSessions.id })
            .from(adminImpersonationSessions)
            .where(lt(adminImpersonationSessions.expiresAt, cutoff))
            .limit(batchSize)
        )
      )
      .returning({ id: adminImpersonationSessions.id }),
    db
      .delete(storeInvitations)
      .where(
        inArray(
          storeInvitations.id,
          db
            .select({ id: storeInvitations.id })
            .from(storeInvitations)
            .where(lt(storeInvitations.expiresAt, cutoff))
            .limit(batchSize)
        )
      )
      .returning({ id: storeInvitations.id }),
    db
      .delete(notifications)
      .where(
        inArray(
          notifications.id,
          db
            .select({ id: notifications.id })
            .from(notifications)
            .where(
              or(
                and(
                  isNotNull(notifications.readAt),
                  lt(notifications.readAt, cutoff)
                ),
                and(
                  isNull(notifications.readAt),
                  lt(notifications.createdAt, unreadCutoff)
                )
              )
            )
            .limit(batchSize)
        )
      )
      .returning({ id: notifications.id }),
    db
      .delete(idempotencyKeys)
      .where(
        inArray(
          idempotencyKeys.id,
          db
            .select({ id: idempotencyKeys.id })
            .from(idempotencyKeys)
            .where(lt(idempotencyKeys.expiresAt, new Date()))
            .limit(batchSize)
        )
      )
      .returning({ id: idempotencyKeys.id }),
    pruneStoreSyncActions(syncActionCutoff, { batchSize }, db),
  ])

  void deletedIdempotencyKeys

  return {
    stockReservations: deletedReservations.length,
    passwordResetTokens: deletedResetTokens.length,
    adminImpersonationSessions: deletedImpersonations.length,
    storeInvitations: deletedInvitations.length,
    notifications: deletedNotifications.length,
    storeSyncActions: deletedSyncActions,
  }
}

export async function listPendingTier2Payments(
  limit: number
): Promise<PaymentTransaction[]> {
  return getDb()
    .select()
    .from(paymentTransactions)
    .where(
      and(
        eq(paymentTransactions.status, "pending"),
        eq(paymentTransactions.tier, "tier2"),
        sql`${paymentTransactions.khqrMd5} IS NOT NULL`,
        sql`(${paymentTransactions.expiresAt} IS NULL OR ${paymentTransactions.expiresAt} > NOW())`
      )
    )
    .orderBy(paymentTransactions.createdAt)
    .limit(limit)
}

export async function markPaymentRaw(
  paymentId: string,
  raw: Record<string, unknown>,
  status?: "failed"
) {
  await getDb()
    .update(paymentTransactions)
    .set({
      rawJson: raw,
      status: status ?? "pending",
      updatedAt: new Date(),
    })
    .where(eq(paymentTransactions.id, paymentId))
}

export type Tier2Settlement = {
  applied: boolean
  purpose: "order" | "wallet_topup" | "none"
  order: Order | null
  storeId: string | null
  customerId: string | null
}

export async function settleTier2Payment(
  paymentId: string,
  source: { externalRef?: string; raw?: Record<string, unknown> }
): Promise<Tier2Settlement> {
  const db = getDb()
  const [existing] = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.id, paymentId))
    .limit(1)
  if (!existing || existing.status !== "pending") {
    return {
      applied: false,
      purpose: "none",
      order: null,
      storeId: existing?.storeId ?? null,
      customerId: existing?.customerId ?? null,
    }
  }
  if (existing.purpose === "order" && existing.orderId) {
    const orderId = existing.orderId
    return db.transaction(async (tx) => {
      const result = await commitOrderPayment(tx, orderId, {
        externalRef: source.externalRef,
      })
      await tx
        .update(paymentTransactions)
        .set({
          ...(source.raw ? { rawJson: source.raw } : {}),
          settledAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(paymentTransactions.id, paymentId))
      return {
        applied: !result.alreadyPaid,
        purpose: "order" as const,
        order: result.order,
        storeId: existing.storeId,
        customerId: existing.customerId,
      }
    })
  }
  if (existing.purpose !== "wallet_topup" || !existing.walletId) {
    return {
      applied: false,
      purpose: "none",
      order: null,
      storeId: existing.storeId,
      customerId: existing.customerId,
    }
  }
  const walletId = existing.walletId
  return db.transaction(async (tx) => {
    const [payment] = await tx
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.id, paymentId))
      .for("update")
    if (!payment || payment.status !== "pending" || !payment.walletId) {
      return {
        applied: false,
        purpose: "none" as const,
        order: null,
        storeId: existing.storeId,
        customerId: existing.customerId,
      }
    }
    await creditWallet(tx, {
      walletId,
      amountMinor: payment.amountMinor,
      paymentTransactionId: payment.id,
      note: "KHQR top-up",
    })
    await tx
      .update(paymentTransactions)
      .set({
        status: "succeeded",
        settledAt: new Date(),
        externalRef: source.externalRef,
        rawJson: source.raw,
        updatedAt: new Date(),
      })
      .where(eq(paymentTransactions.id, payment.id))
    return {
      applied: true,
      purpose: "wallet_topup" as const,
      order: null,
      storeId: payment.storeId,
      customerId: payment.customerId,
    }
  })
}
