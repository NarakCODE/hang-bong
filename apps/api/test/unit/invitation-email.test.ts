import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  buildInvitationEmail,
  buildInvitationUrl,
} from "../../src/lib/invitation-email-pure.js"

describe("invitation-email", () => {
  it("links to the invite page, names the role and escapes store text", () => {
    const inviteUrl = buildInvitationUrl("https://hangbong.shop//", "abc_-123")
    assert.equal(inviteUrl, "https://hangbong.shop/invite/abc_-123")

    const email = buildInvitationEmail({
      storeName: "Roast\r\nBcc: x <b>Co</b>",
      inviterName: "Sokha & Dara",
      email: "staff@example.test",
      role: "catalog_editor",
      inviteUrl,
      expiresAt: new Date("2026-12-28T18:00:00Z"),
    })
    assert.equal(email.subject, "Join Roast Bcc: x <b>Co</b> on HangBong")
    assert.ok(!email.html.includes("<b>Co</b>"))
    assert.ok(email.html.includes("Sokha &amp; Dara invited you"))
    assert.ok(email.html.includes(`href="${inviteUrl}"`))
    assert.ok(email.text.includes("as catalog editor"))
    assert.ok(email.text.includes(inviteUrl))
    assert.ok(email.text.includes("staff@example.test"))
    // 18:00 UTC is already the next day in Phnom Penh.
    assert.ok(email.text.includes("29 December 2026"))
  })
})
