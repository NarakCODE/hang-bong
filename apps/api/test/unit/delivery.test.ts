import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { describe, it } from "node:test"

import { ERROR_CODES, hasStorePermission } from "@hangbong/contracts"

import { AppError } from "../../src/lib/errors.js"
import { RealtimeHub, type SseOutgoingMessage, type SseSink } from "../../src/lib/realtime-pure.js"
import { pureOrderEventsChannel } from "../../src/lib/ws-hub-pure.js"
import {
  buildOrderDeliverySnapshotColumns,
  computeValidatedDeliveryQuote,
  resolveOrderFulfillmentTracking,
  type DeliveryCalculationEntities,
} from "../../src/modules/delivery/service-pure.js"

const STORE_ID = "11111111-1111-4111-8111-111111111111"
const PROVIDER_ID = "22222222-2222-4222-8222-222222222222"
const RATE_ID = "33333333-3333-4333-8333-333333333333"
const ZONE_ID = "44444444-4444-4444-8444-444444444444"

function makeEntities(
  overrides?: Partial<DeliveryCalculationEntities>
): DeliveryCalculationEntities {
  const now = new Date("2026-12-06T00:00:00.000Z")
  return {
    settings: {
      storeId: STORE_ID,
      pickupEnabled: true,
      pickupInstructions: "",
      allowStaffManualOverride: false,
      fallbackFlatFeeMinor: 150,
      fallbackCurrency: "USD",
      defaultProviderId: PROVIDER_ID,
      defaultRateId: RATE_ID,
      quoteVersion: 3,
      createdAt: now,
      updatedAt: now,
    },
    provider: {
      id: PROVIDER_ID,
      storeId: STORE_ID,
      code: "vireak_buntham",
      name: "Vireak Buntham (VET Express)",
      nameKm: "វីរៈ ប៊ុនថាំ",
      description: "",
      supportsCod: true,
      trackingUrlTemplate: "https://vet.example/track?id={tracking_number}",
      sortOrder: 0,
      active: true,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    rate: {
      id: RATE_ID,
      storeId: STORE_ID,
      providerId: PROVIDER_ID,
      zoneId: ZONE_ID,
      name: "Phnom Penh",
      nameKm: "ភ្នំពេញ",
      currency: "USD",
      feeMinor: 200,
      freeShippingThresholdMinor: 3000,
      feeCollectionMode: "included_in_order",
      estimatedEta: "Same day",
      version: 2,
      sortOrder: 0,
      active: true,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    zone: {
      id: ZONE_ID,
      storeId: STORE_ID,
      name: "Phnom Penh",
      nameKm: "ភ្នំពេញ",
      currency: "USD",
      feeMinor: 150,
      freeShippingThresholdMinor: 2000,
      coverageJson: null,
      sortOrder: 0,
      active: true,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    requestedRateUnavailable: false,
    requestedProviderUnavailable: false,
    requestedZoneUnavailable: false,
    ...overrides,
  }
}

describe("delivery pricing engine & security", () => {
  it("computes included_in_order vs pay_to_courier and builds immutable snapshot columns", () => {
    const included = computeValidatedDeliveryQuote({
      orderCurrency: "USD",
      subtotalMinor: 1000,
      usdToKhrRate: 4100,
      fulfillmentMode: "delivery",
      paymentMethod: "khqr_direct",
      entities: makeEntities(),
    })
    assert.equal(included.quote.chargedFeeMinor, 200)
    assert.equal(included.quote.courierPayableFeeMinor, 0)
    const cols = buildOrderDeliverySnapshotColumns(included.quote)
    assert.equal(cols.deliveryProviderCode, "vireak_buntham")
    assert.equal(cols.deliveryRateVersion, 2)
    assert.equal(cols.deliveryQuoteVersion, 3)

    const courierBase = makeEntities()
    courierBase.rate!.feeCollectionMode = "pay_to_courier"
    const payCourier = computeValidatedDeliveryQuote({
      orderCurrency: "USD",
      subtotalMinor: 1000,
      usdToKhrRate: 4100,
      fulfillmentMode: "delivery",
      paymentMethod: "aba_payway",
      entities: courierBase,
    })
    assert.equal(payCourier.quote.chargedFeeMinor, 0)
    assert.equal(payCourier.quote.courierPayableFeeMinor, 200)
  })

  it("blocks disabled pickup, archived rates, cod mismatch, unauthorized overrides, and stale quotes", () => {
    const pickupOff = makeEntities()
    pickupOff.settings.pickupEnabled = false
    assert.throws(
      () =>
        computeValidatedDeliveryQuote({
          orderCurrency: "USD",
          subtotalMinor: 1000,
          usdToKhrRate: 4100,
          fulfillmentMode: "pickup",
          entities: pickupOff,
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 400
    )

    assert.throws(
      () =>
        computeValidatedDeliveryQuote({
          orderCurrency: "USD",
          subtotalMinor: 1000,
          usdToKhrRate: 4100,
          fulfillmentMode: "delivery",
          entities: makeEntities({ requestedRateUnavailable: true }),
        }),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.DELIVERY_RATE_UNAVAILABLE &&
        err.statusCode === 409
    )

    const noCod = makeEntities()
    noCod.provider!.supportsCod = false
    assert.throws(
      () =>
        computeValidatedDeliveryQuote({
          orderCurrency: "USD",
          subtotalMinor: 1000,
          usdToKhrRate: 4100,
          fulfillmentMode: "delivery",
          paymentMethod: "cod",
          entities: noCod,
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 400
    )

    assert.throws(
      () =>
        computeValidatedDeliveryQuote({
          orderCurrency: "USD",
          subtotalMinor: 1000,
          usdToKhrRate: 4100,
          fulfillmentMode: "delivery",
          entities: makeEntities(),
          staffOverride: {
            freeShipping: true,
            canOverridePermission: hasStorePermission(
              "owner",
              "orders:override_delivery_fee"
            ),
          },
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 403
    )

    const allowOverride = makeEntities()
    allowOverride.settings.allowStaffManualOverride = true
    assert.throws(
      () =>
        computeValidatedDeliveryQuote({
          orderCurrency: "USD",
          subtotalMinor: 1000,
          usdToKhrRate: 4100,
          fulfillmentMode: "delivery",
          entities: allowOverride,
          staffOverride: {
            manualFeeMinor: 50,
            canOverridePermission: hasStorePermission(
              "cashier",
              "orders:override_delivery_fee"
            ),
          },
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 403
    )

    assert.throws(
      () =>
        computeValidatedDeliveryQuote({
          orderCurrency: "USD",
          subtotalMinor: 1000,
          usdToKhrRate: 4100,
          fulfillmentMode: "delivery",
          entities: makeEntities(),
          expectedQuote: { rateVersion: 1, quoteVersion: 3 },
        }),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.DELIVERY_QUOTE_STALE &&
        err.statusCode === 409
    )
  })

  it("resolves courier tracking links safely", () => {
    const resolved = resolveOrderFulfillmentTracking({
      trackingNumber: "VET 12345",
      template: "https://vet.example/track?id={tracking_number}",
    })
    assert.equal(resolved.trackingNumber, "VET 12345")
    assert.equal(
      resolved.trackingUrl,
      "https://vet.example/track?id=VET%2012345"
    )
  })

  it("broadcasts store.delivery_updated SSE events from orders Redis channel", async () => {
    class MockSubscriber extends EventEmitter {
      async subscribe(...channels: string[]) {
        return channels.length
      }
      async unsubscribe(...channels: string[]) {
        return channels.length
      }
      async quit() {
        return "OK"
      }
      disconnect() {}
    }
    const sub = new MockSubscriber()
    const sent: SseOutgoingMessage[] = []
    const sink: SseSink = {
      isConnected: true,
      send: async (msg) => {
        sent.push(msg)
      },
      close: () => {},
    }
    const hub = new RealtimeHub({
      createSubscriber: () => sub,
      canSubscribeStoreOrders: async () => true,
      canSubscribeStoreInbox: async () => true,
      getStoreInboxSnapshot: async () => ({ unreadTotal: 0, latestSeq: 0 }),
      recoverStoreInbox: async () => ({
        messages: [],
        conversations: [],
        unreadTotal: 0,
        latestSeq: 0,
        truncated: false,
      }),
    })
    const client = await hub.registerUserClient({
      sink,
      userId: "u-1",
      sessionVersion: 1,
    })
    assert.equal(await hub.subscribeStoreOrders(client, STORE_ID), true)
    sub.emit(
      "message",
      pureOrderEventsChannel(STORE_ID),
      JSON.stringify({ type: "delivery_updated", quoteVersion: 7 })
    )
    await client.writeChain
    assert.ok(
      sent.some(
        (m) =>
          m.event === "store.delivery_updated" &&
          typeof m.data === "object" &&
          m.data !== null &&
          (m.data as { quoteVersion?: number }).quoteVersion === 7
      )
    )
    await hub.close()
  })
})
