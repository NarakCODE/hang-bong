import assert from "node:assert/strict"
import test from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { SaasLandingPage } from "@/components/marketing/saas-landing-page"

test("SaasLandingPage renders English and Khmer locales cleanly without Bakong KHQR references", () => {
  const signedOutHtml = renderToStaticMarkup(
    createElement(SaasLandingPage, {
      signedIn: false,
      dashboardHref: "/dashboard",
      initialLocale: "en",
    })
  )

  assert.match(signedOutHtml, /Sell in Telegram\./)
  assert.match(signedOutHtml, /Chat to courier in seconds\./)
  assert.match(signedOutHtml, /\/landing\/hero-1\.jpeg/)
  assert.match(signedOutHtml, /\/editorial\/arch-steering-commerce\.jpg/)
  assert.match(signedOutHtml, /\/landing\/hero-3\.jpeg/)
  assert.match(signedOutHtml, /hero-black-fade/)
  assert.match(signedOutHtml, /hero-demo-fade/)
  assert.doesNotMatch(signedOutHtml, /bg-text-black/)
  assert.match(
    signedOutHtml,
    /https:\/\/api\.dicebear\.com\/11\.x\/jonna\/svg\?seed=/
  )
  assert.match(signedOutHtml, /Start selling/)
  assert.match(signedOutHtml, /Replay/)
  assert.match(signedOutHtml, /Every commerce tool,/)
  assert.match(signedOutHtml, /One ledger\./)
  assert.match(signedOutHtml, /One order ledger,/)
  assert.match(signedOutHtml, /Customer opens shop/)
  assert.doesNotMatch(signedOutHtml, /\.json\b/i)
  assert.match(signedOutHtml, />Built for Cambodia commerce</)
  assert.match(signedOutHtml, /Simple plans\./)
  assert.match(signedOutHtml, /Questions,/)
  assert.match(signedOutHtml, /Start with HangBong\./)
  assert.match(signedOutHtml, /placeholder="you@store\.com"/)
  assert.match(signedOutHtml, /href="\/login"/)
  assert.match(signedOutHtml, /href="\/signup\?next=\/onboarding"/)
  assert.match(signedOutHtml, /<header[^>]*data-floating-header="true"[^>]*class="[^"]*\bfixed\b/)
  assert.match(signedOutHtml, /floating-glass-nav/)
  assert.match(signedOutHtml, /id="main-content"[^>]*scroll-mt-24/)
  assert.match(signedOutHtml, /min-h-dvh/)
  assert.match(signedOutHtml, /bg-bg-base/)
  assert.match(signedOutHtml, /pt-24[^>]*sm:pt-28/)
  assert.match(signedOutHtml, /mt-auto[^>]*scroll-mt-24/)
  assert.match(signedOutHtml, /hero-demo-fade rounded-t-2xl/)
  assert.doesNotMatch(signedOutHtml, /class="dark flex max-w-3xl/)
  assert.match(signedOutHtml, /<span[^>]*data-slot="button-content"[^>]*>Get started<\/span>/)
  assert.match(signedOutHtml, /<span[^>]*data-slot="button"[^>]*>Send reminder<\/span>/)
  assert.match(signedOutHtml, /<span[^>]*data-slot="button"[^>]*>.*Create product<\/span>/)
  assert.doesNotMatch(signedOutHtml, /khqr|bakong/i)

  const signedInHtml = renderToStaticMarkup(
    createElement(SaasLandingPage, {
      signedIn: true,
      dashboardHref: "/dashboard",
      initialLocale: "en",
    })
  )

  assert.match(signedInHtml, /Open dashboard/)
  assert.doesNotMatch(signedInHtml, />Start selling</)

  const khmerHtml = renderToStaticMarkup(
    createElement(SaasLandingPage, {
      signedIn: false,
      dashboardHref: "/dashboard",
      initialLocale: "km",
    })
  )

  assert.match(khmerHtml, /លក់ក្នុង Telegram។/)
  assert.match(khmerHtml, /បញ្ជីការបញ្ជាទិញតែមួយ/)
  assert.match(khmerHtml, /បង្កើតឡើងសម្រាប់ពាណិជ្ជកម្មកម្ពុជា/)
  assert.match(khmerHtml, /ខ្មែរ/)
  assert.doesNotMatch(khmerHtml, /khqr|bakong/i)
})
