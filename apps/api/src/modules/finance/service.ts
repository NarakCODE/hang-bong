import { randomBytes } from "node:crypto"
import { Readable } from "node:stream"
import { and, desc, eq } from "drizzle-orm"

import {
  ERROR_CODES,
  type CodStatusPatchBody,
  type CreateDeliveryZoneBody,
  type Currency,
  type FinanceExportQuery,
  type OrderRefundBody,
  type PatchDeliveryZoneBody,
  type PaywayCallbackBody,
  type PaywayCheckoutBody,
  type PaywayCheckoutResponse,
  type ReconciliationQuery,
  type UpsertStorePaywayConfigBody,
} from "@hangbong/contracts"
import {
  CommerceError,
  createDeliveryZone,
  createPaywayTransaction,
  deleteDeliveryZone,
  deriveUnifiedOrderStatus,
  getDb,
  getStorePaywayConfigDto,
  getStorePaywayCredentials,
  getStoreReconciliation,
  listDeliveryZones,
  listFinanceTransactionsChunk,
  orders,
  paymentTransactions,
  recordPaywayRefund,
  resolvePaywayClient,
  settlePaywayTransactionByTranId,
  updateDeliveryZone,
  updateOrderCodStatus,
  upsertStorePaywayConfig,
  verifyPaymentRequestAtomically,
  verifyPaywayCallbackHash,
} from "@hangbong/db"

import { env } from "../../env.js"
import { AppError } from "../../lib/errors.js"
import { publishStoreOrderEvent } from "../../lib/order-events.js"
import { dispatchOutboxEventsForPayment } from "../inbox/chat-commerce-service.js"
import { notifyOrderPaidEffects, presentOrderByRow } from "../orders/service.js"
import { loadStore, publishStoreCacheInvalidation } from "../stores/service.js"

import {
  buildFinanceExportFilename,
  buildFinanceXlsxBuffer,
  formatFinanceCsvHeader,
  formatFinanceCsvRow,
  resolveFinanceDateRange,
  toFinanceExportRow,
  type FinanceExportRow,
} from "./export-pure.js"
import {
  computeCheckoutChargeMinor,
  isPaywayApprovedStatus,
  isPaywayFailedStatus,
  resolvePaywayCallbackSecret,
  serializePaymentTransactionDto,
} from "./payway-pure.js"

const db = getDb()

function generatePaywayTranId(prefix: string = "HB"): string {
  return `${prefix}${Date.now().toString(36).toUpperCase()}${randomBytes(4).toString("hex").toUpperCase()}`
}

function mapFinanceError(error: unknown): never {
  if (error instanceof CommerceError) {
    if (error.code === "NOT_FOUND") {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, error.message, error.details)
    }
    if (
      error.code === "INVALID_REFUND_AMOUNT" ||
      error.code === "VALIDATION_ERROR"
    ) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        error.message,
        error.details
      )
    }
    if (error.code === "CONFLICT") {
      throw new AppError(ERROR_CODES.CONFLICT, 409, error.message, error.details)
    }
  }
  throw error
}

export async function getStorePaywayConfig(storeId: string) {
  await loadStore(storeId)
  return getStorePaywayConfigDto(storeId)
}

export async function saveStorePaywayConfig(
  storeId: string,
  body: UpsertStorePaywayConfigBody
) {
  const { store } = await loadStore(storeId)
  const saved = await upsertStorePaywayConfig(storeId, body)
  publishStoreCacheInvalidation(storeId, store.slug)
  return saved
}

export async function listStoreDeliveryZones(storeId: string) {
  await loadStore(storeId)
  return listDeliveryZones(storeId)
}

export async function createStoreDeliveryZone(
  storeId: string,
  body: CreateDeliveryZoneBody
) {
  const { store } = await loadStore(storeId)
  const created = await createDeliveryZone(storeId, body)
  publishStoreCacheInvalidation(storeId, store.slug)
  return created
}

export async function updateStoreDeliveryZone(
  storeId: string,
  zoneId: string,
  body: PatchDeliveryZoneBody
) {
  const { store } = await loadStore(storeId)
  const updated = await updateDeliveryZone(storeId, zoneId, body)
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Delivery zone not found")
  }
  publishStoreCacheInvalidation(storeId, store.slug)
  return updated
}

export async function deleteStoreDeliveryZone(storeId: string, zoneId: string) {
  const { store } = await loadStore(storeId)
  const deleted = await deleteDeliveryZone(storeId, zoneId)
  if (!deleted) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Delivery zone not found")
  }
  publishStoreCacheInvalidation(storeId, store.slug)
  return { id: zoneId, deleted: true as const }
}

export async function initiatePaywayCheckout(
  storeId: string,
  body: PaywayCheckoutBody,
  options?: {
    paymentRequestId?: string
    amountMinorOverride?: number
    currencyOverride?: Currency
    customerIdOverride?: string | null
  }
): Promise<PaywayCheckoutResponse> {
  const { store } = await loadStore(storeId)
  const creds = await getStorePaywayCredentials(storeId)

  if (
    creds.environment === "production" &&
    (!creds.merchantId || !creds.apiKey)
  ) {
    throw new AppError(
      ERROR_CODES.PAYMENT_NOT_CONFIGURED,
      409,
      "Configure ABA PayWay credentials before creating checkouts"
    )
  }

  let order: typeof orders.$inferSelect | null = null
  if (body.orderId) {
    const [found] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, body.orderId), eq(orders.storeId, storeId)))
      .limit(1)
    if (!found) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order not found")
    }
    const unified = deriveUnifiedOrderStatus(
      found.paymentStatus,
      found.fulfillmentStatus
    )
    if (
      unified === "cancelled" ||
      unified === "expired" ||
      unified === "rejected" ||
      unified === "refunded"
    ) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        `Order cannot accept payment in status ${unified}`
      )
    }
    order = found
  }

  const orderRemainingMinor = order
    ? Math.max(0, order.totalMinor - order.paidMinor)
    : undefined
  const chargeMinor = computeCheckoutChargeMinor({
    requestedAmountMinor: options?.amountMinorOverride ?? body.amountMinor,
    txType: body.txType,
    orderRemainingMinor,
    allowDeposits: creds.allowDeposits,
    defaultDepositPercent: creds.defaultDepositPercent,
  })

  if (chargeMinor === null || chargeMinor <= 0) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      order
        ? "Invalid payment amount or order already paid in full"
        : "amountMinor is required when orderId is omitted"
    )
  }

  const currency = (options?.currencyOverride ??
    order?.currency ??
    store.currency) as Currency
  const tranId = generatePaywayTranId()
  const client = resolvePaywayClient({
    environment: creds.environment,
    merchantId: creds.merchantId,
    apiKey: creds.apiKey,
    baseUrl: env.PAYWAY_API_BASE_URL,
    mockMode: env.PAYWAY_MOCK_MODE,
  })

  const checkout = await client.createCheckout({
    tranId,
    amountMinor: chargeMinor,
    currency,
    paymentOption: body.paymentOption,
    returnUrl: body.returnUrl,
    cancelUrl: body.cancelUrl,
    itemsSummary: order?.orderNumber ?? store.name,
    returnParams: options?.paymentRequestId
      ? JSON.stringify({ paymentRequestId: options.paymentRequestId })
      : undefined,
  })

  if (checkout.status === "error") {
    throw new AppError(
      ERROR_CODES.PAYMENT_QR_FAILED,
      502,
      checkout.errorMessage ?? "ABA PayWay checkout failed"
    )
  }

  const expiresAt = order?.expiresAt ?? new Date(Date.now() + 15 * 60_000)
  const txRow = await createPaywayTransaction({
    storeId,
    orderId: order?.id ?? null,
    customerId: options?.customerIdOverride ?? order?.customerId ?? null,
    purpose: "order",
    method: "aba_payway",
    provider: "aba_payway",
    tranId,
    txType: body.txType,
    paymentOption: body.paymentOption,
    amountMinor: chargeMinor,
    currency,
    exchangeRateKhr: order?.exchangeRateKhr ?? creds.usdToKhrRate,
    khqrString: checkout.khqrString,
    abapayDeeplink: checkout.abapayDeeplink,
    checkoutUrl: checkout.checkoutUrl,
    expiresAt,
    rawJson: {
      ...checkout.raw,
      ...(options?.paymentRequestId
        ? { paymentRequestId: options.paymentRequestId }
        : {}),
    },
  })

  return {
    transactionId: txRow.id,
    tranId,
    orderId: txRow.orderId,
    provider: "aba_payway",
    paymentOption: body.paymentOption,
    txType: body.txType,
    amountMinor: chargeMinor,
    currency,
    exchangeRateKhr: txRow.exchangeRateKhr ?? creds.usdToKhrRate,
    khqrString: checkout.khqrString,
    abapayDeeplink: checkout.abapayDeeplink,
    checkoutUrl: checkout.checkoutUrl,
    status: "pending",
    expiresAt: expiresAt.toISOString(),
  }
}

export async function handlePaywayCallback(body: PaywayCallbackBody): Promise<{
  ok: true
  tranId: string
  settled: boolean
}> {
  const [txRow] = await db
    .select()
    .from(paymentTransactions)
    .where(
      and(
        eq(paymentTransactions.provider, "aba_payway"),
        eq(paymentTransactions.tranId, body.tran_id)
      )
    )
    .limit(1)

  if (!txRow) {
    throw new AppError(
      ERROR_CODES.NOT_FOUND,
      404,
      "Payment transaction not found"
    )
  }

  const creds = await getStorePaywayCredentials(txRow.storeId)
  const secret = resolvePaywayCallbackSecret({
    configuredApiKey: creds.apiKey,
    environment: creds.environment,
    nodeEnv: env.NODE_ENV,
    mockMode: env.PAYWAY_MOCK_MODE,
  })

  if (
    !secret ||
    !body.hash ||
    !verifyPaywayCallbackHash({
      tranId: body.tran_id,
      status: body.status,
      apv: body.apv,
      hash: body.hash,
      apiKey: secret,
    })
  ) {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "Invalid PayWay callback signature"
    )
  }

  if (isPaywayApprovedStatus(body.status)) {
    let settled: Awaited<ReturnType<typeof settlePaywayTransactionByTranId>>
    try {
      settled = await settlePaywayTransactionByTranId({
        tranId: body.tran_id,
        provider: "aba_payway",
        externalRef: body.apv ?? body.tran_id,
        callbackPayload: body as Record<string, unknown>,
      })
    } catch (error) {
      mapFinanceError(error)
    }

    if (!settled.alreadySettled) {
      if (settled.order) {
        await notifyOrderPaidEffects(settled.order, {
          methodLabel: "ABA PayWay",
        })
      }

      const raw = txRow.rawJson as { paymentRequestId?: unknown } | null
      const paymentRequestId =
        typeof raw?.paymentRequestId === "string"
          ? raw.paymentRequestId
          : undefined
      if (paymentRequestId) {
        try {
          const verified = await verifyPaymentRequestAtomically({
            storeId: txRow.storeId,
            paymentRequestId,
            source: "provider_verified",
            providerTxRef: body.apv ?? body.tran_id,
            providerRaw: body as Record<string, unknown>,
          })
          if (verified.applied && verified.outboxEvents.length > 0) {
            await dispatchOutboxEventsForPayment(verified.outboxEvents)
          }
        } catch {
          // Best-effort payment request sync; order settlement already committed.
        }
      }
    }

    return { ok: true, tranId: body.tran_id, settled: true }
  }

  if (isPaywayFailedStatus(body.status) && txRow.status === "pending") {
    await db
      .update(paymentTransactions)
      .set({
        status: "failed",
        callbackPayloadJson: body as Record<string, unknown>,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(paymentTransactions.id, txRow.id),
          eq(paymentTransactions.status, "pending")
        )
      )
  }

  return {
    ok: true,
    tranId: body.tran_id,
    settled: txRow.status === "succeeded",
  }
}

export async function refundStoreOrder(
  storeId: string,
  orderId: string,
  actorUserId: string,
  body: OrderRefundBody
) {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.storeId, storeId)))
    .limit(1)

  if (!order) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order not found")
  }

  const effectivePaid =
    order.paidMinor > 0
      ? order.paidMinor
      : order.paidAt !== null
        ? order.totalMinor
        : 0
  const refundableMinor = Math.max(0, effectivePaid - order.refundedMinor)
  const refundAmount = body.amountMinor ?? refundableMinor
  if (refundAmount <= 0 || refundAmount > refundableMinor) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Refund amount exceeds refundable balance",
      { refundableMinor, requestedMinor: refundAmount }
    )
  }

  const [parentTx] = await db
    .select()
    .from(paymentTransactions)
    .where(
      and(
        eq(paymentTransactions.storeId, storeId),
        eq(paymentTransactions.orderId, orderId),
        eq(paymentTransactions.provider, "aba_payway"),
        eq(paymentTransactions.status, "succeeded")
      )
    )
    .orderBy(desc(paymentTransactions.settledAt), desc(paymentTransactions.createdAt))
    .limit(1)

  let refundTranId = generatePaywayTranId("REF")
  let providerRaw: Record<string, unknown> | null = null

  if (parentTx?.tranId && order.paymentMethod === "aba_payway") {
    const creds = await getStorePaywayCredentials(storeId)
    const client = resolvePaywayClient({
      environment: creds.environment,
      merchantId: creds.merchantId,
      apiKey: creds.apiKey,
      baseUrl: env.PAYWAY_API_BASE_URL,
      mockMode: env.PAYWAY_MOCK_MODE,
    })
    const refundRes = await client.refundTransaction({
      tranId: parentTx.tranId,
      amountMinor: refundAmount,
      currency: order.currency as Currency,
      reason: body.reason,
    })
    if (!refundRes.ok) {
      throw new AppError(
        ERROR_CODES.PAYMENT_QR_FAILED,
        502,
        refundRes.message ?? "ABA PayWay refund rejected"
      )
    }
    if (refundRes.refundRef) {
      refundTranId = refundRes.refundRef
    }
    providerRaw = refundRes.raw
  }

  let result: Awaited<ReturnType<typeof recordPaywayRefund>>
  try {
    result = await recordPaywayRefund({
      storeId,
      orderId,
      amountMinor: refundAmount,
      reason: body.reason,
      actorUserId,
      tranId: refundTranId,
      parentTransactionId: parentTx?.id ?? null,
      rawJson: providerRaw,
    })
  } catch (error) {
    mapFinanceError(error)
  }

  publishStoreOrderEvent(storeId, {
    type: "updated",
    orderId: result.order.id,
    orderNumber: result.order.orderNumber,
    status: deriveUnifiedOrderStatus(
      result.order.paymentStatus,
      result.order.fulfillmentStatus
    ),
  })

  return {
    order: await presentOrderByRow(result.order),
    transaction: serializePaymentTransactionDto(result.transaction),
  }
}

export async function patchOrderCodStatus(
  storeId: string,
  orderId: string,
  actorUserId: string,
  body: CodStatusPatchBody
) {
  let result: Awaited<ReturnType<typeof updateOrderCodStatus>>
  try {
    result = await updateOrderCodStatus({
      storeId,
      orderId,
      codStatus: body.codStatus,
      actorUserId,
      note: body.note,
    })
  } catch (error) {
    mapFinanceError(error)
  }

  if (body.codStatus === "collected") {
    await notifyOrderPaidEffects(result.order, {
      actorUserId,
      methodLabel: "COD",
    })
  } else {
    publishStoreOrderEvent(storeId, {
      type: "updated",
      orderId: result.order.id,
      orderNumber: result.order.orderNumber,
      status: deriveUnifiedOrderStatus(
        result.order.paymentStatus,
        result.order.fulfillmentStatus
      ),
    })
  }

  return {
    order: await presentOrderByRow(result.order),
    transaction: result.transaction
      ? serializePaymentTransactionDto(result.transaction)
      : null,
  }
}

export async function listOrderPaymentTransactions(
  storeId: string,
  orderId: string
) {
  const [order] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.storeId, storeId)))
    .limit(1)
  if (!order) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order not found")
  }

  const rows = await db
    .select()
    .from(paymentTransactions)
    .where(
      and(
        eq(paymentTransactions.storeId, storeId),
        eq(paymentTransactions.orderId, orderId)
      )
    )
    .orderBy(desc(paymentTransactions.createdAt), desc(paymentTransactions.id))

  return rows.map(serializePaymentTransactionDto)
}

export async function getStoreFinanceReconciliation(
  storeId: string,
  query: ReconciliationQuery
) {
  await loadStore(storeId)
  const range = resolveFinanceDateRange(query.from, query.to)
  return getStoreReconciliation(storeId, {
    from: range.from,
    to: range.to,
    paymentMethod: query.paymentMethod,
  })
}

async function* iterateFinanceExportRows(
  storeId: string,
  from: string,
  to: string
): AsyncGenerator<FinanceExportRow> {
  let cursor: { createdAt: Date; id: string } | undefined
  while (true) {
    const chunk = await listFinanceTransactionsChunk(storeId, {
      from,
      to,
      cursor,
      limit: 500,
    })
    if (chunk.length === 0) break
    for (const row of chunk) {
      yield toFinanceExportRow(row)
    }
    const last = chunk.at(-1)
    if (!last || chunk.length < 500) break
    cursor = { createdAt: last.createdAt, id: last.id }
  }
}

export async function prepareFinanceExport(
  storeId: string,
  query: FinanceExportQuery
): Promise<{
  filename: string
  contentType: string
  body: Readable | Buffer
}> {
  await loadStore(storeId)
  const { from, to } = resolveFinanceDateRange(query.from, query.to)
  const filename = buildFinanceExportFilename(from, to, query.format)

  if (query.format === "csv") {
    const stream = Readable.from(
      (async function* () {
        yield formatFinanceCsvHeader()
        for await (const row of iterateFinanceExportRows(storeId, from, to)) {
          yield formatFinanceCsvRow(row)
        }
      })()
    )
    return {
      filename,
      contentType: "text/csv; charset=utf-8",
      body: stream,
    }
  }

  const rows: FinanceExportRow[] = []
  for await (const row of iterateFinanceExportRows(storeId, from, to)) {
    rows.push(row)
  }
  return {
    filename,
    contentType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    body: buildFinanceXlsxBuffer(rows),
  }
}
