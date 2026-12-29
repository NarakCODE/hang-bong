import assert from "node:assert/strict"
import test from "node:test"

import { merchantRouteAllowed } from "@/lib/models/access"
import { MOVED_ROUTES } from "@/lib/moved-routes"
import {
  buildSettingsRedirectHref,
  getVisibleSettingsNavItems,
  isSettingsPathname,
  readSettingsReturnHref,
  rememberSettingsReturnHref,
  resolveSettingsBackHref,
  resolveSettingsSectionByPathname,
  resolveSettingsSectionFromTab,
  resolveSettingsSectionLabel,
} from "@/lib/settings-navigation"

test("settings navigation resolves RBAC visibility, legacy tab redirects, and active paths", () => {
  const fullAccess = {
    store: true,
    channels: true,
    delivery: true,
    billing: true,
    developer: true,
  }
  const deliveryOnly = { store: false, channels: false, delivery: true }

  assert.deepEqual(
    getVisibleSettingsNavItems(fullAccess).map((item) => item.id),
    [
      "profile",
      "appearance",
      "notifications",
      "store",
      "billing",
      "channels",
      "payments",
      "delivery",
      "printing",
      "developer",
    ]
  )
  assert.deepEqual(
    getVisibleSettingsNavItems(deliveryOnly).map((item) => item.id),
    ["profile", "appearance", "notifications", "delivery", "printing"]
  )

  assert.equal(
    resolveSettingsSectionByPathname("/settings/payments"),
    "payments"
  )
  assert.equal(
    resolveSettingsSectionByPathname("/dashboard/settings/payments"),
    "payments"
  )
  assert.equal(resolveSettingsSectionByPathname("/settings"), null)

  assert.equal(
    resolveSettingsSectionFromTab("telegram", fullAccess),
    "channels"
  )
  assert.equal(
    resolveSettingsSectionFromTab("telegram", deliveryOnly),
    "profile"
  )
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
  assert.equal(resolveSettingsSectionLabel("store", "en"), "Store details")
  assert.equal(resolveSettingsSectionLabel("store", "km"), "ព័ត៌មានហាង")
  assert.equal(resolveSettingsSectionLabel("channels", "en"), "Connect Apps")
  assert.equal(resolveSettingsSectionLabel("channels", "km"), "ភ្ជាប់កម្មវិធី")

  assert.equal(merchantRouteAllowed("manager", "/settings/delivery"), true)
  assert.equal(merchantRouteAllowed("manager", "/settings/printing"), true)
  assert.equal(merchantRouteAllowed("cashier", "/settings/printing"), false)
  assert.equal(merchantRouteAllowed("manager", "/settings/store"), false)
  assert.equal(
    merchantRouteAllowed("cashier", "/dashboard/customers/labels"),
    true
  )
  assert.equal(
    merchantRouteAllowed("fulfillment", "/dashboard/customers/labels"),
    false
  )
  assert.equal(
    merchantRouteAllowed("fulfillment", "/dashboard/quick-replies"),
    true
  )
  assert.equal(
    merchantRouteAllowed("catalog_editor", "/dashboard/quick-replies"),
    false
  )
  assert.equal(merchantRouteAllowed("cashier", "/settings/profile"), true)
  assert.equal(merchantRouteAllowed("cashier", "/settings/appearance"), true)
  assert.equal(merchantRouteAllowed("cashier", "/settings/notifications"), true)
})

test("pages moved out of Settings keep their old links working", () => {
  const access = { store: true, channels: true, delivery: true }
  for (const [tab, expected] of [
    ["team", "/dashboard/team?x=1"],
    ["customer-labels", "/dashboard/customers/labels?x=1"],
    ["quick-replies", "/dashboard/automation?tab=quick-replies&x=1"],
  ]) {
    assert.equal(
      buildSettingsRedirectHref(new URLSearchParams(`tab=${tab}&x=1`), access),
      expected
    )
  }

  const moved = new Map(
    MOVED_ROUTES.map((route) => [route.source, route.destination])
  )
  assert.equal(moved.get("/settings/labels"), "/dashboard/customers/labels")
  assert.equal(
    moved.get("/settings/quick-replies"),
    "/dashboard/automation?tab=quick-replies"
  )
  assert.equal(moved.get("/settings/team"), "/dashboard/team")
  assert.equal(moved.get("/dashboard/billing"), "/settings/billing")
  assert.equal(moved.get("/dashboard/calendar"), "/dashboard/marketing")
  for (const destination of moved.values()) {
    assert.equal(
      moved.has(destination),
      false,
      `${destination} redirects again`
    )
  }
})

test("settings back navigation resolves user history safely and respects RBAC fallback", () => {
  assert.equal(isSettingsPathname("/settings/profile"), true)
  assert.equal(isSettingsPathname("/dashboard/settings/store"), true)
  assert.equal(isSettingsPathname("/dashboard/products/123"), false)

  assert.equal(
    sanitizeReturnCase("/dashboard/products/123?tab=inventory#top"),
    "/dashboard/products/123?tab=inventory#top"
  )
  assert.equal(sanitizeReturnCase("//evil.example/phish"), null)
  assert.equal(sanitizeReturnCase("https://evil.example/dashboard"), null)
  assert.equal(sanitizeReturnCase("/settings/appearance"), null)
  assert.equal(sanitizeReturnCase("/login"), null)

  const backing = new Map<string, string>()
  const storage = {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => {
      backing.set(key, value)
    },
  }

  rememberSettingsReturnHref("/dashboard/orders?status=paid", storage)
  rememberSettingsReturnHref("/settings/profile", storage)
  assert.equal(readSettingsReturnHref(storage), "/dashboard/orders?status=paid")

  assert.deepEqual(
    resolveSettingsBackHref({
      storedHref: readSettingsReturnHref(storage),
      fallbackHref: "/dashboard",
      isAllowed: (p) => merchantRouteAllowed("owner", p),
    }),
    { href: "/dashboard/orders?status=paid", fromHistory: true }
  )

  assert.deepEqual(
    resolveSettingsBackHref({
      storedHref: null,
      referrer: "https://app.hangbong.test/dashboard/inbox?tab=open",
      origin: "https://app.hangbong.test",
      fallbackHref: "/dashboard",
    }),
    { href: "/dashboard/inbox?tab=open", fromHistory: true }
  )

  assert.deepEqual(
    resolveSettingsBackHref({
      storedHref: null,
      referrer: "https://external.example/dashboard/inbox",
      origin: "https://app.hangbong.test",
      fallbackHref: "/dashboard",
    }),
    { href: "/dashboard", fromHistory: false }
  )

  assert.deepEqual(
    resolveSettingsBackHref({
      storedHref: "/dashboard/team",
      fallbackHref: "/dashboard/orders",
      isAllowed: (p) => merchantRouteAllowed("cashier", p),
    }),
    { href: "/dashboard/orders", fromHistory: false }
  )
})

function sanitizeReturnCase(raw: string): string | null {
  const backing = new Map<string, string>()
  const storage = {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => {
      backing.set(key, value)
    },
  }
  rememberSettingsReturnHref(raw, storage)
  return readSettingsReturnHref(storage)
}
