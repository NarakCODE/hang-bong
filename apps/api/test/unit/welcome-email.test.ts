import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  WELCOME_EMAIL_SUBJECT,
  buildWelcomeDashboardUrl,
  buildWelcomeEmail,
} from "../../src/lib/welcome-email-pure.js"

describe("welcome-email", () => {
  it("builds escaped HangBong welcome HTML and plain-text email with dashboard link", () => {
    const dashboardUrl = buildWelcomeDashboardUrl("https://hangbong.shop///")
    assert.equal(dashboardUrl, "https://hangbong.shop/dashboard")

    const email = buildWelcomeEmail({
      displayName: 'Narak <Admin> & "Shop"',
      dashboardUrl,
    })
    assert.equal(email.subject, WELCOME_EMAIL_SUBJECT)
    assert.ok(email.html.includes("Welcome to HangBong, Narak &lt;Admin&gt; &amp; &quot;Shop&quot;"))
    assert.ok(!email.html.includes("<Admin>"))
    assert.ok(email.html.includes("Create your storefront"))
    assert.ok(email.html.includes("Connect your Telegram bot"))
    assert.ok(email.html.includes("Enable KHQR checkout"))
    assert.ok(email.html.includes('href="https://hangbong.shop/dashboard"'))
    assert.ok(email.text.includes("Open your dashboard: https://hangbong.shop/dashboard"))
  })
})
