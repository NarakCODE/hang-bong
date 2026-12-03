import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

import {
  COD_STATUSES,
  PAYMENT_PROVIDERS,
  PAYMENT_TX_TYPES,
  PAYWAY_ENVIRONMENTS,
  PAYWAY_METHODS,
  PAYWAY_OPTIONS,
  QUEUE_NAMES,
  WRITE_STORE_PERMISSIONS,
  computeDeliveryZoneFee,
  convertMinorWithRate,
  createOrderBodySchema,
  hasStorePermission,
  paywayCallbackBodySchema,
  paywayReconcileJobSchema,
  storePaywayConfigDtoSchema,
  upsertStorePaywayConfigBodySchema,
} from "@hangbong/contracts"

import {
  buildPaywayCallbackPayloadString,
  computePaywayHash,
  createMockPaywayClient,
  formatPaywayAmount,
  parsePaywayAmountToMinor,
  resolvePaywayClient,
  verifyPaywayCallbackHash,
} from "../src/payway.js"
import {
  deliveryZones,
  organizationMembers,
  organizations,
  settlementLogs,
  storePaymentConfigs,
} from "../src/schema.js"

const TEST_UUID = "11111111-1111-4111-8111-111111111111"

describe("payway & finance contracts + RBAC", () => {
  it("maps finance permissions cleanly across roles", () => {
    for (const role of ["owner", "manager"] as const) {
      assert.equal(hasStorePermission(role, "finance:view"), true)
      assert.equal(hasStorePermission(role, "finance:refund"), true)
      assert.equal(hasStorePermission(role, "finance:export"), true)
    }
    assert.equal(hasStorePermission("cashier", "finance:view"), true)
    assert.equal(hasStorePermission("cashier", "finance:refund"), false)
    assert.equal(hasStorePermission("cashier", "finance:export"), false)
    assert.equal(hasStorePermission("fulfillment", "finance:view"), false)
    assert.equal(hasStorePermission("catalog_editor", "finance:view"), false)
    assert.equal(WRITE_STORE_PERMISSIONS.has("finance:refund"), true)
    assert.equal(WRITE_STORE_PERMISSIONS.has("finance:view"), false)
    assert.equal(WRITE_STORE_PERMISSIONS.has("finance:export"), false)
  })

  it("exposes expected PayWay enums, queue name, and schemas", () => {
    assert.deepEqual(PAYWAY_METHODS, [
      "khqr",
      "abapay",
      "cards",
      "cod",
      "wallet",
    ])
    assert.deepEqual(PAYWAY_OPTIONS, [
      "abapay_khqr",
      "abapay_deeplink",
      "cards",
      "cod",
      "wallet",
    ])
    assert.deepEqual(PAYWAY_ENVIRONMENTS, ["sandbox", "production"])
    assert.deepEqual(PAYMENT_PROVIDERS, ["aba_payway", "cod", "wallet"])
    assert.deepEqual(PAYMENT_TX_TYPES, ["full", "deposit", "balance", "refund"])
    assert.deepEqual(COD_STATUSES, ["unpaid", "collected", "failed"])
    assert.equal(QUEUE_NAMES.paywayReconcile, "payway-reconcile")

    const reconcileJob = paywayReconcileJobSchema.parse({})
    assert.equal(reconcileJob.limit, 25)
    assert.equal(reconcileJob.olderThanMs, 120_000)

    const orderBody = createOrderBodySchema.parse({
      items: [{ variantId: TEST_UUID, qty: 2 }],
      paymentMethod: "aba_payway",
      deliveryZoneId: TEST_UUID,
    })
    assert.equal(orderBody.paymentMethod, "aba_payway")
    assert.equal(orderBody.deliveryZoneId, TEST_UUID)

    const dto = storePaywayConfigDtoSchema.parse({
      storeId: TEST_UUID,
      provider: "aba_payway",
      environment: "sandbox",
      hasMerchantId: true,
      hasApiKey: true,
      hasRsaPublicKey: false,
      merchantIdMask: "****1234",
      configured: true,
      enabledMethods: ["khqr", "abapay", "cod"],
      usdToKhrRate: 4100,
      allowDeposits: true,
      defaultDepositPercent: 30,
      updatedAt: "2026-12-03T00:00:00.000Z",
    })
    assert.equal(dto.configured, true)

    const upsert = upsertStorePaywayConfigBodySchema.parse({
      enabledMethods: ["khqr", "cod"],
      usdToKhrRate: 4050,
    })
    assert.equal(upsert.environment, "sandbox")
    assert.equal(upsert.usdToKhrRate, 4050)

    const callback = paywayCallbackBodySchema.parse({
      tran_id: "HB-123",
      status: 0,
      apv: "998877",
      hash: "abc",
    })
    assert.equal(callback.status, "0")
  })

  it("converts USD/KHR minor units and computes delivery zone fees", () => {
    assert.deepEqual(convertMinorWithRate(1250, "USD", 4100), {
      currency: "KHR",
      amountMinor: 51250,
    })
    assert.deepEqual(convertMinorWithRate(41000, "KHR", 4100), {
      currency: "USD",
      amountMinor: 1000,
    })
    assert.throws(() => convertMinorWithRate(100, "USD", 0))
    assert.throws(() => convertMinorWithRate(12.5, "USD", 4100))

    assert.equal(
      computeDeliveryZoneFee(1500, {
        feeMinor: 200,
        freeShippingThresholdMinor: 2000,
      }),
      200
    )
    assert.equal(
      computeDeliveryZoneFee(2000, {
        feeMinor: 200,
        freeShippingThresholdMinor: 2000,
      }),
      0
    )
    assert.equal(
      computeDeliveryZoneFee(5000, {
        feeMinor: 150,
        freeShippingThresholdMinor: null,
      }),
      150
    )
  })
})

describe("ABA PayWay signing, mock client & migrations", () => {
  it("computes HMAC-SHA512 base64 hash and verifies callbacks in constant time", () => {
    const apiKey = "test-secret-api-key"
    const payload = buildPaywayCallbackPayloadString({
      tranId: "TX-1001",
      status: "0",
      apv: "APV99",
    })
    assert.equal(payload, "TX-1001APV990")
    const hash = computePaywayHash(payload, apiKey)

    assert.equal(
      verifyPaywayCallbackHash({
        tranId: "TX-1001",
        status: "0",
        apv: "APV99",
        hash,
        apiKey,
      }),
      true
    )
    assert.equal(
      verifyPaywayCallbackHash({
        tranId: "TX-1001",
        status: "1",
        apv: "APV99",
        hash,
        apiKey,
      }),
      false
    )
    assert.equal(
      verifyPaywayCallbackHash({
        tranId: "TX-1001",
        status: "0",
        apv: "APV99",
        hash: "short-invalid",
        apiKey,
      }),
      false
    )
    assert.equal(
      verifyPaywayCallbackHash({
        tranId: "TX-1001",
        status: "0",
        hash: "",
        apiKey,
      }),
      false
    )
  })

  it("formats and parses PayWay amounts and runs deterministic mock client", async () => {
    assert.equal(formatPaywayAmount(1250, "USD"), "12.50")
    assert.equal(formatPaywayAmount(5000, "KHR"), "5000")
    assert.equal(parsePaywayAmountToMinor("12.50", "USD"), 1250)
    assert.equal(parsePaywayAmountToMinor("5000", "KHR"), 5000)

    const client = createMockPaywayClient({
      merchantId: "EC12345",
      apiKey: "secret",
    })
    assert.equal(client.mode, "mock")

    const khqrCheckout = await client.createCheckout({
      tranId: "HB-TEST-1",
      amountMinor: 1500,
      currency: "USD",
      paymentOption: "abapay_khqr",
    })
    assert.equal(khqrCheckout.status, "pending")
    assert.ok(khqrCheckout.khqrString?.startsWith("000201"))
    assert.ok(khqrCheckout.abapayDeeplink?.startsWith("abamobilebank://"))
    assert.ok(khqrCheckout.checkoutUrl?.includes("HB-TEST-1"))

    const cardsCheckout = await client.createCheckout({
      tranId: "HB-CARD-1",
      amountMinor: 1500,
      currency: "USD",
      paymentOption: "cards",
    })
    assert.equal(cardsCheckout.khqrString, null)
    assert.equal(cardsCheckout.abapayDeeplink, null)

    const settled = await client.checkTransaction({
      tranId: "HB-TEST-1",
      expectedAmountMinor: 1500,
      expectedCurrency: "USD",
    })
    assert.equal(settled.state, "settled")

    const pending = await client.checkTransaction({ tranId: "HB-pending-1" })
    assert.equal(pending.state, "pending")

    const failed = await client.checkTransaction({ tranId: "HB-fail-1" })
    assert.equal(failed.state, "failed")

    const refund = await client.refundTransaction({
      tranId: "HB-TEST-1",
      amountMinor: 500,
      currency: "USD",
    })
    assert.equal(refund.ok, true)
    assert.equal(refund.refundRef, "MOCK-REF-HB-TEST-1")

    const resolved = resolvePaywayClient({ environment: "sandbox" })
    assert.equal(resolved.mode, "mock")
  })

  it("registers 0012 and 0013 idempotent migrations in journal and schema", () => {
    assert.ok(organizations.slug)
    assert.ok(organizationMembers.organizationId)
    assert.ok(storePaymentConfigs.usdToKhrRate)
    assert.ok(deliveryZones.freeShippingThresholdMinor)
    assert.ok(settlementLogs.settlementDate)

    const testDir = dirname(fileURLToPath(import.meta.url))
    const journalPath = resolve(testDir, "../drizzle/meta/_journal.json")
    const sql12Path = resolve(
      testDir,
      "../drizzle/0012_organizations_and_payway_core.sql"
    )
    const sql13Path = resolve(
      testDir,
      "../drizzle/0013_delivery_zones_and_settlements.sql"
    )

    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string; when: number }>
    }
    const entry12 = journal.entries.find((e) => e.idx === 12)
    const entry13 = journal.entries.find((e) => e.idx === 13)
    assert.equal(entry12?.tag, "0012_organizations_and_payway_core")
    assert.equal(entry13?.tag, "0013_delivery_zones_and_settlements")

    const sql12 = readFileSync(sql12Path, "utf8")
    assert.match(sql12, /CREATE TYPE "public"\."organization_role"/)
    assert.match(sql12, /ALTER TYPE "public"\."order_status" ADD VALUE IF NOT EXISTS 'partially_paid'/)
    assert.match(sql12, /ALTER TYPE "public"\."payment_method" ADD VALUE IF NOT EXISTS 'aba_payway'/)
    assert.match(sql12, /CREATE TABLE IF NOT EXISTS "organizations"/)
    assert.match(sql12, /CREATE TABLE IF NOT EXISTS "organization_members"/)
    assert.match(sql12, /CREATE TABLE IF NOT EXISTS "store_payment_configs"/)
    assert.match(sql12, /CREATE UNIQUE INDEX IF NOT EXISTS "organizations_slug_active_uidx"/)
    assert.match(sql12, /CREATE UNIQUE INDEX IF NOT EXISTS "payment_transactions_provider_tran_uidx"/)

    const sql13 = readFileSync(sql13Path, "utf8")
    assert.match(sql13, /CREATE TABLE IF NOT EXISTS "delivery_zones"/)
    assert.match(sql13, /CREATE TABLE IF NOT EXISTS "settlement_logs"/)
    assert.match(sql13, /CREATE INDEX IF NOT EXISTS "delivery_zones_store_active_sort_idx"/)
    assert.match(sql13, /CREATE UNIQUE INDEX IF NOT EXISTS "settlement_logs_store_date_cur_method_uidx"/)
  })
})
