import assert from "node:assert/strict"
import test from "node:test"

import { buildProductPostPreview } from "@/lib/product-post"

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
  assert.equal(
    preview.telegramText,
    "កាហ្វេថ្មី\n\n$8.50 · 🔥 នៅសល់តែ 3 ប៉ុណ្ណោះ"
  )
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
