import { and, asc, desc, eq, inArray, isNull, ne, sql, type SQL } from "drizzle-orm"

import {
  hasConfiguredKhqr,
  normalizeTransactionRef,
  type CreateStoreQrAccountBody,
  type Currency,
  type OrderPaymentProofDto,
  type OrderPaymentProofSubmitter,
  type PatchStoreQrAccountBody,
  type PublicStoreQrAccountDto,
  type StoreQrAccountDto,
} from "@hangbong/contracts"

import { getDb, type Database, type Transaction } from "./client.js"
import { CommerceError, recordOrderStatusEvent } from "./commerce.js"
import {
  orderPaymentProofs,
  orders,
  paymentRequests,
  storeQrAccounts,
  type OrderPaymentProof,
  type Store,
  type StoreQrAccount,
} from "./schema.js"

function isPgUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  if ("code" in error && (error as { code?: unknown }).code === "23505") {
    return true
  }
  if ("cause" in error) {
    return isPgUniqueViolation((error as { cause?: unknown }).cause)
  }
  return false
}

export function toStoreQrAccountDto(row: StoreQrAccount): StoreQrAccountDto {
  return {
    id: row.id,
    storeId: row.storeId,
    bankName: row.bankName,
    accountName: row.accountName,
    accountNumberMasked: row.accountNumberMasked ?? null,
    currency: row.currency as Currency,
    qrImageUrl: row.qrImageUrl,
    instructions: row.instructions,
    isDefault: row.isDefault,
    active: row.active,
    sortOrder: row.sortOrder,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function toPublicStoreQrAccountDto(
  row: StoreQrAccount
): PublicStoreQrAccountDto {
  return {
    id: row.id,
    bankName: row.bankName,
    accountName: row.accountName,
    accountNumberMasked: row.accountNumberMasked ?? null,
    currency: row.currency as Currency,
    qrImageUrl: row.qrImageUrl,
    instructions: row.instructions,
    isDefault: row.isDefault,
    sortOrder: row.sortOrder,
  }
}

export function toOrderPaymentProofDto(
  row: OrderPaymentProof,
  options?: { slipImageUrl?: string | null; duplicateSlipCount?: number }
): OrderPaymentProofDto {
  return {
    id: row.id,
    storeId: row.storeId,
    orderId: row.orderId ?? null,
    paymentRequestId: row.paymentRequestId ?? null,
    qrAccountId: row.qrAccountId ?? null,
    submittedByType: row.submittedByType,
    submittedByUserId: row.submittedByUserId ?? null,
    senderBankName: row.senderBankName ?? null,
    transactionRef: row.transactionRef ?? null,
    claimedAmountMinor: row.claimedAmountMinor ?? null,
    currency: row.currency as Currency,
    transferredAt: row.transferredAt ? row.transferredAt.toISOString() : null,
    slipImageUrl: options?.slipImageUrl ?? null,
    hasSlipImage: Boolean(row.slipObjectKey),
    slipHashSha256: row.slipHashSha256 ?? null,
    duplicateSlipCount: options?.duplicateSlipCount ?? 0,
    status: row.status,
    reviewedByUserId: row.reviewedByUserId ?? null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewNote: row.reviewNote ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function listStoreQrAccounts(
  storeId: string,
  options?: { activeOnly?: boolean; currency?: Currency }
): Promise<StoreQrAccount[]> {
  const conditions: SQL[] = [
    eq(storeQrAccounts.storeId, storeId),
    isNull(storeQrAccounts.archivedAt),
  ]
  if (options?.activeOnly) {
    conditions.push(eq(storeQrAccounts.active, true))
  }
  if (options?.currency) {
    conditions.push(eq(storeQrAccounts.currency, options.currency))
  }
  return getDb()
    .select()
    .from(storeQrAccounts)
    .where(and(...conditions))
    .orderBy(
      desc(storeQrAccounts.isDefault),
      asc(storeQrAccounts.sortOrder),
      asc(storeQrAccounts.createdAt)
    )
}

/**
 * Whether checkout can show this shop's KHQR. Customers must not be offered
 * KHQR when this is false, because `createCheckout` refuses the order.
 */
export async function storeAcceptsKhqr(
  store: Pick<Store, "id" | "paymentConfigJson">
): Promise<boolean> {
  if (hasConfiguredKhqr(store.paymentConfigJson)) return true
  const accounts = await listStoreQrAccounts(store.id, { activeOnly: true })
  return accounts.length > 0
}

export async function resolveStoreQrAccount(
  executor: Database | Transaction,
  storeId: string,
  options?: { qrAccountId?: string | null; currency?: Currency }
): Promise<StoreQrAccount | null> {
  if (options?.qrAccountId) {
    const [found] = await executor
      .select()
      .from(storeQrAccounts)
      .where(
        and(
          eq(storeQrAccounts.id, options.qrAccountId),
          eq(storeQrAccounts.storeId, storeId),
          eq(storeQrAccounts.active, true),
          isNull(storeQrAccounts.archivedAt)
        )
      )
      .limit(1)
    if (!found) {
      throw new CommerceError(
        "QR_ACCOUNT_UNAVAILABLE",
        "Selected bank QR account is unavailable"
      )
    }
    return found
  }

  const activeRows = await executor
    .select()
    .from(storeQrAccounts)
    .where(
      and(
        eq(storeQrAccounts.storeId, storeId),
        eq(storeQrAccounts.active, true),
        isNull(storeQrAccounts.archivedAt)
      )
    )
    .orderBy(
      desc(storeQrAccounts.isDefault),
      asc(storeQrAccounts.sortOrder),
      asc(storeQrAccounts.createdAt)
    )

  if (activeRows.length === 0) return null
  if (options?.currency) {
    const sameCurrencyDefault = activeRows.find(
      (r) => r.currency === options.currency && r.isDefault
    )
    if (sameCurrencyDefault) return sameCurrencyDefault
    const sameCurrency = activeRows.find((r) => r.currency === options.currency)
    if (sameCurrency) return sameCurrency
  }
  return activeRows[0] ?? null
}

export async function createStoreQrAccount(
  storeId: string,
  input: CreateStoreQrAccountBody
): Promise<StoreQrAccount> {
  return getDb().transaction(async (tx) => {
    const existing = await tx
      .select({ id: storeQrAccounts.id })
      .from(storeQrAccounts)
      .where(
        and(
          eq(storeQrAccounts.storeId, storeId),
          isNull(storeQrAccounts.archivedAt)
        )
      )
      .limit(1)

    const shouldBeDefault = input.isDefault ?? existing.length === 0
    if (shouldBeDefault) {
      await tx
        .update(storeQrAccounts)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(
          and(
            eq(storeQrAccounts.storeId, storeId),
            eq(storeQrAccounts.isDefault, true),
            isNull(storeQrAccounts.archivedAt)
          )
        )
    }

    const [created] = await tx
      .insert(storeQrAccounts)
      .values({
        storeId,
        bankName: input.bankName.trim(),
        accountName: input.accountName.trim(),
        accountNumberMasked: input.accountNumberMasked?.trim() || null,
        currency: input.currency,
        qrImageUrl: input.qrImageUrl.trim(),
        instructions: input.instructions?.trim() ?? "",
        isDefault: shouldBeDefault,
        active: input.active ?? true,
        sortOrder: input.sortOrder ?? 0,
      })
      .returning()

    if (!created) {
      throw new CommerceError("INTERNAL", "Failed to create QR account")
    }
    return created
  })
}

export async function updateStoreQrAccount(
  storeId: string,
  qrAccountId: string,
  patch: PatchStoreQrAccountBody
): Promise<StoreQrAccount> {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(storeQrAccounts)
      .where(
        and(
          eq(storeQrAccounts.id, qrAccountId),
          eq(storeQrAccounts.storeId, storeId),
          isNull(storeQrAccounts.archivedAt)
        )
      )
      .for("update")

    if (!existing) {
      throw new CommerceError("NOT_FOUND", "Bank QR account not found")
    }

    const now = new Date()
    if (patch.isDefault === true) {
      await tx
        .update(storeQrAccounts)
        .set({ isDefault: false, updatedAt: now })
        .where(
          and(
            eq(storeQrAccounts.storeId, storeId),
            eq(storeQrAccounts.isDefault, true),
            ne(storeQrAccounts.id, qrAccountId),
            isNull(storeQrAccounts.archivedAt)
          )
        )
    }

    const [updated] = await tx
      .update(storeQrAccounts)
      .set({
        ...(patch.bankName !== undefined ? { bankName: patch.bankName.trim() } : {}),
        ...(patch.accountName !== undefined
          ? { accountName: patch.accountName.trim() }
          : {}),
        ...(patch.accountNumberMasked !== undefined
          ? { accountNumberMasked: patch.accountNumberMasked?.trim() || null }
          : {}),
        ...(patch.currency !== undefined ? { currency: patch.currency } : {}),
        ...(patch.qrImageUrl !== undefined
          ? { qrImageUrl: patch.qrImageUrl.trim() }
          : {}),
        ...(patch.instructions !== undefined
          ? { instructions: patch.instructions.trim() }
          : {}),
        ...(patch.isDefault !== undefined ? { isDefault: patch.isDefault } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
        ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
        updatedAt: now,
      })
      .where(
        and(eq(storeQrAccounts.id, qrAccountId), eq(storeQrAccounts.storeId, storeId))
      )
      .returning()

    if (!updated) {
      throw new CommerceError("NOT_FOUND", "Bank QR account not found")
    }
    return updated
  })
}

export async function archiveStoreQrAccount(
  storeId: string,
  qrAccountId: string
): Promise<{ id: string; archived: true }> {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(storeQrAccounts)
      .where(
        and(
          eq(storeQrAccounts.id, qrAccountId),
          eq(storeQrAccounts.storeId, storeId),
          isNull(storeQrAccounts.archivedAt)
        )
      )
      .for("update")

    if (!existing) {
      throw new CommerceError("NOT_FOUND", "Bank QR account not found")
    }

    const now = new Date()
    await tx
      .update(storeQrAccounts)
      .set({
        active: false,
        isDefault: false,
        archivedAt: now,
        updatedAt: now,
      })
      .where(eq(storeQrAccounts.id, qrAccountId))

    if (existing.isDefault) {
      const [fallback] = await tx
        .select({ id: storeQrAccounts.id })
        .from(storeQrAccounts)
        .where(
          and(
            eq(storeQrAccounts.storeId, storeId),
            eq(storeQrAccounts.active, true),
            isNull(storeQrAccounts.archivedAt)
          )
        )
        .orderBy(asc(storeQrAccounts.sortOrder), asc(storeQrAccounts.createdAt))
        .limit(1)
      if (fallback) {
        await tx
          .update(storeQrAccounts)
          .set({ isDefault: true, updatedAt: now })
          .where(eq(storeQrAccounts.id, fallback.id))
      }
    }

    return { id: qrAccountId, archived: true }
  })
}

export async function createOrderPaymentProof(input: {
  storeId: string
  orderId?: string | null
  paymentRequestId?: string | null
  qrAccountId?: string | null
  submittedByType: OrderPaymentProofSubmitter
  submittedByUserId?: string | null
  senderBankName?: string | null
  transactionRef?: string | null
  claimedAmountMinor?: number | null
  currency: Currency
  transferredAt?: Date | null
  slipObjectKey?: string | null
  slipHashSha256?: string | null
}): Promise<{ proof: OrderPaymentProof; duplicateSlipCount: number }> {
  const normalizedTxRef = normalizeTransactionRef(input.transactionRef)

  return getDb().transaction(async (tx) => {
    if (normalizedTxRef) {
      const [dup] = await tx
        .select({ id: orderPaymentProofs.id })
        .from(orderPaymentProofs)
        .where(
          and(
            eq(orderPaymentProofs.storeId, input.storeId),
            eq(orderPaymentProofs.normalizedTxRef, normalizedTxRef),
            inArray(orderPaymentProofs.status, ["pending", "approved"])
          )
        )
        .limit(1)
      if (dup) {
        throw new CommerceError(
          "DUPLICATE_TX_REF",
          "This transaction reference was already submitted for another payment"
        )
      }
    }

    let duplicateSlipCount = 0
    if (input.slipHashSha256) {
      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(orderPaymentProofs)
        .where(
          and(
            eq(orderPaymentProofs.storeId, input.storeId),
            eq(orderPaymentProofs.slipHashSha256, input.slipHashSha256),
            inArray(orderPaymentProofs.status, ["pending", "approved"])
          )
        )
      duplicateSlipCount = countRow?.count ?? 0
    }

    const now = new Date()
    let created: OrderPaymentProof | undefined
    try {
      const [row] = await tx
        .insert(orderPaymentProofs)
        .values({
          storeId: input.storeId,
          orderId: input.orderId ?? null,
          paymentRequestId: input.paymentRequestId ?? null,
          qrAccountId: input.qrAccountId ?? null,
          submittedByType: input.submittedByType,
          submittedByUserId: input.submittedByUserId ?? null,
          senderBankName: input.senderBankName?.trim() || null,
          transactionRef: input.transactionRef?.trim() || null,
          normalizedTxRef,
          claimedAmountMinor: input.claimedAmountMinor ?? null,
          currency: input.currency,
          transferredAt: input.transferredAt ?? null,
          slipObjectKey: input.slipObjectKey ?? null,
          slipHashSha256: input.slipHashSha256 ?? null,
          status: "pending",
          createdAt: now,
          updatedAt: now,
        })
        .returning()
      created = row
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new CommerceError(
          "DUPLICATE_TX_REF",
          "This transaction reference was already submitted for another payment"
        )
      }
      throw error
    }

    if (!created) {
      throw new CommerceError("INTERNAL", "Failed to save payment proof")
    }

    if (input.orderId) {
      const [ord] = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, input.orderId), eq(orders.storeId, input.storeId)))
        .for("update")
      if (
        ord &&
        (ord.paymentStatus === "unpaid" ||
          ord.paymentStatus === "awaiting_verification" ||
          ord.paymentStatus === "rejected")
      ) {
        await tx
          .update(orders)
          .set({
            paymentStatus: "awaiting_verification",
            ...(normalizedTxRef ? { paymentReference: input.transactionRef?.trim() ?? null } : {}),
            rejectionReason: null,
            updatedAt: now,
          })
          .where(eq(orders.id, ord.id))
        if (ord.paymentStatus !== "awaiting_verification") {
          await recordOrderStatusEvent(tx, {
            storeId: input.storeId,
            orderId: ord.id,
            fromPaymentStatus: ord.paymentStatus,
            toPaymentStatus: "awaiting_verification",
            fromFulfillmentStatus: ord.fulfillmentStatus,
            toFulfillmentStatus: ord.fulfillmentStatus,
            actorUserId: input.submittedByUserId ?? null,
            reason: "payment_proof_submitted",
          })
        }
      }
    }

    if (input.paymentRequestId) {
      await tx
        .update(paymentRequests)
        .set({
          status: "review_required",
          ...(input.transactionRef?.trim()
            ? { submittedTxRef: input.transactionRef.trim() }
            : {}),
          ...(input.slipObjectKey ? { slipObjectKey: input.slipObjectKey } : {}),
          rejectionReason: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(paymentRequests.id, input.paymentRequestId),
            eq(paymentRequests.storeId, input.storeId),
            inArray(paymentRequests.status, ["pending", "review_required", "rejected"])
          )
        )
    }

    return { proof: created, duplicateSlipCount }
  })
}

export async function listOrderPaymentProofs(
  storeId: string,
  filter: { orderId?: string; paymentRequestId?: string }
): Promise<Array<{ proof: OrderPaymentProof; duplicateSlipCount: number }>> {
  const conditions: SQL[] = [eq(orderPaymentProofs.storeId, storeId)]
  if (filter.orderId) {
    conditions.push(eq(orderPaymentProofs.orderId, filter.orderId))
  }
  if (filter.paymentRequestId) {
    conditions.push(
      eq(orderPaymentProofs.paymentRequestId, filter.paymentRequestId)
    )
  }
  const rows = await getDb()
    .select()
    .from(orderPaymentProofs)
    .where(and(...conditions))
    .orderBy(desc(orderPaymentProofs.createdAt))
    .limit(20)

  if (rows.length === 0) return []
  const hashes = [
    ...new Set(
      rows
        .map((r) => r.slipHashSha256)
        .filter((h): h is string => typeof h === "string" && h.length > 0)
    ),
  ]
  const countMap = new Map<string, number>()
  if (hashes.length > 0) {
    const counts = await getDb()
      .select({
        hash: orderPaymentProofs.slipHashSha256,
        count: sql<number>`count(*)::int`,
      })
      .from(orderPaymentProofs)
      .where(
        and(
          eq(orderPaymentProofs.storeId, storeId),
          inArray(orderPaymentProofs.slipHashSha256, hashes),
          inArray(orderPaymentProofs.status, ["pending", "approved"])
        )
      )
      .groupBy(orderPaymentProofs.slipHashSha256)
    for (const row of counts) {
      if (row.hash) countMap.set(row.hash, row.count)
    }
  }

  return rows.map((proof) => {
    const total = proof.slipHashSha256
      ? (countMap.get(proof.slipHashSha256) ?? 0)
      : 0
    const selfCount =
      proof.status === "pending" || proof.status === "approved" ? 1 : 0
    return {
      proof,
      duplicateSlipCount: Math.max(0, total - selfCount),
    }
  })
}

export async function getStoreOrderPaymentProof(
  storeId: string,
  proofId: string
): Promise<OrderPaymentProof | null> {
  const [row] = await getDb()
    .select()
    .from(orderPaymentProofs)
    .where(
      and(
        eq(orderPaymentProofs.id, proofId),
        eq(orderPaymentProofs.storeId, storeId)
      )
    )
    .limit(1)
  return row ?? null
}

export async function markOrderPaymentProofsReviewed(
  tx: Transaction,
  input: {
    storeId: string
    orderId?: string | null
    paymentRequestId?: string | null
    proofId?: string | null
    decision: "approved" | "rejected"
    actorUserId?: string | null
    reviewNote?: string | null
  }
): Promise<void> {
  const conditions: SQL[] = [
    eq(orderPaymentProofs.storeId, input.storeId),
    eq(orderPaymentProofs.status, "pending"),
  ]
  if (input.proofId) {
    conditions.push(eq(orderPaymentProofs.id, input.proofId))
  } else if (input.orderId) {
    conditions.push(eq(orderPaymentProofs.orderId, input.orderId))
  } else if (input.paymentRequestId) {
    conditions.push(
      eq(orderPaymentProofs.paymentRequestId, input.paymentRequestId)
    )
  } else {
    return
  }

  const now = new Date()
  await tx
    .update(orderPaymentProofs)
    .set({
      status: input.decision,
      reviewedByUserId: input.actorUserId ?? null,
      reviewedAt: now,
      reviewNote: input.reviewNote?.trim() || null,
      updatedAt: now,
    })
    .where(and(...conditions))
}
