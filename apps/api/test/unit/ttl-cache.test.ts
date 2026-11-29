import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { TtlCache } from "../../src/lib/ttl-cache.js"

describe("TtlCache", () => {
  it("stores and expires entries based on TTL", () => {
    const cache = new TtlCache<string>({ maxEntries: 10, ttlMs: 1_000 })
    cache.set("a", "alpha", 1_000, 10_000)

    assert.equal(cache.get("a", 10_500), "alpha")
    assert.equal(cache.get("a", 10_999), "alpha")
    assert.equal(cache.get("a", 11_000), undefined)
    assert.equal(cache.size, 0)
  })

  it("evicts oldest entry when exceeding maxEntries", () => {
    const cache = new TtlCache<number>({ maxEntries: 2, ttlMs: 10_000 })
    cache.set("k1", 1, 10_000, 0)
    cache.set("k2", 2, 10_000, 1)
    cache.set("k3", 3, 10_000, 2)

    assert.equal(cache.size, 2)
    assert.equal(cache.get("k1", 3), undefined)
    assert.equal(cache.get("k2", 3), 2)
    assert.equal(cache.get("k3", 3), 3)
  })

  it("refreshes insertion order when overwriting an existing key", () => {
    const cache = new TtlCache<number>({ maxEntries: 2, ttlMs: 10_000 })
    cache.set("k1", 1, 10_000, 0)
    cache.set("k2", 2, 10_000, 1)
    cache.set("k1", 10, 10_000, 2)
    cache.set("k3", 3, 10_000, 3)

    assert.equal(cache.get("k1", 4), 10)
    assert.equal(cache.get("k2", 4), undefined)
    assert.equal(cache.get("k3", 4), 3)
  })

  it("deletes matching keys by prefix", () => {
    const cache = new TtlCache<string>({ maxEntries: 10, ttlMs: 10_000 })
    cache.set("store1:u1", "a", 10_000, 0)
    cache.set("store1:u2", "b", 10_000, 0)
    cache.set("store2:u1", "c", 10_000, 0)

    const removed = cache.deleteByPrefix("store1:")
    assert.equal(removed, 2)
    assert.equal(cache.get("store1:u1", 1), undefined)
    assert.equal(cache.get("store2:u1", 1), "c")
  })
})
