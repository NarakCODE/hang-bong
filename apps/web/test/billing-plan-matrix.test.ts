import assert from "node:assert/strict"
import test from "node:test"
import type {
  StoreSubscriptionDto,
  SubscriptionInvoiceDto,
  SubscriptionPlanDto,
} from "@hangbong/contracts"

import {
  buildPlanColumns,
  computeYearlySavingsPercent,
  SUBSCRIPTION_PLAN_MATRIX_CATEGORIES,
} from "@/lib/billing-plan-matrix"

const SAMPLE_PLANS: SubscriptionPlanDto[] = [
  {
    code: "free",
    name: "Free",
    tagline: "Starter baseline",
    monthlyPriceUsdMinor: 0,
    yearlyPriceUsdMinor: 0,
    maxStores: 1,
    maxProducts: 20,
    maxStaff: 2,
    maxBroadcastsPerMonth: 0,
    maxMediaStorageMb: 50,
    maxMediaAssets: 150,
    khqrTier: "tier1",
    walletEnabled: true,
    features: ["1 store & Telegram bot", "Manual QR & static KHQR payments"],
    active: true,
    sortOrder: 0,
  },
  {
    code: "starter",
    name: "Starter",
    tagline: "Single store operations",
    monthlyPriceUsdMinor: 1500,
    yearlyPriceUsdMinor: 14400,
    maxStores: 1,
    maxProducts: 100,
    maxStaff: 5,
    maxBroadcastsPerMonth: 5,
    maxMediaStorageMb: 500,
    maxMediaAssets: 1500,
    khqrTier: "tier1",
    walletEnabled: true,
    features: ["Telegram/Messenger inbox", "Delivery providers & counter POS"],
    active: true,
    sortOrder: 1,
  },
  {
    code: "growth",
    name: "Growth",
    tagline: "Multi-store growth",
    monthlyPriceUsdMinor: 3900,
    yearlyPriceUsdMinor: 37400,
    maxStores: 3,
    maxProducts: 500,
    maxStaff: 15,
    maxBroadcastsPerMonth: 25,
    maxMediaStorageMb: 2048,
    maxMediaAssets: 6000,
    khqrTier: "tier2",
    walletEnabled: true,
    features: ["Tier 2 dynamic KHQR & ABA PayWay", "Finance exports"],
    active: true,
    sortOrder: 2,
  },
  {
    code: "pro",
    name: "Pro",
    tagline: "High-volume branches",
    monthlyPriceUsdMinor: 8900,
    yearlyPriceUsdMinor: 85400,
    maxStores: 15,
    maxProducts: 5000,
    maxStaff: 50,
    maxBroadcastsPerMonth: 100,
    maxMediaStorageMb: 10240,
    maxMediaAssets: 25000,
    khqrTier: "tier2",
    walletEnabled: true,
    features: ["Full audit history"],
    active: true,
    sortOrder: 3,
  },
]

const BASE_SUB: StoreSubscriptionDto = {
  storeId: "11111111-1111-4111-8111-111111111111",
  planCode: "starter",
  billingCycle: "monthly",
  status: "active",
  currentPeriodStart: "2026-12-01T00:00:00.000Z",
  currentPeriodEnd: "2027-01-01T00:00:00.000Z",
  graceEndsAt: null,
  lastRemindedAt: null,
  daysRemaining: 26,
  isExpiringSoon: false,
  updatedAt: "2026-12-01T00:00:00.000Z",
}

test("buildPlanColumns derives current, upgrade, downgrade, pending payment, and dynamic limits without hardcoding", () => {
  const pendingInvoice: SubscriptionInvoiceDto = {
    id: "22222222-2222-4222-8222-222222222222",
    invoiceNumber: "HB-SUB-2026-0001",
    storeId: BASE_SUB.storeId,
    planCode: "growth",
    planName: "Growth",
    billingCycle: "yearly",
    currency: "USD",
    amountMinor: 37400,
    usdToKhrRate: 4100,
    periodStart: "2026-12-06T00:00:00.000Z",
    periodEnd: "2027-12-06T00:00:00.000Z",
    status: "open",
    platformQrAccountId: null,
    qrBankName: "ABA Bank",
    qrAccountName: "HangBong",
    qrAccountNumberMasked: null,
    qrImageUrl: null,
    qrInstructions: null,
    dueAt: "2026-12-13T00:00:00.000Z",
    paidAt: null,
    createdAt: "2026-12-06T00:00:00.000Z",
    updatedAt: "2026-12-06T00:00:00.000Z",
  }

  const cols = buildPlanColumns({
    plans: SAMPLE_PLANS,
    subscription: BASE_SUB,
    invoices: [pendingInvoice],
    billingCycle: "yearly",
    currency: "USD",
    usdToKhrRate: 4100,
    canManageBilling: true,
    creatingPlan: null,
  })

  assert.equal(cols.length, 4)
  assert.equal(cols[0]!.actionKind, "downgrade_free")
  assert.equal(cols[0]!.ctaDisabled, true)
  assert.equal(cols[1]!.actionKind, "renew")
  assert.equal(cols[1]!.isCurrent, true)
  assert.equal(cols[2]!.actionKind, "pending_payment")
  assert.equal(cols[2]!.ctaMode, "primary")
  assert.equal(cols[3]!.actionKind, "upgrade")
  assert.equal(cols[3]!.ctaMode, "secondary")

  const primaryCount = cols.filter((c) => c.ctaMode === "primary").length
  assert.equal(primaryCount, 1)
  assert.equal(computeYearlySavingsPercent(SAMPLE_PLANS), 20)
  assert.equal(SUBSCRIPTION_PLAN_MATRIX_CATEGORIES.length, 7)

  const customGrowth: SubscriptionPlanDto = {
    ...SAMPLE_PLANS[2]!,
    maxProducts: 777,
    maxBroadcastsPerMonth: 0,
  }
  const productsRow = SUBSCRIPTION_PLAN_MATRIX_CATEGORIES[0]!.rows.find(
    (r) => r.id === "catalog_products"
  )!
  const broadcastsRow = SUBSCRIPTION_PLAN_MATRIX_CATEGORIES[2]!.rows.find(
    (r) => r.id === "monthly_broadcasts"
  )!
  assert.deepEqual(productsRow.resolve(customGrowth), {
    kind: "text",
    label: "Up to 777",
  })
  assert.deepEqual(broadcastsRow.resolve(customGrowth), {
    kind: "boolean",
    included: false,
  })
})
