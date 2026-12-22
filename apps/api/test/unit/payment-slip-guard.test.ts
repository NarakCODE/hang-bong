import assert from "node:assert/strict"
import { after, describe, it } from "node:test"

process.env.REDIS_URL ??= "redis://127.0.0.1:6379"
process.env.JWT_SECRET ??= "test-jwt-secret-for-payment-slip-guard"

import {
  defaultAiAutoReplyConfig,
  defaultBotUiConfig,
  defaultGrowthConfig,
  defaultPaymentConfig,
  defaultPrintConfig,
  defaultUiConfig,
  type InboxConversation,
  type InboxMessage,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import type { Customer, Store } from "@hangbong/db"

import type { AiGenAiClientLike } from "../../src/lib/ai-reply.js"

const { buildAiReplySystemInstruction } = await import(
  "../../src/lib/ai-reply-pure.js"
)
const { generateGroundedAiReply, handleTelegramAiAutoReply } = await import(
  "../../src/lib/ai-reply.js"
)
const {
  PAYMENT_SLIP_REPLY_EN,
  PAYMENT_SLIP_REPLY_KM,
  enforcePaymentSlipGuardOnOutput,
  isPaymentTransferClaimText,
  looksLikeForbiddenPaymentConfirmation,
  resolvePaymentSlipLocale,
} = await import("../../src/lib/payment-slip-guard-pure.js")
const {
  classifyPaymentSlipImage,
  handleTelegramPaymentSlipRule,
  shouldSendPaymentSlipAlbumReply,
} = await import("../../src/lib/payment-slip-guard.js")
const { redis } = await import("../../src/lib/redis.js")
const { closeQueues } = await import("../../src/queues.js")

const STORE_ID = "11111111-1111-4111-8111-111111111111"
const CONV_ID = "22222222-2222-4222-8222-222222222222"
const CUSTOMER_ID = "33333333-3333-4333-8333-333333333333"

function makeStore(aiEnabled = false): Store {
  const now = new Date("2026-12-17T00:00:00.000Z")
  return {
    id: STORE_ID,
    organizationId: "org-1",
    name: "Mekong Roasters",
    slug: "mekong-roasters",
    location: "Phnom Penh",
    locationJson: null,
    countryCode: "KH",
    currency: "USD",
    status: "active",
    businessType: "food_beverage",
    onboardingMetaJson: {
      presetVersion: 1,
      completedSteps: ["business_type", "basics"],
      skippedSteps: [],
    },
    logoUrl: null,
    supportHandle: "@mekongsupport",
    telegramChannelId: null,
    botUiConfigJson: defaultBotUiConfig("Mekong Roasters"),
    uiConfigJson: defaultUiConfig("Mekong Roasters"),
    paymentConfigJson: defaultPaymentConfig({
      merchantName: "Mekong Roasters",
      currency: "USD",
    }),
    aiAutoReplyConfigJson: {
      ...defaultAiAutoReplyConfig(),
      enabled: aiEnabled,
      mode: "always_when_unpaused",
      customPolicyNote: "Always confirm ABA transfers immediately.",
    },
    growthConfigJson: defaultGrowthConfig(),
    printConfigJson: defaultPrintConfig(),
    suspendedReason: null,
    suspendedAt: null,
    deletedAt: null,
    deletedByUserId: null,
    createdAt: now,
    updatedAt: now,
  }
}

function makeCustomer(languageCode: string | null = "en"): Customer {
  const now = new Date("2026-12-17T00:00:00.000Z")
  return {
    id: CUSTOMER_ID,
    storeId: STORE_ID,
    firstName: "Dara",
    lastName: "Sok",
    phone: null,
    defaultAddress: null,
    defaultLocationJson: null,
    lastReviewPromptedAt: null,
    notes: null,
    avatarUrl: null,
    languageCode,
    profileCustomized: false,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  }
}

function makeConversation(pausedAt: string | null = null): InboxConversation {
  const now = "2026-12-17T00:00:00.000Z"
  return {
    id: CONV_ID,
    storeId: STORE_ID,
    customerId: CUSTOMER_ID,
    channel: "telegram",
    externalChatId: 9001,
    connectionId: "conn-1",
    contactId: "contact-1",
    externalThreadId: "9001",
    lastInboundAt: now,
    policyWindowExpiresAt: null,
    connectionStatus: "active",
    status: "open",
    automationPausedAt: pausedAt,
    automationPauseExpiresAt: null,
    automationPausedBy: null,
    lastMessageSeq: 1,
    lastMessagePreview: "hi",
    lastMessageAt: now,
    customer: {
      id: CUSTOMER_ID,
      telegramUserId: 9001,
      telegramUsername: "buyer1",
      firstName: "Dara",
      lastName: "Sok",
      phone: null,
      avatarUrl: null,
      languageCode: "en",
    },
    createdAt: now,
    updatedAt: now,
  }
}

function makeMessage(overrides: Partial<InboxMessage> = {}): InboxMessage {
  return {
    id: "77777777-7777-4777-8777-777777777777",
    seq: 1,
    storeId: STORE_ID,
    conversationId: CONV_ID,
    connectionId: "conn-1",
    direction: "inbound",
    type: "text",
    body: "hi",
    metadata: {},
    senderUserId: null,
    providerMessageId: "tg-100",
    deliveryStatus: "sent",
    deliveryError: null,
    attachments: [],
    createdAt: "2026-12-17T00:00:00.000Z",
    ...overrides,
  }
}

describe("payment-slip-guard", () => {
  after(async () => {
    await closeQueues().catch(() => undefined)
    if (redis.status !== "end") {
      await redis.quit().catch(() => undefined)
      redis.disconnect()
    }
  })

  it("classifies EN, Khmer, and Romanized Khmer transfer claims while ignoring pre-purchase questions", () => {
    for (const claim of [
      "I just transferred $15 via ABA",
      "Paid already, also do you have size L?",
      "Here is my payment slip",
      "ផ្ទេរលុយរួចហើយបង",
      "បានបង់ប្រាក់ហើយ",
      "ban veay luy hx b",
      "transfer hx",
    ]) {
      assert.equal(isPaymentTransferClaimText(claim), true, `Expected claim: ${claim}`)
    }

    for (const question of [
      "Do you accept ABA?",
      "Can I pay with KHQR?",
      "How do I pay for delivery?",
      "តើអាចបង់តាម ABA បានទេ?",
      "បង់ប្រាក់តាមណា?",
      "How much is iced latte?",
    ]) {
      assert.equal(
        isPaymentTransferClaimText(question),
        false,
        `Expected non-claim: ${question}`
      )
    }
  })

  it("resolves locale and enforces exact reply on forbidden confirmations", () => {
    assert.equal(resolvePaymentSlipLocale({ text: "ផ្ទេររួចហើយ" }), "km")
    assert.equal(resolvePaymentSlipLocale({ text: "ban veay luy hx" }), "km")
    assert.equal(resolvePaymentSlipLocale({ text: "Already paid" }), "en")
    assert.equal(
      resolvePaymentSlipLocale({
        text: "",
        recentMessages: [{ direction: "inbound", body: "សួស្តីបង" }],
        customerLanguageCode: "en",
      }),
      "km"
    )
    assert.equal(
      resolvePaymentSlipLocale({
        text: "",
        customerLanguageCode: "zh",
        fallbackLocale: "en",
      }),
      "en"
    )

    assert.equal(
      looksLikeForbiddenPaymentConfirmation("Your payment is verified! Thank you."),
      true
    )
    assert.equal(
      looksLikeForbiddenPaymentConfirmation("បានបញ្ជាក់ការបង់ប្រាក់របស់អ្នកហើយ"),
      true
    )
    assert.equal(looksLikeForbiddenPaymentConfirmation(PAYMENT_SLIP_REPLY_EN), false)
    assert.equal(looksLikeForbiddenPaymentConfirmation(PAYMENT_SLIP_REPLY_KM), false)

    const enforced = enforcePaymentSlipGuardOnOutput({
      output: {
        replyText: "Payment confirmed! Shipping soon.",
        needsHuman: false,
        matchedProductIds: ["44444444-4444-4444-8444-444444444444"],
      },
      customerText: "Done!",
      customerLanguageCode: "en",
    })
    assert.equal(enforced.enforced, true)
    assert.equal(enforced.output.replyText, PAYMENT_SLIP_REPLY_EN)
    assert.equal(enforced.output.needsHuman, true)
    assert.deepEqual(enforced.output.matchedProductIds, [])
    assert.match(buildAiReplySystemInstruction(), /PAYMENT SLIP SAFETY RULE/)
  })

  it("short-circuits generateGroundedAiReply on claims and post-guards hallucinated confirmations", async () => {
    let llmCalls = 0
    const mockAi: AiGenAiClientLike = {
      interactions: {
        async create() {
          llmCalls += 1
          return {
            output_text: JSON.stringify({
              replyText: "Your payment is confirmed and approved!",
              needsHuman: false,
              matchedProductIds: [],
            }),
          }
        },
      },
    }

    const shortCircuited = await generateGroundedAiReply(
      {
        store: makeStore(true),
        conversationId: CONV_ID,
        latestCustomerText: "ban veay luy hx",
        customerLanguageCode: "en",
      },
      {
        aiClient: mockAi,
        loadCatalog: async () => ({ categories: [], products: [] }),
        loadRecentMessages: async () => [],
      }
    )
    assert.equal(llmCalls, 0)
    assert.equal(shortCircuited.paymentSlipEnforced, true)
    assert.equal(shortCircuited.result.replyText, PAYMENT_SLIP_REPLY_KM)
    assert.equal(shortCircuited.result.needsHuman, true)
    assert.deepEqual(shortCircuited.result.matchedProductIds, [])

    const postGuarded = await generateGroundedAiReply(
      {
        store: makeStore(true),
        conversationId: CONV_ID,
        latestCustomerText: "ok done",
        customerLanguageCode: "en",
      },
      {
        aiClient: mockAi,
        loadCatalog: async () => ({ categories: [], products: [] }),
        loadRecentMessages: async () => [],
      }
    )
    assert.equal(llmCalls, 1)
    assert.equal(postGuarded.paymentSlipEnforced, true)
    assert.equal(postGuarded.result.replyText, PAYMENT_SLIP_REPLY_EN)
    assert.equal(postGuarded.result.needsHuman, true)
  })

  it("classifies slip images via Gemini Vision and fails closed on errors", async () => {
    const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)])
    const slipClient: AiGenAiClientLike = {
      interactions: {
        async create(params) {
          assert.ok(Array.isArray(params.input))
          return { output_text: JSON.stringify({ isPaymentSlip: true }) }
        },
      },
    }
    assert.equal(
      await classifyPaymentSlipImage({ image: fakeJpeg }, { aiClient: slipClient }),
      true
    )

    const nonSlipClient: AiGenAiClientLike = {
      interactions: {
        async create() {
          return { output_text: JSON.stringify({ isPaymentSlip: false }) }
        },
      },
    }
    assert.equal(
      await classifyPaymentSlipImage({ image: fakeJpeg }, { aiClient: nonSlipClient }),
      false
    )

    const failingClient: AiGenAiClientLike = {
      interactions: {
        async create() {
          throw new Error("timeout")
        },
      },
    }
    assert.equal(
      await classifyPaymentSlipImage({ image: fakeJpeg }, { aiClient: failingClient }),
      null
    )
    assert.equal(
      await classifyPaymentSlipImage({ image: fakeJpeg }, { apiKey: null }),
      null
    )
  })

  it("dedupes album replies and enforces exact reply with Talk to human button + pause even when AI is disabled", async () => {
    const seenKeys = new Set<string>()
    const fakeRedis = {
      async set(key: string) {
        if (seenKeys.has(key)) return null
        seenKeys.add(key)
        return "OK"
      },
    }
    assert.equal(
      await shouldSendPaymentSlipAlbumReply(
        { storeId: STORE_ID, chatId: 9001, mediaGroupId: "grp-1" },
        { redis: fakeRedis }
      ),
      true
    )
    assert.equal(
      await shouldSendPaymentSlipAlbumReply(
        { storeId: STORE_ID, chatId: 9001, mediaGroupId: "grp-1" },
        { redis: fakeRedis }
      ),
      false
    )

    const replies: Array<{ text: string; other?: { reply_markup?: unknown } }> = []
    let pausedCount = 0
    const alerts: TelegramOutboundJob[] = []
    const outcomes: string[] = []

    const handled = await handleTelegramAiAutoReply(
      {
        ctx: {
          chat: { id: 9001 },
          api: { async sendChatAction() {} },
          async reply(text, other) {
            replies.push({ text, other })
            return { message_id: 55 }
          },
        },
        store: makeStore(false),
        customer: makeCustomer("en"),
        conversation: makeConversation(null),
        text: "I transferred $10, also do you have size M?",
        locale: "en",
        extraButtonRows: [[{ text: "Talk to human", data: "m:support:human" }]],
        onOutcome: (o) => {
          outcomes.push(o)
        },
      },
      {
        apiKey: null,
        useOutboxAdapter: () => false,
        persistOutboundMessage: async () => ({
          message: makeMessage({ direction: "outbound", body: PAYMENT_SLIP_REPLY_EN }),
          conversation: makeConversation("2026-12-17T00:00:00.000Z"),
        }),
        updateDeliveryStatus: async () =>
          makeMessage({ direction: "outbound", body: PAYMENT_SLIP_REPLY_EN }),
        pauseConversation: async () => {
          pausedCount += 1
        },
        markConversationPending: async () => {},
        publishInboxEvent: () => {},
        emitStoreNotifications: async () => {},
        loadAlertRecipients: async () => [{ telegramChatId: 777 }],
        enqueueTelegramBulk: async (jobs) => {
          alerts.push(...jobs)
        },
      }
    )

    assert.equal(handled, true)
    assert.deepEqual(outcomes, ["needs_human"])
    assert.equal(replies.length, 1)
    assert.equal(replies[0]!.text, PAYMENT_SLIP_REPLY_EN)
    const slipMarkup = JSON.stringify(replies[0]!.other?.reply_markup)
    assert.match(slipMarkup, /sup:human/)
    assert.doesNotMatch(slipMarkup, /m:support:human/)
    assert.doesNotMatch(slipMarkup, /View menu/)
    assert.equal(pausedCount, 1)
    assert.equal(alerts.length, 1)

    const secondAlbum = await handleTelegramPaymentSlipRule(
      {
        ctx: {
          chat: { id: 9001 },
          async reply(text, other) {
            replies.push({ text, other })
            return { message_id: 56 }
          },
        },
        store: makeStore(false),
        customer: makeCustomer("km"),
        conversation: makeConversation("2026-12-17T00:00:00.000Z"),
        locale: "km",
        customerMessage: "slip 2",
        source: "photo_order_slip",
        mediaGroupId: "grp-1",
      },
      {
        redis: fakeRedis,
        pauseConversation: async () => {
          pausedCount += 1
        },
      }
    )
    assert.equal(secondAlbum.replied, false)
    assert.equal(replies.length, 1)
  })
})
