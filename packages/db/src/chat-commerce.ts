import { randomBytes } from "node:crypto"

import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm"

import {
  formatMinor,
  type Currency,
  type DeliveryFeeCollectionMode,
  type DeliveryFeeSource,
  type InboxConversation,
  type InboxMessage,
  type OrderDraft as OrderDraftDto,
  type OrderDraftItem,
  type OrderFulfillmentMode,
  type PaymentRequest as PaymentRequestDto,
  type PaymentRequestCurrencyTotals,
  type PaymentRequestListMeta,
  type PaymentRequestListQuery,
  type PaymentRequestStatus,
  type PaymentVerificationSource,
  type PublicPaymentRequest,
  type PublicPaymentRequestStore,
} from "@hangbong/contracts"

import { getDb, type Transaction } from "./client.js"
import { commitOrderPayment, recordOrderStatusEvent } from "./commerce.js"
import { markOrderPaymentProofsReviewed } from "./manual-qr.js"
import {
  buildMessagePreview,
  decodeConversationCursor,
  encodeConversationCursor,
  toInboxConversation,
  toInboxMessage,
} from "./inbox.js"
import {
  conversations,
  customers,
  messageAttachments,
  messages,
  orderDrafts,
  orders,
  outboxEvents,
  paymentRequests,
  stores,
  type OrderDraft,
  type OutboxEvent,
  type PaymentRequest,
} from "./schema.js"

export const MAX_OUTBOX_ATTEMPTS = 10

export class ChatCommerceError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode = 400,
    readonly details?: unknown
  ) {
    super(message)
    this.name = "ChatCommerceError"
  }
}

export interface OutboxEventDto {
  id: string
  storeId: string
  eventType: string
  aggregateType: string
  aggregateId: string
  dedupeKey: string
  payload: Record<string, unknown>
  status: "pending" | "processing" | "processed" | "dead_letter"
  attempts: number
  maxAttempts: number
  claimGeneration: number
  lastError: string | null
  processedAt: string | null
  createdAt: string
}

export function calculateOrderDraftTotals(
  items: ReadonlyArray<{ qty: number; unitPriceMinor: number }>,
  deliveryFeeMinor: number
): { subtotalMinor: number; deliveryFeeMinor: number; totalMinor: number } {
  if (!Number.isSafeInteger(deliveryFeeMinor) || deliveryFeeMinor < 0) {
    throw new ChatCommerceError(
      "VALIDATION_ERROR",
      "Delivery fee must be a non-negative integer",
      400
    )
  }

  let subtotalMinor = 0
  for (const item of items) {
    if (!Number.isSafeInteger(item.qty) || item.qty <= 0) {
      throw new ChatCommerceError(
        "VALIDATION_ERROR",
        "Item quantity must be a positive integer",
        400
      )
    }
    if (!Number.isSafeInteger(item.unitPriceMinor) || item.unitPriceMinor < 0) {
      throw new ChatCommerceError(
        "VALIDATION_ERROR",
        "Item unit price must be a non-negative integer",
        400
      )
    }
    const lineTotal = item.qty * item.unitPriceMinor
    if (!Number.isSafeInteger(lineTotal)) {
      throw new ChatCommerceError(
        "VALIDATION_ERROR",
        "Order line total exceeds safe integer bounds",
        400
      )
    }
    subtotalMinor += lineTotal
  }

  const totalMinor = subtotalMinor + deliveryFeeMinor
  if (!Number.isSafeInteger(subtotalMinor) || !Number.isSafeInteger(totalMinor)) {
    throw new ChatCommerceError(
      "VALIDATION_ERROR",
      "Order total exceeds safe integer bounds",
      400
    )
  }

  return { subtotalMinor, deliveryFeeMinor, totalMinor }
}

export function summarizePaymentTotalsByCurrency(
  rows: ReadonlyArray<{
    currency: Currency
    status: PaymentRequestStatus
    amountMinor: number
  }>
): PaymentRequestCurrencyTotals {
  const totals: PaymentRequestCurrencyTotals = {
    USD: { verifiedMinor: 0, pendingMinor: 0, count: 0 },
    KHR: { verifiedMinor: 0, pendingMinor: 0, count: 0 },
  }

  for (const row of rows) {
    const bucket = totals[row.currency]
    bucket.count += 1
    if (row.status === "verified") {
      bucket.verifiedMinor += row.amountMinor
    } else if (row.status === "pending") {
      bucket.pendingMinor += row.amountMinor
    }
  }

  return totals
}

export type OrderDraftRowLike = Omit<
  OrderDraft,
  | "fulfillmentMode"
  | "deliveryProviderId"
  | "deliveryRateId"
  | "deliveryZoneId"
  | "deliveryRateVersion"
  | "deliveryQuoteVersion"
  | "deliveryFeeCollectionMode"
  | "deliveryFeeSource"
  | "freeShippingOverride"
  | "manualDeliveryFeeMinor"
  | "courierPayableFeeMinor"
  | "plannedPostId"
  | "liveSessionId"
  | "externalUserId"
> &
  Partial<
    Pick<
      OrderDraft,
      | "fulfillmentMode"
      | "deliveryProviderId"
      | "deliveryRateId"
      | "deliveryZoneId"
      | "deliveryRateVersion"
      | "deliveryQuoteVersion"
      | "deliveryFeeCollectionMode"
      | "deliveryFeeSource"
      | "freeShippingOverride"
      | "manualDeliveryFeeMinor"
      | "courierPayableFeeMinor"
      | "plannedPostId"
      | "liveSessionId"
      | "externalUserId"
    >
  >

export function toOrderDraft(row: OrderDraftRowLike): OrderDraftDto {
  return {
    id: row.id,
    storeId: row.storeId,
    conversationId: row.conversationId ?? row.id,
    customerId: row.customerId,
    createdByUserId: row.createdByUserId,
    status: row.status,
    currency: row.currency,
    items: row.itemsJson ?? [],
    subtotalMinor: row.subtotalMinor,
    deliveryFeeMinor: row.deliveryFeeMinor,
    courierPayableFeeMinor: row.courierPayableFeeMinor ?? 0,
    fulfillmentMode: row.fulfillmentMode ?? "delivery",
    deliveryProviderId: row.deliveryProviderId ?? null,
    deliveryRateId: row.deliveryRateId ?? null,
    deliveryZoneId: row.deliveryZoneId ?? null,
    deliveryRateVersion: row.deliveryRateVersion ?? null,
    deliveryQuoteVersion: row.deliveryQuoteVersion ?? null,
    deliveryFeeCollectionMode:
      row.deliveryFeeCollectionMode ?? "included_in_order",
    deliveryFeeSource: row.deliveryFeeSource ?? "store_fallback",
    freeShippingOverride: row.freeShippingOverride ?? false,
    manualDeliveryFeeMinor: row.manualDeliveryFeeMinor ?? null,
    totalMinor: row.totalMinor,
    note: row.note,
    confirmedOrderId: row.confirmedOrderId,
    confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
    confirmedByUserId: row.confirmedByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

type PaymentRequestRowLike = Omit<
  PaymentRequest,
  | "qrAccountId"
  | "qrBankName"
  | "qrAccountName"
  | "qrAccountNumberMasked"
  | "qrInstructions"
  | "submittedTxRef"
  | "slipObjectKey"
  | "rejectionReason"
> & {
  qrAccountId?: string | null
  qrBankName?: string | null
  qrAccountName?: string | null
  qrAccountNumberMasked?: string | null
  qrInstructions?: string | null
  submittedTxRef?: string | null
  slipObjectKey?: string | null
  rejectionReason?: string | null
}

export function toPaymentRequest(row: PaymentRequestRowLike): PaymentRequestDto {
  return {
    id: row.id,
    storeId: row.storeId,
    conversationId: row.conversationId,
    customerId: row.customerId,
    orderId: row.orderId,
    createdByUserId: row.createdByUserId,
    publicToken: row.publicToken,
    status: row.status,
    amountMinor: row.amountMinor,
    currency: row.currency,
    title: row.title,
    note: row.note,
    khqrTier: row.khqrTier,
    recipientBakongAccountId: row.recipientBakongAccountId,
    recipientMerchantName: row.recipientMerchantName,
    recipientMerchantCity: row.recipientMerchantCity,
    khqrString: row.khqrString,
    khqrMd5: row.khqrMd5,
    khqrImageUrl: row.khqrImageUrl,
    qrAccountId: row.qrAccountId ?? null,
    qrBankName: row.qrBankName ?? null,
    qrAccountName: row.qrAccountName ?? null,
    qrAccountNumberMasked: row.qrAccountNumberMasked ?? null,
    qrInstructions: row.qrInstructions ?? null,
    submittedTxRef: row.submittedTxRef ?? null,
    hasSlipProof: Boolean(row.slipObjectKey || row.slipAttachmentId),
    verificationSource: row.verificationSource,
    providerTxRef: row.providerTxRef,
    providerRaw: row.providerRaw ?? null,
    slipAttachmentId: row.slipAttachmentId,
    verifiedByUserId: row.verifiedByUserId,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    auditNote: row.auditNote,
    receiptMessageId: row.receiptMessageId,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function toPublicPaymentRequest(
  row: PaymentRequestRowLike,
  store: PublicPaymentRequestStore
): PublicPaymentRequest {
  return {
    id: row.id,
    publicToken: row.publicToken,
    status: row.status,
    amountMinor: row.amountMinor,
    currency: row.currency,
    title: row.title,
    note: row.note,
    khqrTier: row.khqrTier,
    recipientMerchantName: row.recipientMerchantName,
    recipientMerchantCity: row.recipientMerchantCity,
    khqrString: row.khqrString,
    khqrImageUrl: row.khqrImageUrl,
    qrBankName: row.qrBankName ?? null,
    qrAccountName: row.qrAccountName ?? null,
    qrAccountNumberMasked: row.qrAccountNumberMasked ?? null,
    qrInstructions: row.qrInstructions ?? null,
    submittedTxRef: row.submittedTxRef ?? null,
    hasSlipProof: Boolean(row.slipObjectKey || row.slipAttachmentId),
    rejectionReason: row.rejectionReason ?? null,
    verificationSource: row.verificationSource,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    store: {
      name: store.name,
      slug: store.slug,
      logoUrl: store.logoUrl,
      supportHandle: store.supportHandle,
    },
  }
}

export function toOutboxEvent(row: OutboxEvent): OutboxEventDto {
  return {
    id: row.id,
    storeId: row.storeId,
    eventType: row.eventType,
    aggregateType: row.aggregateType,
    aggregateId: row.aggregateId,
    dedupeKey: row.dedupeKey,
    payload: row.payload ?? {},
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    claimGeneration: row.claimGeneration,
    lastError: row.lastError,
    processedAt: row.processedAt ? row.processedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function createOrderDraft(input: {
  storeId: string
  conversationId: string
  customerId: string
  createdByUserId?: string | null
  currency: Currency
  items: OrderDraftItem[]
  deliveryFeeMinor?: number
  courierPayableFeeMinor?: number
  fulfillmentMode?: OrderFulfillmentMode
  deliveryProviderId?: string | null
  deliveryRateId?: string | null
  deliveryZoneId?: string | null
  deliveryRateVersion?: number | null
  deliveryQuoteVersion?: number | null
  deliveryFeeCollectionMode?: DeliveryFeeCollectionMode
  deliveryFeeSource?: DeliveryFeeSource
  freeShippingOverride?: boolean
  manualDeliveryFeeMinor?: number | null
  note?: string | null
}): Promise<OrderDraftDto> {
  if (input.items.length === 0) {
    throw new ChatCommerceError(
      "VALIDATION_ERROR",
      "Order draft must contain at least one item",
      400
    )
  }

  const normalizedItems: OrderDraftItem[] = input.items.map((item) => ({
    ...item,
    lineTotalMinor: item.qty * item.unitPriceMinor,
  }))
  const totals = calculateOrderDraftTotals(
    normalizedItems,
    input.deliveryFeeMinor ?? 0
  )

  const db = getDb()
  const [conv] = await db
    .select({ id: conversations.id, customerId: conversations.customerId })
    .from(conversations)
    .where(
      and(
        eq(conversations.id, input.conversationId),
        eq(conversations.storeId, input.storeId)
      )
    )
    .limit(1)

  if (!conv) {
    throw new ChatCommerceError("NOT_FOUND", "Conversation not found", 404)
  }
  if (conv.customerId !== input.customerId) {
    throw new ChatCommerceError(
      "BAD_REQUEST",
      "Customer does not match conversation",
      400
    )
  }

  const [row] = await db
    .insert(orderDrafts)
    .values({
      storeId: input.storeId,
      conversationId: input.conversationId,
      customerId: input.customerId,
      createdByUserId: input.createdByUserId ?? null,
      currency: input.currency,
      itemsJson: normalizedItems,
      subtotalMinor: totals.subtotalMinor,
      deliveryFeeMinor: totals.deliveryFeeMinor,
      courierPayableFeeMinor: input.courierPayableFeeMinor ?? 0,
      fulfillmentMode: input.fulfillmentMode ?? "delivery",
      deliveryProviderId: input.deliveryProviderId ?? null,
      deliveryRateId: input.deliveryRateId ?? null,
      deliveryZoneId: input.deliveryZoneId ?? null,
      deliveryRateVersion: input.deliveryRateVersion ?? null,
      deliveryQuoteVersion: input.deliveryQuoteVersion ?? null,
      deliveryFeeCollectionMode:
        input.deliveryFeeCollectionMode ?? "included_in_order",
      deliveryFeeSource: input.deliveryFeeSource ?? "store_fallback",
      freeShippingOverride: input.freeShippingOverride ?? false,
      manualDeliveryFeeMinor: input.manualDeliveryFeeMinor ?? null,
      totalMinor: totals.totalMinor,
      note: input.note ?? null,
    })
    .returning()

  if (!row) {
    throw new ChatCommerceError("INTERNAL_ERROR", "Failed to create order draft", 500)
  }
  return toOrderDraft(row)
}

export async function listConversationOrderDrafts(input: {
  storeId: string
  conversationId: string
  limit?: number
}): Promise<OrderDraftDto[]> {
  const limit = Math.min(100, Math.max(1, input.limit ?? 50))
  const rows = await getDb()
    .select()
    .from(orderDrafts)
    .where(
      and(
        eq(orderDrafts.storeId, input.storeId),
        eq(orderDrafts.conversationId, input.conversationId)
      )
    )
    .orderBy(desc(orderDrafts.createdAt), desc(orderDrafts.id))
    .limit(limit)

  return rows.map(toOrderDraft)
}

export async function getStoreOrderDraft(input: {
  storeId: string
  draftId: string
}): Promise<OrderDraftDto | null> {
  const [row] = await getDb()
    .select()
    .from(orderDrafts)
    .where(
      and(
        eq(orderDrafts.id, input.draftId),
        eq(orderDrafts.storeId, input.storeId)
      )
    )
    .limit(1)

  return row ? toOrderDraft(row) : null
}

export async function cancelOrderDraft(input: {
  storeId: string
  draftId: string
}): Promise<OrderDraftDto | null> {
  return getDb().transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(orderDrafts)
      .where(
        and(
          eq(orderDrafts.id, input.draftId),
          eq(orderDrafts.storeId, input.storeId)
        )
      )
      .for("update")

    if (!locked) return null
    if (locked.status !== "draft") {
      throw new ChatCommerceError(
        "CONFLICT",
        `Order draft is ${locked.status} and cannot be cancelled`,
        409,
        { status: locked.status }
      )
    }

    const [updated] = await tx
      .update(orderDrafts)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(
        and(
          eq(orderDrafts.id, locked.id),
          eq(orderDrafts.storeId, input.storeId)
        )
      )
      .returning()

    return toOrderDraft(updated ?? locked)
  })
}

export async function updateOrderDraft(input: {
  storeId: string
  draftId: string
  currency: Currency
  items: ReadonlyArray<OrderDraftItem>
  deliveryFeeMinor?: number
  courierPayableFeeMinor?: number
  fulfillmentMode?: OrderFulfillmentMode
  deliveryProviderId?: string | null
  deliveryRateId?: string | null
  deliveryZoneId?: string | null
  deliveryRateVersion?: number | null
  deliveryQuoteVersion?: number | null
  deliveryFeeCollectionMode?: DeliveryFeeCollectionMode
  deliveryFeeSource?: DeliveryFeeSource
  freeShippingOverride?: boolean
  manualDeliveryFeeMinor?: number | null
  note?: string | null
}): Promise<OrderDraftDto | null> {
  const normalizedItems: OrderDraftItem[] = input.items.map((item) => ({
    ...item,
    lineTotalMinor: item.qty * item.unitPriceMinor,
  }))
  const totals = calculateOrderDraftTotals(
    normalizedItems,
    input.deliveryFeeMinor ?? 0
  )

  return getDb().transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(orderDrafts)
      .where(
        and(
          eq(orderDrafts.id, input.draftId),
          eq(orderDrafts.storeId, input.storeId)
        )
      )
      .for("update")

    if (!locked) return null
    if (locked.status !== "draft") {
      throw new ChatCommerceError(
        "CONFLICT",
        `Order draft is ${locked.status} and cannot be edited`,
        409,
        { status: locked.status }
      )
    }

    const [updated] = await tx
      .update(orderDrafts)
      .set({
        currency: input.currency,
        itemsJson: normalizedItems,
        subtotalMinor: totals.subtotalMinor,
        deliveryFeeMinor: totals.deliveryFeeMinor,
        courierPayableFeeMinor:
          input.courierPayableFeeMinor ?? locked.courierPayableFeeMinor,
        fulfillmentMode: input.fulfillmentMode ?? locked.fulfillmentMode,
        deliveryProviderId:
          input.deliveryProviderId !== undefined
            ? input.deliveryProviderId
            : locked.deliveryProviderId,
        deliveryRateId:
          input.deliveryRateId !== undefined
            ? input.deliveryRateId
            : locked.deliveryRateId,
        deliveryZoneId:
          input.deliveryZoneId !== undefined
            ? input.deliveryZoneId
            : locked.deliveryZoneId,
        deliveryRateVersion:
          input.deliveryRateVersion !== undefined
            ? input.deliveryRateVersion
            : locked.deliveryRateVersion,
        deliveryQuoteVersion:
          input.deliveryQuoteVersion !== undefined
            ? input.deliveryQuoteVersion
            : locked.deliveryQuoteVersion,
        deliveryFeeCollectionMode:
          input.deliveryFeeCollectionMode ?? locked.deliveryFeeCollectionMode,
        deliveryFeeSource:
          input.deliveryFeeSource ?? locked.deliveryFeeSource,
        freeShippingOverride:
          input.freeShippingOverride ?? locked.freeShippingOverride,
        manualDeliveryFeeMinor:
          input.manualDeliveryFeeMinor !== undefined
            ? input.manualDeliveryFeeMinor
            : locked.manualDeliveryFeeMinor,
        totalMinor: totals.totalMinor,
        note: input.note === undefined ? locked.note : input.note,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(orderDrafts.id, locked.id),
          eq(orderDrafts.storeId, input.storeId)
        )
      )
      .returning()

    return toOrderDraft(updated ?? locked)
  })
}

export async function confirmOrderDraftWithOrder(input: {
  storeId: string
  draftId: string
  confirmedByUserId: string
  createOrderFn: (tx: Transaction, draft: OrderDraftDto) => Promise<string>
}): Promise<{
  draft: OrderDraftDto
  orderId: string
  alreadyConfirmed: boolean
}> {
  return getDb().transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(orderDrafts)
      .where(
        and(
          eq(orderDrafts.id, input.draftId),
          eq(orderDrafts.storeId, input.storeId)
        )
      )
      .for("update")

    if (!locked) {
      throw new ChatCommerceError("NOT_FOUND", "Order draft not found", 404)
    }

    if (locked.status === "confirmed" && locked.confirmedOrderId) {
      return {
        draft: toOrderDraft(locked),
        orderId: locked.confirmedOrderId,
        alreadyConfirmed: true,
      }
    }

    if (locked.status !== "draft") {
      throw new ChatCommerceError(
        "CONFLICT",
        `Order draft is ${locked.status} and cannot be confirmed`,
        409,
        { status: locked.status }
      )
    }

    const draftDto = toOrderDraft(locked)
    const orderId = await input.createOrderFn(tx, draftDto)
    const now = new Date()

    const [updated] = await tx
      .update(orderDrafts)
      .set({
        status: "confirmed",
        confirmedOrderId: orderId,
        confirmedAt: now,
        confirmedByUserId: input.confirmedByUserId,
        updatedAt: now,
      })
      .where(
        and(
          eq(orderDrafts.id, locked.id),
          eq(orderDrafts.storeId, input.storeId)
        )
      )
      .returning()

    if (!updated) {
      throw new ChatCommerceError(
        "INTERNAL_ERROR",
        "Failed to confirm order draft",
        500
      )
    }

    return {
      draft: toOrderDraft(updated),
      orderId,
      alreadyConfirmed: false,
    }
  })
}

export async function createPaymentRequest(input: {
  storeId: string
  conversationId?: string | null
  customerId?: string | null
  orderId?: string | null
  createdByUserId?: string | null
  publicToken?: string
  amountMinor: number
  currency: Currency
  title: string
  note?: string | null
  khqrTier: "tier1" | "tier2"
  recipientBakongAccountId: string
  recipientMerchantName: string
  recipientMerchantCity: string
  khqrString?: string | null
  khqrMd5?: string | null
  khqrImageUrl?: string | null
  qrAccountId?: string | null
  qrBankName?: string | null
  qrAccountName?: string | null
  qrAccountNumberMasked?: string | null
  qrInstructions?: string | null
  expiresAt: Date
}): Promise<PaymentRequestDto> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new ChatCommerceError(
      "VALIDATION_ERROR",
      "Payment request amount must be a positive integer",
      400
    )
  }

  const db = getDb()
  if (input.conversationId) {
    const [conv] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(
          eq(conversations.id, input.conversationId),
          eq(conversations.storeId, input.storeId)
        )
      )
      .limit(1)
    if (!conv) {
      throw new ChatCommerceError("NOT_FOUND", "Conversation not found", 404)
    }
  }
  if (input.customerId) {
    const [cust] = await db
      .select({ id: customers.id })
      .from(customers)
      .where(
        and(
          eq(customers.id, input.customerId),
          eq(customers.storeId, input.storeId)
        )
      )
      .limit(1)
    if (!cust) {
      throw new ChatCommerceError("NOT_FOUND", "Customer not found", 404)
    }
  }
  if (input.orderId) {
    const [ord] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(eq(orders.id, input.orderId), eq(orders.storeId, input.storeId))
      )
      .limit(1)
    if (!ord) {
      throw new ChatCommerceError("NOT_FOUND", "Order not found", 404)
    }
  }

  const publicToken =
    input.publicToken?.trim() || randomBytes(18).toString("base64url")

  const [row] = await db
    .insert(paymentRequests)
    .values({
      storeId: input.storeId,
      conversationId: input.conversationId ?? null,
      customerId: input.customerId ?? null,
      orderId: input.orderId ?? null,
      createdByUserId: input.createdByUserId ?? null,
      publicToken,
      amountMinor: input.amountMinor,
      currency: input.currency,
      title: input.title,
      note: input.note ?? null,
      khqrTier: input.khqrTier,
      recipientBakongAccountId: input.recipientBakongAccountId,
      recipientMerchantName: input.recipientMerchantName,
      recipientMerchantCity: input.recipientMerchantCity,
      khqrString: input.khqrString ?? null,
      khqrMd5: input.khqrMd5 ?? null,
      khqrImageUrl: input.khqrImageUrl ?? null,
      qrAccountId: input.qrAccountId ?? null,
      qrBankName: input.qrBankName ?? null,
      qrAccountName: input.qrAccountName ?? null,
      qrAccountNumberMasked: input.qrAccountNumberMasked ?? null,
      qrInstructions: input.qrInstructions ?? null,
      expiresAt: input.expiresAt,
    })
    .returning()

  if (!row) {
    throw new ChatCommerceError(
      "INTERNAL_ERROR",
      "Failed to create payment request",
      500
    )
  }
  return toPaymentRequest(row)
}

export async function listStorePaymentRequests(input: {
  storeId: string
  query: PaymentRequestListQuery
}): Promise<{ data: PaymentRequestDto[]; meta: PaymentRequestListMeta }> {
  const db = getDb()
  const baseConditions: SQL[] = [eq(paymentRequests.storeId, input.storeId)]
  if (input.query.conversationId !== undefined) {
    baseConditions.push(
      eq(paymentRequests.conversationId, input.query.conversationId)
    )
  }
  if (input.query.currency !== undefined) {
    baseConditions.push(eq(paymentRequests.currency, input.query.currency))
  }

  const listConditions: SQL[] = [...baseConditions]
  if (input.query.status !== undefined) {
    listConditions.push(eq(paymentRequests.status, input.query.status))
  }
  if (input.query.cursor !== undefined) {
    const decoded = decodeConversationCursor(input.query.cursor)
    if (!decoded) {
      throw new ChatCommerceError(
        "BAD_REQUEST",
        "Invalid payment request cursor",
        400
      )
    }
    listConditions.push(
      sql`(${paymentRequests.createdAt}, ${paymentRequests.id}) < (${decoded.ts.toISOString()}::timestamptz, ${decoded.id}::uuid)`
    )
  }

  const [rows, aggregateRows] = await Promise.all([
    db
      .select()
      .from(paymentRequests)
      .where(and(...listConditions))
      .orderBy(desc(paymentRequests.createdAt), desc(paymentRequests.id))
      .limit(input.query.limit + 1),
    db
      .select({
        currency: paymentRequests.currency,
        status: paymentRequests.status,
        totalAmountMinor: sql<string>`COALESCE(SUM(${paymentRequests.amountMinor}), 0)`,
        rowCount: sql<number>`COUNT(*)::int`,
      })
      .from(paymentRequests)
      .where(and(...baseConditions))
      .groupBy(paymentRequests.currency, paymentRequests.status),
  ])

  const totalsByCurrency: PaymentRequestCurrencyTotals = {
    USD: { verifiedMinor: 0, pendingMinor: 0, count: 0 },
    KHR: { verifiedMinor: 0, pendingMinor: 0, count: 0 },
  }
  for (const agg of aggregateRows) {
    const bucket = totalsByCurrency[agg.currency]
    const rowCount = Number(agg.rowCount ?? 0)
    const totalMinor = Number(agg.totalAmountMinor ?? 0)
    bucket.count += rowCount
    if (agg.status === "verified") {
      bucket.verifiedMinor += totalMinor
    } else if (agg.status === "pending") {
      bucket.pendingMinor += totalMinor
    }
  }

  const hasMore = rows.length > input.query.limit
  const sliced = hasMore ? rows.slice(0, input.query.limit) : rows
  const last = sliced[sliced.length - 1]
  const nextCursor =
    hasMore && last
      ? encodeConversationCursor(last.createdAt.toISOString(), last.id)
      : null

  return {
    data: sliced.map(toPaymentRequest),
    meta: {
      hasMore,
      nextCursor,
      totalsByCurrency,
    },
  }
}

export async function getStorePaymentRequest(input: {
  storeId: string
  paymentRequestId: string
}): Promise<PaymentRequestDto | null> {
  const [row] = await getDb()
    .select()
    .from(paymentRequests)
    .where(
      and(
        eq(paymentRequests.id, input.paymentRequestId),
        eq(paymentRequests.storeId, input.storeId)
      )
    )
    .limit(1)

  return row ? toPaymentRequest(row) : null
}

export async function getPublicPaymentRequestByToken(
  publicToken: string
): Promise<PublicPaymentRequest | null> {
  const [row] = await getDb()
    .select({
      paymentRequest: paymentRequests,
      store: {
        name: stores.name,
        slug: stores.slug,
        logoUrl: stores.logoUrl,
        supportHandle: stores.supportHandle,
      },
    })
    .from(paymentRequests)
    .innerJoin(stores, eq(stores.id, paymentRequests.storeId))
    .where(eq(paymentRequests.publicToken, publicToken))
    .limit(1)

  if (!row) return null
  return toPublicPaymentRequest(row.paymentRequest, row.store)
}

export async function listPendingTier2PaymentRequests(
  limit = 25
): Promise<PaymentRequestDto[]> {
  const rows = await getDb()
    .select()
    .from(paymentRequests)
    .where(
      and(
        eq(paymentRequests.status, "pending"),
        eq(paymentRequests.khqrTier, "tier2"),
        sql`${paymentRequests.khqrMd5} IS NOT NULL`,
        sql`${paymentRequests.expiresAt} > NOW()`
      )
    )
    .orderBy(asc(paymentRequests.createdAt))
    .limit(limit)

  return rows.map(toPaymentRequest)
}

export async function markPaymentRequestReviewRequired(input: {
  paymentRequestId: string
  storeId?: string
  providerRaw?: Record<string, unknown>
  slipAttachmentId?: string
  auditNote?: string
}): Promise<PaymentRequestDto | null> {
  const conditions: SQL[] = [
    eq(paymentRequests.id, input.paymentRequestId),
    eq(paymentRequests.status, "pending"),
  ]
  if (input.storeId !== undefined) {
    conditions.push(eq(paymentRequests.storeId, input.storeId))
  }

  const patch: Partial<typeof paymentRequests.$inferInsert> = {
    status: "review_required",
    updatedAt: new Date(),
  }
  if (input.providerRaw !== undefined) patch.providerRaw = input.providerRaw
  if (input.slipAttachmentId !== undefined) {
    patch.slipAttachmentId = input.slipAttachmentId
  }
  if (input.auditNote !== undefined) patch.auditNote = input.auditNote

  const [updated] = await getDb()
    .update(paymentRequests)
    .set(patch)
    .where(and(...conditions))
    .returning()

  return updated ? toPaymentRequest(updated) : null
}

export async function expireDuePaymentRequests(
  limit = 100
): Promise<PaymentRequestDto[]> {
  const db = getDb()
  const now = new Date()
  const due = await db
    .select({ id: paymentRequests.id })
    .from(paymentRequests)
    .where(
      and(
        eq(paymentRequests.status, "pending"),
        lt(paymentRequests.expiresAt, now)
      )
    )
    .limit(limit)

  if (due.length === 0) return []

  const updated = await db
    .update(paymentRequests)
    .set({ status: "expired", updatedAt: now })
    .where(
      and(
        inArray(
          paymentRequests.id,
          due.map((row) => row.id)
        ),
        eq(paymentRequests.status, "pending")
      )
    )
    .returning()

  return updated.map(toPaymentRequest)
}

function isPgUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  )
}

export async function verifyPaymentRequestAtomically(input: {
  paymentRequestId: string
  storeId?: string
  source: PaymentVerificationSource
  providerTxRef?: string
  providerRaw?: Record<string, unknown>
  actorUserId?: string
  auditNote?: string
  slipAttachmentId?: string
}): Promise<{
  applied: boolean
  alreadyVerified: boolean
  paymentRequest: PaymentRequestDto
  receiptMessage: InboxMessage | null
  conversation: InboxConversation | null
  outboxEvents: OutboxEventDto[]
}> {
  const trimmedNote = input.auditNote?.trim()
  if (input.source === "staff_confirmed" && !trimmedNote) {
    throw new ChatCommerceError(
      "VALIDATION_ERROR",
      "auditNote is required when source is staff_confirmed",
      400
    )
  }
  const trimmedTxRef = input.providerTxRef?.trim() || null

  return getDb().transaction(async (tx) => {
    const lockConditions: SQL[] = [
      eq(paymentRequests.id, input.paymentRequestId),
    ]
    if (input.storeId !== undefined) {
      lockConditions.push(eq(paymentRequests.storeId, input.storeId))
    }

    const [locked] = await tx
      .select()
      .from(paymentRequests)
      .where(and(...lockConditions))
      .for("update")

    if (!locked) {
      throw new ChatCommerceError("NOT_FOUND", "Payment request not found", 404)
    }

    if (locked.status === "verified") {
      return {
        applied: false,
        alreadyVerified: true,
        paymentRequest: toPaymentRequest(locked),
        receiptMessage: null,
        conversation: null,
        outboxEvents: [],
      }
    }

    const allowedFromExpired =
      locked.status === "expired" &&
      input.source === "provider_verified" &&
      trimmedTxRef !== null
    if (
      locked.status !== "pending" &&
      locked.status !== "review_required" &&
      !allowedFromExpired
    ) {
      throw new ChatCommerceError(
        "CONFLICT",
        `Payment request in status '${locked.status}' cannot be verified`,
        409,
        { status: locked.status }
      )
    }

    if (input.slipAttachmentId) {
      const [att] = await tx
        .select({ id: messageAttachments.id })
        .from(messageAttachments)
        .where(
          and(
            eq(messageAttachments.id, input.slipAttachmentId),
            eq(messageAttachments.storeId, locked.storeId)
          )
        )
        .limit(1)
      if (!att) {
        throw new ChatCommerceError(
          "NOT_FOUND",
          "Slip attachment not found for store",
          404
        )
      }
    }

    if (trimmedTxRef) {
      const [duplicateRef] = await tx
        .select({ id: paymentRequests.id })
        .from(paymentRequests)
        .where(
          and(
            eq(paymentRequests.storeId, locked.storeId),
            eq(paymentRequests.providerTxRef, trimmedTxRef),
            ne(paymentRequests.id, locked.id)
          )
        )
        .limit(1)
      if (duplicateRef) {
        throw new ChatCommerceError(
          "CONFLICT",
          "Provider transaction reference already used for another payment request",
          409,
          { providerTxRef: trimmedTxRef }
        )
      }
    }

    const now = new Date()
    let updatedPr: PaymentRequest | undefined

    if (trimmedTxRef) {
      await tx.execute(sql`SAVEPOINT verify_pr_tx_ref`)
      try {
        const [updated] = await tx
          .update(paymentRequests)
          .set({
            status: "verified",
            verificationSource: input.source,
            providerTxRef: trimmedTxRef,
            providerRaw: input.providerRaw ?? locked.providerRaw,
            verifiedByUserId: input.actorUserId ?? locked.verifiedByUserId,
            verifiedAt: now,
            auditNote: trimmedNote ?? locked.auditNote,
            slipAttachmentId: input.slipAttachmentId ?? locked.slipAttachmentId,
            updatedAt: now,
          })
          .where(
            and(
              eq(paymentRequests.id, locked.id),
              eq(paymentRequests.storeId, locked.storeId)
            )
          )
          .returning()
        await tx.execute(sql`RELEASE SAVEPOINT verify_pr_tx_ref`)
        updatedPr = updated
      } catch (error) {
        await tx.execute(sql`ROLLBACK TO SAVEPOINT verify_pr_tx_ref`)
        if (isPgUniqueViolation(error)) {
          throw new ChatCommerceError(
            "CONFLICT",
            "Provider transaction reference already used for another payment request",
            409,
            { providerTxRef: trimmedTxRef }
          )
        }
        throw error
      }
    } else {
      const [updated] = await tx
        .update(paymentRequests)
        .set({
          status: "verified",
          verificationSource: input.source,
          providerRaw: input.providerRaw ?? locked.providerRaw,
          verifiedByUserId: input.actorUserId ?? locked.verifiedByUserId,
          verifiedAt: now,
          auditNote: trimmedNote ?? locked.auditNote,
          slipAttachmentId: input.slipAttachmentId ?? locked.slipAttachmentId,
          updatedAt: now,
        })
        .where(
          and(
            eq(paymentRequests.id, locked.id),
            eq(paymentRequests.storeId, locked.storeId)
          )
        )
        .returning()
      updatedPr = updated
    }

    if (!updatedPr) {
      throw new ChatCommerceError(
        "INTERNAL_ERROR",
        "Failed to update payment request",
        500
      )
    }

    await markOrderPaymentProofsReviewed(tx, {
      storeId: updatedPr.storeId,
      paymentRequestId: updatedPr.id,
      orderId: updatedPr.orderId,
      decision: "approved",
      actorUserId: input.actorUserId ?? null,
      reviewNote: trimmedNote ?? null,
    })

    if (updatedPr.orderId) {
      await commitOrderPayment(tx, updatedPr.orderId, {
        externalRef: trimmedTxRef ?? input.source,
        actorUserId: input.actorUserId ?? null,
      })
    }

    let finalPr = updatedPr
    let receiptMessage: InboxMessage | null = null
    let conversation: InboxConversation | null = null

    if (updatedPr.conversationId) {
      const [conv] = await tx
        .select()
        .from(conversations)
        .where(
          and(
            eq(conversations.id, updatedPr.conversationId),
            eq(conversations.storeId, updatedPr.storeId)
          )
        )
        .for("update")

      if (conv) {
        const [cust] = await tx
          .select()
          .from(customers)
          .where(
            and(
              eq(customers.id, conv.customerId),
              eq(customers.storeId, updatedPr.storeId)
            )
          )
          .limit(1)

        const receiptBody = `Payment verified: ${updatedPr.title} (${formatMinor(updatedPr.amountMinor, updatedPr.currency)})`
        const [insertedReceipt] = await tx
          .insert(messages)
          .values({
            storeId: updatedPr.storeId,
            conversationId: conv.id,
            connectionId: conv.connectionId,
            direction: "system",
            type: "receipt",
            body: receiptBody,
            metadata: {
              paymentRequestId: updatedPr.id,
              orderId: updatedPr.orderId,
              amountMinor: updatedPr.amountMinor,
              currency: updatedPr.currency,
              verificationSource: input.source,
              providerTxRef: updatedPr.providerTxRef,
              publicToken: updatedPr.publicToken,
            },
            senderUserId: input.actorUserId ?? null,
            deliveryStatus: "sent",
          })
          .returning()

        if (insertedReceipt) {
          receiptMessage = toInboxMessage(insertedReceipt, [])

          const [updatedConv] = await tx
            .update(conversations)
            .set({
              lastMessageSeq: insertedReceipt.seq,
              lastMessagePreview: buildMessagePreview("receipt", receiptBody),
              lastMessageAt: insertedReceipt.createdAt,
              updatedAt: now,
            })
            .where(
              and(
                eq(conversations.id, conv.id),
                eq(conversations.storeId, updatedPr.storeId)
              )
            )
            .returning()

          if (cust) {
            conversation = toInboxConversation(updatedConv ?? conv, cust)
          }

          const [prWithReceipt] = await tx
            .update(paymentRequests)
            .set({
              receiptMessageId: insertedReceipt.id,
              updatedAt: now,
            })
            .where(
              and(
                eq(paymentRequests.id, updatedPr.id),
                eq(paymentRequests.storeId, updatedPr.storeId)
              )
            )
            .returning()

          if (prWithReceipt) {
            finalPr = prWithReceipt
          }
        }
      }
    }

    const serializedPr = toPaymentRequest(finalPr)
    const [outboxRow] = await tx
      .insert(outboxEvents)
      .values({
        storeId: finalPr.storeId,
        eventType: "payment.verified",
        aggregateType: "payment_request",
        aggregateId: finalPr.id,
        dedupeKey: `payment_verified:${finalPr.id}`,
        payload: {
          paymentRequest: serializedPr,
          conversation,
          receiptMessage,
        },
      })
      .onConflictDoNothing({
        target: [outboxEvents.storeId, outboxEvents.dedupeKey],
      })
      .returning()

    return {
      applied: true,
      alreadyVerified: false,
      paymentRequest: serializedPr,
      receiptMessage,
      conversation,
      outboxEvents: outboxRow ? [toOutboxEvent(outboxRow)] : [],
    }
  })
}

export async function rejectPaymentRequestAtomically(input: {
  paymentRequestId: string
  storeId: string
  actorUserId: string
  reason: string
}): Promise<{
  paymentRequest: PaymentRequestDto
  orderId: string | null
}> {
  const cleanReason = input.reason.trim()
  if (cleanReason.length < 3) {
    throw new ChatCommerceError(
      "VALIDATION_ERROR",
      "Rejection reason must be at least 3 characters",
      400
    )
  }

  return getDb().transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(paymentRequests)
      .where(
        and(
          eq(paymentRequests.id, input.paymentRequestId),
          eq(paymentRequests.storeId, input.storeId)
        )
      )
      .for("update")

    if (!locked) {
      throw new ChatCommerceError("NOT_FOUND", "Payment request not found", 404)
    }
    if (
      locked.status !== "pending" &&
      locked.status !== "review_required"
    ) {
      throw new ChatCommerceError(
        "CONFLICT",
        `Payment request in status '${locked.status}' cannot be rejected`,
        409
      )
    }

    const now = new Date()
    const [updated] = await tx
      .update(paymentRequests)
      .set({
        status: "rejected",
        rejectionReason: cleanReason,
        auditNote: cleanReason,
        verifiedByUserId: input.actorUserId,
        verifiedAt: now,
        updatedAt: now,
      })
      .where(eq(paymentRequests.id, locked.id))
      .returning()

    await markOrderPaymentProofsReviewed(tx, {
      storeId: locked.storeId,
      paymentRequestId: locked.id,
      orderId: locked.orderId,
      decision: "rejected",
      actorUserId: input.actorUserId,
      reviewNote: cleanReason,
    })

    if (locked.orderId) {
      const [ord] = await tx
        .select()
        .from(orders)
        .where(
          and(eq(orders.id, locked.orderId), eq(orders.storeId, locked.storeId))
        )
        .for("update")
      if (ord && ord.paymentStatus === "awaiting_verification") {
        await tx
          .update(orders)
          .set({
            paymentStatus: "unpaid",
            rejectionReason: cleanReason,
            updatedAt: now,
          })
          .where(eq(orders.id, ord.id))
        await recordOrderStatusEvent(tx, {
          storeId: ord.storeId,
          orderId: ord.id,
          fromPaymentStatus: ord.paymentStatus,
          toPaymentStatus: "unpaid",
          fromFulfillmentStatus: ord.fulfillmentStatus,
          toFulfillmentStatus: ord.fulfillmentStatus,
          actorUserId: input.actorUserId,
          reason: `payment_proof_rejected:${cleanReason.slice(0, 120)}`,
        })
      }
    }

    return {
      paymentRequest: toPaymentRequest(updated ?? locked),
      orderId: locked.orderId,
    }
  })
}

export async function claimPendingOutboxEvents(
  limit = 25,
  workerId = "worker",
  leaseMs = 30_000
): Promise<OutboxEventDto[]> {
  const safeLimit = Math.min(200, Math.max(1, limit))
  const safeLeaseMs = Math.max(5_000, Math.trunc(leaseMs))
  // Compare against Postgres now() so microsecond defaultNow() values aren't treated as future due to JS ms truncation.
  const leaseUntil = sql`now() + (${safeLeaseMs}::bigint * interval '1 millisecond')`
  return getDb().transaction(async (tx) => {
    const pending = await tx
      .select({ id: outboxEvents.id })
      .from(outboxEvents)
      .where(
        and(
          sql`${outboxEvents.attempts} < ${outboxEvents.maxAttempts}`,
          or(
            and(
              eq(outboxEvents.status, "pending"),
              sql`${outboxEvents.nextAttemptAt} <= now()`
            ),
            and(
              eq(outboxEvents.status, "processing"),
              sql`${outboxEvents.leaseUntil} <= now()`
            )
          )
        )
      )
      .orderBy(asc(outboxEvents.createdAt))
      .limit(safeLimit)
      .for("update", { skipLocked: true })

    if (pending.length === 0) return []

    const claimed = await tx
      .update(outboxEvents)
      .set({
        status: "processing",
        lockedBy: workerId,
        leaseUntil,
        attempts: sql`${outboxEvents.attempts} + 1`,
        claimGeneration: sql`${outboxEvents.claimGeneration} + 1`,
      })
      .where(
        inArray(
          outboxEvents.id,
          pending.map((row) => row.id)
        )
      )
      .returning()

    claimed.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    return claimed.map(toOutboxEvent)
  })
}

export async function markOutboxEventProcessed(
  eventId: string,
  claimGeneration?: number
): Promise<{ applied: boolean }> {
  const conditions: SQL[] = [eq(outboxEvents.id, eventId)]
  if (claimGeneration !== undefined) {
    conditions.push(eq(outboxEvents.claimGeneration, claimGeneration))
  }
  const [updated] = await getDb()
    .update(outboxEvents)
    .set({
      status: "processed",
      processedAt: new Date(),
      leaseUntil: null,
      lockedBy: null,
      lastError: null,
    })
    .where(and(...conditions))
    .returning({ id: outboxEvents.id })
  return { applied: Boolean(updated) }
}

export async function recordOutboxEventFailure(
  eventId: string,
  errorMessage: string,
  claimGeneration?: number,
  backoffSeconds = 15
): Promise<{ applied: boolean; deadLetter: boolean }> {
  const now = new Date()
  const nextAttemptAt = new Date(
    now.getTime() + Math.max(1, Math.trunc(backoffSeconds)) * 1000
  )
  const conditions: SQL[] = [eq(outboxEvents.id, eventId)]
  if (claimGeneration !== undefined) {
    conditions.push(eq(outboxEvents.claimGeneration, claimGeneration))
  }
  const [updated] = await getDb()
    .update(outboxEvents)
    .set({
      status: sql`CASE WHEN ${outboxEvents.attempts} >= ${outboxEvents.maxAttempts} THEN 'dead_letter'::outbox_event_status ELSE 'pending'::outbox_event_status END`,
      leaseUntil: null,
      lockedBy: null,
      nextAttemptAt,
      lastError: errorMessage.slice(0, 2000),
    })
    .where(and(...conditions))
    .returning({ status: outboxEvents.status })
  return {
    applied: Boolean(updated),
    deadLetter: updated?.status === "dead_letter",
  }
}

export async function countStuckOutboxEvents(
  minAttempts = 3,
  staleMinutes = 2
): Promise<number> {
  const cutoff = new Date(Date.now() - Math.max(1, staleMinutes) * 60_000)
  const [row] = await getDb()
    .select({ count: sql<number>`count(*)::int` })
    .from(outboxEvents)
    .where(
      and(
        ne(outboxEvents.status, "processed"),
        isNull(outboxEvents.processedAt),
        or(
          gte(outboxEvents.attempts, Math.max(1, minAttempts)),
          lt(outboxEvents.createdAt, cutoff)
        )
      )
    )
  return Number(row?.count ?? 0)
}

export async function listDeadLetterOutboxEvents(options?: {
  storeId?: string
  limit?: number
  minAttempts?: number
}): Promise<OutboxEventDto[]> {
  const safeLimit = Math.min(200, Math.max(1, options?.limit ?? 50))
  const safeMinAttempts = Math.min(
    MAX_OUTBOX_ATTEMPTS,
    Math.max(1, options?.minAttempts ?? MAX_OUTBOX_ATTEMPTS)
  )
  const conditions: SQL[] = [
    isNull(outboxEvents.processedAt),
    or(
      eq(outboxEvents.status, "dead_letter"),
      gte(outboxEvents.attempts, safeMinAttempts)
    )!,
  ]
  if (options?.storeId) {
    conditions.push(eq(outboxEvents.storeId, options.storeId))
  }
  const rows = await getDb()
    .select()
    .from(outboxEvents)
    .where(and(...conditions))
    .orderBy(asc(outboxEvents.createdAt))
    .limit(safeLimit)
  return rows.map(toOutboxEvent)
}

export async function requeueDeadLetterOutboxEvents(options?: {
  ids?: string[]
  storeId?: string
  limit?: number
}): Promise<OutboxEventDto[]> {
  if (options?.ids && options.ids.length === 0) return []
  const safeLimit = Math.min(200, Math.max(1, options?.limit ?? 50))
  return getDb().transaction(async (tx) => {
    const conditions: SQL[] = [
      isNull(outboxEvents.processedAt),
      or(
        eq(outboxEvents.status, "dead_letter"),
        gte(outboxEvents.attempts, MAX_OUTBOX_ATTEMPTS)
      )!,
    ]
    if (options?.storeId) {
      conditions.push(eq(outboxEvents.storeId, options.storeId))
    }
    if (options?.ids && options.ids.length > 0) {
      conditions.push(inArray(outboxEvents.id, options.ids))
    }
    const targets = await tx
      .select({ id: outboxEvents.id })
      .from(outboxEvents)
      .where(and(...conditions))
      .orderBy(asc(outboxEvents.createdAt))
      .limit(safeLimit)
      .for("update", { skipLocked: true })

    if (targets.length === 0) return []

    const updated = await tx
      .update(outboxEvents)
      .set({
        status: "pending",
        attempts: 0,
        leaseUntil: null,
        lockedBy: null,
        nextAttemptAt: new Date(),
        lastError: null,
      })
      .where(
        inArray(
          outboxEvents.id,
          targets.map((row) => row.id)
        )
      )
      .returning()

    updated.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    return updated.map(toOutboxEvent)
  })
}
