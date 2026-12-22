import assert from "node:assert/strict"
import test from "node:test"
import type { DeliveryZoneDto, InboxProductItem, OrderDraft } from "@hangbong/contracts"

import {
  addVariantToDraftLines,
  buildInboxOrderChatSummary,
  computeInboxDeliveryFee,
  computeInboxOrderTotals,
  getInboxOrderBlocker,
  hydrateDraftLinesFromOrderDraft,
  inboxProductMatchesQuery,
  inboxVariantsMatchingQuery,
  updateDraftLineQty,
} from "../lib/inbox-order-state"

const PRODUCT_LATTE: InboxProductItem = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Iced Khmer latte",
  nameKm: "កាហ្វេទឹកដោះគោទឹកកក",
  description: "",
  fulfillmentType: "physical",
  active: true,
  imageUrl: null,
  currency: "USD",
  minPriceMinor: 250,
  maxPriceMinor: 350,
  totalAvailableQty: 2,
  deepLink: null,
  variants: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Regular",
      sku: "LATTE-REG",
      priceMinor: 250,
      currency: "USD",
      stockQty: 2,
      reservedQty: 0,
      availableQty: 2,
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      title: "Large",
      sku: "LATTE-LG",
      priceMinor: 350,
      currency: "USD",
      stockQty: 1,
      reservedQty: 1,
      availableQty: 0,
    },
  ],
}

const ZONE_PP: DeliveryZoneDto = {
  id: "44444444-4444-4444-8444-444444444444",
  storeId: "55555555-5555-4555-8555-555555555555",
  name: "Phnom Penh Central",
  nameKm: "ភ្នំពេញកណ្តាល",
  currency: "USD",
  feeMinor: 150,
  freeShippingThresholdMinor: 1000,
  coverage: null,
  sortOrder: 0,
  active: true,
  archivedAt: null,
  createdAt: "2026-12-03T00:00:00.000Z",
  updatedAt: "2026-12-03T00:00:00.000Z",
}

test("inbox order state searches Khmer/SKU, enforces physical stock cap, and hydrates drafts", () => {
  assert.equal(inboxProductMatchesQuery(PRODUCT_LATTE, "កាហ្វេ"), true)
  assert.equal(inboxProductMatchesQuery(PRODUCT_LATTE, "latte large"), true)
  assert.equal(inboxProductMatchesQuery(PRODUCT_LATTE, "latte matcha"), false)

  const add1 = addVariantToDraftLines(
    [],
    PRODUCT_LATTE,
    PRODUCT_LATTE.variants[0]!,
    "USD"
  )
  assert.equal(add1.lines.length, 1)
  const add2 = addVariantToDraftLines(
    add1.lines,
    PRODUCT_LATTE,
    PRODUCT_LATTE.variants[0]!,
    "USD"
  )
  assert.equal(add2.lines[0]?.qty, 2)
  const addOver = addVariantToDraftLines(
    add2.lines,
    PRODUCT_LATTE,
    PRODUCT_LATTE.variants[0]!,
    "USD"
  )
  assert.match(addOver.error ?? "", /Only 2 available/)

  const stepped = updateDraftLineQty(add2.lines, add2.lines[0]!.key, 5)
  assert.equal(stepped[0]?.qty, 2)

  const draft: OrderDraft = {
    id: "66666666-6666-4666-8666-666666666666",
    storeId: ZONE_PP.storeId,
    conversationId: "77777777-7777-4777-8777-777777777777",
    customerId: "88888888-8888-4888-8888-888888888888",
    createdByUserId: null,
    status: "draft",
    currency: "USD",
    items: [
      {
        kind: "catalog",
        variantId: PRODUCT_LATTE.variants[0]!.id,
        productId: PRODUCT_LATTE.id,
        title: "Iced Khmer latte (Regular)",
        qty: 2,
        unitPriceMinor: 250,
        lineTotalMinor: 500,
      },
    ],
    subtotalMinor: 500,
    deliveryFeeMinor: 150,
    courierPayableFeeMinor: 0,
    fulfillmentMode: "delivery",
    deliveryProviderId: null,
    deliveryRateId: null,
    deliveryZoneId: ZONE_PP.id,
    deliveryRateVersion: null,
    deliveryQuoteVersion: null,
    deliveryFeeCollectionMode: "included_in_order",
    deliveryFeeSource: "zone",
    freeShippingOverride: false,
    manualDeliveryFeeMinor: null,
    totalMinor: 650,
    note: "Less ice",
    confirmedOrderId: null,
    confirmedAt: null,
    confirmedByUserId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  const hydrated = hydrateDraftLinesFromOrderDraft(draft, [PRODUCT_LATTE])
  assert.equal(hydrated[0]?.kind, "catalog")
  if (hydrated[0]?.kind === "catalog") {
    assert.equal(hydrated[0].maxQty, 2)
  }
})

test("inbox order totals, delivery zone free threshold, blockers, and chat summary stay consistent", () => {
  const belowThreshold = computeInboxDeliveryFee({
    fulfillmentMode: "delivery",
    freeShipping: false,
    selectedZone: ZONE_PP,
    manualFeeMinor: 0,
    subtotalMinor: 500,
  })
  assert.deepEqual(belowThreshold, { feeMinor: 150, qualifiedFreeShipping: false })

  const aboveThreshold = computeInboxDeliveryFee({
    fulfillmentMode: "delivery",
    freeShipping: false,
    selectedZone: ZONE_PP,
    manualFeeMinor: 0,
    subtotalMinor: 1200,
  })
  assert.deepEqual(aboveThreshold, { feeMinor: 0, qualifiedFreeShipping: true })

  const pickup = computeInboxDeliveryFee({
    fulfillmentMode: "pickup",
    freeShipping: false,
    selectedZone: ZONE_PP,
    manualFeeMinor: 200,
    subtotalMinor: 500,
  })
  assert.deepEqual(pickup, { feeMinor: 0, qualifiedFreeShipping: true })

  const totals = computeInboxOrderTotals({
    lines: [
      {
        key: "custom:1",
        kind: "custom",
        title: "Gift bag",
        qty: 2,
        unitPriceMinor: 250,
      },
    ],
    deliveryFeeMinor: 150,
    paymentMethod: "cod",
  })
  assert.deepEqual(totals, {
    itemCount: 2,
    subtotalMinor: 500,
    deliveryFeeMinor: 150,
    totalMinor: 650,
    stillToCollectMinor: 650,
  })

  assert.match(
    getInboxOrderBlocker({
      lines: [
        {
          key: "custom:1",
          kind: "custom",
          title: "Gift bag",
          qty: 1,
          unitPriceMinor: 250,
        },
      ],
      paymentMethod: "khqr_direct",
      khqrAvailable: false,
      walletEnabled: true,
      locale: "en",
    }) ?? "",
    /Configure Bakong KHQR/
  )

  const summary = buildInboxOrderChatSummary({
    storeName: "Roast & Co.",
    customerName: "Dara",
    lines: [
      {
        key: "custom:1",
        kind: "custom",
        title: "Iced Khmer latte",
        qty: 2,
        unitPriceMinor: 250,
      },
    ],
    subtotalMinor: 500,
    deliveryFeeMinor: 150,
    totalMinor: 650,
    currency: "USD",
    fulfillmentMode: "delivery",
    phone: "012 345 678",
    address: "BKK1",
    zoneName: "Phnom Penh Central",
    note: "",
    locale: "en",
  })
  assert.match(summary, /Total: \$6\.50/)
  assert.match(summary, /Phnom Penh Central/)
})

test("searching a variant lists that variant, not its siblings", () => {
  const titles = (query: string) =>
    inboxVariantsMatchingQuery(PRODUCT_LATTE, query).map((v) => v.title)
  assert.deepEqual(titles("large"), ["Large"])
  assert.deepEqual(titles("latte large"), ["Large"])
  assert.deepEqual(titles("LATTE-REG"), ["Regular"])
  assert.deepEqual(titles("latte"), ["Regular", "Large"])
  assert.deepEqual(titles(""), ["Regular", "Large"])
})
