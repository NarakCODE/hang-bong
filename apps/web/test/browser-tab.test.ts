import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import {
  HangBongLogo,
  HangBongMark,
  HangBongMarkMono,
} from "@/components/brand/hangbong-logo"
import {
  HANG_BONG_MARK_B_PATH,
  HANG_BONG_MARK_H_PATH,
  renderBrandIconSvg,
  renderLocalIconSvg,
  type LocalIconVariant,
} from "@/lib/brand-icon"
import {
  formatBrowserTabTitle,
  isLocalHostname,
  isLocalRuntime,
  resolveAdminRouteTitle,
  resolveBrowserTabIcons,
  resolveDashboardRouteTitle,
} from "@/lib/browser-tab"
import { NAV_LABELS } from "@/lib/hangbong-types"

const testDir = path.dirname(fileURLToPath(import.meta.url))
const webRoot = path.resolve(testDir, "..")

test("local runtime and browser tab helpers format titles and icon variants", () => {
  assert.equal(isLocalHostname("localhost"), true)
  assert.equal(isLocalHostname("127.0.0.1"), true)
  assert.equal(isLocalHostname("roastco.localhost"), true)
  assert.equal(isLocalHostname("hangbong.shop"), false)

  assert.equal(
    isLocalRuntime({ nodeEnv: "production", hostname: "localhost" }),
    true
  )
  assert.equal(
    isLocalRuntime({ nodeEnv: "production", hostname: "hangbong.shop" }),
    false
  )
  assert.equal(
    isLocalRuntime({ nodeEnv: "development", hostname: "hangbong.shop" }),
    true
  )

  assert.deepEqual(resolveBrowserTabIcons({ isLocal: true }), {
    light: "/icons/hangbong-local.svg",
    dark: "/icons/hangbong-local-dark.svg",
    fallback: "/icons/hangbong-local.svg",
  })
  assert.deepEqual(resolveBrowserTabIcons({ isLocal: false }), {
    light: "/icon.svg",
    dark: "/icon.svg",
    fallback: "/icon.svg",
  })

  assert.equal(
    formatBrowserTabTitle("Orders", {
      isLocal: true,
      storeName: "Roast & Co.",
    }),
    "[Local] Orders · Roast & Co. | HangBong"
  )
  assert.equal(
    formatBrowserTabTitle("[Local] Sign in | HangBong", { isLocal: true }),
    "[Local] Sign in | HangBong"
  )
  assert.equal(formatBrowserTabTitle(null, { isLocal: false }), "HangBong")

  assert.equal(
    resolveDashboardRouteTitle("/dashboard/orders", NAV_LABELS.en),
    "Orders"
  )
  assert.equal(
    resolveDashboardRouteTitle("/dashboard/live", NAV_LABELS.en),
    "Live"
  )
  assert.equal(
    resolveDashboardRouteTitle(
      "/dashboard/orders/ord-1",
      NAV_LABELS.en,
      [],
      "en",
      [{ id: "ord-1", orderNumber: "1048" }]
    ),
    "Order #1048"
  )
  assert.equal(
    resolveDashboardRouteTitle("/dashboard/orders/ord-missing", NAV_LABELS.en),
    "Order details"
  )
  assert.equal(
    resolveDashboardRouteTitle("/dashboard/customers", NAV_LABELS.en),
    "Customers"
  )
  assert.equal(
    resolveDashboardRouteTitle("/dashboard/marketing", NAV_LABELS.en),
    "Marketing"
  )
  assert.equal(
    resolveDashboardRouteTitle("/dashboard/automation", NAV_LABELS.en),
    "Automation"
  )
  assert.equal(
    resolveDashboardRouteTitle("/dashboard/broadcasts", NAV_LABELS.en),
    "Broadcasts"
  )
  assert.equal(
    resolveDashboardRouteTitle("/dashboard/stores", NAV_LABELS.en),
    "Stores"
  )
  assert.equal(
    resolveDashboardRouteTitle("/settings/channels", NAV_LABELS.en),
    "Connect Apps · Settings"
  )
  assert.equal(
    resolveDashboardRouteTitle(
      "/dashboard/products/prod-1",
      NAV_LABELS.en,
      [{ id: "prod-1", name: "Iced Khmer latte", nameKm: "កាហ្វេទឹកកក" }],
      "en"
    ),
    "Iced Khmer latte"
  )
  assert.equal(
    resolveAdminRouteTitle("/admin/approvals"),
    "Approvals · Platform admin"
  )
  assert.equal(
    resolveAdminRouteTitle("/admin/kyc"),
    "KYC queue · Platform admin"
  )
  assert.equal(
    resolveAdminRouteTitle("/admin/system"),
    "System & outbox · Platform admin"
  )
  assert.equal(
    resolveAdminRouteTitle("/admin/country-access"),
    "Country access · Platform admin"
  )
})

test("The logo component and the static SVG icons draw the same mark", () => {
  const markHtml = renderToStaticMarkup(createElement(HangBongMark))
  const monoHtml = renderToStaticMarkup(createElement(HangBongMarkMono))
  const logoHtml = renderToStaticMarkup(createElement(HangBongLogo))
  for (const html of [markHtml, monoHtml, logoHtml]) {
    assert.ok(html.includes(HANG_BONG_MARK_H_PATH))
    assert.ok(html.includes(HANG_BONG_MARK_B_PATH))
  }
  assert.match(monoHtml, /fill="currentColor"/)
  assert.match(logoHtml, />HangBong</)

  // Two logos on one page must not share gradient ids.
  const pair = renderToStaticMarkup(
    createElement(
      "div",
      null,
      createElement(HangBongMark),
      createElement(HangBongMark)
    )
  )
  const ids = [...pair.matchAll(/ id="([^"]+)"/g)].map((match) => match[1])
  assert.equal(ids.length, 4)
  assert.equal(new Set(ids).size, 4)

  const readPublic = (file: string) =>
    fs.readFileSync(path.join(webRoot, "public", file), "utf8")
  assert.equal(readPublic("icon.svg"), renderBrandIconSvg())
  assert.equal(
    readPublic("brand/hangbong/hangbong-icon.svg"),
    renderBrandIconSvg()
  )
  for (const variant of ["local", "local-dark"] satisfies LocalIconVariant[]) {
    assert.equal(
      readPublic(`icons/hangbong-${variant}.svg`),
      renderLocalIconSvg(variant)
    )
  }
})
