import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { Button } from "@workspace/ui/components/ui/button"
import { shouldStartNavigationProgress } from "@/components/navigation-progress-bar"

const repoRoot = path.resolve(import.meta.dirname, "../../..")

test("shouldStartNavigationProgress detects same-origin route and query transitions only", () => {
  assert.equal(
    shouldStartNavigationProgress(
      "https://hangbong.app/dashboard/orders",
      "/settings/store"
    ),
    true
  )
  assert.equal(
    shouldStartNavigationProgress(
      "https://hangbong.app/dashboard?view=overview",
      "/dashboard?view=activity"
    ),
    true
  )
  assert.equal(
    shouldStartNavigationProgress(
      "https://hangbong.app/settings/store",
      "/settings/store"
    ),
    false
  )
  assert.equal(
    shouldStartNavigationProgress(
      "https://hangbong.app/settings/store",
      "/settings/store#payments"
    ),
    false
  )
  assert.equal(
    shouldStartNavigationProgress(
      "https://hangbong.app/settings/store",
      "https://example.com/settings/store"
    ),
    false
  )
  assert.equal(
    shouldStartNavigationProgress(
      "https://hangbong.app/settings/store",
      "mailto:support@hangbong.app"
    ),
    false
  )
})

test("merchant dashboard and settings layouts stay synchronous under shared (merchant) bootstrap layout", () => {
  const merchantLayout = fs.readFileSync(
    path.join(repoRoot, "apps/web/app/(merchant)/layout.tsx"),
    "utf8"
  )
  const dashboardLayout = fs.readFileSync(
    path.join(repoRoot, "apps/web/app/(merchant)/dashboard/layout.tsx"),
    "utf8"
  )
  const settingsLayout = fs.readFileSync(
    path.join(repoRoot, "apps/web/app/(merchant)/settings/layout.tsx"),
    "utf8"
  )

  assert.match(merchantLayout, /getCachedDashboardBootstrap/)
  assert.match(merchantLayout, /prefetchMerchantLayoutQueries/)
  assert.doesNotMatch(dashboardLayout, /getCachedDashboardBootstrap/)
  assert.doesNotMatch(dashboardLayout, /prefetchMerchantLayoutQueries/)
  assert.doesNotMatch(settingsLayout, /getCachedDashboardBootstrap/)
  assert.doesNotMatch(settingsLayout, /prefetchMerchantLayoutQueries/)

  const linkButton = React.createElement(
    Button,
    {
      href: "/settings/store",
      onClick: () => {},
    },
    "Settings"
  )
  const html = renderToStaticMarkup(linkButton)
  assert.match(html, /href="\/settings\/store"/)
})
