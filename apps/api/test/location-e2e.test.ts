import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, it } from "node:test"
import { eq, inArray, sql } from "drizzle-orm"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
} from "@hangbong/contracts"
import { CAMBODIA_DATASET_VERSION } from "@hangbong/location"
import {
  categories,
  closeDb,
  customers,
  getDb,
  orders,
  productVariants,
  products,
  stores,
  users,
} from "@hangbong/db"

import { buildApp } from "../src/app.js"
import { signJwt } from "../src/lib/jwt.js"
import { redis } from "../src/lib/redis.js"
import {
  channelInboundQueue,
  channelOutboundQueue,
  telegramOutboundQueue,
} from "../src/queues.js"
import { cleanupTestStores } from "./helpers/cleanup.js"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const createdUserIds: string[] = []
const createdStoreIds: string[] = []

function makeAccessJwt(user: { id: string; email: string | null }) {
  return signJwt(
    {
      sub: user.id,
      email: user.email,
      platformRole: "user",
      mfaEnabled: false,
      amr: ["pwd"],
      typ: "access",
      sv: 1,
    },
    3600
  )
}

describe("Centralized Location module E2E (hierarchy validation, zone matching, immutable snapshots)", () => {
  let app: Awaited<ReturnType<typeof buildApp>>

  before(async () => {
    app = await buildApp()
  })

  after(async () => {
    await cleanupTestStores(db, createdStoreIds)
    if (createdUserIds.length > 0) {
      await db
        .delete(users)
        .where(inArray(users.id, createdUserIds))
        .catch(() => {})
    }
    await app?.close().catch(() => {})
    await Promise.allSettled([
      telegramOutboundQueue.close(),
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
    ])
    await redis.quit().catch(() => {})
    await closeDb().catch(() => {})
  })

  it("validates store hierarchy, resolves conflicting zones deterministically, and locks order address snapshots", async () => {
    const [ownerUser] = await db
      .insert(users)
      .values({
        email: `loc-owner-${runId}@example.test`,
        passwordHash: "hash",
        displayName: "Location Owner",
        approvalStatus: "approved",
      })
      .returning()
    createdUserIds.push(ownerUser!.id)
    const ownerJwt = makeAccessJwt(ownerUser!)

    // Reject cross-province district mismatch on store creation
    const invalidStoreRes = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      headers: { authorization: `Bearer ${ownerJwt}` },
      payload: {
        name: "Bad Location Store",
        slug: `loc-bad-${runId}`.toLowerCase(),
        currency: "USD",
        locationDetail: {
          provinceCode: "12",
          districtCode: "1702", // Siem Reap district under Phnom Penh
        },
      },
    })
    assert.equal(invalidStoreRes.statusCode, 400)

    // Create store with valid structured Cambodia location
    const slug = `loc-shop-${runId}`.toLowerCase()
    const createStoreRes = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      headers: { authorization: `Bearer ${ownerJwt}` },
      payload: {
        name: "BKK Coffee",
        slug,
        currency: "USD",
        locationDetail: {
          provinceCode: "12",
          districtCode: "1201",
          communeCode: "120101",
          street: "St 306",
          coordinates: { lat: 11.5512, lng: 104.9291 },
        },
      },
    })
    assert.equal(createStoreRes.statusCode, 201)
    const createdStoreBody = createStoreRes.json() as {
      data: {
        id: string
        location: string | null
        locationDetail: {
          datasetVersion: string
          provinceCode: string
          districtCode: string | null
          communeCode: string | null
          formattedEn: string
        } | null
      }
    }
    const storeId = createdStoreBody.data.id
    createdStoreIds.push(storeId)
    assert.equal(
      createdStoreBody.data.locationDetail?.datasetVersion,
      CAMBODIA_DATASET_VERSION
    )
    assert.equal(createdStoreBody.data.locationDetail?.communeCode, "120101")
    assert.match(
      createdStoreBody.data.location ?? "",
      /Tonle Basak, Chamkar Mon, Phnom Penh/
    )

    // Activate store and configure QR + product + customer for order test
    await db
      .update(stores)
      .set({
        status: "active",
        botUiConfigJson: defaultBotUiConfig("BKK Coffee"),
        uiConfigJson: defaultUiConfig("BKK Coffee"),
        paymentConfigJson: {
          ...defaultPaymentConfig({ merchantName: "BKK Coffee", currency: "USD" }),
          mode: "static_qr",
          tier: "tier1",
          staticQrImageUrl: "https://cdn.example.test/qr.png",
        },
      })
      .where(eq(stores.id, storeId))

    const [cat] = await db
      .insert(categories)
      .values({ storeId, name: "Drinks", nameKm: "ភេសជ្ជៈ" })
      .returning()
    const [prod] = await db
      .insert(products)
      .values({
        storeId,
        categoryId: cat!.id,
        name: "Cold Brew",
        nameKm: "កាហ្វេត្រជាក់",
        fulfillmentType: "physical",
        active: true,
      })
      .returning()
    const [variant] = await db
      .insert(productVariants)
      .values({
        storeId,
        productId: prod!.id,
        title: "Bottle",
        sku: `BREW-${runId}`,
        priceMinor: 400,
        currency: "USD",
        stockQty: 10,
      })
      .returning()
    const [customer] = await db
      .insert(customers)
      .values({
        storeId,
        firstName: "Sophea",
        lastName: "Kem",
        phone: "012888999",
      })
      .returning()

    // Reject unknown PCode in zone coverage
    const badZoneRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeId}/delivery-zones`,
      headers: { authorization: `Bearer ${ownerJwt}` },
      payload: {
        name: "Invalid Zone",
        feeMinor: 100,
        coverage: { provinceCodes: ["99"], districtCodes: [], communeCodes: [] },
      },
    })
    assert.equal(badZoneRes.statusCode, 400)

    // Create overlapping province, district, and commune zones
    const provZoneRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeId}/delivery-zones`,
      headers: { authorization: `Bearer ${ownerJwt}` },
      payload: {
        name: "Phnom Penh General",
        feeMinor: 250,
        sortOrder: 0,
        coverage: { provinceCodes: ["12"], districtCodes: [], communeCodes: [] },
      },
    })
    assert.equal(provZoneRes.statusCode, 201)

    const commZoneRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeId}/delivery-zones`,
      headers: { authorization: `Bearer ${ownerJwt}` },
      payload: {
        name: "Tonle Basak Express",
        feeMinor: 100,
        sortOrder: 10,
        coverage: {
          provinceCodes: [],
          districtCodes: [],
          communeCodes: ["120101"],
        },
      },
    })
    assert.equal(commZoneRes.statusCode, 201)
    const commZone = (commZoneRes.json() as { data: { id: string } }).data

    // Create order with structured deliveryLocation (no explicit deliveryZoneId)
    const orderRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeId}/orders`,
      headers: {
        authorization: `Bearer ${ownerJwt}`,
        "idempotency-key": `loc-order-${runId}`,
      },
      payload: {
        customerId: customer!.id,
        items: [{ variantId: variant!.id, qty: 1 }],
        paymentMethod: "cod",
        fulfillmentMode: "delivery",
        phone: "012888999",
        deliveryLocation: {
          provinceCode: "12",
          districtCode: "1201",
          communeCode: "120101",
          street: "House 88, St 306",
        },
      },
    })
    assert.equal(orderRes.statusCode, 201)
    const createdOrder = (
      orderRes.json() as {
        data: {
          id: string
          deliveryFeeMinor: number
          deliveryZoneId: string | null
          checkoutAddress: string | null
          deliveryLocation: {
            datasetVersion: string
            communeCode: string | null
            street: string | null
          } | null
        }
      }
    ).data

    assert.equal(createdOrder.deliveryZoneId, commZone.id)
    assert.equal(createdOrder.deliveryFeeMinor, 100)
    assert.equal(
      createdOrder.deliveryLocation?.datasetVersion,
      CAMBODIA_DATASET_VERSION
    )
    assert.equal(createdOrder.deliveryLocation?.communeCode, "120101")
    assert.equal(createdOrder.deliveryLocation?.street, "House 88, St 306")
    assert.match(createdOrder.checkoutAddress ?? "", /House 88, St 306/)

    // DB immutability trigger blocks mutation of delivery_location_json
    await assert.rejects(
      () =>
        db.execute(
          sql`UPDATE orders SET delivery_location_json = '{"provinceCode":"01"}'::jsonb WHERE id = ${createdOrder.id}`
        ),
      (err: unknown) => {
        const msg =
          err instanceof Error
            ? `${err.message} ${err.cause instanceof Error ? err.cause.message : ""}`
            : String(err)
        return /orders\.delivery_location_json is immutable/.test(msg)
      }
    )

    // Updating store location later leaves historical order snapshot untouched
    const patchStoreRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/stores/${storeId}`,
      headers: { authorization: `Bearer ${ownerJwt}` },
      payload: {
        locationDetail: {
          provinceCode: "17",
          districtCode: "1710",
        },
      },
    })
    assert.equal(patchStoreRes.statusCode, 200)

    const [persistedOrder] = await db
      .select({ deliveryLocationJson: orders.deliveryLocationJson })
      .from(orders)
      .where(eq(orders.id, createdOrder.id))
      .limit(1)
    assert.equal(persistedOrder?.deliveryLocationJson?.provinceCode, "12")
    assert.equal(persistedOrder?.deliveryLocationJson?.communeCode, "120101")
  })
})
