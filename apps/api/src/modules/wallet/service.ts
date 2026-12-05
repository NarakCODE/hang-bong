import { randomInt } from "node:crypto"
import { and, desc, eq, lt, or } from "drizzle-orm"

import { ERROR_CODES, formatMinor, type Currency } from "@hangbong/contracts"
import {
  RESERVATION_TTL_MS,
  checkTransactionByMd5,
  creditWallet,
  ensureWallet,
  getDb,
  markPaymentRaw,
  paymentTransactions,
  settleTier2Payment,
  walletTransactions,
  type Customer,
  type Store,
} from "@hangbong/db"

import { env } from "../../env.js"
import { decodeCursor, encodeCursor } from "../../lib/cursor.js"
import { AppError } from "../../lib/errors.js"
import { generateKhqr } from "../../lib/khqr.js"
import { renderKhqrCard } from "../../lib/khqr-card.js"
import { resolveMediaUrl, uploadMedia } from "../../lib/media.js"

const db = getDb()

export async function walletSummary(
  storeId: string,
  customerId: string,
  currency: Currency
) {
  const wallet = await db.transaction((tx) =>
    ensureWallet(tx, { storeId, customerId, currency })
  )
  return {
    id: wallet.id,
    currency: wallet.currency,
    balanceMinor: wallet.balanceMinor,
    balanceLabel: formatMinor(wallet.balanceMinor, wallet.currency),
  }
}

export async function listWalletTransactions(
  storeId: string,
  customerId: string,
  query: { cursor?: string; limit: number }
) {
  const cursor = query.cursor ? decodeCursor(query.cursor) : null
  const rows = await db
    .select()
    .from(walletTransactions)
    .where(
      and(
        eq(walletTransactions.storeId, storeId),
        eq(walletTransactions.customerId, customerId),
        cursor
          ? or(
              lt(walletTransactions.createdAt, cursor.createdAt),
              and(
                eq(walletTransactions.createdAt, cursor.createdAt),
                lt(walletTransactions.id, cursor.id)
              )
            )
          : undefined
      )
    )
    .orderBy(desc(walletTransactions.createdAt), desc(walletTransactions.id))
    .limit(query.limit + 1)
  const page = rows.slice(0, query.limit)
  const last = page.at(-1)
  return {
    data: page.map((row) => ({
      id: row.id,
      type: row.type,
      amountMinor: row.amountMinor,
      balanceAfterMinor: row.balanceAfterMinor,
      currency: row.currency,
      orderId: row.orderId,
      note: row.note,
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

export async function creditStaticTestTopup(input: {
  store: Store
  customer: Customer
  amountMinor: number
}) {
  if (input.store.status !== "active") {
    throw new AppError(
      ERROR_CODES.STORE_NOT_SHOPPABLE,
      403,
      "This store is not accepting payments"
    )
  }
  const result = await db.transaction(async (tx) => {
    const wallet = await ensureWallet(tx, {
      storeId: input.store.id,
      customerId: input.customer.id,
      currency: input.store.currency,
    })
    const [payment] = await tx
      .insert(paymentTransactions)
      .values({
        storeId: input.store.id,
        customerId: input.customer.id,
        walletId: wallet.id,
        purpose: "wallet_topup",
        method: "wallet",
        provider: "wallet",
        tier: "tier1",
        amountMinor: input.amountMinor,
        currency: input.store.currency,
        status: "succeeded",
      })
      .returning()
    if (!payment) {
      throw new AppError(ERROR_CODES.INTERNAL, 500, "Top-up was not created")
    }
    const credited = await creditWallet(tx, {
      walletId: wallet.id,
      amountMinor: input.amountMinor,
      paymentTransactionId: payment.id,
      note: "Static test wallet top-up",
    })
    return {
      walletId: wallet.id,
      currency: wallet.currency,
      balanceMinor: credited.balanceAfterMinor,
    }
  })

  return {
    amountMinor: input.amountMinor,
    amountLabel: formatMinor(input.amountMinor, input.store.currency),
    wallet: {
      id: result.walletId,
      currency: result.currency,
      balanceMinor: result.balanceMinor,
      balanceLabel: formatMinor(result.balanceMinor, result.currency),
    },
  }
}

export async function createWalletTopup(input: {
  store: Store
  customer: Customer
  amountMinor: number
}) {
  if (input.store.status !== "active") {
    throw new AppError(
      ERROR_CODES.STORE_NOT_SHOPPABLE,
      403,
      "This store is not accepting payments"
    )
  }
  const config = input.store.paymentConfigJson
  const staticQrImageUrl = config.staticQrImageUrl?.trim() || null
  if (!staticQrImageUrl && !config.bakongAccountId.trim()) {
    throw new AppError(
      ERROR_CODES.PAYMENT_NOT_CONFIGURED,
      409,
      "Upload a store KHQR image or add a Bakong account before taking KHQR payments"
    )
  }
  const wallet = await db.transaction((tx) =>
    ensureWallet(tx, {
      storeId: input.store.id,
      customerId: input.customer.id,
      currency: input.store.currency,
    })
  )
  const expiresAt = new Date(Date.now() + RESERVATION_TTL_MS)
  if (staticQrImageUrl) {
    const [payment] = await db
      .insert(paymentTransactions)
      .values({
        storeId: input.store.id,
        customerId: input.customer.id,
        walletId: wallet.id,
        purpose: "wallet_topup",
        method: "khqr_direct",
        provider: "khqr_direct",
        tier: "tier1",
        amountMinor: input.amountMinor,
        currency: input.store.currency,
        status: "pending",
        khqrImageUrl: staticQrImageUrl,
        expiresAt,
      })
      .returning()
    if (!payment)
      throw new AppError(ERROR_CODES.INTERNAL, 500, "Top-up was not created")
    return presentPayment(payment)
  }
  const billNumber = topupBillNumber()
  let khqr: { qr: string; md5: string }
  try {
    khqr = generateKhqr({
      config,
      amountMinor: input.amountMinor,
      currency: input.store.currency,
      billNumber,
      storeLabel: input.store.slug,
    })
  } catch (error) {
    throw new AppError(
      ERROR_CODES.PAYMENT_QR_FAILED,
      502,
      error instanceof Error ? error.message : "KHQR generation failed"
    )
  }
  const [payment] = await db
    .insert(paymentTransactions)
    .values({
      storeId: input.store.id,
      customerId: input.customer.id,
      walletId: wallet.id,
      purpose: "wallet_topup",
      method: "khqr_direct",
      provider: "khqr_direct",
      tier: config.tier,
      amountMinor: input.amountMinor,
      currency: input.store.currency,
      status: "pending",
      khqrMd5: khqr.md5,
      khqrString: khqr.qr,
      expiresAt,
    })
    .returning()
  if (!payment)
    throw new AppError(ERROR_CODES.INTERNAL, 500, "Top-up was not created")
  const withImage = await attachTopupCard(
    payment,
    input.store.name,
    input.amountMinor,
    input.store.currency,
    khqr.qr
  )
  return presentPayment(withImage)
}

export async function checkWalletTopup(
  storeId: string,
  customerId: string,
  paymentId: string
) {
  const payment = await requireTopup(storeId, customerId, paymentId)
  if (
    payment.tier === "tier2" &&
    payment.khqrMd5 &&
    payment.status === "pending" &&
    payment.expiresAt &&
    payment.expiresAt.getTime() > Date.now()
  ) {
    const check = await checkTransactionByMd5({
      md5: payment.khqrMd5,
      expectedAmountMinor: payment.amountMinor,
      expectedCurrency: payment.currency,
      token: env.BAKONG_API_TOKEN,
      baseUrl: env.BAKONG_API_BASE_URL,
    })
    if (check.state === "mismatch") {
      await markPaymentRaw(payment.id, check.raw)
    }
    if (check.state === "settled") {
      await settleTier2Payment(payment.id, {
        externalRef: check.hash,
        raw: check.raw,
      })
      const refreshed = await requireTopup(storeId, customerId, paymentId)
      const summary = await walletSummary(storeId, customerId, payment.currency)
      return { payment: await presentPayment(refreshed), wallet: summary }
    }
  }
  const summary = await walletSummary(storeId, customerId, payment.currency)
  return { payment: await presentPayment(payment), wallet: summary }
}

async function requireTopup(
  storeId: string,
  customerId: string,
  paymentId: string
) {
  const [payment] = await db
    .select()
    .from(paymentTransactions)
    .where(
      and(
        eq(paymentTransactions.id, paymentId),
        eq(paymentTransactions.storeId, storeId),
        eq(paymentTransactions.customerId, customerId),
        eq(paymentTransactions.purpose, "wallet_topup")
      )
    )
    .limit(1)
  if (!payment)
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Top-up not found")
  return payment
}

async function attachTopupCard(
  current: typeof paymentTransactions.$inferSelect,
  merchantName: string,
  amountMinor: number,
  currency: Currency,
  payload: string
) {
  try {
    const png = await renderKhqrCard({
      payload,
      merchantName,
      amountLabel: formatMinor(amountMinor, currency),
    })
    const stored = await uploadMedia(
      `stores/${current.storeId}/topup/${current.id}.png`,
      png,
      "image/png"
    )
    const [updated] = await db
      .update(paymentTransactions)
      .set({ khqrImageUrl: stored, updatedAt: new Date() })
      .where(eq(paymentTransactions.id, current.id))
      .returning()
    return updated ?? current
  } catch {
    return current
  }
}

async function presentPayment(
  payment: typeof paymentTransactions.$inferSelect
) {
  return {
    id: payment.id,
    purpose: payment.purpose,
    status: payment.status,
    amountMinor: payment.amountMinor,
    currency: payment.currency,
    amountLabel: formatMinor(payment.amountMinor, payment.currency),
    khqrTier: payment.tier,
    khqrString: payment.khqrString,
    khqrImageUrl: await resolveMediaUrl(payment.khqrImageUrl),
    expiresAt: payment.expiresAt?.toISOString() ?? null,
    createdAt: payment.createdAt.toISOString(),
  }
}

function topupBillNumber(): string {
  return `TU-${randomInt(0, 36 ** 6)
    .toString(36)
    .toUpperCase()
    .padStart(6, "0")}`
}
