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
  claimDueScheduledBroadcasts,
  closeDb,
  customerBroadcastRecipients,
  customerBroadcasts,
  customers,
  getDb,
  orders,
  products,
  productVariants,
  storeEntitlements,
  storeMembers,
  stores,
  syncTelegramBotChannelConnection,
  users,
} from "@hangbong/db"

import { buildApp } from "../src/app.js"
import { signJwt } from "../src/lib/jwt.js"
import { redis } from "../src/lib/redis.js"
import {
  channelInboundQueue,
  channelOutboundQueue,
  telegramOutboundQueue,
  webhookDeliveryQueue,
} from "../src/queues.js"
import { cleanupTestStores } from "./helpers/cleanup.js"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const createdUserIds = new Set<string>()
const createdStoreIds = new Set<string>()
let counter = 0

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

function buildTelegramInitData(
  botToken: string,
  user: { id: number; first_name: string; username?: string }
): string {
  const authDate = String(Math.floor(Date.now() / 1000))
  const params = new URLSearchParams({
    auth_date: authDate,
    query_id: `q-${runId}`,
    user: JSON.stringify(user),
  })
  const entries = Array.from(params.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest()
  const hash = createHmac("sha256", secretKey)
    .update(entries.join("\n"))
    .digest("hex")
  params.set("hash", hash)
  return params.toString()
}

describe("growth, webhooks, scheduled broadcasts, public tracking & tma-admin E2E", () => {
  let app: Awaited<ReturnType<typeof buildApp>>

  before(async () => {
    app = await buildApp()
    await app.ready()
  })

  after(async () => {
    await app.close()
    await Promise.allSettled([
      telegramOutboundQueue.close(),
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
      webhookDeliveryQueue.close(),
    ])
    await cleanupTestStores(db, Array.from(createdStoreIds))
    if (createdUserIds.size > 0) {
      await db
        .delete(users)
        .where(inArray(users.id, Array.from(createdUserIds)))
        .catch(() => undefined)
    }
    await redis.quit().catch(() => undefined)
    await closeDb().catch(() => undefined)
  })

  it("supports growth settings, templates, outbound webhooks, scheduled broadcasts, public tracking zero-PII, and tma-admin", async () => {
    counter += 1
    const botToken = `123456:TEST_BOT_${runId}`
    const [owner] = await db
      .insert(users)
      .values({
        email: `growth-${runId}-${counter}@example.test`,
        displayName: "Growth Owner",
        platformRole: "user",
        approvalStatus: "approved",
        mfaEnabled: false,
        sessionVersion: 1,
      })
      .returning()
    assert.ok(owner)
    createdUserIds.add(owner.id)

    const [cashier] = await db
      .insert(users)
      .values({
        email: `cashier-${runId}-${counter}@example.test`,
        displayName: "Cashier Staff",
        platformRole: "user",
        approvalStatus: "approved",
        mfaEnabled: false,
        sessionVersion: 1,
      })
      .returning()
    assert.ok(cashier)
    createdUserIds.add(cashier.id)

    const [catalogEditor] = await db
      .insert(users)
      .values({
        email: `editor-${runId}-${counter}@example.test`,
        displayName: "Catalog Editor",
        platformRole: "user",
        approvalStatus: "approved",
        mfaEnabled: false,
        sessionVersion: 1,
      })
      .returning()
    assert.ok(catalogEditor)
    createdUserIds.add(catalogEditor.id)

    const storeSlug = `growth-${runId}`
    const [store] = await db
      .insert(stores)
      .values({
        name: `Growth Shop ${runId}`,
        slug: storeSlug,
        currency: "USD",
        status: "active",
        botUiConfigJson: defaultBotUiConfig(`Growth Shop ${runId}`),
        uiConfigJson: defaultUiConfig(`Growth Shop ${runId}`),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: `Growth Shop ${runId}`,
          currency: "USD",
        }),
      })
      .returning()
    assert.ok(store)
    createdStoreIds.add(store.id)

    await db.insert(storeEntitlements).values({
      storeId: store.id,
      plan: "pro",
      maxProducts: 200,
      khqrTier: "tier2",
      walletEnabled: false,
    })
    await db.insert(storeMembers).values([
      {
        storeId: store.id,
        userId: owner.id,
        role: "owner",
        telegramChatId: 99001122,
        receiveOrderAlerts: true,
      },
      {
        storeId: store.id,
        userId: cashier.id,
        role: "cashier",
        receiveOrderAlerts: false,
      },
      {
        storeId: store.id,
        userId: catalogEditor.id,
        role: "catalog_editor",
      },
    ])
    const synced = await syncTelegramBotChannelConnection({
      storeId: store.id,
      botToken,
      botId: "123456",
      botUsername: `growth_${runId}_bot`,
      webhookSecretHash: `wh_${runId}`,
    })
    assert.ok(synced)

    const [customer] = await db
      .insert(customers)
      .values({
        storeId: store.id,
        firstName: "SecretBuyer",
        lastName: "PrivateLastName",
        phone: "099887766",
      })
      .returning()
    assert.ok(customer)

    const [product] = await db
      .insert(products)
      .values({
        storeId: store.id,
        name: "Live Dress",
        nameKm: "រ៉ូប",
        fulfillmentType: "physical",
        active: true,
      })
      .returning()
    assert.ok(product)
    await db.insert(productVariants).values({
      storeId: store.id,
      productId: product.id,
      title: "M",
      sku: `SKU-${runId}`,
      liveCode: "A01",
      barcode: "8850123456789",
      priceMinor: 1500,
      currency: "USD",
      stockQty: 2,
      lowStockThreshold: 5,
    })

    const trackingToken = `trk_${runId}_${randomUUID().replace(/-/g, "")}`
    const [order] = await db
      .insert(orders)
      .values({
        storeId: store.id,
        customerId: customer.id,
        orderNumber: `HB-${runId.toUpperCase()}`,
        paymentStatus: "paid",
        fulfillmentStatus: "pending",
        paymentMethod: "khqr_direct",
        currency: "USD",
        subtotalMinor: 1500,
        totalMinor: 1500,
        paidMinor: 1500,
        checkoutPhone: "099887766",
        checkoutAddress: "No 42 Secret St, Phnom Penh",
        trackingToken,
        expiresAt: new Date(Date.now() + 86_400_000),
        paidAt: new Date(),
      })
      .returning()
    assert.ok(order)

    const ownerToken = signMemberToken(owner)
    const cashierToken = signMemberToken(cashier)

    // 1. Apply starter template + patch growth settings
    const tplRes = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store.id}/growth-settings/apply-template`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: { templateId: "fashion_boutique", overwriteRules: true },
    })
    assert.equal(tplRes.statusCode, 200)
    assert.ok(tplRes.json().data.keywordRules.length >= 2)

    const patchGrowth = await app.inject({
      method: "PATCH",
      url: `/api/v1/stores/${store.id}/growth-settings`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        autoPrint80mmOnPaid: true,
        unpaidReminder: { enabled: true, delayMinutes: 20 },
      },
    })
    assert.equal(patchGrowth.statusCode, 200)
    assert.equal(patchGrowth.json().data.autoPrint80mmOnPaid, true)

    // Catalog editors can save these settings, so they can read them too.
    const editorRead = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}/growth-settings`,
      headers: { authorization: `Bearer ${signMemberToken(catalogEditor)}` },
    })
    assert.equal(editorRead.statusCode, 200)
    const editorOrders = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}/orders`,
      headers: { authorization: `Bearer ${signMemberToken(catalogEditor)}` },
    })
    assert.equal(editorOrders.statusCode, 403)

    // 2. Webhooks RBAC & secret masking
    const cashierHook = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store.id}/webhooks`,
      headers: { authorization: `Bearer ${cashierToken}` },
      payload: {
        name: "Denied",
        url: "https://example.com/hook",
        events: ["order.created"],
      },
    })
    assert.equal(cashierHook.statusCode, 403)

    const createHook = await app.inject({
      method: "POST",
      url: `/api/v1/stores/${store.id}/webhooks`,
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        name: "n8n Orders",
        url: "https://example.com/hook",
        events: ["order.created", "order.paid"],
      },
    })
    assert.equal(createHook.statusCode, 201)
    assert.match(createHook.json().data.signingSecret, /^whsec_/)
    const hookId = createHook.json().data.id as string

    const listHooks = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}/webhooks`,
      headers: { authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(listHooks.statusCode, 200)
    assert.equal(listHooks.json().data[0].signingSecret, undefined)

    await app.inject({
      method: "DELETE",
      url: `/api/v1/stores/${store.id}/webhooks/${hookId}`,
      headers: { authorization: `Bearer ${ownerToken}` },
    })

    // 3. Acquisition stats
    const acqRes = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${store.id}/customers/acquisition`,
      headers: { authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(acqRes.statusCode, 200)
    assert.equal(acqRes.json().data.totalCustomers, 1)

    // 4. Public /api/v1/public/track/:trackingToken exposes ZERO buyer PII
    const trackRes = await app.inject({
      method: "GET",
      url: `/api/v1/public/track/${trackingToken}`,
    })
    assert.equal(trackRes.statusCode, 200)
    const rawBody = trackRes.body
    assert.equal(rawBody.includes("099887766"), false)
    assert.equal(rawBody.includes("Secret St"), false)
    assert.equal(rawBody.includes("SecretBuyer"), false)
    assert.equal(trackRes.json().data.orderNumber, order.orderNumber)

    // 5. TMA Admin initData auth + overview + low stock + reject non-staff Telegram user
    const ownerInitData = buildTelegramInitData(botToken, {
      id: 99001122,
      first_name: "Owner",
    })
    const overviewRes = await app.inject({
      method: "GET",
      url: `/api/v1/tma-admin/${storeSlug}/overview`,
      headers: { authorization: `tma ${ownerInitData}` },
    })
    assert.equal(overviewRes.statusCode, 200)
    assert.equal(overviewRes.json().data.metrics.todayPaidOrders, 1)
    assert.equal(overviewRes.json().data.metrics.lowStockCount, 1)

    const lowStockRes = await app.inject({
      method: "GET",
      url: `/api/v1/tma-admin/${storeSlug}/low-stock`,
      headers: { authorization: `tma ${ownerInitData}` },
    })
    assert.equal(lowStockRes.statusCode, 200)
    assert.equal(lowStockRes.json().data[0].liveCode, "A01")

    const strangerInitData = buildTelegramInitData(botToken, {
      id: 11223344,
      first_name: "Stranger",
    })
    const strangerRes = await app.inject({
      method: "GET",
      url: `/api/v1/tma-admin/${storeSlug}/overview`,
      headers: { authorization: `tma ${strangerInitData}` },
    })
    assert.equal(strangerRes.statusCode, 403)

    // 6. Scheduled broadcast claim sanity (no past-due accidental leak)
    const claimedNone = await claimDueScheduledBroadcasts(5)
    assert.ok(Array.isArray(claimedNone))

    // 7. A due scheduled broadcast is claimed with each customer's first name
    const [dueBroadcast] = await db
      .insert(customerBroadcasts)
      .values({
        storeId: store.id,
        createdByUserId: owner.id,
        title: "Due restock",
        messageText: "Hi {{first_name}}",
        audienceMode: "all_telegram",
        includeLabelIds: [],
        excludeLabelIds: [],
        status: "scheduled",
        scheduledAt: new Date(Date.now() - 1_000),
        totalRecipients: 1,
      })
      .returning()
    assert.ok(dueBroadcast)
    await db.insert(customerBroadcastRecipients).values({
      storeId: store.id,
      broadcastId: dueBroadcast.id,
      customerId: customer.id,
      externalUserId: "55667788",
      status: "pending",
    })
    const claimedDue = (await claimDueScheduledBroadcasts(5)).find(
      (item) => item.broadcast.id === dueBroadcast.id
    )
    assert.deepEqual(
      claimedDue?.recipients.map((item) => [
        item.externalUserId,
        item.firstName,
      ]),
      [["55667788", customer.firstName]]
    )
    assert.ok(customer.firstName)
    void eq
  })
})
