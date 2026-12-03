import assert from "node:assert/strict"
import test from "node:test"

import {
  calculateOrderPricing,
  computeCashierShiftExpectedCash,
  computeSkuMargins,
  evaluateStoreDeletionObligations,
  matchCustomersToSegment,
  matchFaqRule,
  parseCatalogCsvImport,
  serializeCatalogToCsv,
  type BranchSummaryRecord,
  type CrmCustomerRecord,
  type FaqRuleRecord,
  type PromotionRule,
} from "../lib/static-mvp-helpers.js"

test("static MVP pricing engine applies wholesale tiers, modifiers, promos, and free-shipping threshold", () => {
  const promos: PromotionRule[] = [
    {
      id: "p1",
      code: "SAVE10",
      name: "10% off",
      type: "percent",
      discountValue: 1000,
      minSpendMinor: 1000,
      maxDiscountMinor: 500,
      usageLimit: 10,
      usageCount: 1,
      perCustomerLimit: 1,
      targetCategoryIds: [],
      targetProductIds: [],
      startsAt: "2026-01-01T00:00:00.000Z",
      endsAt: "2027-01-01T00:00:00.000Z",
      active: true,
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  ]

  const res = calculateOrderPricing({
    lines: [
      {
        productId: "prod-1",
        variantId: "var-1",
        quantity: 10,
        baseUnitPriceMinor: 500,
        priceTiers: [
          { id: "t1", minQty: 5, unitPriceMinor: 450 },
          { id: "t2", minQty: 10, unitPriceMinor: 400 },
        ],
        selectedModifierDeltaMinor: 50,
      },
    ],
    promotions: promos,
    promoCode: "save10",
    deliveryZone: { feeMinor: 150, freeShippingThresholdMinor: 4000 },
    usdToKhrRate: 4100,
    nowMs: Date.parse("2026-06-01T00:00:00.000Z"),
  })

  assert.equal(res.lines[0]?.appliedTierMinQty, 10)
  assert.equal(res.subtotalMinor, 4500)
  assert.equal(res.discountMinor, 450)
  assert.equal(res.deliveryFeeMinor, 0)
  assert.equal(res.totalMinor, 4050)
  assert.equal(res.khrEquivalentMinor, 166050)
})

test("catalog CSV import validates rows and round-trips export", () => {
  const csv = serializeCatalogToCsv(
    [
      {
        sku: "MK-01",
        name: "Arabica 500g",
        nameKm: "កាហ្វេ",
        variantTitle: "Whole Bean",
        priceMinor: 1250,
        costMinor: 600,
        stockQty: 25,
        lowStockThreshold: 5,
      },
    ],
    "USD"
  )
  const parsed = parseCatalogCsvImport(
    `${csv}\nBAD SKU!,Broken,,Std,-1,0,3,2`,
    "USD"
  )
  assert.equal(parsed.length, 2)
  assert.equal(parsed[0]?.error, null)
  assert.equal(parsed[0]?.priceMinor, 1250)
  assert.equal(parsed[0]?.costMinor, 600)
  assert.notEqual(parsed[1]?.error, null)
})

test("FAQ matcher, segment filter, deletion obligations, shifts, and SKU margins work deterministically", () => {
  const rules: FaqRuleRecord[] = [
    {
      id: "r1",
      title: "Delivery",
      keywords: ["ដឹកជញ្ជូន", "delivery"],
      matchMode: "contains",
      replyTextEn: "Delivery $1.50",
      replyTextKm: "ថ្លៃដឹក $1.50",
      priority: 100,
      enabled: true,
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ]
  assert.equal(matchFaqRule("តើថ្លៃដឹកជញ្ជូនប៉ុន្មាន?", rules)?.id, "r1")
  assert.equal(matchFaqRule("/start", rules), null)

  const customers: CrmCustomerRecord[] = [
    {
      id: "c1",
      telegramUserId: 1,
      telegramUsername: "@vip",
      firstName: "A",
      lastName: "B",
      phone: "012",
      languageCode: "km",
      tags: ["VIP"],
      isVip: true,
      isBlacklisted: false,
      blacklistReason: "",
      savedAddresses: [],
      loyaltyPoints: 100,
      walletBalanceMinor: 500,
      lifetimeSpendMinor: 30000,
      orderCount: 5,
      lastOrderAt: "2026-01-01T00:00:00.000Z",
      purchasedCategories: ["Coffee"],
      loyaltyLedger: [],
      walletLedger: [],
      recentOrders: [],
    },
    {
      id: "c2",
      telegramUserId: 2,
      telegramUsername: "@blocked",
      firstName: "C",
      lastName: "D",
      phone: "013",
      languageCode: "en",
      tags: ["VIP"],
      isVip: true,
      isBlacklisted: true,
      blacklistReason: "COD abuse",
      savedAddresses: [],
      loyaltyPoints: 0,
      walletBalanceMinor: 0,
      lifetimeSpendMinor: 50000,
      orderCount: 2,
      lastOrderAt: "2026-01-01T00:00:00.000Z",
      purchasedCategories: ["Coffee"],
      loyaltyLedger: [],
      walletLedger: [],
      recentOrders: [],
    },
  ]
  const matched = matchCustomersToSegment(customers, {
    vipOnly: true,
    tags: ["VIP"],
    minSpendMinor: 10000,
    inactiveDays: null,
    category: "Coffee",
  })
  assert.deepEqual(
    matched.map((c) => c.id),
    ["c1"]
  )

  const branch: BranchSummaryRecord = {
    id: "b1",
    name: "BKK1",
    slug: "bkk1",
    location: "PP",
    currency: "USD",
    status: "active",
    openOrdersCount: 2,
    pendingPaywayCount: 0,
    unpaidCodCount: 1,
    customerWalletLiabilityMinor: 500,
    inTransitTransfersCount: 0,
    productCount: 10,
    staffCount: 2,
    monthlyRevenueMinor: 10000,
    monthlyCogsMinor: 4000,
    createdAt: "2026-01-01T00:00:00.000Z",
  }
  const obligations = evaluateStoreDeletionObligations(branch)
  assert.equal(obligations.canDelete, false)
  assert.equal(obligations.blockers.length, 3)

  assert.equal(
    computeCashierShiftExpectedCash({
      openingCashMinor: 10000,
      cashSalesMinor: 2500,
      codCollectedMinor: 1000,
      refundTotalMinor: 500,
    }),
    13000
  )

  const margins = computeSkuMargins([
    {
      sku: "SKU-1",
      productName: "Bean",
      variantTitle: "500g",
      quantity: 4,
      unitPriceMinor: 1000,
      unitCostMinor: 400,
    },
  ])
  assert.equal(margins[0]?.grossProfitMinor, 2400)
  assert.equal(margins[0]?.marginPercent, 60)
})
