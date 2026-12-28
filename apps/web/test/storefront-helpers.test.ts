import assert from "node:assert/strict"
import test from "node:test"

import type { ProductRecord } from "@/lib/api/schemas"
import {
  buildVariantLookup,
  computeCartSummary,
  computeNextCartState,
  computeSwitchedVariantCartState,
  filterStorefrontProducts,
  formatOrderStatusLabel,
  getOrderStatusTone,
  getProductCartQty,
  getProductPriceSummary,
  groupCartItemsByProduct,
  resolveCheckoutMethods,
  resolveSelectedMethod,
} from "@/lib/storefront-helpers"

const SAMPLE_PRODUCTS: ProductRecord[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    categoryId: "cat-drinks",
    name: "Iced Latte",
    nameKm: "កាហ្វេទឹកដោះគោទឹកកក",
    description: "Double espresso with chilled milk",
    fulfillmentType: "physical",
    active: true,
    imageLabel: "latte.png",
    imageUrl: "https://cdn.example.com/latte.png",
    galleryUrls: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    variants: [
      {
        id: "var-latte-s",
        title: "Regular",
        sku: "LAT-S",
        priceMinor: 250,
        currency: "USD",
        stockQty: 10,
        reservedQty: 0,
        availableQty: 10,
        lowStockThreshold: 2,
      },
      {
        id: "var-latte-l",
        title: "Large",
        sku: "LAT-L",
        priceMinor: 350,
        currency: "USD",
        stockQty: 5,
        reservedQty: 1,
        availableQty: 4,
        lowStockThreshold: 2,
      },
    ],
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    categoryId: "cat-bakery",
    name: "Butter Croissant",
    nameKm: "នំប៉័ងក្រូសង់",
    description: "Flaky pastry baked daily",
    fulfillmentType: "physical",
    active: true,
    imageLabel: "croissant.png",
    imageUrl: null,
    galleryUrls: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    variants: [
      {
        id: "var-croissant",
        title: "Single",
        sku: "CRO-1",
        priceMinor: 200,
        currency: "USD",
        stockQty: 0,
        reservedQty: 0,
        availableQty: 0,
        lowStockThreshold: 1,
      },
    ],
  },
]

test("filterStorefrontProducts filters by category, search across fields, and out-of-stock setting", () => {
  const allVisible = filterStorefrontProducts(SAMPLE_PRODUCTS, {
    activeCategory: "all",
    search: "",
    outOfStockBehavior: "show_badge",
  })
  assert.equal(allVisible.length, 2)

  const hideOutOfStock = filterStorefrontProducts(SAMPLE_PRODUCTS, {
    activeCategory: "all",
    search: "",
    outOfStockBehavior: "hide",
  })
  assert.deepEqual(
    hideOutOfStock.map((p) => p.id),
    ["11111111-1111-4111-8111-111111111111"]
  )

  const kmMatch = filterStorefrontProducts(SAMPLE_PRODUCTS, {
    activeCategory: "all",
    search: "កាហ្វេ",
    outOfStockBehavior: "show_badge",
  })
  assert.equal(kmMatch.length, 1)
  assert.equal(kmMatch[0]?.name, "Iced Latte")

  const descMatch = filterStorefrontProducts(SAMPLE_PRODUCTS, {
    activeCategory: "cat-bakery",
    search: "pastry",
    outOfStockBehavior: "show_badge",
  })
  assert.equal(descMatch.length, 1)
  assert.equal(descMatch[0]?.name, "Butter Croissant")
})

test("computeNextCartState clamps quantities cleanly and deletes zeroed entries", () => {
  const initial: Record<string, number> = {}
  const added = computeNextCartState(initial, "var-latte-s", 2, 3)
  assert.deepEqual(added, { "var-latte-s": 2 })

  const capped = computeNextCartState(added, "var-latte-s", 5, 3)
  assert.deepEqual(capped, { "var-latte-s": 3 })

  const removed = computeNextCartState(capped, "var-latte-s", -3, 3)
  assert.deepEqual(removed, {})

  const unchanged = computeNextCartState(removed, "missing", -1, 3)
  assert.equal(unchanged, removed)
})

test("computeCartSummary, getProductCartQty, and getProductPriceSummary aggregate variants accurately", () => {
  const lookup = buildVariantLookup(SAMPLE_PRODUCTS)
  const cart = { "var-latte-s": 2, "var-latte-l": 1, unknown: 4 }

  const summary = computeCartSummary(cart, lookup, 150)
  assert.equal(summary.count, 3)
  assert.equal(summary.subtotalMinor, 850)
  assert.equal(summary.deliveryFeeMinor, 150)
  assert.equal(summary.totalMinor, 1000)
  assert.equal(summary.items.length, 2)

  const emptySummary = computeCartSummary({}, lookup, 150)
  assert.equal(emptySummary.count, 0)
  assert.equal(emptySummary.totalMinor, 0)
  assert.equal(emptySummary.deliveryFeeMinor, 0)

  assert.equal(getProductCartQty(SAMPLE_PRODUCTS[0]!, cart), 3)
  assert.deepEqual(getProductPriceSummary(SAMPLE_PRODUCTS[0]!), {
    minPriceMinor: 250,
    hasMultiplePrices: true,
    totalAvailable: 14,
  })
  assert.deepEqual(getProductPriceSummary(SAMPLE_PRODUCTS[1]!), {
    minPriceMinor: 200,
    hasMultiplePrices: false,
    totalAvailable: 0,
  })
})

test("formatOrderStatusLabel and getOrderStatusTone format statuses in sentence case", () => {
  assert.equal(formatOrderStatusLabel("pending_payment"), "Pending payment")
  assert.equal(
    formatOrderStatusLabel("awaiting_verification"),
    "Awaiting verification"
  )
  assert.equal(getOrderStatusTone("paid"), "green")
  assert.equal(getOrderStatusTone("preparing"), "green")
  assert.equal(getOrderStatusTone("rejected"), "red")
  assert.equal(getOrderStatusTone("pending_payment"), "amber")
})

test("groupCartItemsByProduct groups variants under one product and computeSwitchedVariantCartState switches with clamping", () => {
  const lookup = buildVariantLookup(SAMPLE_PRODUCTS)
  const initialCart = { "var-latte-s": 2 }
  const switched = computeSwitchedVariantCartState(
    initialCart,
    "var-latte-s",
    "var-latte-l",
    4
  )
  assert.deepEqual(switched, { "var-latte-l": 2 })

  const merged = computeSwitchedVariantCartState(
    { "var-latte-s": 3, "var-latte-l": 2 },
    "var-latte-s",
    "var-latte-l",
    4
  )
  assert.deepEqual(merged, { "var-latte-l": 4 })

  const unchanged = computeSwitchedVariantCartState(
    initialCart,
    "var-latte-s",
    "var-croissant",
    0
  )
  assert.equal(unchanged, initialCart)

  const summary = computeCartSummary(
    { "var-latte-s": 1, "var-latte-l": 2 },
    lookup,
    0
  )
  const groups = groupCartItemsByProduct(summary.items, SAMPLE_PRODUCTS)
  assert.equal(groups.length, 1)
  assert.equal(groups[0]?.productId, "11111111-1111-4111-8111-111111111111")
  assert.equal(groups[0]?.items.length, 2)
  assert.equal(groups[0]?.variants.length, 2)
  assert.equal(groups[0]?.totalCount, 3)
  assert.equal(groups[0]?.totalMinor, 950)
})

test("checkout never offers KHQR the shop cannot take", () => {
  const noQr = {
    enabledMethods: ["abapay" as const, "cod" as const],
    walletEnabled: true,
    codSupported: true,
  }
  assert.deepEqual(resolveCheckoutMethods(noQr), ["cod"])
  assert.deepEqual(resolveCheckoutMethods({ ...noQr, codSupported: false }), [])
  assert.deepEqual(
    resolveCheckoutMethods({
      ...noQr,
      enabledMethods: ["khqr", "cod", "wallet"],
    }),
    ["khqr_direct", "cod", "wallet"]
  )
})

test("a payment method removed while shopping falls back to one that works", () => {
  assert.equal(resolveSelectedMethod(["cod"], "khqr_direct"), "cod")
  assert.equal(resolveSelectedMethod([], "khqr_direct"), null)
  assert.equal(resolveSelectedMethod(["khqr_direct", "cod"], "cod"), "cod")
  assert.equal(
    resolveSelectedMethod(["khqr_direct", "cod", "wallet"], null),
    "khqr_direct"
  )
})
