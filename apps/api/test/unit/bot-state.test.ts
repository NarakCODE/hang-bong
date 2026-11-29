import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { defaultBotUiConfig } from "@hangbong/contracts"

import {
  localizedName,
  resolveBotLocale,
  resolvePersistentActionFromText,
} from "../../src/bot/i18n.js"
import { persistentKeyboard } from "../../src/bot/renderer.js"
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
      catalogView: "invalid",
      imageIndex: -2,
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
    assert.equal(screen.catalogView, null)
    assert.equal(screen.imageIndex, 0)
    assert.equal(screen.page, 0)
    assert.equal(screen.khqrMessageId, null)
    assert.equal(screen.productId, "prod-1")
    assert.equal(screen.qty, 1)
    assert.deepEqual(screen.cart, [{ variantId: "v1", qty: 5 }])

    const withImageView = sanitizeScreen({
      catalogView: "image",
      language: "km",
      imageIndex: 3,
    })
    assert.equal(withImageView.catalogView, "image")
    assert.equal(withImageView.language, "km")
    assert.equal(withImageView.imageIndex, 3)
  })

  it("resolves customer language preferences and bilingual menu labels", () => {
    const cfg = defaultBotUiConfig("Test Shop")
    assert.equal(resolveBotLocale(cfg, { language: "km" }, "en"), "km")
    assert.equal(resolveBotLocale(cfg, { language: null }, "km-KH"), "km")
    assert.equal(resolveBotLocale(cfg, { language: "en" }, "km"), "en")
    assert.equal(resolvePersistentActionFromText(cfg, "🌐 Language"), "language")
    assert.equal(resolvePersistentActionFromText(cfg, "🌐 ភាសា"), "language")
    assert.equal(resolvePersistentActionFromText(cfg, "🛒 ទំនិញ"), "catalog")
    assert.equal(
      localizedName({ name: "Coffee", nameKm: "កាហ្វេ" }, "km"),
      "កាហ្វេ"
    )
    assert.equal(
      localizedName({ name: "Coffee", nameKm: "កាហ្វេ" }, "en"),
      "Coffee"
    )

    const legacyCfg = {
      ...cfg,
      persistentMenu: [{ label: "🛍 Shop", action: "catalog" as const }],
    }
    const builtKm = persistentKeyboard(legacyCfg, "km").build()
    assert.equal(
      builtKm.flat().some((btn) => typeof btn === "object" && "text" in btn && btn.text === "🌐 ភាសា"),
      true
    )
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
