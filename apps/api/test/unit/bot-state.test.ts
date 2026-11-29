import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  applyCartDelta,
  sanitizeCart,
  sanitizeScreen,
  totalCartQty,
} from "../../src/bot/state-pure.js"

describe("bot screen & cart state helpers", () => {
  it("sanitizes corrupted or out-of-range screen payloads", () => {
    const screen = sanitizeScreen({
      started: 1,
      categoryId: 123,
      searchQuery: "   coffee   ",
      awaitingSearch: true,
      page: -5,
      khqrMessageId: -1,
      productId: "prod-1",
      variantId: null,
      qty: 999,
      cart: [
        { variantId: "v1", qty: 2 },
        { variantId: "v1", qty: 3 },
        { variantId: "", qty: 5 },
        { variantId: "v2", qty: 0 },
      ],
    })

    assert.equal(screen.started, true)
    assert.equal(screen.categoryId, null)
    assert.equal(screen.searchQuery, "coffee")
    assert.equal(screen.page, 0)
    assert.equal(screen.khqrMessageId, null)
    assert.equal(screen.productId, "prod-1")
    assert.equal(screen.qty, 1)
    assert.deepEqual(screen.cart, [{ variantId: "v1", qty: 5 }])
  })

  it("clamps additions to maxQty and removes items reduced to 0", () => {
    const added = applyCartDelta([], "v1", 2, 3)
    assert.equal(added.itemQty, 2)
    assert.equal(added.clamped, false)
    assert.equal(totalCartQty(added.cart), 2)

    const clamped = applyCartDelta(added.cart, "v1", 5, 3)
    assert.equal(clamped.itemQty, 3)
    assert.equal(clamped.clamped, true)

    const removed = applyCartDelta(clamped.cart, "v1", -3, 3)
    assert.equal(removed.itemQty, 0)
    assert.equal(removed.cart.length, 0)
  })

  it("caps merged cart quantities at 99", () => {
    const cart = sanitizeCart([
      { variantId: "v1", qty: 80 },
      { variantId: "v1", qty: 50 },
    ])
    assert.deepEqual(cart, [{ variantId: "v1", qty: 99 }])
  })
})
