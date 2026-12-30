import assert from "node:assert/strict"
import test from "node:test"

import {
  buildTodayActivityBuckets,
  formatMinorCompact,
} from "../components/tma-admin/tma-admin-activity"
import type { TmaAdminOrderItem } from "../lib/api/tma-admin"

function makeOrder(
  overrides: Partial<TmaAdminOrderItem> & { createdAt: string; totalMinor: number }
): TmaAdminOrderItem {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    orderNumber: "#HB-1001",
    status: "paid",
    paymentStatus: "paid",
    fulfillmentStatus: "pending",
    totalLabel: "$10.00",
    currency: "USD",
    slipImageUrl: null,
    paymentReference: null,
    trackingNumber: null,
    customerName: "Dara",
    itemCount: 1,
    items: [],
    ...overrides,
  }
}

test("buildTodayActivityBuckets groups only today's non-rejected orders into 12 two-hour slots", () => {
  const now = new Date(2026, 11, 29, 15, 30, 0)
  const orders: TmaAdminOrderItem[] = [
    makeOrder({ createdAt: new Date(2026, 11, 29, 9, 15).toISOString(), totalMinor: 1250 }),
    makeOrder({ createdAt: new Date(2026, 11, 29, 14, 10).toISOString(), totalMinor: 2500 }),
    makeOrder({ createdAt: new Date(2026, 11, 29, 15, 45).toISOString(), totalMinor: 1500 }),
    makeOrder({ createdAt: new Date(2026, 11, 29, 14, 20).toISOString(), totalMinor: 9900, status: "rejected" }),
    makeOrder({ createdAt: new Date(2026, 11, 28, 14, 20).toISOString(), totalMinor: 5000 }),
  ]

  const result = buildTodayActivityBuckets(orders, "USD", now)
  assert.equal(result.buckets.length, 12)
  assert.equal(result.todayOrderCount, 3)
  assert.equal(result.defaultIndex, 7)
  assert.equal(result.buckets[4]?.orderCount, 1)
  assert.equal(result.buckets[4]?.totalLabel, "$12.50")
  assert.equal(result.buckets[7]?.orderCount, 2)
  assert.equal(result.buckets[7]?.totalLabel, "$40")
  assert.equal(result.buckets[7]?.heightPercent, 100)
})

test("buildTodayActivityBuckets falls back to current slot when no orders today and formats KHR", () => {
  const now = new Date(2026, 11, 29, 11, 0, 0)
  const empty = buildTodayActivityBuckets([], "KHR", now)
  assert.equal(empty.todayOrderCount, 0)
  assert.equal(empty.defaultIndex, 5)
  assert.equal(formatMinorCompact(41000, "KHR"), "41,000 ៛")
})
