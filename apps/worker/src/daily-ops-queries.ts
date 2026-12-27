import type {
  OrderFulfillmentStatus,
  OrderPaymentStatus,
} from "@hangbong/contracts"
import { deriveUnifiedOrderStatus } from "@hangbong/db"

import type { DailyOpsSnapshot } from "./daily-ops-format.js"

// Kept apart from daily-ops-summary.ts so tests can run it without Redis.

interface Queryable {
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>
}

interface OrderCountRow {
  payment_status: OrderPaymentStatus
  fulfillment_status: OrderFulfillmentStatus
  count: number
}

interface PaymentSumRow {
  status: string
  currency: string
  count: number
  total_minor: string | number
}

interface CountRow {
  count: number
}

export async function countDailyOpsOrders(
  db: Queryable,
  start: Date,
  end: Date
): Promise<DailyOpsSnapshot["orders"]> {
  const result = await db.query(
    `SELECT payment_status, fulfillment_status, COUNT(*)::int AS count
     FROM orders
     WHERE created_at >= $1 AND created_at < $2
     GROUP BY payment_status, fulfillment_status`,
    [start, end]
  )

  const orders = {
    paid: 0,
    awaitingVerification: 0,
    pendingPayment: 0,
    expired: 0,
    rejected: 0,
    cancelled: 0,
    other: 0,
  }
  for (const row of result.rows as OrderCountRow[]) {
    const count = Number(row.count) || 0
    switch (
      deriveUnifiedOrderStatus(row.payment_status, row.fulfillment_status)
    ) {
      case "paid":
      case "preparing":
      case "shipped":
      case "ready_for_pickup":
      case "completed":
        orders.paid += count
        break
      case "awaiting_verification":
        orders.awaitingVerification += count
        break
      case "pending_payment":
        orders.pendingPayment += count
        break
      case "expired":
        orders.expired += count
        break
      case "rejected":
        orders.rejected += count
        break
      case "cancelled":
        orders.cancelled += count
        break
      default:
        orders.other += count
        break
    }
  }
  return orders
}

export async function sumDailyOpsPayments(
  db: Queryable,
  start: Date,
  end: Date
): Promise<Omit<DailyOpsSnapshot["payments"], "stuckTier2Expired">> {
  const result = await db.query(
    `SELECT status, currency, COUNT(*)::int AS count, COALESCE(SUM(amount_minor), 0)::bigint AS total_minor
     FROM payment_transactions
     WHERE created_at >= $1 AND created_at < $2
     GROUP BY status, currency`,
    [start, end]
  )

  const payments = {
    succeededCount: 0,
    failedCount: 0,
    rejectedCount: 0,
    pendingCount: 0,
    settledUsdMinor: 0,
    settledKhrMinor: 0,
  }
  for (const row of result.rows as PaymentSumRow[]) {
    const count = Number(row.count) || 0
    const minor = Number(row.total_minor) || 0
    if (row.status === "succeeded") {
      payments.succeededCount += count
      if (row.currency === "USD") {
        payments.settledUsdMinor += minor
      } else if (row.currency === "KHR") {
        payments.settledKhrMinor += minor
      }
    } else if (row.status === "failed") {
      payments.failedCount += count
    } else if (row.status === "rejected") {
      payments.rejectedCount += count
    } else if (row.status === "pending") {
      payments.pendingCount += count
    }
  }
  return payments
}

export async function countStuckTier2Payments(db: Queryable): Promise<number> {
  const result = await db.query(
    `SELECT COUNT(*)::int AS count
     FROM payment_transactions
     WHERE status = 'pending'
       AND khqr_md5 IS NOT NULL
       AND expires_at IS NOT NULL
       AND expires_at < NOW()`
  )
  return Number((result.rows as CountRow[])[0]?.count ?? 0) || 0
}
