import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { isDigitalKeyKhqrBlocked } from "../../src/modules/orders/checkout-policy-pure.js"

process.env.REDIS_URL ??= "redis://127.0.0.1:6379"
process.env.JWT_SECRET ??= "test-jwt-secret-for-checkout-policy"

const { env } = await import("../../src/env.js")

describe("isDigitalKeyKhqrBlocked", () => {
  it("defaults ALLOW_TELEGRAM_DIGITAL_KHQR to false in env", () => {
    assert.equal(env.ALLOW_TELEGRAM_DIGITAL_KHQR, false)
  })

  it("blocks KHQR checkout for digital_key inside Telegram channels by default", () => {
    for (const channel of ["telegram_bot", "telegram_mini_app", undefined] as const) {
      assert.equal(
        isDigitalKeyKhqrBlocked({
          paymentMethod: "khqr_direct",
          fulfillmentTypes: ["digital_key"],
          channel,
          allowTelegramDigitalKhqr: false,
        }),
        true
      )
    }
  })

  it("blocks mixed carts containing digital_key on KHQR inside Telegram", () => {
    assert.equal(
      isDigitalKeyKhqrBlocked({
        paymentMethod: "khqr_direct",
        fulfillmentTypes: ["physical", "digital_key"],
        channel: "telegram_mini_app",
        allowTelegramDigitalKhqr: false,
      }),
      true
    )
  })

  it("allows physical/service KHQR, wallet digital_key, dashboard channel, and override flag", () => {
    assert.equal(
      isDigitalKeyKhqrBlocked({
        paymentMethod: "khqr_direct",
        fulfillmentTypes: ["physical", "service"],
        channel: "telegram_bot",
        allowTelegramDigitalKhqr: false,
      }),
      false
    )
    assert.equal(
      isDigitalKeyKhqrBlocked({
        paymentMethod: "wallet",
        fulfillmentTypes: ["digital_key"],
        channel: "telegram_bot",
        allowTelegramDigitalKhqr: false,
      }),
      false
    )
    assert.equal(
      isDigitalKeyKhqrBlocked({
        paymentMethod: "khqr_direct",
        fulfillmentTypes: ["digital_key"],
        channel: "dashboard",
        allowTelegramDigitalKhqr: false,
      }),
      false
    )
    assert.equal(
      isDigitalKeyKhqrBlocked({
        paymentMethod: "khqr_direct",
        fulfillmentTypes: ["digital_key"],
        channel: "telegram_bot",
        allowTelegramDigitalKhqr: true,
      }),
      false
    )
  })
})
