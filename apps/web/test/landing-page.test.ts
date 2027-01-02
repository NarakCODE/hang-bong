import assert from "node:assert/strict"
import test from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { AuthShell } from "@/components/auth/auth-shell"
import { CHAT_SCRIPT } from "@/components/marketing/chat-script"
import { LANDING_COPY } from "@/components/marketing/landing-copy"
import { SaasLandingPage } from "@/components/marketing/saas-landing-page"

const render = (signedIn: boolean, initialLocale: "en" | "km") =>
  renderToStaticMarkup(
    createElement(SaasLandingPage, {
      signedIn,
      dashboardHref: "/dashboard",
      initialLocale,
    })
  )

test("SaasLandingPage shows the sky-blue hero, interactive demo, plans and answers", () => {
  const html = render(false, "en")
  assert.match(html, /Your online shop,/)
  assert.match(html, /Open your shop,/)
  assert.match(html, /id="how"/)
  assert.match(html, /Sala Goods/)
  assert.match(html, /id="pricing"/)
  assert.match(html, /plan=growth&amp;billing=yearly/)
  assert.match(html, /id="faq"/)
  assert.match(html, /Telegram, Messenger, and Instagram today/)
  assert.match(html, /WhatsApp is coming soon/)
  assert.match(html, /href="\/login"/)
  assert.match(html, /href="\/signup\?next=\/onboarding"/)
  assert.match(html, /href="\/privacy"/)
  assert.match(html, /href="\/terms"/)
  assert.match(html, /href="#main-content"/)
  assert.match(html, /aria-label="[^"]*switch to Khmer"/)
})

test("SaasLandingPage sends signed-in people to their dashboard", () => {
  const html = render(true, "en")
  assert.match(html, /Open dashboard/)
  assert.doesNotMatch(html, /href="\/login"/)
  assert.doesNotMatch(html, />Open a shop</)
})

test("SaasLandingPage renders in Khmer", () => {
  const html = render(false, "km")
  assert.match(html, /ហាងអនឡាញរបស់អ្នក/)
  assert.match(html, /សំណួរដែលម្ចាស់ហាង/)
  assert.match(html, /សាកល្បងទិញ និងលក់/)
  assert.doesNotMatch(html, /Your online shop|Everything you need/)
})

test("The sample chat has the same working steps in both languages", () => {
  const shape = (locale: "en" | "km") =>
    CHAT_SCRIPT[locale].threads.map((thread) => ({
      id: thread.id,
      nodes: Object.entries(thread.nodes).map(([name, node]) => ({
        name,
        say: node.say.map((m) => (typeof m === "string" ? "text" : m.card)),
        replies: node.replies.map((r) => ("to" in r ? r.to : `>${r.open}`)),
      })),
    }))
  assert.deepEqual(shape("en"), shape("km"))

  for (const thread of CHAT_SCRIPT.en.threads) {
    for (const node of Object.values(thread.nodes)) {
      assert.ok(node.replies.length > 0)
      for (const reply of node.replies) {
        if ("to" in reply) assert.ok(thread.nodes[reply.to], reply.to)
      }
    }
  }
})

test("Plan prices and limits match between languages", () => {
  const prices = (locale: "en" | "km") =>
    LANDING_COPY[locale].pricing.tiers.map((tier) => [
      tier.id,
      tier.monthlyUsd,
      tier.yearlyUsd,
    ])
  assert.deepEqual(prices("en"), prices("km"))
})

test("AuthShell renders its full-layout brand link, footer, and centered panel without a cover photo", () => {
  const html = renderToStaticMarkup(
    createElement(AuthShell, {
      mainLabel: "Sign in",
      logoHref: "/login",
      children: createElement("div", null, "Form content"),
    })
  )
  assert.match(html, /<main[^>]*aria-label="Sign in"/)
  assert.match(html, /aria-label="HangBong home"/)
  assert.match(html, /href="\/login"/)
  assert.match(html, /M27,30 H32 A4,4/)
  assert.match(html, /rx="32"/)
  assert.doesNotMatch(html, /\/editorial\/auth-shophouse-dusk\.jpg/)
  assert.match(html, /href="\/terms"/)
  assert.match(html, /href="\/privacy"/)
  assert.match(html, /Form content/)
})
