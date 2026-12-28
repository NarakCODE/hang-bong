import assert from "node:assert/strict"
import test from "node:test"

import type { ProductRecord } from "@/lib/api/schemas"
import { buildContinueInTelegramLink, resolveShopLink } from "@/lib/shop-link"

const variant = (
  id: string,
  sku: string,
  liveCode: string | null,
  availableQty = 10
) => ({ id, sku, liveCode, availableQty }) as ProductRecord["variants"][number]
const product = (id: string, variants: ProductRecord["variants"]) =>
  ({ id, name: id, variants }) as ProductRecord

const products = [
  product("dress", [
    variant("dress-s", "DR-S", "A01"),
    variant("dress-m", "DR-M", "A01"),
  ]),
  product("bag", [variant("bag-1", "BAG-1", "B02", 3)]),
  product("hat", [variant("hat-1", "HAT 1", null)]),
  product("gone", [variant("gone-1", "GONE", "C03", 0)]),
]

test("a comment link fills the cart by live code or SKU", () => {
  assert.deepEqual(resolveShopLink(products, { live: "b02:2,dr-s:1" }), {
    cart: { "bag-1": 2, "dress-s": 1 },
    productId: null,
    hasMissing: false,
  })
})

test("a code shared by several options opens the product to choose", () => {
  assert.deepEqual(resolveShopLink(products, { live: "A01:1" }), {
    cart: {},
    productId: "dress",
    hasMissing: false,
  })
})

test("sold out, unknown and short items are reported", () => {
  assert.deepEqual(resolveShopLink(products, { live: "C03:1,ZZ9:1,B02:9" }), {
    cart: { "bag-1": 3 },
    productId: null,
    hasMissing: true,
  })
  assert.equal(resolveShopLink(products, { product: "old" })?.hasMissing, true)
})

test("a product link opens the product, other visits open the shop", () => {
  assert.equal(resolveShopLink(products, { product: "bag" })?.productId, "bag")
  assert.equal(resolveShopLink(products, {}), null)
  assert.equal(resolveShopLink(products, { live: "" }), null)
})

test("the Telegram button carries a cart only when all of it fits", () => {
  const link = (
    cart: Record<string, number>,
    productId: string | null = null
  ) =>
    buildContinueInTelegramLink({
      botHandle: "shop_bot",
      products,
      cart,
      productId,
    })

  assert.deepEqual(link({ "bag-1": 2, "dress-m": 1 }), {
    url: "https://t.me/shop_bot?start=l_B02-2_DR-M-1",
    carriesCart: true,
  })
  // "HAT 1" has a space, which Telegram does not allow.
  assert.deepEqual(link({ "bag-1": 1, "hat-1": 1 }), {
    url: "https://t.me/shop_bot?start=shop",
    carriesCart: false,
  })
  assert.equal(link({}, "bag").url, "https://t.me/shop_bot?start=p_bag")
})
