import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, afterEach, before, describe, it } from "node:test"
import type { Context } from "grammy"
import { eq, inArray } from "drizzle-orm"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
  ERROR_CODES,
} from "@hangbong/contracts"
import {
  closeDb,
  customers,
  getDb,
  orders,
  storeEntitlements,
  storeMembers,
  stores,
  syncTelegramBotChannelConnection,
  users,
} from "@hangbong/db"

import { buildApp } from "../src/app.js"
import { ensureCustomer } from "../src/bot/telegram-ui.js"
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
const createdUserIds = new Set<string>()
const createdStoreIds = new Set<string>()
let counter = 0

function nextEmail(prefix: string): string {
  counter += 1
  return `custcrm-${runId}-${prefix}-${counter}@example.test`
}

function signMemberToken(user: { id: string; email: string | null }) {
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

function fakeTelegramContext(input: {
  id: number
  first_name: string
  last_name?: string
  username?: string
  language_code?: string
}): Context {
  return {
    from: {
      id: input.id,
      is_bot: false,
      first_name: input.first_name,
      last_name: input.last_name,
      username: input.username,
      language_code: input.language_code,
    },
    chat: { id: input.id, type: "private" },
    api: {
      getUserProfilePhotos: async () => ({ total_count: 0, photos: [] }),
      getChat: async () => ({ id: input.id, type: "private" }),
    },
  } as unknown as Context
}

describe("Customer capture from Telegram /start & CRM API E2E", () => {
  let app: Awaited<ReturnType<typeof buildApp>>

  before(async () => {
    app = await buildApp()
  })

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25))
    if (createdStoreIds.size > 0) {
      await cleanupTestStores(db, [...createdStoreIds])
      createdStoreIds.clear()
    }
    if (createdUserIds.size > 0) {
      await db
        .delete(users)
        .where(inArray(users.id, [...createdUserIds]))
        .catch(() => undefined)
      createdUserIds.clear()
    }
  })

  after(async () => {
    await app.close().catch(() => undefined)
    await Promise.allSettled([
      telegramOutboundQueue.close(),
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
    ])
    await redis.quit().catch(() => undefined)
    await closeDb().catch(() => undefined)
  })

  it("saves Telegram user on /start, serves CRM list/detail/patch with RBAC, and preserves edited names on repeat /start", async () => {
    const [owner] = await db
      .insert(users)
      .values({
        email: nextEmail("owner"),
        passwordHash: "hash",
        displayName: "Store Owner",
        platformRole: "user",
        approvalStatus: "approved",
      })
      .returning()
    const [cashier] = await db
      .insert(users)
      .values({
        email: nextEmail("cashier"),
        passwordHash: "hash",
        displayName: "Cashier Staff",
        platformRole: "user",
        approvalStatus: "approved",
      })
      .returning()
    const [packer] = await db
      .insert(users)
      .values({
        email: nextEmail("packer"),
        passwordHash: "hash",
        displayName: "Packer Staff",
        platformRole: "user",
        approvalStatus: "approved",
      })
      .returning()
    assert.ok(owner && cashier && packer)
    createdUserIds.add(owner.id)
    createdUserIds.add(cashier.id)
    createdUserIds.add(packer.id)

    const [store] = await db
      .insert(stores)
      .values({
        name: "CRM Test Shop",
        slug: `crm-test-${runId}`,
        status: "active",
        currency: "USD",
        paymentConfigJson: defaultPaymentConfig({
          merchantName: "CRM Test Shop",
          currency: "USD",
        }),
        uiConfigJson: defaultUiConfig("CRM Test Shop"),
        botUiConfigJson: defaultBotUiConfig("CRM Test Shop"),
      })
      .returning()
    assert.ok(store)
    createdStoreIds.add(store.id)

    await db.insert(storeEntitlements).values({
      storeId: store.id,
      plan: "growth",
      maxProducts: 200,
      khqrTier: "tier2",
      walletEnabled: false,
    })

    await db.insert(storeMembers).values([
      { storeId: store.id, userId: owner.id, role: "owner" },
      { storeId: store.id, userId: cashier.id, role: "cashier" },
      { storeId: store.id, userId: packer.id, role: "fulfillment" },
    ])

    await syncTelegramBotChannelConnection({
      storeId: store.id,
      botToken: `999000:${runId}-token`,
      botId: "999000",
      botUsername: `crm_${runId}_bot`,
      webhookSecretHash: "secret-hash",
    })

    // 1. Customer A presses /start on Telegram bot
    const tgUserId = 8100000 + Math.floor(Math.random() * 100000)
    const captured = await ensureCustomer(
      fakeTelegramContext({
        id: tgUserId,
        first_name: "Dara",
        last_name: "Kem",
        username: "darabot",
        language_code: "km",
      }),
      store.id,
      { forceRefresh: true }
    )
    assert.ok(captured)
    assert.equal(captured.firstName, "Dara")
    assert.equal(captured.lastName, "Kem")
    assert.equal(captured.languageCode, "km")
    assert.equal(captured.profileCustomized, false)

    // Seed a paid order so stats compute cleanly
    await db.insert(orders).values({
      storeId: store.id,
      customerId: captured.id,
      orderNumber: `ORD-${runId}-1`,
      paymentStatus: "paid",
      fulfillmentStatus: "completed",
      origin: "telegram",
      paymentMethod: "khqr_direct",
      currency: "USD",
      subtotalMinor: 1250,
      totalMinor: 1250,
      expiresAt: new Date(Date.now() + 3600_000),
    })

    const ownerJwt = signMemberToken(owner)
    const cashierJwt = signMemberToken(cashier)
    const packerJwt = signMemberToken(packer)

    // 2. Owner lists customers and verifies order stats & channel details
    const listRes = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}/customers?q=darabot&status=active`,
      headers: { authorization: `Bearer ${ownerJwt}` },
    })
    assert.equal(listRes.statusCode, 200)
    const listJson = listRes.json()
    assert.equal(listJson.data.length, 1)
    assert.equal(listJson.data[0].id, captured.id)
    assert.equal(listJson.data[0].orderCount, 1)
    assert.equal(listJson.data[0].totalSpentUsdMinor, 1250)
    assert.equal(listJson.data[0].primaryChannel.username, "darabot")

    // 3. Cashier can view detail; Fulfillment cannot view
    const cashierDetail = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}/customers/${captured.id}`,
      headers: { authorization: `Bearer ${cashierJwt}` },
    })
    assert.equal(cashierDetail.statusCode, 200)
    assert.equal(cashierDetail.json().data.recentOrders.length, 1)

    const packerList = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}/customers`,
      headers: { authorization: `Bearer ${packerJwt}` },
    })
    assert.equal(packerList.statusCode, 403)
    assert.equal(packerList.json().error.code, ERROR_CODES.FORBIDDEN)

    // 4. Cashier cannot edit (403); Owner updates profile + notes
    const cashierPatch = await app.inject({
      method: "PATCH",
      url: `/api/v1/stores/${store.id}/customers/${captured.id}`,
      headers: { authorization: `Bearer ${cashierJwt}` },
      payload: { notes: "Should fail" },
    })
    assert.equal(cashierPatch.statusCode, 403)

    const ownerPatch = await app.inject({
      method: "PATCH",
      url: `/api/v1/stores/${store.id}/customers/${captured.id}`,
      headers: { authorization: `Bearer ${ownerJwt}` },
      payload: {
        firstName: "VIP Dara",
        phone: "+85512999888",
        notes: "Morning delivery",
      },
    })
    assert.equal(ownerPatch.statusCode, 200)
    const updated = ownerPatch.json().data
    assert.equal(updated.firstName, "VIP Dara")
    assert.equal(updated.phone, "+85512999888")
    assert.equal(updated.notes, "Morning delivery")
    assert.equal(updated.profileCustomized, true)

    // 5. Repeat /start updates Telegram username without clobbering merchant custom name
    const repeatStart = await ensureCustomer(
      fakeTelegramContext({
        id: tgUserId,
        first_name: "Dara",
        last_name: "Original",
        username: "darav2",
        language_code: "en",
      }),
      store.id,
      { forceRefresh: true }
    )
    assert.ok(repeatStart)
    assert.equal(repeatStart.firstName, "VIP Dara")
    assert.equal(repeatStart.lastName, "Kem")
    assert.equal(repeatStart.telegramUsername, "darav2")
    assert.equal(repeatStart.languageCode, "en")

    const [persistedRow] = await db
      .select()
      .from(customers)
      .where(eq(customers.id, captured.id))
      .limit(1)
    assert.equal(persistedRow?.firstName, "VIP Dara")
    assert.equal(persistedRow?.profileCustomized, true)

    // 6. Archive & restore filtering works cleanly
    const archiveRes = await app.inject({
      method: "PATCH",
      url: `/api/v1/stores/${store.id}/customers/${captured.id}`,
      headers: { authorization: `Bearer ${ownerJwt}` },
      payload: { archived: true },
    })
    assert.equal(archiveRes.statusCode, 200)
    assert.ok(archiveRes.json().data.archivedAt)

    const archivedList = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}/customers?status=archived`,
      headers: { authorization: `Bearer ${ownerJwt}` },
    })
    assert.equal(archivedList.statusCode, 200)
    assert.equal(archivedList.json().data.length, 1)
    assert.equal(archivedList.json().meta.counts.active, 0)
    assert.equal(archivedList.json().meta.counts.archived, 1)
  })
})
