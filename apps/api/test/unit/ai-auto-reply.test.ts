import assert from "node:assert/strict"
import { after, describe, it } from "node:test"

process.env.REDIS_URL ??= "redis://127.0.0.1:6379"
process.env.JWT_SECRET ??= "test-jwt-secret-for-ai-auto-reply"

import {
  STORE_ROLES,
  defaultAiAutoReplyConfig,
  defaultBotUiConfig,
  defaultGrowthConfig,
  defaultPaymentConfig,
  defaultPrintConfig,
  defaultUiConfig,
  hasStorePermission,
  type AiAutoReplyConfig,
  type InboxConversation,
  type InboxMessage,
  type TelegramOutboundJob,
  type WsServerFrame,
} from "@hangbong/contracts"
import type { Customer, Store, StoreEntitlement } from "@hangbong/db"

import type {
  AiCapRedisLike,
  AiGenAiClientLike,
  AiInteractionCreateParams,
} from "../../src/lib/ai-reply.js"
import type { WsSocketLike } from "../../src/lib/ws-hub-pure.js"

const {
  AI_PER_CHAT_DAILY_CAP,
  AI_REPLY_MAX_OUTPUT_TOKENS,
  AI_REPLY_MODEL,
  aiChatCapRedisKey,
  aiStoreCapRedisKey,
  buildAiReplyPromptInput,
  buildViewMenuButtonSpecs,
  formatCatalogForPrompt,
  getPhnomPenhClock,
  isAiAutoReplyEligible,
  isWithinActiveHours,
  parseAndFilterAiOutput,
  selectAiReplyButtonRows,
} = await import("../../src/lib/ai-reply-pure.js")
const {
  AiReplyGenerationError,
  AiReplyNotConfiguredError,
  generateAiAutoReply,
  generateGroundedAiReply,
  handleTelegramAiAutoReply,
  reserveAiReplyQuota,
} = await import("../../src/lib/ai-reply.js")
const { AppError } = await import("../../src/lib/errors.js")
const { redis } = await import("../../src/lib/redis.js")
const {
  WS_READY_STATE_OPEN,
  WsHub,
  pureStoreInboxChannel,
} = await import("../../src/lib/ws-hub-pure.js")
const { draftInboxAiReply } = await import("../../src/modules/inbox/service.js")
const { toStoreDto } = await import("../../src/modules/stores/service.js")
const { closeQueues } = await import("../../src/queues.js")

async function closeRedisSafely(): Promise<void> {
  if (redis.status === "end") return
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      redis.quit().catch(() => undefined),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 1000)
        timer.unref?.()
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    redis.disconnect()
  }
}

const STORE_ID = "11111111-1111-4111-8111-111111111111"
const CONV_ID = "22222222-2222-4222-8222-222222222222"
const CUSTOMER_ID = "33333333-3333-4333-8333-333333333333"
const PROD_LATTE_ID = "44444444-4444-4444-8444-444444444444"
const PROD_TEA_ID = "55555555-5555-4555-8555-555555555555"
const HALLUCINATED_PROD_ID = "99999999-9999-4999-8999-999999999999"

function makeStore(aiOverrides: Partial<AiAutoReplyConfig> = {}): Store {
  const now = new Date("2026-12-06T00:00:00.000Z")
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
      enabled: true,
      mode: "after_hours_only",
      activeStartTime: "18:00",
      activeEndTime: "08:00",
      customPolicyNote: "Same-day Phnom Penh delivery before 8pm is $1.50.",
      dailyReplyCap: 50,
      ...aiOverrides,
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

function makeCustomer(): Customer {
  const now = new Date("2026-12-06T00:00:00.000Z")
  return {
    id: CUSTOMER_ID,
    storeId: STORE_ID,
    firstName: "Sokha",
    lastName: "Chan",
    phone: null,
    defaultAddress: null,
    defaultLocationJson: null,
    lastReviewPromptedAt: null,
    notes: null,
    avatarUrl: null,
    languageCode: "en",
    profileCustomized: false,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  }
}

function makeEntitlement(): StoreEntitlement {
  const now = new Date("2026-12-06T00:00:00.000Z")
  return {
    id: "ent-1",
    storeId: STORE_ID,
    plan: "free",
    maxProducts: 20,
    khqrTier: "tier1",
    walletEnabled: true,
    overridesJson: {},
    updatedByUserId: null,
    createdAt: now,
    updatedAt: now,
  }
}

function makeConversation(
  overrides: Partial<InboxConversation> = {}
): InboxConversation {
  const nowIso = "2026-12-06T12:00:00.000Z"
  return {
    id: CONV_ID,
    storeId: STORE_ID,
    customerId: CUSTOMER_ID,
    channel: "telegram",
    externalChatId: 777001,
    connectionId: "conn-1",
    contactId: "contact-1",
    externalThreadId: "777001",
    lastInboundAt: nowIso,
    policyWindowExpiresAt: null,
    connectionStatus: "active",
    status: "open",
    automationPausedAt: null,
    automationPauseExpiresAt: null,
    automationPausedBy: null,
    lastMessageSeq: 1,
    lastMessagePreview: "How much is Iced Latte?",
    lastMessageAt: nowIso,
    customer: {
      id: CUSTOMER_ID,
      telegramUserId: 777001,
      telegramUsername: "sokha_c",
      firstName: "Sokha",
      lastName: "Chan",
      phone: null,
      avatarUrl: null,
      languageCode: "en",
    },
    createdAt: nowIso,
    updatedAt: nowIso,
    ...overrides,
  }
}

function makeFakeRedis(): AiCapRedisLike & { counts: Map<string, number> } {
  const counts = new Map<string, number>()
  return {
    counts,
    async incr(key: string) {
      const next = (counts.get(key) ?? 0) + 1
      counts.set(key, next)
      return next
    },
    async decr(key: string) {
      const next = (counts.get(key) ?? 0) - 1
      counts.set(key, next)
      return next
    },
    async expire() {
      return 1
    },
  }
}

function makeSampleCatalog() {
  return {
    categories: [{ id: "cat-coffee", name: "Coffee", nameKm: "កាហ្វេ" }],
    products: [
      {
        id: PROD_LATTE_ID,
        categoryId: "cat-coffee",
        name: "Iced Khmer Latte",
        nameKm: "ឡាតេទឹកកក",
        description: "Fresh espresso with condensed milk",
        fulfillmentType: "physical" as const,
        variants: [
          {
            id: "var-latte-m",
            title: "Regular",
            sku: "LAT-REG",
            priceMinor: 250,
            currency: "USD" as const,
            availableQty: 12,
          },
        ],
      },
      {
        id: PROD_TEA_ID,
        categoryId: "cat-coffee",
        name: "Jasmine Green Tea",
        nameKm: "តែបៃតង",
        description: "Brewed jasmine tea",
        fulfillmentType: "physical" as const,
        variants: [
          {
            id: "var-tea-m",
            title: "Cup",
            sku: "TEA-CUP",
            priceMinor: 175,
            currency: "USD" as const,
            availableQty: 0,
          },
        ],
      },
    ],
  }
}

function makeFakeMessage(
  overrides: Partial<InboxMessage> = {}
): InboxMessage {
  return {
    id: "77777777-7777-4777-8777-777777777777",
    seq: 1,
    storeId: STORE_ID,
    conversationId: CONV_ID,
    connectionId: "conn-1",
    direction: "inbound",
    type: "text",
    body: "How much is Iced Khmer Latte?",
    metadata: {},
    senderUserId: null,
    providerMessageId: "tg-100",
    deliveryStatus: "sent",
    deliveryError: null,
    attachments: [],
    createdAt: "2026-12-06T12:00:00.000Z",
    ...overrides,
  }
}

function makeFakeSocket(): WsSocketLike & { sent: string[] } {
  return {
    readyState: WS_READY_STATE_OPEN,
    sent: [],
    send(data: string) {
      this.sent.push(data)
    },
    close() {},
    terminate() {},
    ping() {},
    on() {},
  }
}

describe("AI Auto-Reply backend", () => {
  it("skips AI auto-reply during handover pause and resumes after pause expiry", async () => {
    const store = makeStore({ mode: "always_when_unpaused" })
    const now = new Date("2026-12-06T12:00:00.000Z")
    const pausedConv = makeConversation({
      automationPausedAt: "2026-12-06T11:50:00.000Z",
      automationPauseExpiresAt: "2026-12-06T12:35:00.000Z",
    })
    assert.equal(
      isAiAutoReplyEligible(store.aiAutoReplyConfigJson, pausedConv, now),
      false
    )

    let geminiCalls = 0
    const mockAi: AiGenAiClientLike = {
      interactions: {
        async create() {
          geminiCalls += 1
          return {
            output_text: JSON.stringify({
              replyText: "Iced Khmer Latte is $2.50.",
              needsHuman: false,
              matchedProductIds: [PROD_LATTE_ID],
            }),
          }
        },
      },
    }
    const fakeRedis = makeFakeRedis()

    const pausedResult = await generateAiAutoReply(
      {
        store,
        conversation: pausedConv,
        chatId: 777001,
        customerText: "How much is Iced Khmer Latte?",
        now,
      },
      {
        aiClient: mockAi,
        redis: fakeRedis,
        loadCatalog: async () => makeSampleCatalog(),
        loadRecentMessages: async () => [],
      }
    )
    assert.equal(pausedResult, null)
    assert.equal(geminiCalls, 0)
    assert.equal(fakeRedis.counts.size, 0)

    const expiredConv = makeConversation({
      automationPausedAt: "2026-12-06T10:00:00.000Z",
      automationPauseExpiresAt: "2026-12-06T11:59:59.000Z",
    })
    assert.equal(
      isAiAutoReplyEligible(store.aiAutoReplyConfigJson, expiredConv, now),
      true
    )

    const resumedResult = await generateAiAutoReply(
      {
        store,
        conversation: expiredConv,
        chatId: 777001,
        customerText: "How much is Iced Khmer Latte?",
        now,
      },
      {
        aiClient: mockAi,
        redis: fakeRedis,
        loadCatalog: async () => makeSampleCatalog(),
        loadRecentMessages: async () => [],
      }
    )
    assert.ok(resumedResult)
    assert.equal(geminiCalls, 1)
  })

  it("evaluates Asia/Phnom_Penh overnight and same-day active hours accurately", () => {
    // Overnight 18:00–08:00 ICT (UTC+7)
    // 10:59 UTC = 17:59 ICT -> outside
    const beforeOpen = new Date("2026-12-06T10:59:00.000Z")
    // 11:00 UTC = 18:00 ICT -> inside
    const atOpen = new Date("2026-12-06T11:00:00.000Z")
    // 17:30 UTC = 00:30 ICT next day -> inside
    const afterMidnight = new Date("2026-12-06T17:30:00.000Z")
    // 00:59 UTC = 07:59 ICT -> inside
    const beforeClose = new Date("2026-12-07T00:59:00.000Z")
    // 01:00 UTC = 08:00 ICT -> outside
    const atClose = new Date("2026-12-07T01:00:00.000Z")

    assert.equal(getPhnomPenhClock(atOpen).dateKey, "2026-12-06")
    assert.equal(getPhnomPenhClock(afterMidnight).dateKey, "2026-12-07")
    assert.equal(getPhnomPenhClock(atOpen).minutesOfDay, 18 * 60)
    assert.equal(getPhnomPenhClock(afterMidnight).minutesOfDay, 30)

    const overnightStore = makeStore({
      mode: "after_hours_only",
      activeStartTime: "18:00",
      activeEndTime: "08:00",
    })
    const conv = makeConversation()

    assert.equal(
      isAiAutoReplyEligible(overnightStore.aiAutoReplyConfigJson, conv, beforeOpen),
      false
    )
    assert.equal(
      isAiAutoReplyEligible(overnightStore.aiAutoReplyConfigJson, conv, atOpen),
      true
    )
    assert.equal(
      isAiAutoReplyEligible(
        overnightStore.aiAutoReplyConfigJson,
        conv,
        afterMidnight
      ),
      true
    )
    assert.equal(
      isAiAutoReplyEligible(overnightStore.aiAutoReplyConfigJson, conv, beforeClose),
      true
    )
    assert.equal(
      isAiAutoReplyEligible(overnightStore.aiAutoReplyConfigJson, conv, atClose),
      false
    )

    // Same-day 09:00–17:00 ICT
    assert.equal(isWithinActiveHours("09:00", "17:00", 8 * 60 + 59), false)
    assert.equal(isWithinActiveHours("09:00", "17:00", 9 * 60), true)
    assert.equal(isWithinActiveHours("09:00", "17:00", 16 * 60 + 59), true)
    assert.equal(isWithinActiveHours("09:00", "17:00", 17 * 60), false)

    // Always mode ignores hours
    const alwaysStore = makeStore({ mode: "always_when_unpaused" })
    assert.equal(
      isAiAutoReplyEligible(alwaysStore.aiAutoReplyConfigJson, conv, beforeOpen),
      true
    )
    const disabledStore = makeStore({ enabled: false })
    assert.equal(
      isAiAutoReplyEligible(disabledStore.aiAutoReplyConfigJson, conv, atOpen),
      false
    )
  })

  it("enforces store and per-chat Redis daily caps, rolls back on AI error, and falls back to DB count", async () => {
    const fakeRedis = makeFakeRedis()
    const now = new Date("2026-12-06T12:00:00.000Z") // 19:00 ICT
    const dateKey = getPhnomPenhClock(now).dateKey
    const storeKey = aiStoreCapRedisKey(STORE_ID, dateKey)
    const chat1Key = aiChatCapRedisKey(STORE_ID, 1001, dateKey)
    const chat2Key = aiChatCapRedisKey(STORE_ID, 1002, dateKey)

    // Per-chat cap enforcement when store cap is higher
    for (let i = 0; i < 2; i += 1) {
      const res = await reserveAiReplyQuota(
        {
          storeId: STORE_ID,
          chatId: 1001,
          dailyReplyCap: 5,
          perChatDailyCap: 2,
          now,
        },
        { redis: fakeRedis }
      )
      assert.equal(res.allowed, true)
    }
    const chatCapped = await reserveAiReplyQuota(
      {
        storeId: STORE_ID,
        chatId: 1001,
        dailyReplyCap: 5,
        perChatDailyCap: 2,
        now,
      },
      { redis: fakeRedis }
    )
    assert.deepEqual(chatCapped, { allowed: false, reason: "chat_cap" })
    assert.equal(fakeRedis.counts.get(storeKey), 2)
    assert.equal(fakeRedis.counts.get(chat1Key), 2)

    // Another chat can still use remaining store cap up to 5
    for (let i = 0; i < 3; i += 1) {
      const res = await reserveAiReplyQuota(
        {
          storeId: STORE_ID,
          chatId: 1002,
          dailyReplyCap: 5,
          perChatDailyCap: 4,
          now,
        },
        { redis: fakeRedis }
      )
      assert.equal(res.allowed, true)
    }
    const storeCapped = await reserveAiReplyQuota(
      {
        storeId: STORE_ID,
        chatId: 1003,
        dailyReplyCap: 5,
        perChatDailyCap: 4,
        now,
      },
      { redis: fakeRedis }
    )
    assert.deepEqual(storeCapped, { allowed: false, reason: "store_cap" })
    assert.equal(fakeRedis.counts.get(storeKey), 5)
    assert.equal(fakeRedis.counts.get(chat2Key), 3)

    // Rollback when Gemini fails or times out
    const rollbackRedis = makeFakeRedis()
    const store = makeStore({ dailyReplyCap: 50 })
    const failingAi: AiGenAiClientLike = {
      interactions: {
        async create() {
          throw new Error("Gemini 503 upstream failure")
        },
      },
    }
    const failedReply = await generateAiAutoReply(
      {
        store,
        conversation: makeConversation(),
        chatId: 777001,
        customerText: "Hello",
        now,
      },
      {
        aiClient: failingAi,
        redis: rollbackRedis,
        loadCatalog: async () => makeSampleCatalog(),
        loadRecentMessages: async () => [],
      }
    )
    assert.equal(failedReply, null)
    assert.equal(rollbackRedis.counts.get(storeKey), 0)
    assert.equal(rollbackRedis.counts.get(aiChatCapRedisKey(STORE_ID, 777001, dateKey)), 0)

    // Timeout guard rolls back quota and returns null
    const timeoutAi: AiGenAiClientLike = {
      interactions: {
        create(_params, options) {
          return new Promise((_resolve, reject) => {
            options?.fetchOptions?.signal?.addEventListener("abort", () => {
              reject(new Error("aborted"))
            })
          })
        },
      },
    }
    const timedOutReply = await generateAiAutoReply(
      {
        store,
        conversation: makeConversation(),
        chatId: 777001,
        customerText: "Hello",
        now,
      },
      {
        aiClient: timeoutAi,
        timeoutMs: 25,
        redis: rollbackRedis,
        loadCatalog: async () => makeSampleCatalog(),
        loadRecentMessages: async () => [],
      }
    )
    assert.equal(timedOutReply, null)
    assert.equal(rollbackRedis.counts.get(storeKey), 0)

    // Redis failure falls back to countStoreAiRepliesSince
    const brokenRedis: AiCapRedisLike = {
      async incr() {
        throw new Error("Redis connection refused")
      },
      async decr() {
        throw new Error("Redis connection refused")
      },
      async expire() {
        throw new Error("Redis connection refused")
      },
    }
    let observedSince: Date | undefined
    const dbDenied = await reserveAiReplyQuota(
      { storeId: STORE_ID, chatId: 777001, dailyReplyCap: 10, now },
      {
        redis: brokenRedis,
        countStoreAiRepliesSince: async (_storeId, since) => {
          observedSince = since
          return 10
        },
      }
    )
    assert.deepEqual(dbDenied, { allowed: false, reason: "store_cap" })
    assert.equal(
      observedSince?.getTime(),
      getPhnomPenhClock(now).dayStartUtc.getTime()
    )

    const dbAllowed = await reserveAiReplyQuota(
      { storeId: STORE_ID, chatId: 777001, dailyReplyCap: 10, now },
      {
        redis: brokenRedis,
        countStoreAiRepliesSince: async () => 9,
      }
    )
    assert.equal(dbAllowed.allowed, true)
    assert.equal(AI_PER_CHAT_DAILY_CAP, 10)
  })

  it("grounds prompts with formatMinor prices and strips hallucinated matchedProductIds", async () => {
    const store = makeStore()
    const catalog = makeSampleCatalog()
    const capturedParams: AiInteractionCreateParams[] = []

    const mockAi: AiGenAiClientLike = {
      interactions: {
        async create(params) {
          capturedParams.push(params)
          return {
            output_text: JSON.stringify({
              replyText: "Iced Khmer Latte is $2.50 and In stock (12).",
              needsHuman: false,
              matchedProductIds: [PROD_LATTE_ID, HALLUCINATED_PROD_ID],
            }),
          }
        },
      },
    }

    const generated = await generateGroundedAiReply(
      {
        store,
        conversationId: CONV_ID,
        latestCustomerText: "How much is Iced Khmer Latte?",
        customerLanguageCode: "en",
      },
      {
        aiClient: mockAi,
        loadCatalog: async () => catalog,
        loadRecentMessages: async () => [
          makeFakeMessage({
            direction: "inbound",
            body: "Hi there",
          }),
          makeFakeMessage({
            id: "88888888-8888-4888-8888-888888888888",
            seq: 2,
            direction: "outbound",
            body: "Welcome!",
            metadata: { senderType: "ai" },
          }),
        ],
      }
    )

    assert.equal(capturedParams.length, 1)
    const call = capturedParams[0]!
    assert.equal(call.model, AI_REPLY_MODEL)
    assert.equal(call.store, false)
    assert.equal(call.generation_config.max_output_tokens, AI_REPLY_MAX_OUTPUT_TOKENS)
    assert.equal(call.response_format.type, "text")
    assert.equal(call.response_format.mime_type, "application/json")
    assert.match(call.system_instruction, /NEVER invent/i)
    assert.equal(typeof call.input, "string")
    const promptText = String(call.input)
    assert.match(promptText, /\$2\.50/)
    assert.match(promptText, /In stock \(12\)/)
    assert.doesNotMatch(promptText, /\$1\.75/)
    assert.doesNotMatch(promptText, /Out of stock/)
    assert.match(call.system_instruction, /View menu/i)
    assert.match(promptText, /Same-day Phnom Penh delivery/)
    assert.match(promptText, /AI: Welcome!/)

    // Hallucinated product UUID must be stripped; valid ID retained
    assert.deepEqual(generated.result.matchedProductIds, [PROD_LATTE_ID])

    // Direct pure output filter check
    const filtered = parseAndFilterAiOutput(
      JSON.stringify({
        replyText: "Available!",
        needsHuman: false,
        matchedProductIds: [HALLUCINATED_PROD_ID, PROD_TEA_ID, PROD_TEA_ID],
      }),
      new Set([PROD_LATTE_ID, PROD_TEA_ID])
    )
    assert.deepEqual(filtered, {
      replyText: "Available!",
      needsHuman: false,
      matchedProductIds: [PROD_TEA_ID],
      ctaAction: "open_store",
    })

    // Ensure formatCatalogForPrompt and buildAiReplyPromptInput avoid duplicating latest message
    const catalogStr = formatCatalogForPrompt(
      catalog.categories,
      catalog.products,
      "USD"
    )
    const promptNoDup = buildAiReplyPromptInput({
      store,
      customPolicyNote: "",
      catalogText: catalogStr,
      recentMessages: [
        makeFakeMessage({
          direction: "inbound",
          body: "How much is Iced Khmer Latte?",
        }),
      ],
      latestCustomerText: "How much is Iced Khmer Latte?",
    })
    const occurrences =
      promptNoDup.match(/Customer: How much is Iced Khmer Latte\?/g)?.length ?? 0
    assert.equal(occurrences, 1)
  })

  it("handles needsHuman escalation: pending status, WsHub broadcast, notification, and owner/manager alert", async () => {
    const store = makeStore({ mode: "always_when_unpaused" })
    const customer = makeCustomer()
    const conversation = makeConversation()
    const fakeRedis = makeFakeRedis()

    // Wire a real WsHub instance with a subscribed inbox socket to verify WsHub frame delivery
    const hub = new WsHub({
      createSubscriber: () => ({
        async subscribe() {},
        async unsubscribe() {},
        async quit() {},
        disconnect() {},
        on() {},
      }),
      canSubscribeStoreOrders: async () => true,
      canSubscribeStoreInbox: async () => true,
      heartbeatIntervalMs: 0,
    })
    const sock = makeFakeSocket()
    const wsConn = await hub.registerConnection({
      socket: sock,
      userId: "owner-1",
      sessionVersion: 1,
    })
    await hub.subscribeInbox(wsConn, STORE_ID)

    const emittedNotifications: Array<Record<string, unknown>> = []
    const telegramAlerts: TelegramOutboundJob[] = []
    const persistedInputs: Array<Record<string, unknown>> = []
    const replyCalls: Array<{ text: string; markup?: unknown }> = []
    const statusUpdates: Array<Record<string, unknown>> = []
    let pendingMarked = false

    const mockAi: AiGenAiClientLike = {
      interactions: {
        async create() {
          return {
            output_text: JSON.stringify({
              replyText:
                "I understand you want a refund on your order. A team member will check this for you shortly.",
              needsHuman: true,
              matchedProductIds: [PROD_LATTE_ID, HALLUCINATED_PROD_ID],
            }),
          }
        },
      },
    }

    const handled = await handleTelegramAiAutoReply(
      {
        ctx: {
          chat: { id: 777001 },
          api: {
            async sendChatAction() {},
          },
          async reply(text, other) {
            replyCalls.push({ text, markup: other?.reply_markup })
            return { message_id: 9001 }
          },
        },
        store,
        customer,
        conversation,
        text: "I need a refund for my broken cup",
        locale: "en",
        now: new Date("2026-12-06T12:00:00.000Z"),
      },
      {
        aiClient: mockAi,
        miniAppBaseUrl: "https://shop.hangbong.test",
        redis: fakeRedis,
        useOutboxAdapter: () => false,
        loadCatalog: async () => makeSampleCatalog(),
        loadRecentMessages: async () => [],
        persistOutboundMessage: async (input) => {
          persistedInputs.push(input as unknown as Record<string, unknown>)
          const msg = makeFakeMessage({
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            seq: 2,
            direction: "outbound",
            senderUserId: input.senderUserId,
            body: input.body ?? null,
            metadata: input.metadata ?? {},
            deliveryStatus: input.deliveryStatus ?? "pending",
          })
          return {
            conversation: {
              ...conversation,
              lastMessageSeq: 2,
              lastMessagePreview: input.body ?? null,
            },
            message: msg,
          }
        },
        updateDeliveryStatus: async (input) => {
          statusUpdates.push(input as unknown as Record<string, unknown>)
          return makeFakeMessage({
            id: input.messageId,
            seq: 2,
            direction: "outbound",
            senderUserId: null,
            body:
              "I understand you want a refund on your order. A team member will check this for you shortly.",
            metadata: {
              senderType: "ai",
              model: AI_REPLY_MODEL,
              needsHuman: true,
              matchedProductIds: [PROD_LATTE_ID],
            },
            deliveryStatus: input.deliveryStatus,
            providerMessageId: input.providerMessageId ?? null,
          })
        },
        markConversationPending: async (storeId, convId) => {
          assert.equal(storeId, STORE_ID)
          assert.equal(convId, CONV_ID)
          pendingMarked = true
        },
        publishInboxEvent: (storeId, frame) => {
          void hub.onRedisMessage(
            pureStoreInboxChannel(storeId),
            JSON.stringify(frame)
          )
        },
        emitStoreNotifications: async (input) => {
          emittedNotifications.push(input as unknown as Record<string, unknown>)
        },
        loadAlertRecipients: async () => [
          { telegramChatId: 555001 },
          { telegramChatId: null },
        ],
        enqueueTelegramBulk: async (jobs) => {
          telegramAlerts.push(...jobs)
        },
      }
    )

    assert.equal(handled, true)
    assert.equal(pendingMarked, true)

    // Verify outbound persistence used senderUserId: null, pauseAutomation: false, and ai metadata
    assert.equal(persistedInputs.length, 1)
    assert.equal(persistedInputs[0]?.senderUserId, null)
    assert.equal(persistedInputs[0]?.pauseAutomation, false)
    assert.deepEqual(persistedInputs[0]?.metadata, {
      senderType: "ai",
      model: AI_REPLY_MODEL,
      needsHuman: true,
      ctaAction: "contact_support",
      matchedProductIds: [PROD_LATTE_ID],
    })

    // Verify escalated needsHuman reply shows Talk to human (never View menu or p:<id>)
    assert.equal(replyCalls.length, 1)
    assert.ok(replyCalls[0]?.markup)
    const serializedMarkup = JSON.stringify(replyCalls[0]?.markup)
    assert.match(serializedMarkup, /Talk to human/)
    assert.match(serializedMarkup, /sup:human/)
    assert.doesNotMatch(serializedMarkup, /View menu/)
    assert.doesNotMatch(serializedMarkup, /sup:end/)
    assert.doesNotMatch(serializedMarkup, new RegExp(`p:${PROD_LATTE_ID}`))
    assert.equal(statusUpdates.length, 1)
    assert.equal(statusUpdates[0]?.deliveryStatus, "sent")
    assert.equal(statusUpdates[0]?.providerMessageId, "9001")

    // Verify WsHub socket received inbox.message.created and inbox.conversation.updated with status="pending"
    // Give microtask queue a tick for hub.onRedisMessage calls
    await new Promise((resolve) => setTimeout(resolve, 10))
    const frames = sock.sent.map((raw) => JSON.parse(raw) as WsServerFrame)
    const msgCreated = frames.find((f) => f.type === "inbox.message.created")
    const convUpdated = frames.find((f) => f.type === "inbox.conversation.updated")
    assert.ok(msgCreated && msgCreated.type === "inbox.message.created")
    assert.equal(msgCreated.message.deliveryStatus, "sent")
    assert.equal(msgCreated.message.metadata.senderType, "ai")
    assert.ok(convUpdated && convUpdated.type === "inbox.conversation.updated")
    assert.equal(convUpdated.conversation.status, "pending")
    assert.equal(convUpdated.conversation.automationPausedAt, null)

    // Verify inbox.needs_human notification & owner/manager Telegram alert
    assert.equal(emittedNotifications.length, 1)
    assert.equal(emittedNotifications[0]?.type, "inbox.needs_human")
    assert.equal(emittedNotifications[0]?.permission, "inbox:reply")
    assert.equal(telegramAlerts.length, 1)
    assert.equal(telegramAlerts[0]?.chatId, 555001)
    assert.match(telegramAlerts[0]?.text ?? "", /Sokha Chan/)

    await hub.close()
  })

  it("ensures conversation when durable inbound left it null and routes via outbox when adapter flag is enabled", async () => {
    const store = makeStore({ mode: "always_when_unpaused" })
    const customer = makeCustomer()
    const createdConv = makeConversation()
    const fakeRedis = makeFakeRedis()

    let ensuredCalled = false
    let enqueuedOutbox = false
    let outboxMetadata: Record<string, unknown> | undefined

    const mockAi: AiGenAiClientLike = {
      interactions: {
        async create() {
          return {
            output_text: JSON.stringify({
              replyText: "Yes, Iced Khmer Latte is $2.50.",
              needsHuman: false,
              matchedProductIds: [PROD_LATTE_ID],
            }),
          }
        },
      },
    }

    const handled = await handleTelegramAiAutoReply(
      {
        ctx: {
          chat: { id: 777001 },
          api: { async sendChatAction() {} },
          async reply() {
            throw new Error("Should use outbox adapter instead of ctx.reply")
          },
        },
        store,
        customer,
        conversation: null,
        connectionId: "conn-1",
        text: "Do you have Iced Latte?",
        locale: "en",
        now: new Date("2026-12-06T12:00:00.000Z"),
      },
      {
        aiClient: mockAi,
        miniAppBaseUrl: "https://shop.hangbong.test",
        redis: fakeRedis,
        useOutboxAdapter: () => true,
        findConversationByChat: async () => null,
        ensureConversation: async (input) => {
          ensuredCalled = true
          assert.equal(input.externalChatId, 777001)
          return createdConv
        },
        loadCatalog: async () => makeSampleCatalog(),
        loadRecentMessages: async () => [],
        persistOutboundMessageWithOutbox: async (input) => {
          outboxMetadata = input.metadata
          assert.equal(input.senderUserId, null)
          assert.equal(input.pauseAutomation, false)
          return {
            conversation: createdConv,
            message: makeFakeMessage({
              id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
              direction: "outbound",
              senderUserId: null,
              body: input.body ?? null,
              metadata: input.metadata ?? {},
              deliveryStatus: "pending",
            }),
            outbox: {
              id: "outbox-1",
              storeId: STORE_ID,
              connectionId: "conn-1",
              conversationId: CONV_ID,
              messageId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
              provider: "telegram",
              state: "pending",
              attempts: 0,
              maxAttempts: 8,
              nextAttemptAt: new Date(),
              lockedBy: null,
              leaseUntil: null,
              claimGeneration: 0,
              lastErrorCode: null,
              lastError: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
            deduplicated: false,
          }
        },
        enqueueChannelOutbound: async () => {
          enqueuedOutbox = true
        },
        publishInboxEvent: () => {},
      }
    )

    assert.equal(handled, true)
    assert.equal(ensuredCalled, true)
    assert.equal(enqueuedOutbox, true)
    assert.deepEqual(outboxMetadata?.replyCallbackRows, [
      [
        {
          text: "📋 View menu",
          webAppUrl: "https://shop.hangbong.test/s/mekong-roasters",
          style: "primary",
        },
      ],
    ])
  })

  it("handles GEMINI_API_KEY unset cleanly for auto-reply (null) and draft generation (throws)", async () => {
    const store = makeStore({ mode: "always_when_unpaused" })
    const fakeRedis = makeFakeRedis()

    // Auto-reply falls back safely to null without touching Redis cap
    const autoReply = await generateAiAutoReply(
      {
        store,
        conversation: makeConversation(),
        chatId: 777001,
        customerText: "Hello",
        now: new Date("2026-12-06T12:00:00.000Z"),
      },
      {
        apiKey: "",
        redis: fakeRedis,
      }
    )
    assert.equal(autoReply, null)
    assert.equal(fakeRedis.counts.size, 0)

    // Draft generation throws clean AiReplyNotConfiguredError
    await assert.rejects(
      () =>
        generateGroundedAiReply(
          {
            store,
            conversationId: CONV_ID,
          },
          {
            apiKey: "",
            loadCatalog: async () => makeSampleCatalog(),
            loadRecentMessages: async () => [makeFakeMessage()],
          }
        ),
      AiReplyNotConfiguredError
    )

    // Invalid JSON from Gemini causes AiReplyGenerationError in draft flow
    await assert.rejects(
      () =>
        generateGroundedAiReply(
          {
            store,
            conversationId: CONV_ID,
          },
          {
            aiClient: {
              interactions: {
                async create() {
                  return { output_text: "not-json" }
                },
              },
            },
            loadCatalog: async () => makeSampleCatalog(),
            loadRecentMessages: async () => [makeFakeMessage()],
          }
        ),
      AiReplyGenerationError
    )

    // draftInboxAiReply service: returns draftText without persisting/sending or consuming cap
    const draft = await draftInboxAiReply(STORE_ID, CONV_ID, {
      loadStore: async () => ({
        store,
        entitlement: makeEntitlement(),
      }),
      getConversation: async () => ({
        ...makeConversation(),
        unreadCount: 1,
      }),
      aiClient: {
        interactions: {
          async create() {
            return {
              output_text: JSON.stringify({
                replyText: "Iced Khmer Latte is $2.50 (12 left).",
                needsHuman: false,
                matchedProductIds: [PROD_LATTE_ID, HALLUCINATED_PROD_ID],
              }),
            }
          },
        },
      },
      loadCatalog: async () => makeSampleCatalog(),
      loadRecentMessages: async () => [makeFakeMessage()],
    })
    assert.deepEqual(draft, {
      draftText: "Iced Khmer Latte is $2.50 (12 left).",
      needsHuman: false,
      matchedProductIds: [PROD_LATTE_ID],
    })

    // draftInboxAiReply throws 503 AppError when GEMINI_API_KEY unset and 502 when Gemini fails
    await assert.rejects(
      () =>
        draftInboxAiReply(STORE_ID, CONV_ID, {
          apiKey: "",
          loadStore: async () => ({
            store,
            entitlement: makeEntitlement(),
          }),
          getConversation: async () => ({
            ...makeConversation(),
            unreadCount: 0,
          }),
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 503
    )

    await assert.rejects(
      () =>
        draftInboxAiReply(STORE_ID, CONV_ID, {
          loadStore: async () => ({
            store,
            entitlement: makeEntitlement(),
          }),
          getConversation: async () => ({
            ...makeConversation(),
            unreadCount: 0,
          }),
          aiClient: {
            interactions: {
              async create() {
                throw new Error("Gemini network error")
              },
            },
          },
          loadCatalog: async () => makeSampleCatalog(),
          loadRecentMessages: async () => [makeFakeMessage()],
        }),
      (err: unknown) => err instanceof AppError && err.statusCode === 502
    )

    assert.deepEqual(
      buildViewMenuButtonSpecs(
        "mekong-roasters",
        "https://shop.hangbong.test",
        "km"
      ),
      [
        [
          {
            text: "📋 មើលម៉ឺនុយ",
            webAppUrl: "https://shop.hangbong.test/s/mekong-roasters",
            style: "primary",
          },
        ],
      ]
    )
    assert.deepEqual(
      buildViewMenuButtonSpecs("mekong-roasters", "http://localhost:3000", "en"),
      []
    )
    const availableCatalogText = formatCatalogForPrompt(
      makeSampleCatalog().categories,
      makeSampleCatalog().products,
      "USD"
    )
    assert.doesNotMatch(availableCatalogText, /Out of stock/i)
  })

  it("exposes aiAutoReplyConfig in toStoreDto and checks RBAC permissions", async () => {
    const store = makeStore({
      enabled: true,
      mode: "after_hours_only",
      dailyReplyCap: 75,
      customPolicyNote: "Open daily 8am–6pm",
    })
    const dto = await toStoreDto(
      store,
      makeEntitlement(),
      {
        botConnected: true,
        botId: "123",
        botUsername: "mekong_bot",
      }
    )
    assert.deepEqual(dto.aiAutoReplyConfig, store.aiAutoReplyConfigJson)

    assert.equal(hasStorePermission("owner", "settings:bot"), true)
    for (const role of STORE_ROLES) {
      if (role !== "owner") {
        assert.equal(hasStorePermission(role, "settings:bot"), false)
      }
    }

    assert.equal(hasStorePermission("owner", "inbox:reply"), true)
    assert.equal(hasStorePermission("manager", "inbox:reply"), true)
    assert.equal(hasStorePermission("cashier", "inbox:reply"), true)
    assert.equal(hasStorePermission("fulfillment", "inbox:reply"), true)
    assert.equal(hasStorePermission("catalog_editor", "inbox:reply"), false)
  })

  it("on_demand_support gates AI replies behind active /support session, handles outcomes, and expires TTL", async () => {
    const { isAiSupportSessionActive } = await import(
      "../../src/bot/state-pure.js"
    )
    assert.equal(
      isAiSupportSessionActive({ aiSupportActiveUntil: 2000 }, 1000),
      true
    )
    assert.equal(
      isAiSupportSessionActive({ aiSupportActiveUntil: 1000 }, 1000),
      false
    )
    assert.equal(
      isAiSupportSessionActive({ aiSupportActiveUntil: null }, 1000),
      false
    )

    const store = makeStore({ enabled: true, mode: "on_demand_support" })
    const middayUtc = new Date("2026-12-06T05:00:00.000Z") // 12:00 ICT
    let geminiCalls = 0
    const outcomes: string[] = []
    const sentReplies: Array<{ text: string; markup: unknown }> = []

    const depsBase = {
      redis: makeFakeRedis() as unknown as AiCapRedisLike,
      aiClient: {
        interactions: {
          async create() {
            geminiCalls += 1
            return {
              output_text: JSON.stringify({
                replyText: "Iced Latte is $2.50.",
                needsHuman: false,
                matchedProductIds: [PROD_LATTE_ID],
              }),
            }
          },
        },
      } satisfies AiGenAiClientLike,
      loadCatalog: async () => makeSampleCatalog(),
      loadRecentMessages: async () => [makeFakeMessage()],
      persistOutboundMessage: async (msgInput: {
        body?: string | null
        metadata?: Record<string, unknown>
      }) => ({
        message: {
          id: "00000000-0000-4000-8000-000000000001",
          seq: 1,
          storeId: STORE_ID,
          conversationId: CONV_ID,
          direction: "outbound" as const,
          type: "text" as const,
          body: msgInput.body ?? null,
          metadata: msgInput.metadata ?? {},
          senderUserId: null,
          providerMessageId: null,
          deliveryStatus: "pending" as const,
          deliveryError: null,
          attachments: [],
          createdAt: middayUtc.toISOString(),
        },
        conversation: makeConversation(),
      }),
      updateDeliveryStatus: async () => null,
      publishInboxEvent: () => {},
      useOutboxAdapter: () => false,
    }

    const skipped = await handleTelegramAiAutoReply(
      {
        ctx: {
          chat: { id: 10001 },
          api: { sendChatAction: async () => true },
          reply: async (text, other) => {
            sentReplies.push({ text, markup: other?.reply_markup })
            return { message_id: 10 }
          },
        },
        store,
        customer: makeCustomer(),
        conversation: makeConversation(),
        text: "Hello",
        locale: "en",
        now: middayUtc,
        onOutcome: (o) => {
          outcomes.push(o)
        },
      },
      depsBase
    )
    assert.equal(skipped, false)
    assert.equal(geminiCalls, 0)
    assert.deepEqual(outcomes, ["ineligible"])

    const replied = await handleTelegramAiAutoReply(
      {
        ctx: {
          chat: { id: 10001 },
          api: { sendChatAction: async () => true },
          reply: async (text, other) => {
            sentReplies.push({ text, markup: other?.reply_markup })
            return { message_id: 11 }
          },
        },
        store,
        customer: makeCustomer(),
        conversation: makeConversation(),
        text: "How much is Iced Latte?",
        locale: "en",
        supportSessionActive: true,
        extraButtonRows: [[{ text: "✖ End AI chat", data: "sup:end" }]],
        now: middayUtc,
        onOutcome: (o) => {
          outcomes.push(o)
        },
      },
      depsBase
    )
    assert.equal(replied, true)
    assert.equal(geminiCalls, 1)
    assert.deepEqual(outcomes, ["ineligible", "replied"])
    assert.equal(sentReplies.length, 1)
    assert.match(JSON.stringify(sentReplies[0]?.markup), /sup:end/)

    // When daily cap is hit inside an active session, onOutcome receives cap_exceeded
    const cappedStore = makeStore({
      enabled: true,
      mode: "on_demand_support",
      dailyReplyCap: 1,
    })
    const cappedRedis = makeFakeRedis() as unknown as AiCapRedisLike
    const capOutcomes: string[] = []
    const capped = await handleTelegramAiAutoReply(
      {
        ctx: {
          chat: { id: 10001 },
          api: { sendChatAction: async () => true },
          reply: async () => ({ message_id: 12 }),
        },
        store: cappedStore,
        customer: makeCustomer(),
        conversation: makeConversation(),
        text: "Another question",
        locale: "en",
        supportSessionActive: true,
        now: middayUtc,
        onOutcome: (o) => {
          capOutcomes.push(o)
        },
      },
      { ...depsBase, redis: cappedRedis, perChatDailyCap: 10 }
    )
    assert.equal(capped, true)
    const secondCapped = await handleTelegramAiAutoReply(
      {
        ctx: {
          chat: { id: 10001 },
          api: { sendChatAction: async () => true },
          reply: async () => ({ message_id: 13 }),
        },
        store: cappedStore,
        customer: makeCustomer(),
        conversation: makeConversation(),
        text: "One more",
        locale: "en",
        supportSessionActive: true,
        now: middayUtc,
        onOutcome: (o) => {
          capOutcomes.push(o)
        },
      },
      { ...depsBase, redis: cappedRedis, perChatDailyCap: 10 }
    )
    assert.equal(secondCapped, false)
    assert.deepEqual(capOutcomes, ["replied", "cap_exceeded"])
  })

  it("derives fallback ctaAction and selects intent-based inline buttons cleanly", async () => {
    const allowed = new Set([PROD_LATTE_ID])

    // Fallback derivation when ctaAction is omitted by model
    assert.equal(
      parseAndFilterAiOutput(
        JSON.stringify({
          replyText: "Hi! We are open daily.",
          needsHuman: false,
          matchedProductIds: [],
        }),
        allowed
      )?.ctaAction,
      "none"
    )
    assert.equal(
      parseAndFilterAiOutput(
        JSON.stringify({
          replyText: "Iced Latte is $2.50.",
          needsHuman: false,
          matchedProductIds: [PROD_LATTE_ID],
        }),
        allowed
      )?.ctaAction,
      "open_store"
    )
    assert.equal(
      parseAndFilterAiOutput(
        JSON.stringify({
          replyText: "A team member will follow up.",
          needsHuman: true,
          matchedProductIds: [],
        }),
        allowed
      )?.ctaAction,
      "contact_support"
    )
    // needsHuman always overrides open_store to contact_support
    assert.equal(
      parseAndFilterAiOutput(
        JSON.stringify({
          replyText: "Let me connect you to staff.",
          needsHuman: true,
          matchedProductIds: [PROD_LATTE_ID],
          ctaAction: "open_store",
        }),
        allowed
      )?.ctaAction,
      "contact_support"
    )

    const talkToHumanButton = {
      text: "👤 Talk to human",
      data: "sup:human",
      icon: "profile" as const,
    }
    const endAiChatButton = {
      text: "✖ End AI chat",
      data: "sup:end",
      icon: "cross" as const,
    }
    const extraButtonRows = [[endAiChatButton, talkToHumanButton]]

    // open_store -> View menu
    const openStoreRows = selectAiReplyButtonRows({
      reply: { needsHuman: false, matchedProductIds: [], ctaAction: "open_store" },
      paymentSlipEnforced: false,
      storeSlug: "mekong-roasters",
      miniAppBaseUrl: "https://shop.hangbong.test",
      locale: "en",
      supportSessionActive: false,
      talkToHumanButton,
      endAiChatButton,
      extraButtonRows,
    })
    assert.equal(openStoreRows.length, 1)
    assert.equal(
      openStoreRows[0]?.[0]?.webAppUrl,
      "https://shop.hangbong.test/s/mekong-roasters"
    )

    // contact_support / needsHuman without active support session -> Talk to human only (no View menu, no End AI chat)
    const contactInactiveRows = selectAiReplyButtonRows({
      reply: {
        needsHuman: false,
        matchedProductIds: [PROD_LATTE_ID],
        ctaAction: "contact_support",
      },
      paymentSlipEnforced: false,
      storeSlug: "mekong-roasters",
      miniAppBaseUrl: "https://shop.hangbong.test",
      locale: "en",
      supportSessionActive: false,
      talkToHumanButton,
      endAiChatButton,
      extraButtonRows,
    })
    assert.deepEqual(contactInactiveRows, [[talkToHumanButton]])

    // contact_support / needsHuman with active support session -> End AI chat + Talk to human (no View menu)
    const contactActiveRows = selectAiReplyButtonRows({
      reply: {
        needsHuman: true,
        matchedProductIds: [PROD_LATTE_ID],
        ctaAction: "open_store",
      },
      paymentSlipEnforced: false,
      storeSlug: "mekong-roasters",
      miniAppBaseUrl: "https://shop.hangbong.test",
      locale: "en",
      supportSessionActive: true,
      talkToHumanButton,
      endAiChatButton,
      extraButtonRows,
    })
    assert.deepEqual(contactActiveRows, [[endAiChatButton, talkToHumanButton]])

    // none without matched products -> empty outside active session, footer inside active session
    assert.deepEqual(
      selectAiReplyButtonRows({
        reply: { needsHuman: false, matchedProductIds: [], ctaAction: "none" },
        paymentSlipEnforced: false,
        storeSlug: "mekong-roasters",
        miniAppBaseUrl: "https://shop.hangbong.test",
        locale: "en",
        supportSessionActive: false,
        talkToHumanButton,
        endAiChatButton,
        extraButtonRows,
      }),
      []
    )
    assert.deepEqual(
      selectAiReplyButtonRows({
        reply: { needsHuman: false, matchedProductIds: [], ctaAction: "none" },
        paymentSlipEnforced: false,
        storeSlug: "mekong-roasters",
        miniAppBaseUrl: "https://shop.hangbong.test",
        locale: "en",
        supportSessionActive: true,
        talkToHumanButton,
        endAiChatButton,
        extraButtonRows,
      }),
      extraButtonRows
    )

    // paymentSlipEnforced -> Talk to human only (never View menu, even in active support session)
    assert.deepEqual(
      selectAiReplyButtonRows({
        reply: {
          needsHuman: true,
          matchedProductIds: [PROD_LATTE_ID],
          ctaAction: "open_store",
        },
        paymentSlipEnforced: true,
        storeSlug: "mekong-roasters",
        miniAppBaseUrl: "https://shop.hangbong.test",
        locale: "en",
        supportSessionActive: true,
        talkToHumanButton,
        endAiChatButton,
        extraButtonRows,
      }),
      [[talkToHumanButton]]
    )

    // Integration: textIsPaymentClaim in outbox mode attaches sup:human with icon "profile" (no View menu)
    let slipOutboxMetadata: Record<string, unknown> | undefined
    const claimHandled = await handleTelegramAiAutoReply(
      {
        ctx: {
          chat: { id: 777001 },
          api: { async sendChatAction() {} },
          async reply() {
            throw new Error("Should use outbox adapter")
          },
        },
        store: makeStore({ mode: "always_when_unpaused" }),
        customer: makeCustomer(),
        conversation: makeConversation(),
        text: "I just paid $5 via ABA",
        locale: "en",
        now: new Date("2026-12-06T12:00:00.000Z"),
      },
      {
        useOutboxAdapter: () => true,
        persistOutboundMessageWithOutbox: async (input) => {
          slipOutboxMetadata = input.metadata
          return {
            conversation: makeConversation(),
            message: makeFakeMessage({
              direction: "outbound",
              body: input.body ?? null,
              metadata: input.metadata ?? {},
            }),
            outbox: {
              id: "outbox-slip-1",
              storeId: STORE_ID,
              connectionId: "conn-1",
              conversationId: CONV_ID,
              messageId: "77777777-7777-4777-8777-777777777777",
              provider: "telegram",
              state: "pending",
              attempts: 0,
              maxAttempts: 8,
              nextAttemptAt: new Date(),
              lockedBy: null,
              leaseUntil: null,
              claimGeneration: 0,
              lastErrorCode: null,
              lastError: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
            deduplicated: false,
          }
        },
        enqueueChannelOutbound: async () => {},
        pauseConversation: async () => {},
        markConversationPending: async () => {},
        publishInboxEvent: () => {},
        emitStoreNotifications: async () => {},
        loadAlertRecipients: async () => [],
        enqueueTelegramBulk: async () => {},
      }
    )
    assert.equal(claimHandled, true)
    assert.equal(slipOutboxMetadata?.ctaAction, "contact_support")
    assert.deepEqual(slipOutboxMetadata?.replyCallbackRows, [
      [{ text: "👤 Talk to human", data: "sup:human", icon: "profile" }],
    ])

    // Integration: ctaAction="none" with no matched products outside support session sends no reply_markup
    const noneReplies: Array<{ text: string; markup?: unknown }> = []
    const noneHandled = await handleTelegramAiAutoReply(
      {
        ctx: {
          chat: { id: 777001 },
          api: { async sendChatAction() {} },
          async reply(text, other) {
            noneReplies.push({ text, markup: other?.reply_markup })
            return { message_id: 42 }
          },
        },
        store: makeStore({ mode: "always_when_unpaused" }),
        customer: makeCustomer(),
        conversation: makeConversation(),
        text: "Thanks!",
        locale: "en",
        now: new Date("2026-12-06T12:00:00.000Z"),
      },
      {
        aiClient: {
          interactions: {
            async create() {
              return {
                output_text: JSON.stringify({
                  replyText: "You are welcome!",
                  needsHuman: false,
                  matchedProductIds: [],
                  ctaAction: "none",
                }),
              }
            },
          },
        },
        miniAppBaseUrl: "https://shop.hangbong.test",
        redis: makeFakeRedis(),
        useOutboxAdapter: () => false,
        loadCatalog: async () => makeSampleCatalog(),
        loadRecentMessages: async () => [],
        persistOutboundMessage: async (input) => ({
          conversation: makeConversation(),
          message: makeFakeMessage({
            direction: "outbound",
            body: input.body ?? null,
            metadata: input.metadata ?? {},
          }),
        }),
        updateDeliveryStatus: async () => null,
        publishInboxEvent: () => {},
      }
    )
    assert.equal(noneHandled, true)
    assert.equal(noneReplies.length, 1)
    assert.equal(noneReplies[0]?.markup, undefined)
  })

  after(async () => {
    await closeQueues()
    await closeRedisSafely()
  })
})
