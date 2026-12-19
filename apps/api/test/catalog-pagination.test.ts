import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, it } from "node:test"

import {
  closeDb,
  getDb,
  productVariants,
  products,
  stockAdjustmentLogs,
  users,
} from "@hangbong/db"
import { eq, inArray } from "drizzle-orm"

import { buildApp } from "../src/app.js"
import { redis } from "../src/lib/redis.js"
import {
  channelInboundQueue,
  channelOutboundQueue,
  telegramOutboundQueue,
} from "../src/queues.js"
import { cleanupTestStores } from "./helpers/cleanup.js"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const createdUserIds = new Set<string>()
const createdStoreIds = new Set<string>()

let ipCounter = 0
function nextRemoteAddress(): string {
  ipCounter += 1
  const octet3 = Math.floor(ipCounter / 250) % 250
  const octet4 = (ipCounter % 250) + 1
  return `10.20.${octet3}.${octet4}`
}

describe("Catalog & stock adjustments server-side pagination API", () => {
  let app: Awaited<ReturnType<typeof buildApp>>
  let token = ""
  let storeId = ""
  let emptyStoreId = ""
  let userId = ""

  before(async () => {
    app = await buildApp()

    const registerRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextRemoteAddress(),
      payload: {
        email: `catalog-page-${runId}@example.test`,
        password: "CatalogPass#1234",
        displayName: "Catalog Tester",
      },
    })
    assert.equal(registerRes.statusCode, 201)
    const registerBody = registerRes.json() as {
      data: { accessToken: string; user: { id: string } }
    }
    token = registerBody.data.accessToken
    userId = registerBody.data.user.id
    createdUserIds.add(userId)
    await db
      .update(users)
      .set({ approvalStatus: "approved" })
      .where(eq(users.id, userId))

    const createStoreRes = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      remoteAddress: nextRemoteAddress(),
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: `Catalog Store ${runId}`,
        slug: `cat-${runId}`,
        currency: "USD",
      },
    })
    assert.equal(createStoreRes.statusCode, 201)
    storeId = (createStoreRes.json() as { data: { id: string } }).data.id
    createdStoreIds.add(storeId)

    const createEmptyStoreRes = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      remoteAddress: nextRemoteAddress(),
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: `Empty Store ${runId}`,
        slug: `emp-${runId}`,
        currency: "USD",
      },
    })
    assert.equal(createEmptyStoreRes.statusCode, 201)
    emptyStoreId = (createEmptyStoreRes.json() as { data: { id: string } }).data.id
    createdStoreIds.add(emptyStoreId)

    // Insert 5 products with controlled timestamps (including identical timestamps to test id tie-breaker).
    const t3 = new Date("2026-05-03T10:00:00.000Z")
    const t2 = new Date("2026-05-02T10:00:00.000Z")
    const t1 = new Date("2026-05-01T10:00:00.000Z")

    const productSpecs = [
      {
        id: "00000000-0000-4000-8000-000000000001",
        name: "Alpha Espresso",
        nameKm: "អេសប្រេសូ",
        active: true,
        createdAt: t1,
        variants: [
          { title: "Single", sku: "ESP-1", priceMinor: 250, stockQty: 10 },
          { title: "Double", sku: "ESP-2", priceMinor: 350, stockQty: 8 },
          { title: "Triple", sku: "100%_SKU-TIE", priceMinor: 450, stockQty: 4 },
        ],
      },
      {
        id: "00000000-0000-4000-8000-000000000002",
        name: "Bravo Matcha",
        nameKm: "ម៉ាត់ឆាពិសេស",
        active: false,
        createdAt: t2,
        variants: [
          { title: "Regular", sku: "MAT-REG", priceMinor: 400, stockQty: 5 },
        ],
      },
      {
        id: "00000000-0000-4000-8000-000000000003",
        name: "Charlie Latte",
        nameKm: "កាហ្វេទឹកដោះគោ",
        active: true,
        createdAt: t2,
        variants: [
          { title: "Hot", sku: "LAT-HOT", priceMinor: 300, stockQty: 15 },
          { title: "Iced", sku: "LAT-ICE", priceMinor: 350, stockQty: 12 },
        ],
      },
      {
        id: "00000000-0000-4000-8000-000000000004",
        name: "Delta Oolong",
        nameKm: "តែអ៊ូឡុង",
        active: false,
        createdAt: t3,
        variants: [
          { title: "Pot", sku: "OOL-POT", priceMinor: 500, stockQty: 7 },
        ],
      },
      {
        id: "00000000-0000-4000-8000-000000000005",
        name: "Echo Drip",
        nameKm: "កាហ្វេចម្រោះ",
        active: true,
        createdAt: t3,
        variants: [
          { title: "Bag", sku: "DRP-BAG", priceMinor: 1200, stockQty: 20 },
          { title: "Box", sku: "1000X-OTHER", priceMinor: 2200, stockQty: 3 },
        ],
      },
    ] as const

    // Expected order by (desc(createdAt), desc(id)):
    // 1. ...0005 (t3) [published]
    // 2. ...0004 (t3) [draft]
    // 3. ...0003 (t2) [published]
    // 4. ...0002 (t2) [draft]
    // 5. ...0001 (t1) [published, 3 variants]

    const insertedProducts = await db
      .insert(products)
      .values(
        productSpecs.map((spec) => ({
          id: spec.id,
          storeId,
          name: spec.name,
          nameKm: spec.nameKm,
          description: "",
          fulfillmentType: "physical" as const,
          active: spec.active,
          imageLabel: "",
          createdAt: spec.createdAt,
          updatedAt: spec.createdAt,
        }))
      )
      .returning()

    assert.equal(insertedProducts.length, 5)

    const insertedVariants = await db
      .insert(productVariants)
      .values(
        productSpecs.flatMap((spec) =>
          spec.variants.map((variant, index) => ({
            storeId,
            productId: spec.id,
            title: variant.title,
            sku: variant.sku,
            priceMinor: variant.priceMinor,
            currency: "USD" as const,
            stockQty: variant.stockQty,
            reservedQty: 0,
            lowStockThreshold: 0,
            createdAt: new Date(spec.createdAt.getTime() + index * 1000),
            updatedAt: spec.createdAt,
          }))
        )
      )
      .returning()

    const firstVariant = insertedVariants[0]!
    // Insert 5 stock adjustments with controlled timestamps including a tie at t2.
    await db.insert(stockAdjustmentLogs).values([
      {
        id: "10000000-0000-4000-8000-000000000001",
        storeId,
        productId: firstVariant.productId,
        variantId: firstVariant.id,
        delta: 1,
        resultingAvailable: 11,
        reason: "restock",
        note: "adj-1",
        actorUserId: userId,
        createdAt: t1,
      },
      {
        id: "10000000-0000-4000-8000-000000000002",
        storeId,
        productId: firstVariant.productId,
        variantId: firstVariant.id,
        delta: -1,
        resultingAvailable: 10,
        reason: "damaged",
        note: "adj-2",
        actorUserId: userId,
        createdAt: t2,
      },
      {
        id: "10000000-0000-4000-8000-000000000003",
        storeId,
        productId: firstVariant.productId,
        variantId: firstVariant.id,
        delta: 2,
        resultingAvailable: 12,
        reason: "restock",
        note: "adj-3",
        actorUserId: userId,
        createdAt: t2,
      },
      {
        id: "10000000-0000-4000-8000-000000000004",
        storeId,
        productId: firstVariant.productId,
        variantId: firstVariant.id,
        delta: 3,
        resultingAvailable: 15,
        reason: "recount",
        note: "adj-4",
        actorUserId: userId,
        createdAt: t3,
      },
      {
        id: "10000000-0000-4000-8000-000000000005",
        storeId,
        productId: firstVariant.productId,
        variantId: firstVariant.id,
        delta: -2,
        resultingAvailable: 13,
        reason: "correction",
        note: "adj-5",
        actorUserId: userId,
        createdAt: new Date(t3.getTime() + 1000),
      },
    ])
  })

  after(async () => {
    if (createdStoreIds.size > 0) {
      await cleanupTestStores(db, [...createdStoreIds])
    }
    if (createdUserIds.size > 0) {
      await db
        .delete(users)
        .where(inArray(users.id, [...createdUserIds]))
        .catch(() => undefined)
    }
    await app?.close().catch(() => undefined)
    await Promise.allSettled([
      telegramOutboundQueue.close(),
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
    ])
    await redis.quit().catch(() => undefined)
    await closeDb().catch(() => undefined)
  })

  async function getJson(url: string) {
    return app.inject({
      method: "GET",
      url,
      remoteAddress: nextRemoteAddress(),
      headers: { authorization: `Bearer ${token}` },
    })
  }

  it("paginates products by page without splitting variants and keeps cursor compatibility", async () => {
    const p1Res = await getJson(
      `/api/v1/stores/${storeId}/products?page=1&limit=2`
    )
    assert.equal(p1Res.statusCode, 200)
    const p1 = p1Res.json() as {
      data: Array<{ id: string; name: string; variants: Array<{ sku: string }> }>
      meta: Record<string, unknown>
    }
    assert.deepEqual(
      p1.data.map((d) => d.name),
      ["Echo Drip", "Delta Oolong"]
    )
    assert.deepEqual(
      p1.data[0]?.variants.map((v) => v.sku),
      ["DRP-BAG", "1000X-OTHER"]
    )
    assert.deepEqual(p1.meta.counts, { all: 5, published: 3, draft: 2 })
    assert.equal(p1.meta.page, 1)
    assert.equal(p1.meta.limit, 2)
    assert.equal(p1.meta.total, 5)
    assert.equal(p1.meta.totalPages, 3)
    assert.equal(p1.meta.hasMore, true)
    assert.equal(typeof p1.meta.nextCursor, "string")

    const p2Res = await getJson(
      `/api/v1/stores/${storeId}/products?page=2&limit=2`
    )
    assert.equal(p2Res.statusCode, 200)
    const p2 = p2Res.json() as {
      data: Array<{ name: string }>
      meta: Record<string, unknown>
    }
    assert.deepEqual(
      p2.data.map((d) => d.name),
      ["Charlie Latte", "Bravo Matcha"]
    )
    assert.equal(p2.meta.page, 2)
    assert.equal(p2.meta.hasMore, true)

    const p3Res = await getJson(
      `/api/v1/stores/${storeId}/products?page=3&limit=2`
    )
    assert.equal(p3Res.statusCode, 200)
    const p3 = p3Res.json() as {
      data: Array<{ name: string; variants: unknown[] }>
      meta: Record<string, unknown>
    }
    assert.deepEqual(
      p3.data.map((d) => d.name),
      ["Alpha Espresso"]
    )
    // Multi-variant product stays intact with all 3 variants.
    assert.equal(p3.data[0]?.variants.length, 3)
    assert.equal(p3.meta.page, 3)
    assert.equal(p3.meta.hasMore, false)
    assert.equal(p3.meta.nextCursor, null)

    // Out-of-range page returns empty data with accurate totals.
    const p9Res = await getJson(
      `/api/v1/stores/${storeId}/products?page=9&limit=2`
    )
    assert.equal(p9Res.statusCode, 200)
    const p9 = p9Res.json() as {
      data: unknown[]
      meta: Record<string, unknown>
    }
    assert.equal(p9.data.length, 0)
    assert.equal(p9.meta.hasMore, false)
    assert.equal(p9.meta.nextCursor, null)
    assert.equal(p9.meta.total, 5)
    assert.equal(p9.meta.totalPages, 3)

    // Cursor caller compatibility: walk all 5 items via nextCursor.
    const c1 = (
      await getJson(`/api/v1/stores/${storeId}/products?limit=2`)
    ).json() as {
      data: Array<{ id: string }>
      meta: { hasMore: boolean; nextCursor: string | null }
    }
    assert.equal(c1.meta.hasMore, true)
    assert.ok(c1.meta.nextCursor)

    const c2 = (
      await getJson(
        `/api/v1/stores/${storeId}/products?cursor=${encodeURIComponent(c1.meta.nextCursor)}&limit=2`
      )
    ).json() as {
      data: Array<{ id: string }>
      meta: { hasMore: boolean; nextCursor: string | null; page?: number }
    }
    assert.equal(c2.meta.page, undefined)
    assert.equal(c2.meta.hasMore, true)
    assert.ok(c2.meta.nextCursor)

    const c3 = (
      await getJson(
        `/api/v1/stores/${storeId}/products?cursor=${encodeURIComponent(c2.meta.nextCursor)}&limit=2`
      )
    ).json() as {
      data: Array<{ id: string }>
      meta: { hasMore: boolean; nextCursor: string | null }
    }
    assert.equal(c3.meta.hasMore, false)
    assert.equal(c3.meta.nextCursor, null)
    assert.deepEqual(
      [...c1.data, ...c2.data, ...c3.data].map((p) => p.id),
      [
        "00000000-0000-4000-8000-000000000005",
        "00000000-0000-4000-8000-000000000004",
        "00000000-0000-4000-8000-000000000003",
        "00000000-0000-4000-8000-000000000002",
        "00000000-0000-4000-8000-000000000001",
      ]
    )
  })

  it("filters products by status and q (name, nameKm, and variant SKU with likeContains escaping)", async () => {
    const pubRes = await getJson(
      `/api/v1/stores/${storeId}/products?status=published&page=1&limit=2`
    )
    assert.equal(pubRes.statusCode, 200)
    const pub = pubRes.json() as {
      data: Array<{ name: string; active: boolean }>
      meta: { total: number; totalPages: number; counts: Record<string, number> }
    }
    assert.deepEqual(
      pub.data.map((p) => p.name),
      ["Echo Drip", "Charlie Latte"]
    )
    assert.equal(pub.meta.total, 3)
    assert.equal(pub.meta.totalPages, 2)
    assert.deepEqual(pub.meta.counts, { all: 5, published: 3, draft: 2 })

    const draftRes = await getJson(
      `/api/v1/stores/${storeId}/products?status=draft&page=1&limit=10`
    )
    const draft = draftRes.json() as {
      data: Array<{ name: string }>
      meta: { total: number }
    }
    assert.deepEqual(
      draft.data.map((p) => p.name),
      ["Delta Oolong", "Bravo Matcha"]
    )
    assert.equal(draft.meta.total, 2)

    // Search by variant SKU (matches Alpha Espresso via its 2nd variant ESP-2; returns all 3 variants once).
    const skuRes = await getJson(
      `/api/v1/stores/${storeId}/products?q=esp-2&page=1&limit=10`
    )
    const skuBody = skuRes.json() as {
      data: Array<{ name: string; variants: unknown[] }>
      meta: { total: number; counts: Record<string, number> }
    }
    assert.deepEqual(
      skuBody.data.map((p) => p.name),
      ["Alpha Espresso"]
    )
    assert.equal(skuBody.data[0]?.variants.length, 3)
    assert.equal(skuBody.meta.total, 1)
    assert.deepEqual(skuBody.meta.counts, { all: 5, published: 3, draft: 2 })

    // Search by Khmer nameKm.
    const kmRes = await getJson(
      `/api/v1/stores/${storeId}/products?q=${encodeURIComponent("ទឹកដោះគោ")}`
    )
    const kmBody = kmRes.json() as {
      data: Array<{ name: string }>
      meta: { total: number }
    }
    assert.deepEqual(
      kmBody.data.map((p) => p.name),
      ["Charlie Latte"]
    )
    assert.equal(kmBody.meta.total, 1)

    // Escapes SQL LIKE wildcards (% and _): "100%_" must match "100%_SKU-TIE" only, NOT "1000X-OTHER".
    const escapedRes = await getJson(
      `/api/v1/stores/${storeId}/products?q=${encodeURIComponent("100%_")}`
    )
    const escapedBody = escapedRes.json() as {
      data: Array<{ name: string }>
      meta: { total: number }
    }
    assert.deepEqual(
      escapedBody.data.map((p) => p.name),
      ["Alpha Espresso"]
    )
    assert.equal(escapedBody.meta.total, 1)

    // Whitespace-only q is ignored.
    const blankQRes = await getJson(
      `/api/v1/stores/${storeId}/products?q=${encodeURIComponent("   ")}&limit=10`
    )
    assert.equal(
      (blankQRes.json() as { meta: { total: number } }).meta.total,
      5
    )

    // Invalid query rejected.
    const badRes = await getJson(`/api/v1/stores/${storeId}/products?page=0`)
    assert.equal(badRes.statusCode, 400)
  })

  it("paginates stock adjustments by page and cursor fallback with full meta", async () => {
    const defaultRes = await getJson(
      `/api/v1/stores/${storeId}/stock-adjustments`
    )
    assert.equal(defaultRes.statusCode, 200)
    const def = defaultRes.json() as {
      data: Array<{ note: string | null }>
      meta: {
        hasMore: boolean
        nextCursor: string | null
        page: number
        limit: number
        total: number
        totalPages: number
      }
    }
    assert.deepEqual(
      def.data.map((d) => d.note),
      ["adj-5", "adj-4", "adj-3", "adj-2", "adj-1"]
    )
    assert.deepEqual(def.meta, {
      hasMore: false,
      nextCursor: null,
      page: 1,
      limit: 50,
      total: 5,
      totalPages: 1,
    })

    const page1 = (
      await getJson(
        `/api/v1/stores/${storeId}/stock-adjustments?page=1&limit=2`
      )
    ).json() as typeof def
    assert.deepEqual(
      page1.data.map((d) => d.note),
      ["adj-5", "adj-4"]
    )
    assert.equal(page1.meta.page, 1)
    assert.equal(page1.meta.limit, 2)
    assert.equal(page1.meta.total, 5)
    assert.equal(page1.meta.totalPages, 3)
    assert.equal(page1.meta.hasMore, true)
    assert.ok(page1.meta.nextCursor)

    const page2 = (
      await getJson(
        `/api/v1/stores/${storeId}/stock-adjustments?page=2&limit=2`
      )
    ).json() as typeof def
    assert.deepEqual(
      page2.data.map((d) => d.note),
      ["adj-3", "adj-2"]
    )
    assert.equal(page2.meta.page, 2)
    assert.equal(page2.meta.hasMore, true)
    assert.ok(page2.meta.nextCursor)

    const page3 = (
      await getJson(
        `/api/v1/stores/${storeId}/stock-adjustments?page=3&limit=2`
      )
    ).json() as typeof def
    assert.deepEqual(
      page3.data.map((d) => d.note),
      ["adj-1"]
    )
    assert.equal(page3.meta.page, 3)
    assert.equal(page3.meta.hasMore, false)
    assert.equal(page3.meta.nextCursor, null)

    // Cursor fallback walks the same pages cleanly.
    const cur2 = (
      await getJson(
        `/api/v1/stores/${storeId}/stock-adjustments?cursor=${encodeURIComponent(page1.meta.nextCursor!)}&limit=2`
      )
    ).json() as typeof def
    assert.deepEqual(
      cur2.data.map((d) => d.note),
      ["adj-3", "adj-2"]
    )
    assert.equal(cur2.meta.hasMore, true)

    // Empty store returns empty array with total=0, totalPages=1.
    const emptyRes = await getJson(
      `/api/v1/stores/${emptyStoreId}/stock-adjustments?page=1&limit=10`
    )
    assert.equal(emptyRes.statusCode, 200)
    assert.deepEqual(emptyRes.json(), {
      data: [],
      meta: {
        hasMore: false,
        nextCursor: null,
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 1,
      },
    })

    // Invalid query rejected.
    const badRes = await getJson(
      `/api/v1/stores/${storeId}/stock-adjustments?limit=101`
    )
    assert.equal(badRes.statusCode, 400)
  })

  it("preserves existing imageLabel on PATCH image updates when omitted", async () => {
    const productId = "00000000-0000-4000-8000-000000000001"
    await db
      .update(products)
      .set({ imageLabel: "Espresso Hero Label" })
      .where(eq(products.id, productId))

    const patchRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/stores/${storeId}/products/${productId}`,
      remoteAddress: nextRemoteAddress(),
      headers: { authorization: `Bearer ${token}` },
      payload: {
        imageUrl: "https://cdn.example.com/espresso-1.jpg",
        galleryUrls: [
          "https://cdn.example.com/espresso-1.jpg",
          "https://cdn.example.com/espresso-2.jpg",
        ],
      },
    })
    assert.equal(patchRes.statusCode, 200)
    const patched = patchRes.json() as {
      data: {
        imageLabel: string
        imageUrl: string | null
        galleryUrls: string[]
        nameKm: string
        active: boolean
      }
    }
    assert.equal(patched.data.imageLabel, "Espresso Hero Label")
    assert.equal(patched.data.imageUrl, "https://cdn.example.com/espresso-1.jpg")
    assert.deepEqual(patched.data.galleryUrls, [
      "https://cdn.example.com/espresso-1.jpg",
      "https://cdn.example.com/espresso-2.jpg",
    ])
    assert.equal(patched.data.nameKm, "អេសប្រេសូ")
    assert.equal(patched.data.active, true)

    const explicitRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/stores/${storeId}/products/${productId}`,
      remoteAddress: nextRemoteAddress(),
      headers: { authorization: `Bearer ${token}` },
      payload: { imageLabel: "Updated Hero Label" },
    })
    assert.equal(explicitRes.statusCode, 200)
    assert.equal(
      (explicitRes.json() as { data: { imageLabel: string } }).data.imageLabel,
      "Updated Hero Label"
    )
  })

  it("hard-deletes unused products with variants and archives referenced products intact", async () => {
    const unusedRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeId}/products`,
      remoteAddress: nextRemoteAddress(),
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: `Unused Delete ${runId}`,
        fulfillmentType: "physical",
        variants: [
          { title: "Default", sku: `DEL-A-${runId}`, priceMinor: 500, stockQty: 2 },
          { title: "Large", sku: `DEL-B-${runId}`, priceMinor: 700, stockQty: 1 },
        ],
      },
    })
    assert.equal(unusedRes.statusCode, 201)
    const unusedId = (unusedRes.json() as { data: { id: string } }).data.id

    const delUnusedRes = await app.inject({
      method: "DELETE",
      url: `/api/v1/stores/${storeId}/products/${unusedId}`,
      remoteAddress: nextRemoteAddress(),
      headers: { authorization: `Bearer ${token}` },
    })
    assert.equal(delUnusedRes.statusCode, 200)
    assert.deepEqual((delUnusedRes.json() as { data: unknown }).data, {
      id: unusedId,
      deleted: true,
    })
    assert.equal(
      (await db.select().from(products).where(eq(products.id, unusedId))).length,
      0
    )
    assert.equal(
      (
        await db
          .select()
          .from(productVariants)
          .where(eq(productVariants.productId, unusedId))
      ).length,
      0
    )

    const refRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeId}/products`,
      remoteAddress: nextRemoteAddress(),
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: `Referenced Archive ${runId}`,
        fulfillmentType: "physical",
        variants: [
          { title: "Free", sku: `ARC-A-${runId}`, priceMinor: 500, stockQty: 1 },
          { title: "Logged", sku: `ARC-B-${runId}`, priceMinor: 800, stockQty: 3 },
        ],
      },
    })
    assert.equal(refRes.statusCode, 201)
    const refBody = (
      refRes.json() as {
        data: { id: string; variants: Array<{ id: string }> }
      }
    ).data
    await db.insert(stockAdjustmentLogs).values({
      storeId,
      productId: refBody.id,
      variantId: refBody.variants[1]!.id,
      delta: 1,
      resultingAvailable: 3,
      reason: "restock",
      actorUserId: userId,
    })

    const delRefRes = await app.inject({
      method: "DELETE",
      url: `/api/v1/stores/${storeId}/products/${refBody.id}`,
      remoteAddress: nextRemoteAddress(),
      headers: { authorization: `Bearer ${token}` },
    })
    assert.equal(delRefRes.statusCode, 200)
    assert.deepEqual((delRefRes.json() as { data: unknown }).data, {
      id: refBody.id,
      deleted: false,
      active: false,
    })
    const [archived] = await db
      .select()
      .from(products)
      .where(eq(products.id, refBody.id))
    assert.equal(archived?.active, false)
    assert.equal(
      (
        await db
          .select()
          .from(productVariants)
          .where(eq(productVariants.productId, refBody.id))
      ).length,
      2
    )
  })
})
