import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, describe, it } from "node:test"

import { closeDb, getDb } from "@hangbong/db"

import {
  countDailyOpsOrders,
  countStuckTier2Payments,
  sumDailyOpsPayments,
} from "../src/daily-ops-queries.js"

const HAS_DB = Boolean(process.env.DATABASE_URL?.trim())

// A day no real row can fall in, so existing data never changes the counts.
const START = new Date("2001-01-01T17:00:00.000Z")
const END = new Date("2001-01-02T17:00:00.000Z")
const INSIDE = new Date("2001-01-02T03:00:00.000Z")

describe("daily ops queries on postgres", { skip: !HAS_DB }, () => {
  after(async () => {
    await closeDb()
  })

  it("counts orders and payments against the real schema", async () => {
    const client = await getDb().$client.connect()
    try {
      await client.query("BEGIN")
      const stuckBefore = await countStuckTier2Payments(client)

      const store = await client.query<{ id: string }>(
        `INSERT INTO stores (slug, name, currency, bot_ui_config_json, ui_config_json, payment_config_json)
         VALUES ($1, 'Daily Ops Test', 'USD', '{}', '{}', '{}') RETURNING id`,
        [`daily-ops-${randomUUID()}`]
      )
      const storeId = store.rows[0]!.id
      const customer = await client.query<{ id: string }>(
        `INSERT INTO customers (store_id) VALUES ($1) RETURNING id`,
        [storeId]
      )
      const customerId = customer.rows[0]!.id

      const orders: [string, string, Date][] = [
        ["paid", "pending", START],
        ["paid", "completed", INSIDE],
        ["unpaid", "ready_for_pickup", INSIDE],
        ["awaiting_verification", "pending", INSIDE],
        ["unpaid", "pending", INSIDE],
        ["expired", "cancelled", INSIDE],
        ["rejected", "cancelled", INSIDE],
        ["unpaid", "cancelled", INSIDE],
        ["refunded", "completed", INSIDE],
        ["paid", "pending", END], // The next day, so not counted.
      ]
      for (const [
        index,
        [payment, fulfillment, createdAt],
      ] of orders.entries()) {
        await client.query(
          `INSERT INTO orders (store_id, customer_id, order_number, payment_status, fulfillment_status,
             payment_method, currency, subtotal_minor, total_minor, expires_at, created_at)
           VALUES ($1, $2, $3, $4, $5, 'khqr_direct', 'USD', 100, 100, $6, $6)`,
          [storeId, customerId, `OPS-${index}`, payment, fulfillment, createdAt]
        )
      }

      const payments: [string, string, number, string | null][] = [
        ["succeeded", "USD", 150, null],
        ["succeeded", "USD", 250, null],
        ["succeeded", "KHR", 40000, null],
        ["failed", "USD", 999, null],
        ["rejected", "USD", 999, null],
        ["pending", "USD", 999, randomUUID()], // Expired KHQR, so stuck.
      ]
      for (const [status, currency, amount, md5] of payments) {
        await client.query(
          `INSERT INTO payment_transactions (store_id, purpose, method, provider, status, currency,
             amount_minor, khqr_md5, expires_at, created_at)
           VALUES ($1, 'wallet_topup', 'khqr_direct', 'khqr_direct', $2, $3, $4, $5, $6, $6)`,
          [storeId, status, currency, amount, md5, INSIDE]
        )
      }

      assert.deepEqual(await countDailyOpsOrders(client, START, END), {
        paid: 3,
        awaitingVerification: 1,
        pendingPayment: 1,
        expired: 1,
        rejected: 1,
        cancelled: 1,
        other: 1,
      })
      assert.deepEqual(await sumDailyOpsPayments(client, START, END), {
        succeededCount: 3,
        failedCount: 1,
        rejectedCount: 1,
        pendingCount: 1,
        settledUsdMinor: 400,
        settledKhrMinor: 40000,
      })
      assert.equal(await countStuckTier2Payments(client), stuckBefore + 1)
    } finally {
      await client.query("ROLLBACK")
      client.release()
    }
  })
})
