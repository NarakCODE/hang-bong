import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  canTopUpWithKhqr,
  ERROR_CODES,
  hasConfiguredKhqr,
} from "@hangbong/contracts"
import { CommerceError } from "@hangbong/db"

import { getBotCopy } from "../../src/bot/i18n.js"
import {
  isPaymentCallback,
  paymentErrorText,
} from "../../src/bot/payment-error.js"
import { AppError } from "../../src/lib/errors.js"

const QR = "/media/stores/1/qr.png"

describe("KHQR availability", () => {
  it("needs an uploaded QR in use, or a Bakong account", () => {
    const none = { mode: "static_qr", staticQrImageUrl: " ", bakongAccountId: "" }
    assert.equal(hasConfiguredKhqr(none), false)
    assert.equal(hasConfiguredKhqr({ ...none, staticQrImageUrl: QR }), true)
    assert.equal(
      hasConfiguredKhqr({ ...none, mode: "emvco_khqr", staticQrImageUrl: QR }),
      false
    )
    assert.equal(
      hasConfiguredKhqr({ ...none, bakongAccountId: "shop@aba" }),
      true
    )
  })

  it("allows wallet top-up only with the shop's own QR or Bakong account", () => {
    assert.equal(canTopUpWithKhqr({ bakongAccountId: "" }), false)
    assert.equal(
      canTopUpWithKhqr({ bakongAccountId: "", staticQrImageUrl: QR }),
      true
    )
    assert.equal(canTopUpWithKhqr({ bakongAccountId: "shop@aba" }), true)
  })
})

describe("payment failure messages", () => {
  it("covers every button that takes payment, and nothing else", () => {
    for (const data of ["co:khqr", "co:wallet", "w:pay:khqr_direct", "w:pay:cod", "k:id:1", "t:500"]) {
      assert.equal(isPaymentCallback(data), true, data)
    }
    for (const data of ["co:clear", "co:cod", "w:cancel", "wpg:khqr", "m:cart"]) {
      assert.equal(isPaymentCallback(data), false, data)
    }
  })

  it("explains a missing or removed QR in the customer's language", () => {
    const missing = new AppError(
      ERROR_CODES.PAYMENT_NOT_CONFIGURED,
      409,
      "Upload a payment QR before taking QR payments"
    )
    const removed = new CommerceError("QR_ACCOUNT_UNAVAILABLE", "gone")
    for (const locale of ["en", "km"] as const) {
      const copy = getBotCopy(locale)
      assert.equal(paymentErrorText(copy, missing), copy.khqrUnavailable)
      assert.equal(paymentErrorText(copy, removed), copy.khqrUnavailable)
    }
  })

  it("keeps the reason of other known errors and hides unknown ones", () => {
    const copy = getBotCopy("en")
    const stock = new CommerceError("INSUFFICIENT_STOCK", "Only 2 left")
    assert.match(paymentErrorText(copy, stock), /Only 2 left/)
    assert.equal(
      paymentErrorText(copy, new Error("connect ECONNREFUSED")),
      copy.paymentFailed
    )
  })
})
