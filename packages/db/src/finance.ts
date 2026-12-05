import { randomBytes } from "node:crypto"
import { and, asc, desc, eq, gte, lt, lte, or, sql, type SQL } from "drizzle-orm"

import {
  DEFAULT_USD_TO_KHR_RATE,
  type CodStatus,
  type CreateDeliveryZoneBody,
  type Currency,
  type DeliveryZoneDto,
  type PatchDeliveryZoneBody,
  type PaymentProvider,
  type PaymentTxType,
  type PaywayEnvironment,
  type PaywayMethod,
  type PaywayOption,
  type ReconciliationResponse,
  type SettlementSummaryRow,
  type StorePaywayConfigDto,
  type UpsertStorePaywayConfigBody,
} from "@hangbong/contracts"

import { getDb, type Database, type Transaction } from "./client.js"
import {
  CommerceError,
  commitOrderReservations,
  recordOrderStatusEvent,
} from "./commerce.js"
import { decryptSecret, encryptSecret } from "./crypto.js"
import {
  deliveryZones,
  orders,
  organizationMembers,
  organizations,
  paymentTransactions,
  settlementLogs,
  storePaymentConfigs,
  type DeliveryZone,
  type Order,
  type PaymentTransaction,
  type StorePaymentConfig,
} from "./schema.js"

const DEFAULT_ENABLED_PAYWAY_METHODS: PaywayMethod[] = [
  "khqr",
  "abapay",
  "cod",
]

function maskMerchantId(merchantId: string | null): string | null {
  const trimmed = merchantId?.trim() ?? ""
  if (!trimmed) return null
  if (trimmed.length <= 4) return `****${trimmed}`
  return `${"*".repeat(Math.max(4, trimmed.length - 4))}${trimmed.slice(-4)}`
}

export function toDeliveryZoneDto(row: DeliveryZone): DeliveryZoneDto {
  return {
    id: row.id,
    storeId: row.storeId,
    name: row.name,
    nameKm: row.nameKm,
    feeMinor: row.feeMinor,
    freeShippingThresholdMinor: row.freeShippingThresholdMinor,
    sortOrder: row.sortOrder,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toStorePaywayConfigDto(
  storeId: string,
  row: StorePaymentConfig | undefined
): StorePaywayConfigDto {
  if (!row) {
    return {
      storeId,
      provider: "aba_payway",
      environment: "sandbox",
      hasMerchantId: false,
      hasApiKey: false,
      hasRsaPublicKey: false,
      merchantIdMask: null,
      configured: false,
      enabledMethods: [...DEFAULT_ENABLED_PAYWAY_METHODS],
      usdToKhrRate: DEFAULT_USD_TO_KHR_RATE,
      allowDeposits: false,
      defaultDepositPercent: 30,
      updatedAt: new Date(0).toISOString(),
    }
  }

  let merchantIdMask: string | null = null
  if (row.merchantIdEncrypted) {
    try {
      merchantIdMask = maskMerchantId(decryptSecret(row.merchantIdEncrypted))
    } catch {
      merchantIdMask = "****"
    }
  }
  const hasMerchantId = Boolean(row.merchantIdEncrypted)
  const hasApiKey = Boolean(row.apiKeyEncrypted)

  return {
    storeId: row.storeId,
    provider: row.provider as PaymentProvider,
    environment: row.environment as PaywayEnvironment,
    hasMerchantId,
    hasApiKey,
    hasRsaPublicKey: Boolean(row.rsaPublicKeyEncrypted),
    merchantIdMask,
    configured: hasMerchantId && hasApiKey,
    enabledMethods: (row.enabledMethods ?? []) as PaywayMethod[],
    usdToKhrRate: row.usdToKhrRate,
    allowDeposits: row.allowDeposits,
    defaultDepositPercent: row.defaultDepositPercent,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function ensureDefaultOrganizationForStore(
  executor: Transaction | Database,
  input: {
    userId: string
    storeName: string
    storeSlug: string
    billingEmail?: string | null
  }
): Promise<{ organizationId: string }> {
  const [existingSlug] = await executor
    .select({ id: organizations.id })
    .from(organizations)
    .where(
      and(
        eq(organizations.slug, input.storeSlug),
        sql`${organizations.deletedAt} IS NULL`
      )
    )
    .limit(1)

  const slug = existingSlug
    ? `${input.storeSlug}-${randomBytes(3).toString("hex")}`
    : input.storeSlug

  const [org] = await executor
    .insert(organizations)
    .values({
      name: input.storeName,
      slug,
      ownerUserId: input.userId,
      billingEmail: input.billingEmail ?? null,
      plan: "starter",
    })
    .returning({ id: organizations.id })

  if (!org) {
    throw new CommerceError("INTERNAL", "Failed to create default organization")
  }

  await executor
    .insert(organizationMembers)
    .values({
      organizationId: org.id,
      userId: input.userId,
      role: "org_owner",
    })
    .onConflictDoNothing({
      target: [
        organizationMembers.organizationId,
        organizationMembers.userId,
      ],
    })

  return { organizationId: org.id }
}

export async function getStorePaywayConfigDto(
  storeId: string
): Promise<StorePaywayConfigDto> {
  const [row] = await getDb()
    .select()
    .from(storePaymentConfigs)
    .where(eq(storePaymentConfigs.storeId, storeId))
    .limit(1)
  return toStorePaywayConfigDto(storeId, row)
}

export async function getStorePaywayCredentials(storeId: string): Promise<{
  environment: PaywayEnvironment
  merchantId: string | null
  apiKey: string | null
  rsaPublicKey: string | null
  usdToKhrRate: number
  enabledMethods: PaywayMethod[]
  allowDeposits: boolean
  defaultDepositPercent: number
}> {
  const [row] = await getDb()
    .select()
    .from(storePaymentConfigs)
    .where(eq(storePaymentConfigs.storeId, storeId))
    .limit(1)

  if (!row) {
    return {
      environment: "sandbox",
      merchantId: null,
      apiKey: null,
      rsaPublicKey: null,
      usdToKhrRate: DEFAULT_USD_TO_KHR_RATE,
      enabledMethods: [...DEFAULT_ENABLED_PAYWAY_METHODS],
      allowDeposits: false,
      defaultDepositPercent: 30,
    }
  }

  return {
    environment: row.environment as PaywayEnvironment,
    merchantId: row.merchantIdEncrypted
      ? decryptSecret(row.merchantIdEncrypted)
      : null,
    apiKey: row.apiKeyEncrypted ? decryptSecret(row.apiKeyEncrypted) : null,
    rsaPublicKey: row.rsaPublicKeyEncrypted
      ? decryptSecret(row.rsaPublicKeyEncrypted)
      : null,
    usdToKhrRate: row.usdToKhrRate,
    enabledMethods: (row.enabledMethods ?? []) as PaywayMethod[],
    allowDeposits: row.allowDeposits,
    defaultDepositPercent: row.defaultDepositPercent,
  }
}

function resolveUpdatedEncryptedSecret(
  incoming: string | null | undefined,
  existing: string | null | undefined
): string | null {
  if (incoming === null) return null
  if (typeof incoming === "string" && incoming.trim().length > 0) {
    return encryptSecret(incoming.trim())
  }
  return existing ?? null
}

export async function upsertStorePaywayConfig(
  storeId: string,
  input: UpsertStorePaywayConfigBody
): Promise<StorePaywayConfigDto> {
  const db = getDb()
  const [existing] = await db
    .select()
    .from(storePaymentConfigs)
    .where(eq(storePaymentConfigs.storeId, storeId))
    .limit(1)

  const merchantIdEncrypted = resolveUpdatedEncryptedSecret(
    input.merchantId,
    existing?.merchantIdEncrypted
  )
  const apiKeyEncrypted = resolveUpdatedEncryptedSecret(
    input.apiKey,
    existing?.apiKeyEncrypted
  )
  const rsaPublicKeyEncrypted = resolveUpdatedEncryptedSecret(
    input.rsaPublicKey,
    existing?.rsaPublicKeyEncrypted
  )
  const now = new Date()

  const [saved] = await db
    .insert(storePaymentConfigs)
    .values({
      storeId,
      provider: "aba_payway",
      environment: input.environment,
      merchantIdEncrypted,
      apiKeyEncrypted,
      rsaPublicKeyEncrypted,
      enabledMethods: input.enabledMethods,
      usdToKhrRate: input.usdToKhrRate,
      allowDeposits: input.allowDeposits,
      defaultDepositPercent: input.defaultDepositPercent,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: storePaymentConfigs.storeId,
      set: {
        environment: input.environment,
        merchantIdEncrypted,
        apiKeyEncrypted,
        rsaPublicKeyEncrypted,
        enabledMethods: input.enabledMethods,
        usdToKhrRate: input.usdToKhrRate,
        allowDeposits: input.allowDeposits,
        defaultDepositPercent: input.defaultDepositPercent,
        updatedAt: now,
      },
    })
    .returning()

  return toStorePaywayConfigDto(storeId, saved)
}

export async function listDeliveryZones(
  storeId: string,
  opts?: { activeOnly?: boolean }
): Promise<DeliveryZoneDto[]> {
  const conditions: SQL[] = [eq(deliveryZones.storeId, storeId)]
  if (opts?.activeOnly) {
    conditions.push(eq(deliveryZones.active, true))
  }
  const rows = await getDb()
    .select()
    .from(deliveryZones)
    .where(and(...conditions))
    .orderBy(asc(deliveryZones.sortOrder), asc(deliveryZones.createdAt))

  return rows.map(toDeliveryZoneDto)
}

export async function createDeliveryZone(
  storeId: string,
  input: CreateDeliveryZoneBody
): Promise<DeliveryZoneDto> {
  const [row] = await getDb()
    .insert(deliveryZones)
    .values({
      storeId,
      name: input.name,
      nameKm: input.nameKm ?? "",
      feeMinor: input.feeMinor,
      freeShippingThresholdMinor: input.freeShippingThresholdMinor ?? null,
      sortOrder: input.sortOrder ?? 0,
      active: input.active ?? true,
    })
    .returning()

  if (!row) {
    throw new CommerceError("INTERNAL", "Failed to create delivery zone")
  }
  return toDeliveryZoneDto(row)
}

export async function updateDeliveryZone(
  storeId: string,
  zoneId: string,
  input: PatchDeliveryZoneBody
): Promise<DeliveryZoneDto | null> {
  const patch: Partial<typeof deliveryZones.$inferInsert> = {
    updatedAt: new Date(),
  }
  if (input.name !== undefined) patch.name = input.name
  if (input.nameKm !== undefined) patch.nameKm = input.nameKm
  if (input.feeMinor !== undefined) patch.feeMinor = input.feeMinor
  if (input.freeShippingThresholdMinor !== undefined) {
    patch.freeShippingThresholdMinor = input.freeShippingThresholdMinor
  }
  if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder
  if (input.active !== undefined) patch.active = input.active

  const [row] = await getDb()
    .update(deliveryZones)
    .set(patch)
    .where(
      and(eq(deliveryZones.id, zoneId), eq(deliveryZones.storeId, storeId))
    )
    .returning()

  return row ? toDeliveryZoneDto(row) : null
}

export async function deleteDeliveryZone(
  storeId: string,
  zoneId: string
): Promise<boolean> {
  const [deleted] = await getDb()
    .delete(deliveryZones)
    .where(
      and(eq(deliveryZones.id, zoneId), eq(deliveryZones.storeId, storeId))
    )
    .returning({ id: deliveryZones.id })

  return Boolean(deleted)
}

export async function createPaywayTransaction(input: {
  storeId: string
  orderId?: string | null
  paymentRequestId?: string | null
  customerId?: string | null
  walletId?: string | null
  purpose?: "order" | "wallet_topup"
  method?: "khqr_direct" | "aba_payway" | "cod" | "wallet"
  provider?: PaymentProvider
  environment?: PaywayEnvironment
  merchantAccountRef?: string | null
  tranId: string
  txType?: PaymentTxType
  paymentOption: PaywayOption
  amountMinor: number
  currency: Currency
  settlementAmountMinor?: number | null
  settlementCurrency?: Currency | null
  exchangeRateKhr: number
  khqrString?: string | null
  abapayDeeplink?: string | null
  checkoutUrl?: string | null
  expiresAt?: Date | null
  rawJson?: Record<string, unknown> | null
}): Promise<PaymentTransaction> {
  const [row] = await getDb()
    .insert(paymentTransactions)
    .values({
      storeId: input.storeId,
      orderId: input.orderId ?? null,
      paymentRequestId: input.paymentRequestId ?? null,
      customerId: input.customerId ?? null,
      walletId: input.walletId ?? null,
      purpose: input.purpose ?? "order",
      method: input.method ?? "aba_payway",
      provider: input.provider ?? "aba_payway",
      environment: input.environment ?? "production",
      merchantAccountRef: input.merchantAccountRef ?? null,
      tranId: input.tranId,
      txType: input.txType ?? "full",
      paymentOption: input.paymentOption,
      exchangeRateKhr: input.exchangeRateKhr,
      amountMinor: input.amountMinor,
      currency: input.currency,
      settlementAmountMinor: input.settlementAmountMinor ?? null,
      settlementCurrency: input.settlementCurrency ?? null,
      status: "pending",
      khqrString: input.khqrString ?? null,
      abapayDeeplink: input.abapayDeeplink ?? null,
      checkoutUrl: input.checkoutUrl ?? null,
      expiresAt: input.expiresAt ?? null,
      rawJson: input.rawJson ?? null,
    })
    .returning()

  if (!row) {
    throw new CommerceError("INTERNAL", "Failed to create PayWay transaction")
  }
  return row
}

export async function settlePaywayTransactionByTranId(input: {
  tranId: string
  storeId?: string
  provider?: PaymentProvider
  environment?: PaywayEnvironment
  expectedAmountMinor?: number
  expectedCurrency?: Currency
  externalRef?: string | null
  callbackPayload?: Record<string, unknown> | null
  settledAt?: Date
}): Promise<{
  alreadySettled: boolean
  transaction: PaymentTransaction
  order: Order | null
}> {
  const provider = input.provider ?? "aba_payway"
  const now = input.settledAt ?? new Date()

  return getDb().transaction(async (tx) => {
    const findConditions: SQL[] = [
      eq(paymentTransactions.provider, provider),
      eq(paymentTransactions.tranId, input.tranId),
    ]
    if (input.storeId !== undefined) {
      findConditions.push(eq(paymentTransactions.storeId, input.storeId))
    }
    if (input.environment !== undefined) {
      findConditions.push(eq(paymentTransactions.environment, input.environment))
    }
    const [peek] = await tx
      .select({
        id: paymentTransactions.id,
        storeId: paymentTransactions.storeId,
        orderId: paymentTransactions.orderId,
      })
      .from(paymentTransactions)
      .where(and(...findConditions))
      .limit(1)

    if (!peek) {
      throw new CommerceError("NOT_FOUND", "Payment transaction not found")
    }

    // Global lock order: orders -> payment_transactions
    let lockedOrder: Order | null = null
    if (peek.orderId) {
      const [ord] = await tx
        .select()
        .from(orders)
        .where(
          and(eq(orders.id, peek.orderId), eq(orders.storeId, peek.storeId))
        )
        .for("update")
      lockedOrder = ord ?? null
    }

    const [txRow] = await tx
      .select()
      .from(paymentTransactions)
      .where(
        and(
          eq(paymentTransactions.id, peek.id),
          eq(paymentTransactions.storeId, peek.storeId)
        )
      )
      .for("update")

    if (!txRow) {
      throw new CommerceError("NOT_FOUND", "Payment transaction not found")
    }

    if (
      input.expectedCurrency !== undefined &&
      input.expectedCurrency !== txRow.currency
    ) {
      throw new CommerceError("PAYMENT_CURRENCY_MISMATCH", "Currency mismatch", {
        expected: txRow.currency,
        actual: input.expectedCurrency,
      })
    }
    if (
      input.expectedAmountMinor !== undefined &&
      input.expectedAmountMinor < txRow.amountMinor
    ) {
      throw new CommerceError("PAYMENT_AMOUNT_MISMATCH", "Amount mismatch", {
        expectedMinor: txRow.amountMinor,
        actualMinor: input.expectedAmountMinor,
      })
    }

    if (txRow.status === "succeeded") {
      return {
        alreadySettled: true,
        transaction: txRow,
        order: lockedOrder,
      }
    }

    const [updatedTx] = await tx
      .update(paymentTransactions)
      .set({
        status: "succeeded",
        externalRef: input.externalRef ?? txRow.externalRef ?? input.tranId,
        callbackPayloadJson:
          input.callbackPayload ?? txRow.callbackPayloadJson ?? null,
        settledAt: now,
        updatedAt: now,
      })
      .where(eq(paymentTransactions.id, txRow.id))
      .returning()

    let updatedOrder: Order | null = null
    if (txRow.orderId) {
      const [order] = await tx
        .select()
        .from(orders)
        .where(
          and(eq(orders.id, txRow.orderId), eq(orders.storeId, txRow.storeId))
        )
        .for("update")

      if (!order) {
        throw new CommerceError("NOT_FOUND", "Order not found")
      }

      const nextPaidMinor = order.paidMinor + txRow.amountMinor
      const isFullyPaid = nextPaidMinor >= order.totalMinor

      if (isFullyPaid) {
        if (
          order.paymentStatus === "unpaid" ||
          order.paymentStatus === "awaiting_verification" ||
          order.paymentStatus === "partially_paid"
        ) {
          await commitOrderReservations(tx, order, now)
        }
        const [savedOrder] = await tx
          .update(orders)
          .set({
            paidMinor: nextPaidMinor,
            paymentStatus: "paid",
            paidAt: order.paidAt ?? now,
            updatedAt: now,
          })
          .where(eq(orders.id, order.id))
          .returning()
        if (order.paymentStatus !== "paid") {
          await recordOrderStatusEvent(tx, {
            storeId: order.storeId,
            orderId: order.id,
            fromPaymentStatus: order.paymentStatus,
            toPaymentStatus: "paid",
            fromFulfillmentStatus: order.fulfillmentStatus,
            toFulfillmentStatus: order.fulfillmentStatus,
            reason: "payway_settled",
          })
        }
        updatedOrder = savedOrder ?? order
      } else {
        const nextPaymentStatus =
          order.paymentStatus === "unpaid" ||
          order.paymentStatus === "awaiting_verification" ||
          order.paymentStatus === "partially_paid"
            ? "partially_paid"
            : order.paymentStatus
        const [savedOrder] = await tx
          .update(orders)
          .set({
            paidMinor: nextPaidMinor,
            paymentStatus: nextPaymentStatus,
            updatedAt: now,
          })
          .where(eq(orders.id, order.id))
          .returning()
        if (order.paymentStatus !== nextPaymentStatus) {
          await recordOrderStatusEvent(tx, {
            storeId: order.storeId,
            orderId: order.id,
            fromPaymentStatus: order.paymentStatus,
            toPaymentStatus: nextPaymentStatus,
            fromFulfillmentStatus: order.fulfillmentStatus,
            toFulfillmentStatus: order.fulfillmentStatus,
            reason: "payway_partial_payment",
          })
        }
        updatedOrder = savedOrder ?? order
      }
    }

    return {
      alreadySettled: false,
      transaction: updatedTx ?? txRow,
      order: updatedOrder,
    }
  })
}

export async function recordPaywayRefund(input: {
  storeId: string
  orderId: string
  amountMinor?: number
  reason?: string
  actorUserId?: string | null
  tranId: string
  parentTransactionId?: string | null
  rawJson?: Record<string, unknown> | null
}): Promise<{ transaction: PaymentTransaction; order: Order }> {
  const now = new Date()

  return getDb().transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, input.orderId), eq(orders.storeId, input.storeId)))
      .for("update")

    if (!order) {
      throw new CommerceError("NOT_FOUND", "Order not found")
    }

    const effectivePaid =
      order.paidMinor > 0
        ? order.paidMinor
        : order.paidAt !== null
          ? order.totalMinor
          : 0
    const refundableMinor = Math.max(0, effectivePaid - order.refundedMinor)
    const refundAmount = input.amountMinor ?? refundableMinor

    if (refundAmount <= 0 || refundAmount > refundableMinor) {
      throw new CommerceError(
        "INVALID_REFUND_AMOUNT",
        "Refund amount exceeds refundable balance",
        {
          refundableMinor,
          requestedMinor: refundAmount,
        }
      )
    }

    const [refundTx] = await tx
      .insert(paymentTransactions)
      .values({
        storeId: order.storeId,
        orderId: order.id,
        customerId: order.customerId,
        purpose: "order",
        method: order.paymentMethod,
        provider: "aba_payway",
        tranId: input.tranId,
        txType: "refund",
        parentTransactionId: input.parentTransactionId ?? null,
        exchangeRateKhr: order.exchangeRateKhr,
        amountMinor: refundAmount,
        currency: order.currency,
        status: "succeeded",
        settledAt: now,
        rawJson: {
          reason: input.reason ?? null,
          actorUserId: input.actorUserId ?? null,
          ...(input.rawJson ?? {}),
        },
      })
      .returning()

    if (!refundTx) {
      throw new CommerceError("INTERNAL", "Failed to record refund transaction")
    }

    const nextRefundedMinor = order.refundedMinor + refundAmount
    const nextPaymentStatus =
      nextRefundedMinor >= effectivePaid ? "refunded" : "partially_refunded"

    const [updatedOrder] = await tx
      .update(orders)
      .set({
        paidMinor: effectivePaid,
        refundedMinor: nextRefundedMinor,
        paymentStatus: nextPaymentStatus,
        updatedAt: now,
      })
      .where(eq(orders.id, order.id))
      .returning()

    await recordOrderStatusEvent(tx, {
      storeId: order.storeId,
      orderId: order.id,
      fromPaymentStatus: order.paymentStatus,
      toPaymentStatus: nextPaymentStatus,
      fromFulfillmentStatus: order.fulfillmentStatus,
      toFulfillmentStatus: order.fulfillmentStatus,
      actorUserId: input.actorUserId ?? null,
      reason: input.reason ?? "refund_recorded",
    })

    return {
      transaction: refundTx,
      order: updatedOrder ?? order,
    }
  })
}

export async function updateOrderCodStatus(input: {
  storeId: string
  orderId: string
  codStatus: CodStatus
  actorUserId?: string | null
  note?: string
}): Promise<{ order: Order; transaction: PaymentTransaction | null }> {
  const now = new Date()

  return getDb().transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, input.orderId), eq(orders.storeId, input.storeId)))
      .for("update")

    if (!order) {
      throw new CommerceError("NOT_FOUND", "Order not found")
    }

    if (input.codStatus === "collected") {
      const remainingMinor = Math.max(0, order.totalMinor - order.paidMinor)
      let codTx: PaymentTransaction | null = null

      if (remainingMinor > 0) {
        const [inserted] = await tx
          .insert(paymentTransactions)
          .values({
            storeId: order.storeId,
            orderId: order.id,
            customerId: order.customerId,
            purpose: "order",
            method: "cod",
            provider: "cod",
            txType: order.paidMinor > 0 ? "balance" : "full",
            paymentOption: "cod",
            exchangeRateKhr: order.exchangeRateKhr,
            amountMinor: remainingMinor,
            currency: order.currency,
            status: "succeeded",
            settledAt: now,
            rawJson: {
              actorUserId: input.actorUserId ?? null,
              note: input.note ?? null,
            },
          })
          .returning()
        codTx = inserted ?? null
      }

      if (
        order.paymentStatus === "unpaid" ||
        order.paymentStatus === "awaiting_verification" ||
        order.paymentStatus === "partially_paid"
      ) {
        await commitOrderReservations(tx, order, now)
      }

      const [updatedOrder] = await tx
        .update(orders)
        .set({
          codStatus: "collected",
          codCollectedByUserId: input.actorUserId ?? null,
          codCollectedAt: now,
          paidMinor: Math.max(order.paidMinor, order.totalMinor),
          paymentStatus: "paid",
          paidAt: order.paidAt ?? now,
          updatedAt: now,
        })
        .where(eq(orders.id, order.id))
        .returning()

      if (order.paymentStatus !== "paid") {
        await recordOrderStatusEvent(tx, {
          storeId: order.storeId,
          orderId: order.id,
          fromPaymentStatus: order.paymentStatus,
          toPaymentStatus: "paid",
          fromFulfillmentStatus: order.fulfillmentStatus,
          toFulfillmentStatus: order.fulfillmentStatus,
          actorUserId: input.actorUserId ?? null,
          reason: "cod_collected",
        })
      }

      return { order: updatedOrder ?? order, transaction: codTx }
    }

    const [updatedOrder] = await tx
      .update(orders)
      .set({
        codStatus: input.codStatus,
        ...(input.codStatus === "unpaid"
          ? { codCollectedByUserId: null, codCollectedAt: null }
          : {}),
        updatedAt: now,
      })
      .where(eq(orders.id, order.id))
      .returning()

    return { order: updatedOrder ?? order, transaction: null }
  })
}

export async function listPendingPaywayTransactions(
  limit: number = 25,
  olderThanMs: number = 120_000
): Promise<PaymentTransaction[]> {
  const safeLimit = Math.min(200, Math.max(1, Math.trunc(limit)))
  const cutoff = new Date(Date.now() - Math.max(0, olderThanMs))
  return getDb()
    .select()
    .from(paymentTransactions)
    .where(
      and(
        eq(paymentTransactions.provider, "aba_payway"),
        eq(paymentTransactions.status, "pending"),
        lt(paymentTransactions.createdAt, cutoff),
        sql`${paymentTransactions.tranId} IS NOT NULL`
      )
    )
    .orderBy(asc(paymentTransactions.createdAt))
    .limit(safeLimit)
}

export async function rollupSettlementLogsForDate(
  dateStr: string
): Promise<{ date: string; rowsUpserted: number }> {
  const start = new Date(`${dateStr}T00:00:00.000Z`)
  if (Number.isNaN(start.getTime())) {
    throw new Error("Invalid settlement date")
  }
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
  const effectiveTs = sql`COALESCE(${paymentTransactions.settledAt}, ${paymentTransactions.createdAt})`
  const db = getDb()

  const rows = await db
    .select({
      storeId: paymentTransactions.storeId,
      currency: paymentTransactions.currency,
      paymentMethod: paymentTransactions.method,
      grossMinor: sql<number>`COALESCE(SUM(CASE WHEN ${paymentTransactions.txType} <> 'refund' THEN ${paymentTransactions.amountMinor} ELSE 0 END), 0)::bigint`,
      refundMinor: sql<number>`COALESCE(SUM(CASE WHEN ${paymentTransactions.txType} = 'refund' THEN ${paymentTransactions.amountMinor} ELSE 0 END), 0)::bigint`,
      txCount: sql<number>`COUNT(*)::int`,
    })
    .from(paymentTransactions)
    .where(
      and(
        eq(paymentTransactions.status, "succeeded"),
        gte(effectiveTs, start),
        lt(effectiveTs, end)
      )
    )
    .groupBy(
      paymentTransactions.storeId,
      paymentTransactions.currency,
      paymentTransactions.method
    )

  if (rows.length === 0) {
    return { date: dateStr, rowsUpserted: 0 }
  }

  const now = new Date()
  for (const row of rows) {
    const grossMinor = Number(row.grossMinor ?? 0)
    const refundMinor = Number(row.refundMinor ?? 0)
    const netMinor = grossMinor - refundMinor
    await db
      .insert(settlementLogs)
      .values({
        storeId: row.storeId,
        settlementDate: dateStr,
        currency: row.currency,
        paymentMethod: row.paymentMethod,
        grossMinor,
        refundMinor,
        netMinor,
        txCount: Number(row.txCount ?? 0),
        generatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          settlementLogs.storeId,
          settlementLogs.settlementDate,
          settlementLogs.currency,
          settlementLogs.paymentMethod,
        ],
        set: {
          grossMinor,
          refundMinor,
          netMinor,
          txCount: Number(row.txCount ?? 0),
          generatedAt: now,
        },
      })
  }

  return { date: dateStr, rowsUpserted: rows.length }
}

export async function getStoreReconciliation(
  storeId: string,
  range: { from: string; to: string; paymentMethod?: string }
): Promise<ReconciliationResponse> {
  const VALID_METHODS = new Set(["khqr_direct", "aba_payway", "cod", "wallet"])
  const db = getDb()
  const logConditions: SQL[] = [
    eq(settlementLogs.storeId, storeId),
    gte(settlementLogs.settlementDate, range.from),
    lte(settlementLogs.settlementDate, range.to),
  ]
  if (range.paymentMethod && VALID_METHODS.has(range.paymentMethod)) {
    logConditions.push(
      eq(
        settlementLogs.paymentMethod,
        range.paymentMethod as "khqr_direct" | "aba_payway" | "cod" | "wallet"
      )
    )
  }

  const logged = await db
    .select()
    .from(settlementLogs)
    .where(and(...logConditions))
    .orderBy(
      desc(settlementLogs.settlementDate),
      asc(settlementLogs.currency),
      asc(settlementLogs.paymentMethod)
    )

  const loggedDates = new Set(logged.map((row) => row.settlementDate))
  const todayStr = new Date().toISOString().slice(0, 10)
  const rows: SettlementSummaryRow[] = logged.map((row) => ({
    settlementDate: row.settlementDate,
    currency: row.currency as Currency,
    paymentMethod: row.paymentMethod,
    grossMinor: row.grossMinor,
    refundMinor: row.refundMinor,
    netMinor: row.netMinor,
    txCount: row.txCount,
  }))

  // Include live same-day rollup if today is within range and not yet written to settlement_logs
  if (
    todayStr >= range.from &&
    todayStr <= range.to &&
    !loggedDates.has(todayStr)
  ) {
    const start = new Date(`${todayStr}T00:00:00.000Z`)
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
    const effectiveTs = sql`COALESCE(${paymentTransactions.settledAt}, ${paymentTransactions.createdAt})`
    const methodExpr = sql<string>`COALESCE(${paymentTransactions.paymentOption}, ${paymentTransactions.method}::text)`
    const liveConditions: SQL[] = [
      eq(paymentTransactions.storeId, storeId),
      eq(paymentTransactions.status, "succeeded"),
      gte(effectiveTs, start),
      lt(effectiveTs, end),
    ]
    if (range.paymentMethod) {
      liveConditions.push(eq(methodExpr, range.paymentMethod))
    }

    const liveRows = await db
      .select({
        currency: paymentTransactions.currency,
        paymentMethod: methodExpr,
        grossMinor: sql<number>`COALESCE(SUM(CASE WHEN ${paymentTransactions.txType} <> 'refund' THEN ${paymentTransactions.amountMinor} ELSE 0 END), 0)::bigint`,
        refundMinor: sql<number>`COALESCE(SUM(CASE WHEN ${paymentTransactions.txType} = 'refund' THEN ${paymentTransactions.amountMinor} ELSE 0 END), 0)::bigint`,
        txCount: sql<number>`COUNT(*)::int`,
      })
      .from(paymentTransactions)
      .where(and(...liveConditions))
      .groupBy(paymentTransactions.currency, methodExpr)

    for (const live of liveRows) {
      const grossMinor = Number(live.grossMinor ?? 0)
      const refundMinor = Number(live.refundMinor ?? 0)
      rows.unshift({
        settlementDate: todayStr,
        currency: live.currency as Currency,
        paymentMethod: live.paymentMethod,
        grossMinor,
        refundMinor,
        netMinor: grossMinor - refundMinor,
        txCount: Number(live.txCount ?? 0),
      })
    }
  }

  const totalsByCurrency: ReconciliationResponse["totalsByCurrency"] = {
    USD: { grossMinor: 0, refundMinor: 0, netMinor: 0, txCount: 0 },
    KHR: { grossMinor: 0, refundMinor: 0, netMinor: 0, txCount: 0 },
  }
  for (const row of rows) {
    const bucket = totalsByCurrency[row.currency]
    bucket.grossMinor += row.grossMinor
    bucket.refundMinor += row.refundMinor
    bucket.netMinor += row.netMinor
    bucket.txCount += row.txCount
  }

  return {
    from: range.from,
    to: range.to,
    totalsByCurrency,
    rows,
  }
}

export async function listFinanceTransactionsChunk(
  storeId: string,
  opts: {
    from?: string
    to?: string
    cursor?: { createdAt: Date; id: string }
    limit?: number
  }
): Promise<PaymentTransaction[]> {
  const safeLimit = Math.min(1_000, Math.max(1, Math.trunc(opts.limit ?? 500)))
  const conditions: SQL[] = [eq(paymentTransactions.storeId, storeId)]

  if (opts.from) {
    conditions.push(
      gte(paymentTransactions.createdAt, new Date(`${opts.from}T00:00:00.000Z`))
    )
  }
  if (opts.to) {
    const end = new Date(`${opts.to}T00:00:00.000Z`)
    conditions.push(
      lt(paymentTransactions.createdAt, new Date(end.getTime() + 86_400_000))
    )
  }
  if (opts.cursor) {
    conditions.push(
      or(
        lt(paymentTransactions.createdAt, opts.cursor.createdAt),
        and(
          eq(paymentTransactions.createdAt, opts.cursor.createdAt),
          lt(paymentTransactions.id, opts.cursor.id)
        )
      )!
    )
  }

  return getDb()
    .select()
    .from(paymentTransactions)
    .where(and(...conditions))
    .orderBy(desc(paymentTransactions.createdAt), desc(paymentTransactions.id))
    .limit(safeLimit)
}
