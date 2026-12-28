import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, it, mock } from "node:test"
import { eq, inArray } from "drizzle-orm"
import { Api, Bot } from "grammy"
import type { Update } from "grammy/types"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
} from "@hangbong/contracts"
import {
  channelContacts,
  channelPosts,
  channelPostVisits,
  closeDb,
  customers,
  ensureDefaultOrganizationForStore,
  getDb,
  listChannelPostStats,
  listPostedPosts,
  orders,
  productVariants,
  products,
  storeEntitlements,
  stores,
  syncTelegramBotChannelConnection,
  users,
  type Customer,
  type Store,
  type StoreEntitlement,
} from "@hangbong/db"

import { postProductToChannel } from "../src/bot/channel.js"
import { registerBotHandlers } from "../src/bot/handlers.js"
import { redis } from "../src/lib/redis.js"
import { deleteProduct } from "../src/modules/catalog/service.js"
import {
  createCheckout,
  decidePayment,
  getStoreAnalytics,
} from "../src/modules/orders/service.js"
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
const CHAT = 710_000_000 + Math.floor(Math.random() * 1_000_000)

let userId = ""
let store: Store
let entitlement: StoreEntitlement
let productId = ""
let variantId = ""
let updateId = 1
let channelMessageId = 500
let buttonUrls: string[] = []

async function start(chatId: number, payload: string) {
  const texts: string[] = []
  const bot = new Bot("1:test", {
    botInfo: {
      id: 1,
      is_bot: true,
      first_name: "Shop",
      username: "shop_bot",
    } as never,
  })
  bot.api.config.use(async (_prev, _method, body) => {
    texts.push(String((body as { text?: string }).text ?? ""))
    return {
      ok: true,
      result: {
        message_id: 99,
        date: 1,
        chat: { id: chatId, type: "private" },
      },
    } as never
  })
  registerBotHandlers(bot, store, entitlement)
  await bot.handleUpdate({
    update_id: updateId++,
    message: {
      message_id: updateId,
      date: 1,
      from: {
        id: chatId,
        is_bot: false,
        first_name: "Dara",
        language_code: "en",
      },
      chat: { id: chatId, type: "private", first_name: "Dara" },
      text: `/start ${payload}`,
      entities: [{ type: "bot_command", offset: 0, length: 6 }],
    },
  } as Update)
  const [row] = await db
    .select({ customer: customers })
    .from(customers)
    .innerJoin(channelContacts, eq(channelContacts.customerId, customers.id))
    .where(eq(channelContacts.externalUserId, String(chatId)))
  assert.ok(row)
  const { customer } = row
  return { customer, text: texts.join("\n") }
}

function order(customer: Customer) {
  return createCheckout({
    store,
    entitlement,
    customer,
    items: [{ variantId, qty: 1 }],
    paymentMethod: "cod",
    channel: "telegram_bot",
    phone: "012345678",
    address: "Street 271",
  })
}

async function postOf(orderId: string) {
  const [row] = await db
    .select({ postId: orders.channelPostId })
    .from(orders)
    .where(eq(orders.id, orderId))
  return row?.postId ?? null
}

/** Posts for real, with only Telegram's own answer faked. */
async function publish(id: string) {
  const sendMessage = mock.method(
    Api.prototype,
    "sendMessage",
    async (
      _chat: unknown,
      _text: unknown,
      other: {
        reply_markup: { inline_keyboard: Array<Array<{ url: string }>> }
      }
    ) => {
      buttonUrls.push(other.reply_markup.inline_keyboard[0]![0]!.url)
      channelMessageId += 1
      return { message_id: channelMessageId }
    }
  )
  try {
    await postProductToChannel(store.id, id)
  } finally {
    // The bot in these tests replies through the same method.
    sendMessage.mock.restore()
  }
}

async function post() {
  await publish(productId)
  const url = buttonUrls.at(-1)!
  const payload = new URL(url).searchParams.get("start")!
  const [row] = await db
    .select()
    .from(channelPosts)
    .where(eq(channelPosts.messageId, channelMessageId))
  return { payload, id: row!.id }
}

describe("orders from Telegram channel posts", () => {
  before(async () => {
    const [owner] = await db
      .insert(users)
      .values({
        email: `posts-${runId}@example.test`,
        passwordHash: "hash",
        displayName: "Posts Owner",
        approvalStatus: "approved",
      })
      .returning()
    userId = owner!.id
    const slug = `posts-${runId}`
    ;[store] = (await db.transaction(async (tx) => {
      const { organizationId } = await ensureDefaultOrganizationForStore(tx, {
        userId,
        storeName: "Posts",
        storeSlug: slug,
      })
      return tx
        .insert(stores)
        .values({
          organizationId,
          name: "Posts",
          slug,
          currency: "USD",
          status: "active",
          telegramChannelId: `@posts_${runId}`,
          botUiConfigJson: defaultBotUiConfig("Posts"),
          uiConfigJson: defaultUiConfig("Posts"),
          paymentConfigJson: defaultPaymentConfig({
            merchantName: "Posts",
            currency: "USD",
          }),
        })
        .returning()
    })) as [Store]
    await syncTelegramBotChannelConnection({
      storeId: store.id,
      botId: String(CHAT + 1),
      botUsername: `posts_${runId}_bot`,
      botToken: `${CHAT + 1}:${runId}`,
    })
    ;[entitlement] = (await db
      .insert(storeEntitlements)
      .values({
        storeId: store.id,
        plan: "pro",
        maxProducts: 100,
        khqrTier: "tier1",
        walletEnabled: true,
      })
      .returning()) as [StoreEntitlement]
    const [product] = await db
      .insert(products)
      .values({
        storeId: store.id,
        name: "Silk scarf",
        fulfillmentType: "physical",
        active: true,
      })
      .returning()
    productId = product!.id
    const [variant] = await db
      .insert(productVariants)
      .values({
        storeId: store.id,
        productId,
        title: "Red",
        sku: `SCARF-${runId}`,
        priceMinor: 1000,
        currency: "USD",
        stockQty: 50,
      })
      .returning()
    variantId = variant!.id
  })

  after(async () => {
    await cleanupTestStores(db, [store.id])
    await db
      .delete(users)
      .where(inArray(users.id, [userId]))
      .catch(() => {})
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

  it("credits the last post tapped, and leaves other orders without one", async () => {
    const first = await post()
    const second = await post()
    assert.notEqual(first.payload, second.payload)

    const { customer } = await start(CHAT, first.payload)
    await start(CHAT, first.payload)
    assert.equal(await postOf((await order(customer)).id), first.id)

    await start(CHAT, second.payload)
    const paid = await order(customer)
    assert.equal(await postOf(paid.id), second.id)

    const stranger = await start(CHAT + 2, "shop")
    assert.equal(await postOf((await order(stranger.customer)).id), null)

    await decidePayment(store.id, paid.id, "approve")
    await db
      .update(orders)
      .set({ paymentStatus: "partially_refunded", refundedMinor: 300 })
      .where(eq(orders.id, paid.id))

    const stats = await listChannelPostStats(store.id, { page: 1, limit: 10 })
    assert.equal(stats.total, 2)
    assert.deepEqual(stats.last30Days, { fromPosts: 1, other: 0 })
    const [newest, oldest] = stats.posts
    const net = paid.totalMinor - 300
    assert.equal(newest!.id, second.id)
    assert.equal(newest!.visitorCount, 1)
    assert.equal(newest!.paidOrderCount, 1)
    assert.deepEqual(newest!.paidRevenue, [
      { currency: "USD", amountMinor: net },
    ])
    assert.match(newest!.postUrl!, /^https:\/\/t\.me\/posts_/)
    assert.equal(oldest!.visitorCount, 1)
    assert.equal(oldest!.orderCount, 1)
    assert.deepEqual(oldest!.paidRevenue, [])

    const list = { page: 1, limit: 20, search: "", sort: "revenue" as const }
    const posted = await listPostedPosts(store.id, list, { withStats: true })
    assert.deepEqual(
      posted.posts.map((item) => item.id),
      [second.id, first.id]
    )
    assert.deepEqual(posted.posts[0]!.stats?.paidRevenue, [
      { currency: "USD", amountMinor: net },
    ])
    // One customer tapped both posts, and counts once.
    assert.deepEqual(posted.summary, {
      postCount: 2,
      visitorCount: 1,
      orderCount: 2,
      paidOrderCount: 1,
      paidRevenue: [{ currency: "USD", amountMinor: net }],
      best: {
        productName: "Silk scarf",
        productNameKm: "",
        paidRevenue: [{ currency: "USD", amountMinor: net }],
      },
    })
    const limited = await listPostedPosts(store.id, list, { withStats: false })
    assert.equal(limited.summary, null)
    assert.ok(limited.posts.every((item) => item.stats === null))

    const analytics = await getStoreAnalytics(store.id, "today")
    assert.equal(analytics.paidRevenueMinor, net)
  })

  it("stops counting a tap after seven days", async () => {
    const { payload } = await post()
    const { customer } = await start(CHAT + 3, payload)
    await db
      .update(channelPostVisits)
      .set({ lastVisitedAt: new Date(Date.now() - 8 * 86_400_000) })
      .where(eq(channelPostVisits.customerId, customer.id))
    assert.equal(await postOf((await order(customer)).id), null)
  })

  it("opens the shop for a post it does not know", async () => {
    const { customer } = await start(CHAT + 4, `p_${productId}_unknown12345`)
    assert.equal(await postOf((await order(customer)).id), null)
  })

  it("answers a link that carries items", async () => {
    const { text } = await start(CHAT + 5, "l_A01-2_B02-1")
    assert.match(text, /Your items are ready/)
  })

  it("keeps the post when its product is deleted", async () => {
    const [extra] = await db
      .insert(products)
      .values({
        storeId: store.id,
        name: "Short run",
        fulfillmentType: "physical",
        active: true,
      })
      .returning()
    await publish(extra!.id)
    assert.equal((await deleteProduct(store.id, extra!.id)).deleted, true)
    const [row] = await db
      .select()
      .from(channelPosts)
      .where(eq(channelPosts.messageId, channelMessageId))
    assert.equal(row!.productId, null)
    assert.equal(row!.productName, "Short run")
  })
})
