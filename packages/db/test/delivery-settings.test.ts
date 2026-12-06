import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

import {
  DELIVERY_FEE_COLLECTION_MODES,
  DELIVERY_PROVIDER_PRESETS,
  ERROR_CODES,
  ORDER_FULFILLMENT_MODES,
  WRITE_STORE_PERMISSIONS,
  calculateOrderDeliveryFee,
  createDeliveryProviderBodySchema,
  deliveryProviderCodeSchema,
  hasStorePermission,
  resolveOrderTrackingUrl,
  validateDeliveryQuoteMatch,
} from "@hangbong/contracts"

import {
  deliveryProviders,
  deliveryRates,
  deliveryZones,
  orderDrafts,
  orders,
  storeDeliverySettings,
} from "../src/schema.js"

const PROVIDER_ID = "22222222-2222-4222-8222-222222222222"
const RATE_ID = "33333333-3333-4333-8333-333333333333"
const ZONE_ID = "44444444-4444-4444-8444-444444444444"

describe("delivery RBAC, presets, and contracts", () => {
  it("grants settings:delivery and orders:override_delivery_fee to owner and manager only", () => {
    for (const perm of [
      "settings:delivery",
      "orders:override_delivery_fee",
    ] as const) {
      assert.equal(WRITE_STORE_PERMISSIONS.has(perm), true)
      assert.equal(hasStorePermission("owner", perm), true)
      assert.equal(hasStorePermission("manager", perm), true)
      assert.equal(hasStorePermission("cashier", perm), false)
      assert.equal(hasStorePermission("fulfillment", perm), false)
      assert.equal(hasStorePermission("catalog_editor", perm), false)
    }
  })

  it("exposes all 11 extensible Cambodia delivery presets without rigid enum lock-in", () => {
    assert.deepEqual(DELIVERY_FEE_COLLECTION_MODES, [
      "included_in_order",
      "pay_to_courier",
    ])
    assert.deepEqual(ORDER_FULFILLMENT_MODES, ["delivery", "pickup"])

    const codes = DELIVERY_PROVIDER_PRESETS.map((p) => p.code)
    for (const expected of [
      "vireak_buntham",
      "jnt_express",
      "capitol_express",
      "zto_express",
      "kerry_express",
      "ce_express",
      "grab_express",
      "l192_express",
      "cambodia_post",
      "tl_express",
      "custom",
    ]) {
      assert.ok(codes.includes(expected), `Missing preset ${expected}`)
    }
    assert.equal(codes.length, 11)

    // Future provider code works cleanly without DB enum alterations
    assert.equal(
      deliveryProviderCodeSchema.parse("future_kh_carrier"),
      "future_kh_carrier"
    )
    assert.equal(
      createDeliveryProviderBodySchema.safeParse({
        code: "ninja_van_kh",
        name: "Ninja Van Cambodia",
      }).success,
      true
    )
    assert.equal(ERROR_CODES.DELIVERY_QUOTE_STALE, "DELIVERY_QUOTE_STALE")
    assert.equal(
      ERROR_CODES.DELIVERY_RATE_UNAVAILABLE,
      "DELIVERY_RATE_UNAVAILABLE"
    )
  })
})

describe("calculateOrderDeliveryFee & stale quote validation", () => {
  const baseSettings = {
    pickupEnabled: true,
    allowStaffManualOverride: false,
    fallbackFlatFeeMinor: 100,
    fallbackCurrency: "USD" as const,
    quoteVersion: 3,
  }
  const provider = {
    id: PROVIDER_ID,
    code: "jnt_express",
    name: "J&T Express",
    nameKm: "ជេ អិន ធី",
    supportsCod: true,
    active: true,
    archivedAt: null,
  }
  const includedRate = {
    id: RATE_ID,
    providerId: PROVIDER_ID,
    zoneId: ZONE_ID,
    name: "Phnom Penh",
    nameKm: "ភ្នំពេញ",
    currency: "USD" as const,
    feeMinor: 150,
    freeShippingThresholdMinor: 2500,
    feeCollectionMode: "included_in_order" as const,
    version: 2,
    active: true,
    archivedAt: null,
  }

  it("handles included_in_order, free threshold, pay_to_courier, pickup, and cross-currency", () => {
    const standard = calculateOrderDeliveryFee({
      orderCurrency: "USD",
      subtotalMinor: 1200,
      usdToKhrRate: 4100,
      fulfillmentMode: "delivery",
      settings: baseSettings,
      provider,
      rate: includedRate,
    })
    assert.equal(standard.chargedFeeMinor, 150)
    assert.equal(standard.courierPayableFeeMinor, 0)
    assert.equal(standard.freeShippingApplied, false)
    assert.equal(standard.freeShippingRemainingMinor, 1300)
    assert.equal(standard.feeSource, "rate")
    assert.equal(standard.rateVersion, 2)
    assert.equal(standard.quoteVersion, 3)

    const free = calculateOrderDeliveryFee({
      orderCurrency: "USD",
      subtotalMinor: 2500,
      usdToKhrRate: 4100,
      fulfillmentMode: "delivery",
      settings: baseSettings,
      provider,
      rate: includedRate,
    })
    assert.equal(free.chargedFeeMinor, 0)
    assert.equal(free.freeShippingApplied, true)
    assert.equal(free.feeSource, "rate_free_threshold")

    const payCourier = calculateOrderDeliveryFee({
      orderCurrency: "USD",
      subtotalMinor: 1200,
      usdToKhrRate: 4100,
      fulfillmentMode: "delivery",
      settings: baseSettings,
      provider: { ...provider, code: "grab_express", name: "GrabExpress" },
      rate: {
        ...includedRate,
        feeMinor: 200,
        freeShippingThresholdMinor: null,
        feeCollectionMode: "pay_to_courier",
      },
    })
    assert.equal(payCourier.chargedFeeMinor, 0)
    assert.equal(payCourier.courierPayableFeeMinor, 200)
    assert.equal(payCourier.feeCollectionMode, "pay_to_courier")

    const khrConverted = calculateOrderDeliveryFee({
      orderCurrency: "KHR",
      subtotalMinor: 50_000,
      usdToKhrRate: 4100,
      fulfillmentMode: "delivery",
      settings: baseSettings,
      provider,
      rate: includedRate,
    })
    assert.equal(khrConverted.chargedFeeMinor, 6150)
    assert.equal(khrConverted.rateCurrency, "USD")
    assert.equal(khrConverted.rateAmountMinor, 150)

    const pickup = calculateOrderDeliveryFee({
      orderCurrency: "USD",
      subtotalMinor: 1200,
      usdToKhrRate: 4100,
      fulfillmentMode: "pickup",
      settings: baseSettings,
      provider,
      rate: includedRate,
    })
    assert.equal(pickup.chargedFeeMinor, 0)
    assert.equal(pickup.courierPayableFeeMinor, 0)
    assert.equal(pickup.feeSource, "pickup")
  })

  it("enforces manual override setting & permission and detects stale quotes", () => {
    assert.throws(() =>
      calculateOrderDeliveryFee({
        orderCurrency: "USD",
        subtotalMinor: 1000,
        usdToKhrRate: 4100,
        fulfillmentMode: "delivery",
        settings: { ...baseSettings, allowStaffManualOverride: false },
        staffOverride: { canOverridePermission: true, manualFeeMinor: 50 },
      })
    )
    assert.throws(() =>
      calculateOrderDeliveryFee({
        orderCurrency: "USD",
        subtotalMinor: 1000,
        usdToKhrRate: 4100,
        fulfillmentMode: "delivery",
        settings: { ...baseSettings, allowStaffManualOverride: true },
        staffOverride: { canOverridePermission: false, manualFeeMinor: 50 },
      })
    )
    const allowed = calculateOrderDeliveryFee({
      orderCurrency: "USD",
      subtotalMinor: 1000,
      usdToKhrRate: 4100,
      fulfillmentMode: "delivery",
      settings: { ...baseSettings, allowStaffManualOverride: true },
      staffOverride: { canOverridePermission: true, manualFeeMinor: 50 },
    })
    assert.equal(allowed.chargedFeeMinor, 50)
    assert.equal(allowed.feeSource, "manual_override")

    const calc = calculateOrderDeliveryFee({
      orderCurrency: "USD",
      subtotalMinor: 1200,
      usdToKhrRate: 4100,
      fulfillmentMode: "delivery",
      settings: baseSettings,
      provider,
      rate: includedRate,
    })
    assert.equal(
      validateDeliveryQuoteMatch(calc, {
        quoteVersion: 3,
        rateId: RATE_ID,
        rateVersion: 2,
        chargedFeeMinor: 150,
        courierPayableFeeMinor: 0,
        feeCollectionMode: "included_in_order",
      }).ok,
      true
    )
    const staleRate = validateDeliveryQuoteMatch(calc, {
      quoteVersion: 3,
      rateId: RATE_ID,
      rateVersion: 1,
    })
    assert.equal(staleRate.ok, false)
    assert.equal(
      resolveOrderTrackingUrl(
        "https://track.example.com/?waybill={tracking_number}",
        "HB 123"
      ),
      "https://track.example.com/?waybill=HB%20123"
    )
  })
})

describe("delivery schema & migration 0003_delivery_providers", () => {
  it("exposes new delivery tables and snapshot/draft columns without enum lock-in", () => {
    assert.ok(deliveryProviders.code)
    assert.equal(deliveryProviders.code.dataType, "string")
    assert.ok(deliveryRates.feeCollectionMode)
    assert.ok(deliveryRates.version)
    assert.ok(storeDeliverySettings.quoteVersion)
    assert.ok(deliveryZones.archivedAt)
    assert.ok(orders.deliveryProviderName)
    assert.ok(orders.courierPayableFeeMinor)
    assert.ok(orderDrafts.deliveryRateId)
    assert.ok(orderDrafts.fulfillmentMode)

    const testDir = dirname(fileURLToPath(import.meta.url))
    const journalPath = resolve(testDir, "../drizzle/meta/_journal.json")
    const sqlPath = resolve(testDir, "../drizzle/0003_delivery_providers.sql")

    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string }>
    }
    const entry = journal.entries.find((e) => e.idx === 3)
    assert.ok(entry)
    assert.equal(entry.tag, "0003_delivery_providers")

    const sql = readFileSync(sqlPath, "utf8")
    assert.match(sql, /CREATE TABLE IF NOT EXISTS "delivery_providers"/)
    assert.match(sql, /CREATE TABLE IF NOT EXISTS "delivery_rates"/)
    assert.match(sql, /CREATE TABLE IF NOT EXISTS "store_delivery_settings"/)
    assert.match(sql, /"code" text NOT NULL/)
    assert.match(sql, /INSERT INTO "store_delivery_settings"/)
  })
})
