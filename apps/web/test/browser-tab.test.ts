import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { HangBongLogo, HangBongMark } from "@/components/brand/hangbong-logo"
import {
  renderBrandFaviconSvg,
  type BrandFaviconVariant,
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
    light: "/icons/hangbong-cobalt.svg",
    dark: "/icons/hangbong-cobalt-dark.svg",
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
  assert.equal(
    formatBrowserTabTitle(null, { isLocal: false }),
    "HangBong"
  )

  assert.equal(
    resolveDashboardRouteTitle("/dashboard/orders", NAV_LABELS.en),
    "Orders"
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

test("HangBongMark variants and static SVG favicons stay in sync", () => {
  for (const variant of ["cobalt", "dark", "outline", "local"] as const) {
    const html = renderToStaticMarkup(createElement(HangBongMark, { variant }))
    assert.match(html, new RegExp(`data-variant="${variant}"`))
    assert.match(html, /rx="56"/)
    assert.match(html, /fill-rule="evenodd"/)
    assert.match(html, /M112 48H174A32 32/)
    if (variant === "local") {
      assert.match(html, /cx="208" cy="48"/)
    }
  }

  const logoHtml = renderToStaticMarkup(
    createElement(HangBongLogo, { variant: "dark" })
  )
  assert.match(logoHtml, /data-variant="dark"/)
  assert.match(logoHtml, />HangBong</)

  assert.equal(
    fs.readFileSync(path.join(webRoot, "public/icon.svg"), "utf8"),
    renderBrandFaviconSvg("cobalt")
  )
  for (const variant of [
    "cobalt",
    "cobalt-dark",
    "local",
    "local-dark",
  ] satisfies BrandFaviconVariant[]) {
    const file = path.join(webRoot, `public/icons/hangbong-${variant}.svg`)
    assert.equal(fs.readFileSync(file, "utf8"), renderBrandFaviconSvg(variant))
  }
})
