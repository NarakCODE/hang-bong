import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { ActiveBar } from "@workspace/ui/components/ui/active-bar"
import { merchantRouteAllowed } from "@/lib/models/access"
import {
  buildSettingsRedirectHref,
  getVisibleSettingsNavItems,
  resolveSettingsSectionByPathname,
  resolveSettingsSectionFromTab,
  resolveSettingsSectionLabel,
} from "@/lib/settings-navigation"

test("settings navigation resolves RBAC visibility, legacy tab redirects, and active paths", () => {
  const fullAccess = {
    store: true,
    channels: true,
    delivery: true,
    team: true,
    billing: true,
    quickReplies: true,
    webhooks: true,
  }
  const deliveryOnly = { store: false, channels: false, delivery: true }

  assert.deepEqual(
    getVisibleSettingsNavItems(fullAccess).map((item) => item.id),
    [
      "store",
      "profile",
      "appearance",
      "notifications",
      "team",
      "billing",
      "channels",
      "payments",
      "delivery",
      "printing",
      "quick-replies",
      "webhooks",
    ]
  )
  assert.deepEqual(
    getVisibleSettingsNavItems(deliveryOnly).map((item) => item.id),
    ["profile", "appearance", "notifications", "delivery", "printing"]
  )

  assert.equal(resolveSettingsSectionByPathname("/settings/payments"), "payments")
  assert.equal(
    resolveSettingsSectionByPathname("/dashboard/settings/payments"),
    "payments"
  )
  assert.equal(resolveSettingsSectionByPathname("/settings"), null)

  assert.equal(resolveSettingsSectionFromTab("telegram", fullAccess), "channels")
  assert.equal(resolveSettingsSectionFromTab("telegram", deliveryOnly), "profile")
  assert.equal(resolveSettingsSectionFromTab(null, deliveryOnly), "profile")
  assert.equal(resolveSettingsSectionFromTab(null, fullAccess), "profile")
  assert.equal(
    resolveSettingsSectionFromTab(null, {
      store: false,
      channels: false,
      delivery: false,
    }),
    "profile"
  )

  const params = new URLSearchParams(
    "tab=channels&messenger=select&selectionToken=tok123"
  )
  assert.equal(
    buildSettingsRedirectHref(params, fullAccess),
    "/settings/channels?messenger=select&selectionToken=tok123"
  )
  assert.equal(
    buildSettingsRedirectHref(new URLSearchParams(), fullAccess),
    "/settings/profile"
  )
  assert.equal(resolveSettingsSectionLabel("channels", "en"), "Connect Apps")
  assert.equal(resolveSettingsSectionLabel("channels", "km"), "ភ្ជាប់កម្មវិធី")

  assert.equal(merchantRouteAllowed("manager", "/settings/delivery"), true)
  assert.equal(merchantRouteAllowed("manager", "/settings/printing"), true)
  assert.equal(merchantRouteAllowed("cashier", "/settings/printing"), false)
  assert.equal(merchantRouteAllowed("manager", "/settings/store"), false)
  assert.equal(merchantRouteAllowed("cashier", "/settings/profile"), true)
  assert.equal(merchantRouteAllowed("cashier", "/settings/appearance"), true)
  assert.equal(merchantRouteAllowed("cashier", "/settings/notifications"), true)

  const activeBarHtml = renderToStaticMarkup(
    React.createElement(ActiveBar, { top: 60 })
  )
  assert.match(activeBarHtml, /bg-fill-quinary/)
  assert.match(activeBarHtml, /translate-y-\(--top\)/)
})
