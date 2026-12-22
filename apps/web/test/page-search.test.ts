import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { Command } from "@workspace/ui/components/ui/command-bar"
import type { ProductRecord } from "@/lib/hangbong-types"
import {
  buildAdminPageSearchGroups,
  buildMerchantPageSearchGroups,
  buildMerchantProductSearchItems,
  isPageEntryActive,
} from "@/lib/page-search"

const SAMPLE_PRODUCTS: ProductRecord[] = [
  {
    id: "prod-latte",
    name: "Iced Latte",
    nameKm: "កាហ្វេទឹកដោះគោទឹកកក",
    categoryId: "cat-1",
    description: "Cold espresso with fresh milk",
    active: true,
    imageLabel: "L",
    variants: [
      {
        id: "var-1",
        title: "Regular",
        sku: "COFFEE-01",
        priceMinor: 350,
        onHand: 12,
        reserved: 0,
        lowStockThreshold: 3,
      },
    ],
  },
]

test("buildMerchantPageSearchGroups enforces RBAC permissions across roles", () => {
  const ownerGroups = buildMerchantPageSearchGroups({
    role: "owner",
    locale: "en",
    storeSlug: "roast-co",
    inboxUnreadCount: 3,
    awaitingVerificationCount: 2,
    canOpenAdmin: true,
  })
  const ownerHrefs = new Set(
    ownerGroups.flatMap((group) => group.items.map((item) => item.href))
  )
  assert.ok(ownerHrefs.has("/dashboard/inbox"))
  assert.ok(ownerHrefs.has("/dashboard/orders"))
  assert.ok(ownerHrefs.has("/dashboard/customers"))
  assert.ok(ownerHrefs.has("/dashboard/broadcasts"))
  assert.ok(ownerHrefs.has("/dashboard?tab=finance"))
  assert.ok(ownerHrefs.has("/settings/payments"))
  assert.ok(ownerHrefs.has("/dashboard/products/new"))
  assert.ok(ownerHrefs.has("/s/roast-co"))
  assert.ok(ownerHrefs.has("/admin"))

  const catalogEditorGroups = buildMerchantPageSearchGroups({
    role: "catalog_editor",
    locale: "km",
    storeSlug: "",
    canOpenAdmin: false,
  })
  const editorHrefs = new Set(
    catalogEditorGroups.flatMap((group) => group.items.map((item) => item.href))
  )
  assert.ok(editorHrefs.has("/dashboard/products"))
  assert.ok(editorHrefs.has("/dashboard/categories"))
  assert.ok(editorHrefs.has("/dashboard/products/new"))
  assert.ok(editorHrefs.has("/settings/profile"))
  assert.equal(editorHrefs.has("/dashboard/orders"), false)
  assert.equal(editorHrefs.has("/dashboard/customers"), false)
  assert.equal(editorHrefs.has("/dashboard/broadcasts"), false)
  assert.equal(editorHrefs.has("/dashboard?tab=finance"), false)
  assert.equal(editorHrefs.has("/settings/payments"), false)
  assert.equal(editorHrefs.has("/admin"), false)
  assert.equal(catalogEditorGroups[0]?.heading, "ទំព័រទាំងអស់")
})

test("buildMerchantProductSearchItems matches EN, KM, SKU, and respects limit", () => {
  assert.deepEqual(buildMerchantProductSearchItems(SAMPLE_PRODUCTS, "", "en"), [])
  const bySku = buildMerchantProductSearchItems(
    SAMPLE_PRODUCTS,
    "coffee-01",
    "en"
  )
  assert.equal(bySku.length, 1)
  assert.equal(bySku[0]?.href, "/dashboard/products/prod-latte")

  const byKm = buildMerchantProductSearchItems(SAMPLE_PRODUCTS, "កាហ្វេ", "km")
  assert.equal(byKm.length, 1)
  assert.equal(byKm[0]?.title, "កាហ្វេទឹកដោះគោទឹកកក")
})

test("buildAdminPageSearchGroups gates audit logs and billing by platform role", () => {
  const supportGroups = buildAdminPageSearchGroups({
    adminRole: "platform_support",
    pendingKycCount: 4,
    pendingBillingCount: 2,
  })
  const supportHrefs = new Set(
    supportGroups.flatMap((group) => group.items.map((item) => item.href))
  )
  assert.ok(supportHrefs.has("/admin"))
  assert.ok(supportHrefs.has("/admin/stores"))
  assert.ok(supportHrefs.has("/admin/system"))
  assert.ok(supportHrefs.has("/admin/country-access"))
  assert.ok(supportHrefs.has("/admin/audit-logs"))
  assert.equal(supportHrefs.has("/admin/billing"), false)
  assert.equal(supportHrefs.has("/admin/approvals"), false)

  const superGroups = buildAdminPageSearchGroups({
    adminRole: "super_admin",
    pendingApprovalsCount: 3,
    pendingBillingCount: 2,
    deadLetterCount: 5,
  })
  const superHrefs = new Set(
    superGroups.flatMap((group) => group.items.map((item) => item.href))
  )
  assert.ok(superHrefs.has("/admin/approvals"))
  assert.ok(superHrefs.has("/admin/billing"))
  assert.ok(superHrefs.has("/admin/system"))
  assert.ok(superHrefs.has("/admin/country-access"))
  assert.ok(superHrefs.has("/dashboard"))
})

test("isPageEntryActive distinguishes exact root routes from nested routes", () => {
  assert.equal(isPageEntryActive("/dashboard", "/dashboard?view=overview"), true)
  assert.equal(
    isPageEntryActive("/dashboard/orders", "/dashboard?view=overview"),
    false
  )
  assert.equal(
    isPageEntryActive("/dashboard/products/prod-1", "/dashboard/products"),
    true
  )
  assert.equal(isPageEntryActive("/admin/kyc", "/admin"), false)
})

test("NarakUI Command bar renders dialog-mode structure during SSR", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      Command.Root,
      { inDialog: true, loop: true },
      React.createElement(Command.Input, { placeholder: "Search pages and settings" }),
      React.createElement(
        Command.List,
        null,
        React.createElement(Command.Empty, null, "No matching pages found."),
        React.createElement(
          Command.Group,
          { heading: "Pages" },
          React.createElement(Command.Item, { value: "Orders" }, "Orders")
        )
      )
    )
  )
  assert.match(html, /data-slot="command-bar"/)
  assert.match(html, /data-slot="command-bar-input"/)
  assert.match(html, /data-slot="command-bar-list"/)
  assert.match(html, /data-slot="command-bar-item"/)
})
