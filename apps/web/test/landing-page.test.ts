import assert from "node:assert/strict"
import test from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { SaasLandingPage } from "@/components/marketing/saas-landing-page"

test("SaasLandingPage renders redesigned Cilo-inspired sections and adapts signed-in CTA", () => {
  const signedOutHtml = renderToStaticMarkup(
    createElement(SaasLandingPage, {
      signedIn: false,
      dashboardHref: "/dashboard",
    })
  )

  assert.match(signedOutHtml, /Run your Telegram store\./)
  assert.match(signedOutHtml, /Settle in seconds with KHQR\./)
  assert.match(signedOutHtml, /Start selling/)
  assert.match(signedOutHtml, /Play it again/)
  assert.match(signedOutHtml, /Every commerce tool,/)
  assert.match(signedOutHtml, /Everything a chat store needs,/)
  assert.match(signedOutHtml, /One order ledger,/)
  assert.match(signedOutHtml, />Built for Cambodia commerce</)
  assert.match(signedOutHtml, /Clear plans for every stage,/)
  assert.match(signedOutHtml, /Questions,/)
  assert.match(signedOutHtml, /Start with HangBong\./)
  assert.match(signedOutHtml, /href="\/login"/)
  assert.match(signedOutHtml, /href="\/signup\?next=\/onboarding"/)

  const signedInHtml = renderToStaticMarkup(
    createElement(SaasLandingPage, {
      signedIn: true,
      dashboardHref: "/dashboard",
    })
  )

  assert.match(signedInHtml, /Open dashboard/)
  assert.doesNotMatch(signedInHtml, />Start selling</)
})
