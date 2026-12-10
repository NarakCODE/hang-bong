import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, it } from "node:test"
import { eq, inArray } from "drizzle-orm"

import {
  closeDb,
  getDb,
  idempotencyKeys,
  productVariants,
  products,
  users,
} from "@hangbong/db"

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
const createdUserIds: string[] = []
const createdStoreIds: string[] = []

describe("v2.0 two-phase Postgres idempotency middleware", () => {
  let app: Awaited<ReturnType<typeof buildApp>>
  let token = ""
  let storeId = ""
  let variantId = ""

  before(async () => {
    app = await buildApp()

    const reg = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: "10.88.1.1",
      payload: {
        email: `idemp-${runId}@example.test`,
        password: "IdempPass#1234",
        displayName: "Idemp Tester",
      },
    })
    assert.equal(reg.statusCode, 201)
    const regJson = reg.json() as {
      data: { accessToken: string; user: { id: string } }
    }
    token = regJson.data.accessToken
    createdUserIds.push(regJson.data.user.id)
    await db
      .update(users)
      .set({ approvalStatus: "approved" })
      .where(eq(users.id, regJson.data.user.id))

    const storeRes = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      remoteAddress: "10.88.1.2",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: `Idemp Store ${runId}`,
        slug: `idemp-${runId}`,
        currency: "USD",
      },
    })
    assert.equal(storeRes.statusCode, 201)
    storeId = (storeRes.json() as { data: { id: string } }).data.id
    createdStoreIds.push(storeId)

    const [prod] = await db
      .insert(products)
      .values({
        storeId,
        name: "Coffee",
        fulfillmentType: "physical",
      })
      .returning()
    const [variant] = await db
      .insert(productVariants)
      .values({
        storeId,
        productId: prod!.id,
        title: "Bag",
        sku: `IDEMP-${runId}`,
        priceMinor: 500,
        currency: "USD",
        stockQty: 10,
      })
      .returning()
    variantId = variant!.id
  })

  after(async () => {
    await cleanupTestStores(db, createdStoreIds)
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds)).catch(() => {})
    }
    await app?.close().catch(() => {})
    await Promise.all([
      telegramOutboundQueue.close().catch(() => {}),
      channelInboundQueue.close().catch(() => {}),
      channelOutboundQueue.close().catch(() => {}),
    ])
    await redis.quit().catch(() => {})
    await closeDb().catch(() => {})
  })

  it("replays identical key+payload from Postgres without re-executing, returns 409 on payload mismatch, and allows retry after failed status", async () => {
    const key = `idemp-key-${runId}-01`
    const payloadA = {
      variantId,
      delta: 5,
      reason: "restock",
      note: "first",
    }

    const first = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeId}/stock-adjustments`,
      remoteAddress: "10.88.1.3",
      headers: {
        authorization: `Bearer ${token}`,
        "idempotency-key": key,
      },
      payload: payloadA,
    })
    assert.equal(first.statusCode, 201)
    assert.equal(first.headers["x-idempotent-replay"], undefined)

    // Replay same key + same payload
    const replay = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeId}/stock-adjustments`,
      remoteAddress: "10.88.1.4",
      headers: {
        authorization: `Bearer ${token}`,
        "idempotency-key": key,
      },
      payload: payloadA,
    })
    assert.equal(replay.statusCode, 201)
    assert.equal(replay.headers["x-idempotent-replay"], "true")
    assert.equal(replay.body, first.body)

    const [vAfterReplay] = await db
      .select({ stockQty: productVariants.stockQty })
      .from(productVariants)
      .where(eq(productVariants.id, variantId))
      .limit(1)
    assert.equal(vAfterReplay?.stockQty, 15)

    // Reuse same key with different payload -> 409 CONFLICT
    const conflict = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeId}/stock-adjustments`,
      remoteAddress: "10.88.1.5",
      headers: {
        authorization: `Bearer ${token}`,
        "idempotency-key": key,
      },
      payload: { ...payloadA, delta: 9 },
    })
    assert.equal(conflict.statusCode, 409)

    // Mark the previous completed key as failed to verify failed retry recovery
    await db
      .update(idempotencyKeys)
      .set({ status: "failed" })
      .where(eq(idempotencyKeys.idempotencyKey, key))

    const retried = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${storeId}/stock-adjustments`,
      remoteAddress: "10.88.1.6",
      headers: {
        authorization: `Bearer ${token}`,
        "idempotency-key": key,
      },
      payload: payloadA,
    })
    assert.equal(retried.statusCode, 201)

    const [vAfterRetry] = await db
      .select({ stockQty: productVariants.stockQty })
      .from(productVariants)
      .where(eq(productVariants.id, variantId))
      .limit(1)
    assert.equal(vAfterRetry?.stockQty, 20)
  })
})
