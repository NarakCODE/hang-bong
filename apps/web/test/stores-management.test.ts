import assert from "node:assert/strict"
import test from "node:test"

import type { StoreMembership } from "@/lib/models/workspace"
import {
  canEditStoreBasics,
  computeStoresSummary,
  filterManagedStores,
  isStoreNeedsSetup,
  isStorePaymentConfigured,
  slugifyStoreName,
} from "@/lib/stores-management"

const BASE_UI = {
  displayName: "Demo",
  tagline: "",
  announcement: "",
  showAnnouncement: false,
  accentPreset: "cobalt" as const,
  productLayout: "grid_2col" as const,
  radius: "rounded" as const,
  outOfStockBehavior: "show_badge" as const,
  checkoutFields: { phone: true, address: true, note: true },
}

function makeMembership(
  overrides: Partial<StoreMembership>
): StoreMembership {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    name: "Roast & Co",
    slug: "roast-co",
    location: "Phnom Penh",
    currency: "USD",
    status: "active",
    businessType: "food_beverage",
    logoUrl: null,
    supportHandle: null,
    botUsername: "@roast_bot",
    botConnected: true,
    webhookConfigured: true,
    uiConfig: BASE_UI,
    bakongAccountId: "roast@aclb",
    paymentMode: "static_qr",
    staticQrImageUrl: "https://cdn.example.com/qr.png",
    plan: "starter",
    maxProducts: 100,
    role: "owner",
    ...overrides,
  }
}

test("store setup helpers check payment readiness, summary metrics, and filters", () => {
  const readyStore = makeMembership({
    id: "00000000-0000-0000-0000-000000000001",
    name: "Roast Flagship",
    slug: "roast-flagship",
    status: "active",
    role: "owner",
  })
  const draftNeedsQr = makeMembership({
    id: "00000000-0000-0000-0000-000000000002",
    name: "Velvet Fashion",
    slug: "velvet-fashion",
    status: "draft",
    businessType: "clothing_fashion",
    botConnected: false,
    botUsername: null,
    paymentMode: "static_qr",
    staticQrImageUrl: null,
    bakongAccountId: "",
    role: "manager",
  })
  const dynamicStore = makeMembership({
    id: "00000000-0000-0000-0000-000000000003",
    name: "Bakong Direct",
    slug: "bakong-direct",
    status: "active",
    paymentMode: "emvco_khqr",
    staticQrImageUrl: null,
    bakongAccountId: "shop@bkrt",
    botConnected: true,
    role: "owner",
  })

  assert.equal(isStorePaymentConfigured(readyStore), true)
  assert.equal(isStorePaymentConfigured(draftNeedsQr), false)
  assert.equal(isStorePaymentConfigured(dynamicStore), true)
  assert.equal(isStoreNeedsSetup(readyStore), false)
  assert.equal(isStoreNeedsSetup(draftNeedsQr), true)

  const list = [readyStore, draftNeedsQr, dynamicStore]
  assert.deepEqual(computeStoresSummary(list), {
    total: 3,
    ownedCount: 2,
    botConnected: 2,
    paymentReady: 2,
    needsSetupCount: 1,
    activeCount: 2,
    draftCount: 1,
  })

  assert.equal(
    filterManagedStores(list, { query: "", status: "needs_setup", role: "all" })
      .length,
    1
  )
  assert.equal(
    filterManagedStores(list, { query: "velvet", status: "all", role: "all" })[0]
      ?.id,
    draftNeedsQr.id
  )
  assert.equal(
    filterManagedStores(list, { query: "", status: "all", role: "manager" })
      .length,
    1
  )
})

test("slugifyStoreName and canEditStoreBasics enforce slug formatting and owner RBAC", () => {
  assert.equal(slugifyStoreName("  Roast & Co. BKK1! "), "roast-co-bkk1")
  assert.equal(canEditStoreBasics("owner", false), true)
  assert.equal(canEditStoreBasics("owner", true), false)
  assert.equal(canEditStoreBasics("manager", false), false)
})
