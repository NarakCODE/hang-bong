import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { createPlanUpgradeRequestBodySchema } from "@hangbong/contracts"

import {
  buildPlanUpgradeRequestEmail,
  buildPlanUpgradeRequestSummary,
} from "../../src/lib/plan-upgrade-request-pure.js"

describe("plan upgrade requests", () => {
  it("needs a paid plan and a way to reach the shop", () => {
    const parse = (body: unknown) =>
      createPlanUpgradeRequestBodySchema.safeParse(body).success
    assert.equal(parse({ planCode: "growth", contact: "@shop" }), true)
    assert.equal(parse({ planCode: "free", contact: "@shop" }), false)
    assert.equal(parse({ planCode: "growth", contact: "  " }), false)
  })

  it("puts the contact before the shop's message in the alert", () => {
    assert.equal(
      buildPlanUpgradeRequestSummary({
        planName: "Growth",
        billingCycle: "yearly",
        contact: "@shop",
        message: "Call after 5 PM",
      }),
      "Wants Growth (yearly). Contact: @shop. Message: Call after 5 PM"
    )
  })

  it("escapes what the shop typed in the email", () => {
    const email = buildPlanUpgradeRequestEmail({
      storeName: "Roast <b>Co</b>",
      planName: "Growth",
      billingCycle: "monthly",
      contact: "@shop",
      message: "<script>alert(1)</script>",
      requestedBy: "Sokha",
      adminUrl: "https://example.test/admin/stores?store=1&tab=entitlements",
    })
    assert.ok(!email.html.includes("<script>"))
    assert.ok(!email.html.includes("<b>Co</b>"))
    assert.match(email.html, /store=1&amp;tab=entitlements/)
    assert.match(email.text, /Contact: @shop/)
  })
})
