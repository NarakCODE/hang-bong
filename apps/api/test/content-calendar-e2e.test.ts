import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { after, before, beforeEach, describe, it } from "node:test"
import { and, eq, inArray } from "drizzle-orm"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
  type PlannedPostNetwork,
} from "@hangbong/contracts"
import {
  closeDb,
  ensureDefaultOrganizationForStore,
  getDb,
  notifications,
  plannedPosts,
  productVariants,
  products,
  storeMembers,
  stores,
  syncTelegramBotChannelConnection,
  users,
} from "@hangbong/db"

import { runPlannedPostsTick } from "../../worker/src/planned-posts.js"
import { telegramOutboundQueue as workerOutboundQueue } from "../../worker/src/queues.js"
import { redis as workerRedis } from "../../worker/src/redis.js"
import { startTelegramOutboundWorker } from "../../worker/src/telegram-outbound.js"
import { enqueueChannelProductSync } from "../src/bot/channel.js"
import { redis } from "../src/lib/redis.js"
import {
  createPlannedPost,
  deletePlannedPost,
  getContentCalendar,
  getPlannedPost,
  getPostedPosts,
  markPosted,
  recordPosted,
  updatePlannedPost,
} from "../src/modules/content-calendar/service.js"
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
const BOT_ID = 730_000_000 + Math.floor(Math.random() * 1_000_000)
const STAFF_CHAT = 880_000_000 + Math.floor(Math.random() * 1_000_000)
const HOUR = 3_600_000

type Call = { method: string; body: Record<string, unknown> }
type Mode = "ok" | "busy" | "refused" | "drop"
let calls: Call[] = []
let mode: Mode = "ok"
let messageId = 100

/** Stands in for Telegram. */
const telegram = createServer((request, response) => {
  let raw = ""
  request.on("data", (chunk) => (raw += chunk))
  request.on("end", () => {
    calls.push({
      method: request.url!.split("/").pop()!,
      body: JSON.parse(raw || "{}") as Record<string, unknown>,
    })
    if (mode === "drop") {
      request.socket.destroy()
      return
    }
    response.setHeader("content-type", "application/json")
    if (mode !== "ok") {
      const code = mode === "busy" ? 429 : 400
      response.statusCode = code
      response.end(
        JSON.stringify({ ok: false, error_code: code, description: mode })
      )
      return
    }
    messageId += 1
    response.end(
      JSON.stringify({ ok: true, result: { message_id: messageId } })
    )
  })
})
let apiRoot = ""

let userId = ""
let storeId = ""
let otherStoreId = ""
let productId = ""

/** Plans a post and moves its time to `ago` before now. */
async function due(
  network: PlannedPostNetwork = "telegram",
  options: { caption?: string; ago?: number } = {}
): Promise<string> {
  const post = await createPlannedPost(storeId, userId, {
    productId,
    network,
    caption: options.caption ?? "Back in stock!",
    goal: "restock",
    scheduledAt: new Date(Date.now() + HOUR).toISOString(),
  })
  await db
    .update(plannedPosts)
    .set({ scheduledAt: new Date(Date.now() - (options.ago ?? 1_000)) })
    .where(eq(plannedPosts.id, post.id))
  return post.id
}

const tick = () => runPlannedPostsTick({ apiRoot })
const setStock = (stockQty: number) =>
  db
    .update(productVariants)
    .set({ stockQty })
    .where(eq(productVariants.productId, productId))

async function alertsFor(postId: string) {
  return db
    .select({ type: notifications.type, body: notifications.body })
    .from(notifications)
    .where(
      and(eq(notifications.userId, userId), eq(notifications.entityId, postId))
    )
}

describe("content calendar", () => {
  before(async () => {
    await new Promise<void>((resolve) =>
      telegram.listen(0, "127.0.0.1", resolve)
    )
    apiRoot = `http://127.0.0.1:${(telegram.address() as AddressInfo).port}`
    const [owner] = await db
      .insert(users)
      .values({
        email: `calendar-${runId}@example.test`,
        passwordHash: "hash",
        displayName: "Calendar Owner",
        approvalStatus: "approved",
      })
      .returning()
    userId = owner!.id
    const ids: string[] = []
    for (const name of ["calendar", "elsewhere"]) {
      const slug = `${name}-${runId}`
      const [store] = await db.transaction(async (tx) => {
        const { organizationId } = await ensureDefaultOrganizationForStore(tx, {
          userId,
          storeName: name,
          storeSlug: slug,
        })
        return tx
          .insert(stores)
          .values({
            organizationId,
            name,
            slug,
            currency: "USD",
            status: "active",
            telegramChannelId: name === "calendar" ? `@cal_${runId}` : null,
            botUiConfigJson: defaultBotUiConfig(name),
            uiConfigJson: defaultUiConfig(name),
            paymentConfigJson: defaultPaymentConfig({
              merchantName: name,
              currency: "USD",
            }),
          })
          .returning()
      })
      ids.push(store!.id)
    }
    ;[storeId, otherStoreId] = ids as [string, string]
    await db.insert(storeMembers).values({
      storeId,
      userId,
      role: "owner",
      telegramChatId: STAFF_CHAT,
    })
    await syncTelegramBotChannelConnection({
      storeId,
      botId: String(BOT_ID),
      botUsername: `cal_${runId}_bot`,
      botToken: `${BOT_ID}:${runId}`,
    })
    const [product] = await db
      .insert(products)
      .values({
        storeId,
        name: "Silk scarf",
        fulfillmentType: "physical",
        active: true,
      })
      .returning()
    productId = product!.id
    await db.insert(productVariants).values({
      storeId,
      productId,
      title: "Standard",
      sku: `CAL-${runId}`,
      priceMinor: 1200,
      currency: "USD",
      stockQty: 20,
    })
  })

  beforeEach(async () => {
    calls = []
    mode = "ok"
    await setStock(20)
  })

  after(async () => {
    await db
      .delete(plannedPosts)
      .where(inArray(plannedPosts.storeId, [storeId, otherStoreId]))
    await cleanupTestStores(db, [storeId, otherStoreId])
    await db
      .delete(users)
      .where(eq(users.id, userId))
      .catch(() => {})
    await Promise.all([
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
      orderReviewPromptQueue.close(),
      telegramOutboundQueue.close(),
      webhookDeliveryQueue.close(),
      workerOutboundQueue.close(),
    ])
    telegram.close()
    await redis.quit()
    await workerRedis.quit()
    await closeDb()
  })

  it("posts once, with the price of that moment, and links the result", async () => {
    const id = await due()
    await db
      .update(productVariants)
      .set({ priceMinor: 900 })
      .where(eq(productVariants.productId, productId))
    await Promise.all([tick(), tick(), tick()])

    assert.equal(calls.length, 1)
    assert.equal(calls[0]!.method, "sendMessage")
    assert.equal(
      calls[0]!.body.text,
      "Back in stock!\n\n<b>$9.00</b> · ✅ 20 in stock"
    )
    const post = await getPlannedPost(storeId, id)
    assert.equal(post.status, "published")
    assert.ok(post.channelPostId)

    const range = {
      from: new Date(Date.now() - HOUR).toISOString(),
      to: new Date(Date.now() + HOUR).toISOString(),
    }
    const calendar = await getContentCalendar(storeId, range, {
      withStats: true,
    })
    const channelPost = calendar.channelPosts.find(
      (item) => item.id === post.channelPostId
    )
    assert.equal(channelPost?.caption, "Back in stock!")
    assert.deepEqual(channelPost?.stats, {
      visitorCount: 0,
      orderCount: 0,
      paidOrderCount: 0,
      paidRevenue: [],
    })
    const hidden = await getContentCalendar(storeId, range, {
      withStats: false,
    })
    assert.equal(hidden.channelPosts[0]?.stats, null)
    const other = await getContentCalendar(otherStoreId, range, {
      withStats: true,
    })
    assert.deepEqual(other, { planned: [], channelPosts: [], needsYou: [] })
  })

  it("holds a sold-out post, tells the seller, and can plan it again", async () => {
    const id = await due()
    await setStock(0)
    await tick()
    assert.equal(calls.length, 0)
    const held = await getPlannedPost(storeId, id)
    assert.deepEqual([held.status, held.problem], ["stopped", "sold_out"])
    assert.deepEqual(await alertsFor(id), [
      { type: "planned_post.stopped", body: "The product is sold out." },
    ])

    const again = await updatePlannedPost(storeId, id, {
      network: "telegram",
      caption: "Fresh batch",
      scheduledAt: new Date(Date.now() + HOUR).toISOString(),
    })
    assert.deepEqual(
      [again.status, again.problem, again.caption],
      ["scheduled", null, "Fresh batch"]
    )
    await deletePlannedPost(storeId, id)
    await assert.rejects(getPlannedPost(storeId, id), { statusCode: 404 })
  })

  it("retries when Telegram is busy, then gives up", async () => {
    const id = await due()
    mode = "busy"
    await tick()
    assert.equal((await getPlannedPost(storeId, id)).status, "scheduled")
    mode = "ok"
    await tick()
    assert.equal((await getPlannedPost(storeId, id)).status, "published")

    const never = await due()
    mode = "busy"
    for (let run = 0; run < 6; run += 1) await tick()
    const post = await getPlannedPost(storeId, never)
    assert.deepEqual([post.status, post.problem], ["stopped", "unavailable"])
  })

  it("never sends twice when the first answer is not known", async () => {
    const id = await due()
    mode = "drop"
    await tick()
    mode = "ok"
    await tick()
    assert.equal(calls.length, 1)
    const dropped = await getPlannedPost(storeId, id)
    assert.deepEqual(
      [dropped.status, dropped.problem],
      ["stopped", "unconfirmed"]
    )

    // A worker that died while posting leaves the post claimed.
    const lost = await due()
    await db
      .update(plannedPosts)
      .set({
        status: "publishing",
        claimedAt: new Date(Date.now() - 11 * 60_000),
      })
      .where(eq(plannedPosts.id, lost))
    await assert.rejects(deletePlannedPost(storeId, lost), { statusCode: 409 })
    await tick()
    assert.equal(calls.length, 1)
    assert.equal((await getPlannedPost(storeId, lost)).problem, "unconfirmed")
    assert.equal((await alertsFor(lost)).length, 1)
  })

  it("stops a refused post and one that is hours late", async () => {
    const refused = await due()
    mode = "refused"
    await tick()
    assert.equal((await getPlannedPost(storeId, refused)).problem, "refused")

    mode = "ok"
    calls = []
    const late = await due("telegram", { ago: 4 * HOUR })
    await tick()
    assert.equal(calls.length, 0)
    assert.equal((await getPlannedPost(storeId, late)).problem, "missed")
  })

  it("reminds staff in Telegram about other networks, and keeps captions on edits", async () => {
    const reminder = await due("facebook", { caption: "New colours" })
    const channel = await due("telegram", { caption: "Keep these words" })
    await tick()
    assert.equal((await getPlannedPost(storeId, reminder)).status, "reminded")
    assert.equal((await alertsFor(reminder))[0]?.type, "planned_post.reminder")
    assert.equal((await getPlannedPost(storeId, channel)).status, "published")

    await setStock(3)
    await enqueueChannelProductSync(storeId, productId)
    const worker = startTelegramOutboundWorker({ apiRoot })
    try {
      const deadline = Date.now() + 8_000
      while (
        Date.now() < deadline &&
        !(
          calls.some((call) => call.method === "editMessageText") &&
          calls.some((call) => String(call.body.text).includes("New colours"))
        )
      ) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
    } finally {
      await worker.close()
    }
    const toStaff = calls.find((call) =>
      String(call.body.text).includes("New colours")
    )
    assert.equal(toStaff?.body.chat_id, STAFF_CHAT)
    assert.match(String(toStaff?.body.text), /Time to post on Facebook/)
    const edit = calls.find((call) => call.method === "editMessageText")
    assert.equal(
      edit?.body.text,
      "Keep these words\n\n<b>$9.00</b> · 🔥 Only 3 left"
    )

    const done = await markPosted(storeId, reminder)
    assert.equal(done.status, "published")
    await assert.rejects(markPosted(storeId, reminder), { statusCode: 409 })
  })

  it("lists what waits for the seller, whatever the day", async () => {
    const reminder = await due("facebook", { caption: "Waiting" })
    await tick()
    await db
      .update(plannedPosts)
      .set({ scheduledAt: new Date(Date.now() - 60 * 24 * HOUR) })
      .where(eq(plannedPosts.id, reminder))
    const today = {
      from: new Date(Date.now() - HOUR).toISOString(),
      to: new Date(Date.now() + HOUR).toISOString(),
    }
    const waiting = async () =>
      (
        await getContentCalendar(storeId, today, { withStats: false })
      ).needsYou.map((post) => post.id)
    assert.ok((await waiting()).includes(reminder))
    await markPosted(storeId, reminder)
    assert.ok(!(await waiting()).includes(reminder))
  })

  it("lists posts of every network, and finds them by words", async () => {
    const list = { page: 1, limit: 50, search: "", sort: "newest" as const }
    const body = {
      productId,
      network: "tiktok" as const,
      caption: "100% cotton",
    }
    const recorded = await recordPosted(storeId, userId, body)
    assert.equal(recorded.status, "published")
    await assert.rejects(recordPosted(otherStoreId, userId, body), {
      statusCode: 404,
    })

    const all = await getPostedPosts(storeId, list, { withStats: true })
    assert.equal(all.total, all.posts.length)
    assert.equal(all.posts[0]?.id, recorded.id)
    assert.deepEqual(all.posts[0]?.stats, {
      visitorCount: 0,
      clickCount: 0,
      draftCount: 0,
      orderCount: 0,
      paidOrderCount: 0,
      conversionRatePct: 0,
      paidRevenue: [],
    })
    assert.ok(all.posts[0]?.trackingToken)
    const noStats = await getPostedPosts(storeId, list, { withStats: false })
    assert.equal(noStats.posts[0]?.stats, null)
    const planned = all.posts.filter((post) => post.network === "telegram")
    assert.ok(planned.length > 0)
    assert.ok(planned.every((post) => post.plannedPostId && post.stats))

    const search = (query: object) =>
      getPostedPosts(storeId, { ...list, ...query }, { withStats: true })
    assert.deepEqual(
      (await search({ search: "100%" })).posts.map((post) => post.id),
      [recorded.id]
    )
    assert.equal((await search({ search: "%%" })).total, 0)
    assert.equal((await search({ network: "tiktok" })).total, 1)
    assert.equal((await search({ network: "instagram" })).total, 0)
    const page = await search({ page: 2, limit: 1 })
    assert.equal(page.total, all.total)
    assert.equal(page.posts[0]?.id, all.posts[1]?.id)
    const other = await getPostedPosts(otherStoreId, list, { withStats: true })
    assert.equal(other.total, 0)
    assert.equal(other.summary?.best, null)
  })

  it("refuses past times, other shops' posts, and Telegram without a channel", async () => {
    const body = {
      productId,
      network: "telegram" as const,
      caption: "Hello",
      scheduledAt: new Date(Date.now() + HOUR).toISOString(),
    }
    await assert.rejects(
      createPlannedPost(storeId, userId, {
        ...body,
        scheduledAt: new Date(Date.now() - 1_000).toISOString(),
      }),
      { statusCode: 400 }
    )
    await assert.rejects(
      createPlannedPost(storeId, userId, {
        ...body,
        scheduledAt: new Date(Date.now() + 91 * 24 * HOUR).toISOString(),
      }),
      { statusCode: 400 }
    )
    await assert.rejects(createPlannedPost(otherStoreId, userId, body), {
      statusCode: 409,
    })
    await assert.rejects(
      createPlannedPost(otherStoreId, userId, { ...body, network: "facebook" }),
      { statusCode: 404 }
    )
    const mine = await createPlannedPost(storeId, userId, body)
    await assert.rejects(getPlannedPost(otherStoreId, mine.id), {
      statusCode: 404,
    })
    await assert.rejects(deletePlannedPost(otherStoreId, mine.id), {
      statusCode: 404,
    })
    await assert.rejects(
      updatePlannedPost(otherStoreId, mine.id, {
        ...body,
        network: "facebook",
      }),
      { statusCode: 404 }
    )
  })
})
