import assert from "node:assert/strict"
import test from "node:test"

import {
  clearQueryCache,
  dedupeInflight,
  invalidateQueryCache,
  readQueryCache,
  writeCursorCache,
  writeQueryCache,
} from "@/hooks/query-cache"

test("query cache differentiates fresh, stale, and expired entries", () => {
  clearQueryCache()
  writeQueryCache("analytics:s1:today:", { paidRevenueMinor: 1200 }, 1_000)

  const fresh = readQueryCache("analytics:s1:today:", {
    staleTimeMs: 15_000,
    gcTimeMs: 60_000,
    now: 5_000,
  })
  assert.equal(fresh.isFresh, true)
  assert.equal(fresh.isStale, false)
  assert.equal(fresh.entry?.kind, "query")

  const stale = readQueryCache("analytics:s1:today:", {
    staleTimeMs: 15_000,
    gcTimeMs: 60_000,
    now: 20_000,
  })
  assert.equal(stale.isFresh, false)
  assert.equal(stale.isStale, true)
  assert.ok(stale.entry)

  const expired = readQueryCache("analytics:s1:today:", {
    staleTimeMs: 15_000,
    gcTimeMs: 60_000,
    now: 70_000,
  })
  assert.equal(expired.entry, null)
  assert.equal(expired.isFresh, false)
})

test("dedupeInflight shares one active request per key", async () => {
  clearQueryCache()
  let calls = 0
  const run = () =>
    dedupeInflight("store:s1:", async () => {
      calls += 1
      await Promise.resolve()
      return { ok: true as const, data: { id: "s1" } }
    })

  const [first, second] = await Promise.all([run(), run()])
  assert.equal(calls, 1)
  assert.deepEqual(first, second)

  await run()
  assert.equal(calls, 2)
})

test("invalidateQueryCache marks matching prefixes stale and clearQueryCache resets", () => {
  clearQueryCache()
  writeQueryCache("orders:s1", { count: 1 }, 10_000)
  writeCursorCache(
    "products:s1",
    { items: [{ id: "p1" }], nextCursor: null, hasMore: false },
    10_000
  )

  invalidateQueryCache("orders:")
  const orders = readQueryCache("orders:s1", { now: 10_500 })
  const products = readQueryCache("products:s1", { now: 10_500 })
  assert.equal(orders.isFresh, false)
  assert.equal(orders.isStale, true)
  assert.equal(products.isFresh, true)

  clearQueryCache()
  assert.equal(readQueryCache("orders:s1", { now: 10_500 }).entry, null)
  assert.equal(readQueryCache("products:s1", { now: 10_500 }).entry, null)
})
