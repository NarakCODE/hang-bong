import assert from "node:assert/strict"
import { createHmac, randomUUID } from "node:crypto"
import { after, before, describe, it } from "node:test"
import { eq, inArray } from "drizzle-orm"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
} from "@hangbong/contracts"
import {
  channelContacts,
  closeDb,
  conversations,
  ensureDefaultOrganizationForStore,
  getDb,
  orderDrafts,
  productVariants,
  products,
  storeEntitlements,
  stores,
  syncTelegramBotChannelConnection,
  users,
} from "@hangbong/db"

import { buildApp } from "../src/app.js"
import { readScreen } from "../src/bot/state.js"
import { redis } from "../src/lib/redis.js"
import {
  channelInboundQueue,
  channelOutboundQueue,
  orderReviewPromptQueue,
  telegramOutboundQueue,
  webhookDeliveryQueue,
} from "../src/queues.js"
import { cleanupTestStores } from "./helpers/cleanup.js"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const SHOPPER = 710_000_000 + Math.floor(Math.random() * 1_000_000)
const OTHER = SHOPPER + 1
const slug = `clear-${runId}`
const botToken = `${SHOPPER + 2}:${runId}`

let userId = ""
let storeId = ""
let variantId = ""

function initData(telegramUserId: number) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: "AAE",
    user: JSON.stringify({ id: telegramUserId, first_name: "Dara" }),
  })
  const check = [...params]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join("\n")
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest()
  params.set("hash", createHmac("sha256", secret).update(check).digest("hex"))
  return params.toString()
}

describe("Clearing the saved Mini App cart", () => {
  let app: Awaited<ReturnType<typeof buildApp>>

  const call = (
    method: "GET" | "POST" | "DELETE",
    path: string,
    telegramUserId: number,
    payload?: object
  ) =>
    app.inject({
      method,
      url: `/api/v1/storefront/${slug}/${path}`,
      headers: {
        authorization: `tma ${initData(telegramUserId)}`,
        ...(method === "POST" ? { "idempotency-key": randomUUID() } : {}),
      },
      ...(payload ? { payload } : {}),
    })

  const savedItems = async (telegramUserId: number) => {
    const res = await call("GET", "drafts/active", telegramUserId)
    assert.equal(res.statusCode, 200)
    return res.json().data.items as unknown[]
  }

  const save = async (telegramUserId: number) => {
    const res = await call("POST", "drafts", telegramUserId, {
      items: [{ variantId, qty: 2, note: "Less ice" }],
    })
    assert.equal(res.statusCode, 201, res.body)
  }

  before(async () => {
    app = await buildApp()
    const [owner] = await db
      .insert(users)
      .values({
        email: `clear-${runId}@example.test`,
        passwordHash: "hash",
        displayName: "Clear Owner",
        approvalStatus: "approved",
      })
      .returning()
    userId = owner!.id
    const [store] = await db.transaction(async (tx) => {
      const { organizationId } = await ensureDefaultOrganizationForStore(tx, {
        userId,
        storeName: "Clear",
        storeSlug: slug,
      })
      return tx
        .insert(stores)
        .values({
          organizationId,
          name: "Clear",
          slug,
          currency: "USD",
          status: "active",
          botUiConfigJson: defaultBotUiConfig("Clear"),
          uiConfigJson: defaultUiConfig("Clear"),
          paymentConfigJson: defaultPaymentConfig({
            merchantName: "Clear",
            currency: "USD",
          }),
        })
        .returning()
    })
    storeId = store!.id
    await syncTelegramBotChannelConnection({
      storeId,
      botId: String(SHOPPER + 2),
      botUsername: `clear_${runId}_bot`,
      botToken,
    })
    await db.insert(storeEntitlements).values({
      storeId,
      plan: "pro",
      maxProducts: 100,
      khqrTier: "tier1",
      walletEnabled: true,
    })
    const [product] = await db
      .insert(products)
      .values({
        storeId,
        name: "Iced Latte",
        nameKm: "ឡាតេ",
        fulfillmentType: "physical",
        active: true,
      })
      .returning()
    const [variant] = await db
      .insert(productVariants)
      .values({
        storeId,
        productId: product!.id,
        title: "Regular",
        sku: `CLEAR-${runId}`,
        priceMinor: 225,
        currency: "USD",
        stockQty: 50,
      })
      .returning()
    variantId = variant!.id
  })

  after(async () => {
    await cleanupTestStores(db, [storeId])
    await db
      .delete(users)
      .where(inArray(users.id, [userId]))
      .catch(() => {})
    await app.close()
    await Promise.all([
      telegramOutboundQueue.close(),
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
      orderReviewPromptQueue.close(),
      webhookDeliveryQueue.close(),
    ]).catch(() => {})
    await redis.quit().catch(() => {})
    await closeDb()
  })

  it("does not load the cart again, and leaves other customers alone", async () => {
    await save(SHOPPER)
    await save(OTHER)
    assert.equal((await savedItems(SHOPPER)).length, 1)

    const res = await call("DELETE", "drafts/active", SHOPPER)
    assert.equal(res.statusCode, 200, res.body)

    assert.deepEqual(await savedItems(SHOPPER), [])
    const screen = await readScreen(storeId, SHOPPER)
    assert.equal(screen.waiter, null)
    assert.deepEqual(screen.cart, [])
    assert.equal((await savedItems(OTHER)).length, 1)
  })

  it("cancels the customer's own drafts but not one that staff wrote", async () => {
    // Any request signs the customer in and creates their Telegram contact.
    await savedItems(SHOPPER)
    const [contact] = await db
      .select()
      .from(channelContacts)
      .where(eq(channelContacts.externalUserId, String(SHOPPER)))
    const customerId = contact!.customerId!
    const [conversation] = await db
      .insert(conversations)
      .values({
        storeId,
        customerId,
        channel: "telegram",
        connectionId: contact!.connectionId,
        contactId: contact!.id,
        externalThreadId: String(SHOPPER),
      })
      .returning()
    const draft = {
      storeId,
      conversationId: conversation!.id,
      customerId,
      currency: "USD" as const,
      subtotalMinor: 225,
      totalMinor: 225,
    }
    const [own, staff] = await db
      .insert(orderDrafts)
      .values([draft, { ...draft, createdByUserId: userId }])
      .returning()

    const res = await call("DELETE", "drafts/active", SHOPPER)
    assert.equal(res.statusCode, 200, res.body)

    const rows = await db
      .select({ id: orderDrafts.id, status: orderDrafts.status })
      .from(orderDrafts)
      .where(eq(orderDrafts.storeId, storeId))
    const status = (id: string) => rows.find((row) => row.id === id)?.status
    assert.equal(status(own!.id), "cancelled")
    assert.equal(status(staff!.id), "draft")
  })

  it("needs a Telegram session", async () => {
    const res = await app.inject({
      method: "DELETE",
      url: `/api/v1/storefront/${slug}/drafts/active`,
    })
    assert.equal(res.statusCode, 401)
  })
})
