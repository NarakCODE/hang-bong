import assert from "node:assert/strict"
import test from "node:test"

import {
  buildFinanceExportUrl,
  computeOrderPaymentProgress,
  formatDeliveryZoneSummary,
  formatDualCurrencySummary,
  formatFinanceMethodLabel,
  getFinanceDatePresetRange,
  resolveDashboardTab,
  resolvePaywaySelectorOptions,
} from "../lib/finance-helpers"

test("formatDualCurrencySummary converts USD and KHR cleanly with store FX rate", () => {
  const usd = formatDualCurrencySummary(1250, "USD", 4100)
  assert.equal(usd.primary, "$12.50")
  assert.equal(usd.secondary, "51,250៛")
  assert.equal(usd.secondaryCurrency, "KHR")

  const khr = formatDualCurrencySummary(41_000, "KHR", 4100)
  assert.equal(khr.primary, "41,000៛")
  assert.equal(khr.secondary, "$10.00")
  assert.equal(khr.secondaryCurrency, "USD")
})

test("getFinanceDatePresetRange returns deterministic YYYY-MM-DD bounds", () => {
  const anchor = new Date("2026-12-15T10:30:00.000Z")
  assert.deepEqual(getFinanceDatePresetRange("today", anchor), {
    from: "2026-12-15",
    to: "2026-12-15",
  })
  assert.deepEqual(getFinanceDatePresetRange("7d", anchor), {
    from: "2026-12-09",
    to: "2026-12-15",
  })
  assert.deepEqual(getFinanceDatePresetRange("month", anchor), {
    from: "2026-12-01",
    to: "2026-12-15",
  })
})

test("computeOrderPaymentProgress computes partial payment and refundable balance", () => {
  const partial = computeOrderPaymentProgress(5000, 1500, 0)
  assert.equal(partial.paidMinor, 1500)
  assert.equal(partial.remainingMinor, 3500)
  assert.equal(partial.refundableMinor, 1500)
  assert.equal(partial.percentPaid, 30)
  assert.equal(partial.isPartiallyPaid, true)

  const refunded = computeOrderPaymentProgress(5000, 5000, 2000)
  assert.equal(refunded.remainingMinor, 0)
  assert.equal(refunded.refundableMinor, 3000)
  assert.equal(refunded.isPartiallyPaid, false)
})

test("resolvePaywaySelectorOptions filters online methods and falls back to ABA KHQR", () => {
  assert.deepEqual(
    resolvePaywaySelectorOptions(["khqr", "abapay", "cards"]).map(
      (item) => item.option
    ),
    ["abapay_khqr", "abapay_deeplink", "cards"]
  )
  assert.deepEqual(
    resolvePaywaySelectorOptions(["cod"]).map((item) => item.option),
    ["abapay_khqr"]
  )
})

test("buildFinanceExportUrl and formatDeliveryZoneSummary format outputs safely", () => {
  assert.equal(
    buildFinanceExportUrl("store-1", {
      format: "xlsx",
      from: "2026-12-01",
      to: "2026-12-15",
    }),
    "/api/stores/store-1/finance/export?format=xlsx&from=2026-12-01&to=2026-12-15"
  )
  assert.equal(
    formatDeliveryZoneSummary(
      { feeMinor: 150, freeShippingThresholdMinor: 2500 },
      "USD"
    ),
    "$1.50 (free over $25.00)"
  )
  assert.equal(formatFinanceMethodLabel("aba_payway"), "ABA PayWay")
})

test("resolveDashboardTab respects analytics and finance permissions", () => {
  assert.equal(
    resolveDashboardTab({
      tabParam: null,
      canViewAnalytics: true,
      canViewFinance: true,
    }),
    "overview"
  )
  assert.equal(
    resolveDashboardTab({
      tabParam: "finance",
      canViewAnalytics: true,
      canViewFinance: true,
    }),
    "finance"
  )
  assert.equal(
    resolveDashboardTab({
      tabParam: "overview",
      canViewAnalytics: false,
      canViewFinance: true,
    }),
    "finance"
  )
  assert.equal(
    resolveDashboardTab({
      tabParam: "finance",
      canViewAnalytics: true,
      canViewFinance: false,
    }),
    "overview"
  )
  assert.equal(
    resolveDashboardTab({
      tabParam: "finance",
      canViewAnalytics: false,
      canViewFinance: false,
    }),
    null
  )
})
