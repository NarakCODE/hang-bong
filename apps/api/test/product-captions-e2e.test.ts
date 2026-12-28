import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, it, mock } from "node:test"
import { eq, inArray } from "drizzle-orm"
import { Api } from "grammy"

import {
  CAPTION_DAILY_LIMIT,
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
  type CaptionOptions,
} from "@hangbong/contracts"
import {
  channelPosts,
  closeDb,
  ensureDefaultOrganizationForStore,
  findChannelPost,
  getDb,
  productVariants,
  products,
  stores,
  syncTelegramBotChannelConnection,
  users,
} from "@hangbong/db"

import { postProductToChannel } from "../src/bot/channel.js"
import { getPhnomPenhClock } from "../src/lib/ai-reply-pure.js"
import type {
  AiGenAiClientLike,
  AiInteractionCreateParams,
} from "../src/lib/ai-reply.js"
import { redis } from "../src/lib/redis.js"
import { captionLimitRedisKey } from "../src/modules/captions/pure.js"
import {
  deleteCaptionDraft,
  generateCaptions,
  getCaptionEditor,
  listCaptionDrafts,
  saveCaptionDraft,
} from "../src/modules/captions/service.js"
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
const BOT_ID = 720_000_000 + Math.floor(Math.random() * 1_000_000)
const options: CaptionOptions = {
  goal: "restock",
  language: "km",
  tone: "friendly",
  note: "",
}

let userId = ""
let productId = ""
const storeIds: string[] = []
const limitKey = () =>
  captionLimitRedisKey(storeIds[0]!, getPhnomPenhClock().dateKey)

function aiAnswering(text: string) {
  const calls: AiInteractionCreateParams[] = []
  const aiClient: AiGenAiClientLike = {
    interactions: {
      create: async (params) => {
        calls.push(params)
        return { output_text: text }
      },
    },
  }
  return { aiClient, calls }
}

describe("product captions", () => {
  before(async () => {
    const [owner] = await db
      .insert(users)
      .values({
        email: `captions-${runId}@example.test`,
        passwordHash: "hash",
        displayName: "Captions Owner",
        approvalStatus: "approved",
      })
      .returning()
    userId = owner!.id
    for (const name of ["captions", "other"]) {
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
            telegramChannelId: `@${name}_${runId}`,
            botUiConfigJson: defaultBotUiConfig(name),
            uiConfigJson: defaultUiConfig(name),
            paymentConfigJson: defaultPaymentConfig({
              merchantName: name,
              currency: "USD",
            }),
          })
          .returning()
      })
      storeIds.push(store!.id)
    }
    await syncTelegramBotChannelConnection({
      storeId: storeIds[0]!,
      botId: String(BOT_ID),
      botUsername: `captions_${runId}_bot`,
      botToken: `${BOT_ID}:${runId}`,
    })
    const [product] = await db
      .insert(products)
      .values({
        storeId: storeIds[0]!,
        name: "Silk scarf",
        nameKm: "ក្រមាសូត្រ",
        fulfillmentType: "physical",
        active: true,
      })
      .returning()
    productId = product!.id
    await db.insert(productVariants).values({
      storeId: storeIds[0]!,
      productId,
      title: "Standard",
      sku: `CAP-${runId}`,
      priceMinor: 1200,
      currency: "USD",
      stockQty: 20,
    })
  })

  after(async () => {
    await redis.del(limitKey())
    await cleanupTestStores(db, storeIds)
    await db
      .delete(users)
      .where(inArray(users.id, [userId]))
      .catch(() => {})
    await Promise.all([
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
      orderReviewPromptQueue.close(),
      telegramOutboundQueue.close(),
      webhookDeliveryQueue.close(),
    ])
    await redis.quit()
    await closeDb()
  })

  it("returns checked captions and counts only requests that worked", async () => {
    const good = aiAnswering(
      JSON.stringify({ captions: ["ក្រមាសូត្រ មកវិញហើយ", "ក្រមា $5"] })
    )
    const result = await generateCaptions(
      storeIds[0]!,
      productId,
      options,
      good
    )
    assert.deepEqual(result, {
      captions: ["ក្រមាសូត្រ មកវិញហើយ"],
      remainingToday: CAPTION_DAILY_LIMIT - 1,
    })
    assert.match(String(good.calls[0]!.input), /Silk scarf/)
    assert.doesNotMatch(String(good.calls[0]!.input), /12\.00|1200/)

    await assert.rejects(
      generateCaptions(
        storeIds[0]!,
        productId,
        options,
        aiAnswering("not json")
      ),
      { statusCode: 502 }
    )
    const editor = await getCaptionEditor(storeIds[0]!, productId)
    assert.equal(editor.remainingToday, CAPTION_DAILY_LIMIT - 1)
  })

  it("tries once more when the checks refuse the caption", async () => {
    const before = await getCaptionEditor(storeIds[0]!, productId)
    const answers = ["ក្រមា $5", "ក្រមាសូត្រ ថ្មី"]
    let calls = 0
    const aiClient: AiGenAiClientLike = {
      interactions: {
        create: async () => ({
          output_text: JSON.stringify({ captions: [answers[calls++]] }),
        }),
      },
    }
    const result = await generateCaptions(storeIds[0]!, productId, options, {
      aiClient,
    })
    assert.equal(calls, 2)
    assert.deepEqual(result, {
      captions: ["ក្រមាសូត្រ ថ្មី"],
      remainingToday: before.remainingToday - 1,
    })
  })

  it("stops at the daily limit without calling the AI", async () => {
    await redis.set(limitKey(), CAPTION_DAILY_LIMIT)
    const ai = aiAnswering("{}")
    await assert.rejects(
      generateCaptions(storeIds[0]!, productId, options, ai),
      { statusCode: 429 }
    )
    assert.equal(ai.calls.length, 0)
    const editor = await getCaptionEditor(storeIds[0]!, productId)
    assert.equal(editor.remainingToday, 0)
  })

  it("keeps one draft for each product, out of other shops' reach", async () => {
    await saveCaptionDraft(storeIds[0]!, productId, {
      ...options,
      caption: "First",
    })
    await saveCaptionDraft(storeIds[0]!, productId, {
      ...options,
      goal: "promotion",
      caption: "Second",
    })
    const { draft } = await getCaptionEditor(storeIds[0]!, productId)
    assert.equal(draft?.caption, "Second")
    assert.equal(draft?.goal, "promotion")

    const { drafts } = await listCaptionDrafts(storeIds[0]!)
    assert.equal(drafts.length, 1)
    assert.equal(drafts[0]!.productId, productId)
    assert.equal(drafts[0]!.productName, "Silk scarf")
    assert.equal(drafts[0]!.caption, "Second")

    const other = storeIds[1]!
    assert.deepEqual((await listCaptionDrafts(other)).drafts, [])
    await deleteCaptionDraft(other, productId)
    assert.equal((await listCaptionDrafts(storeIds[0]!)).drafts.length, 1)
    assert.equal((await getCaptionEditor(other, productId)).draft, null)
    await assert.rejects(
      saveCaptionDraft(other, productId, { ...options, caption: "Taken" }),
      { statusCode: 404 }
    )
    await assert.rejects(
      generateCaptions(other, productId, options, aiAnswering("{}")),
      { statusCode: 404 }
    )

    await deleteCaptionDraft(storeIds[0]!, productId)
    await deleteCaptionDraft(storeIds[0]!, productId)
    assert.deepEqual((await listCaptionDrafts(storeIds[0]!)).drafts, [])
  })

  it("posts the caption and remembers it for later edits", async () => {
    let sent = ""
    let button = ""
    const sendMessage = mock.method(
      Api.prototype,
      "sendMessage",
      async (
        _chat: unknown,
        text: string,
        other: {
          reply_markup: { inline_keyboard: Array<Array<{ text: string }>> }
        }
      ) => {
        sent = text
        button = other.reply_markup.inline_keyboard[0]![0]!.text
        return { message_id: 41 }
      }
    )
    try {
      await postProductToChannel(storeIds[0]!, productId, {
        caption: "ក្រមាសូត្រ <ថ្មី>",
        goal: "restock",
      })
    } finally {
      sendMessage.mock.restore()
    }
    assert.equal(
      sent,
      "ក្រមាសូត្រ &lt;ថ្មី&gt;\n\n<b>$12.00</b> · ✅ មានស្តុក 20"
    )
    assert.match(button, /បញ្ជាទិញ/)
    const kept = await findChannelPost(storeIds[0]!, `@captions_${runId}`, 41)
    assert.equal(kept?.caption, "ក្រមាសូត្រ <ថ្មី>")
    const [row] = await db
      .select({ goal: channelPosts.captionGoal })
      .from(channelPosts)
      .where(eq(channelPosts.storeId, storeIds[0]!))
    assert.equal(row?.goal, "restock")
  })
})
