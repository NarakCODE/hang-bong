import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  buildChannelProductCard,
  buildItemsStartPayload,
  buildProductDeepLink,
  formatOrderLinkItems,
  isCatalogDeepLink,
  parseItemsStartPayload,
  parseOrderLinkItems,
  parsePostToken,
  parseProductDeepLink,
} from "@hangbong/contracts"

const ID = "11111111-1111-4111-8111-111111111111"
const TOKEN = "a1b2".repeat(4)
const payloadOf = (url: string) => new URL(url).searchParams.get("start") ?? ""

describe("channel post links", () => {
  it("carry the post in both buttons and stay within Telegram's limit", () => {
    const card = (availableQty: number) =>
      buildChannelProductCard({
        botUsername: "@shop_bot",
        productId: ID,
        name: "Bag",
        active: true,
        postToken: TOKEN,
        variants: [
          { title: "One", priceMinor: 100, currency: "USD", availableQty },
        ],
      })
    const order = payloadOf(card(1).buttonUrl)
    assert.ok(order.length <= 64)
    assert.match(order, /^[A-Za-z0-9_-]+$/)
    assert.equal(parseProductDeepLink(order), ID)
    assert.equal(parsePostToken(order), TOKEN)

    const soldOut = payloadOf(card(0).buttonUrl)
    assert.ok(isCatalogDeepLink(soldOut))
    assert.equal(parsePostToken(soldOut), TOKEN)
  })

  it("keep working without a post", () => {
    const plain = payloadOf(buildProductDeepLink("shop_bot", ID))
    assert.equal(parseProductDeepLink(plain), ID)
    assert.equal(parsePostToken(plain), null)
    assert.ok(isCatalogDeepLink("catalog"))
    assert.equal(parsePostToken("shop"), null)
    assert.equal(parseProductDeepLink(`p_${ID}_bad token`), null)
  })
})

describe("item links", () => {
  it("survive the shop link and the bot link", () => {
    const items = [
      { code: "A01", qty: 2 },
      { code: "HB-001", qty: 1 },
    ]
    assert.deepEqual(parseOrderLinkItems(formatOrderLinkItems(items)), items)
    const payload = buildItemsStartPayload(items)
    assert.equal(payload, "l_A01-2_HB-001-1")
    assert.deepEqual(parseItemsStartPayload(payload!), items)
  })

  it("refuse what Telegram cannot carry", () => {
    assert.equal(buildItemsStartPayload([{ code: "A 1", qty: 1 }]), null)
    assert.equal(
      buildItemsStartPayload(
        Array.from({ length: 12 }, (_, i) => ({ code: `CODE${i}`, qty: 1 }))
      ),
      null
    )
    assert.deepEqual(parseItemsStartPayload("link_abc"), [])
    assert.deepEqual(parseOrderLinkItems("A01:0,:3,B02"), [
      { code: "B02", qty: 1 },
    ])
  })
})
