import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  computeRiderCollectionSummary,
  formatDualCurrencyEquivalent,
} from "@hangbong/contracts"

import { normalizeStorePrintConfig } from "../../src/modules/orders/printing-pure.js"

describe("order printing helpers", () => {
  it("computes COD, deposit, pay-to-courier, pickup, and blocked rider collection accurately", () => {
    const prepaid = computeRiderCollectionSummary({
      paymentMethod: "khqr_direct",
      paymentStatus: "paid",
      fulfillmentMode: "delivery",
      deliveryFeeCollectionMode: "included_in_order",
      totalMinor: 2500,
      paidMinor: 2500,
    })
    assert.equal(prepaid.kind, "prepaid")
    assert.equal(prepaid.totalCollectMinor, 0)
    assert.equal(prepaid.isWarningOrder, false)

    const prepaidCourier = computeRiderCollectionSummary({
      paymentMethod: "khqr_direct",
      paymentStatus: "paid",
      fulfillmentMode: "delivery",
      deliveryFeeCollectionMode: "pay_to_courier",
      totalMinor: 2500,
      paidMinor: 2500,
      courierPayableFeeMinor: 200,
    })
    assert.equal(prepaidCourier.kind, "prepaid_courier_fee")
    assert.equal(prepaidCourier.goodsCollectMinor, 0)
    assert.equal(prepaidCourier.courierFeeCollectMinor, 200)
    assert.equal(prepaidCourier.totalCollectMinor, 200)

    const codPartial = computeRiderCollectionSummary({
      paymentMethod: "cod",
      paymentStatus: "partially_paid",
      codStatus: "unpaid",
      fulfillmentMode: "delivery",
      deliveryFeeCollectionMode: "pay_to_courier",
      totalMinor: 5000,
      paidMinor: 1500,
      courierPayableFeeMinor: 250,
    })
    assert.equal(codPartial.kind, "cod_collect")
    assert.equal(codPartial.goodsCollectMinor, 3500)
    assert.equal(codPartial.courierFeeCollectMinor, 250)
    assert.equal(codPartial.totalCollectMinor, 3750)

    const blocked = computeRiderCollectionSummary({
      paymentMethod: "khqr_direct",
      paymentStatus: "unpaid",
      fulfillmentStatus: "cancelled",
      totalMinor: 1000,
    })
    assert.equal(blocked.kind, "blocked")
    assert.equal(blocked.isWarningOrder, true)
  })

  it("converts USD->KHR and KHR->USD dual currency equivalents properly", () => {
    assert.equal(formatDualCurrencyEquivalent(1000, "USD", 4100), "41,000៛")
    assert.equal(formatDualCurrencyEquivalent(41000, "KHR", 4100), "$10.00")
  })

  it("normalizes store print config with growth autoPrint80mmOnPaid fallback", () => {
    const seeded = normalizeStorePrintConfig(null, true)
    assert.equal(seeded.defaultPaperSize, "80mm")
    assert.equal(seeded.defaultParcelLabelSize, "100x150")
    assert.equal(seeded.autoPrint80mmOnPaid, true)

    const explicit = normalizeStorePrintConfig(
      { autoPrint80mmOnPaid: false, locale: "both" },
      true
    )
    assert.equal(explicit.autoPrint80mmOnPaid, false)
    assert.equal(explicit.locale, "both")
  })
})
