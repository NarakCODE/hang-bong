import assert from "node:assert/strict"
import test from "node:test"

import { buildProductPostPreview, productPickerInfo } from "@/lib/product-post"

const variant = (onHand: number, reserved = 0) => ({
  id: "v",
  title: "250g",
  sku: "S",
  priceMinor: 850,
  onHand,
  reserved,
  lowStockThreshold: 5,
})
const base = {
  currency: "USD" as const,
  shopLink: "https://shop.test/s/roast?product=1",
}

test("a Khmer caption gets its price, stock and order line in Khmer", () => {
  const preview = buildProductPostPreview({
    ...base,
    product: { active: true, variants: [variant(10, 7)] },
    caption: " កាហ្វេថ្មី ",
  })
  assert.equal(preview.telegramText, "កាហ្វេថ្មី\n\n$8.50 · 🔥 នៅសល់តែ 3 ប៉ុណ្ណោះ")
  assert.equal(preview.buttonText, "🛒 បញ្ជាទិញឥឡូវនេះ")
  assert.equal(
    preview.copyText,
    `កាហ្វេថ្មី\n\n$8.50\nបញ្ជាទិញនៅទីនេះ៖ ${base.shopLink}`
  )
})

test("an English caption stays English, and an empty one shows nothing", () => {
  const product = { active: true, variants: [variant(20)] }
  assert.equal(
    buildProductPostPreview({ ...base, product, caption: "New beans" })
      .telegramText,
    "New beans\n\n$8.50 · ✅ 20 in stock"
  )
  assert.equal(
    buildProductPostPreview({ ...base, product, caption: "  " }).telegramText,
    ""
  )
})

test("a product row shows the post's price, free stock and why it can't go out", () => {
  const info = (active: boolean, ...variants: ReturnType<typeof variant>[]) =>
    productPickerInfo({ active, variants }, "USD")
  assert.deepEqual(info(true, variant(10, 7), variant(2)), {
    price: "$8.50",
    available: 5,
    state: "in_stock",
  })
  assert.equal(
    info(true, variant(4), { ...variant(4), priceMinor: 1200 }).price,
    "$8.50 – $12.00"
  )
  // More reserved than on hand never takes stock from another option.
  assert.equal(info(true, variant(1, 3), variant(2)).available, 2)
  assert.equal(info(true, variant(3, 3)).state, "sold_out")
  assert.equal(info(false, variant(3)).state, "draft")
})
