import { GoogleGenAI } from "@google/genai"
import { and, eq } from "drizzle-orm"

import {
  formatMinor,
  type AiAutoReplyModelOutput,
  type InboxConversation,
  type InboxMessage,
  type StorePermission,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  conversations,
  countStoreAiRepliesSince,
  createOutboundMessage,
  createOutboundMessageWithOutbox,
  findStoreConversationByChat,
  findOrCreateConversation,
  getDb,
  listConversationMessages,
  updateMessageDeliveryStatus,
  type Customer,
  type Store,
} from "@hangbong/db"

import { getBotCopy } from "../bot/i18n.js"
import { inlineRows, type BotButtonSpec } from "../bot/renderer.js"
import { env } from "../env.js"
import { safeEnqueueChannelOutbound } from "../modules/channels/service.js"
import { publicCatalog } from "../modules/catalog/service.js"
import {
  deriveCustomerLabel,
  shouldRunBotAutomation,
} from "../modules/inbox/handover-pure.js"
import { emitStoreNotifications } from "../modules/notifications/service.js"
import { ownerManagerTelegramAlertRecipients } from "../modules/stores/service.js"
import { enqueueTelegramBulk } from "../queues.js"

import {
  AI_PER_CHAT_DAILY_CAP,
  AI_REPLY_MAX_HISTORY_MESSAGES,
  AI_REPLY_MAX_OUTPUT_TOKENS,
  AI_REPLY_MODEL,
  AI_REPLY_RESPONSE_JSON_SCHEMA,
  AI_REPLY_TIMEOUT_MS,
  aiChatCapRedisKey,
  aiStoreCapRedisKey,
  buildAiReplyPromptInput,
  buildAiReplySystemInstruction,
  extractInteractionOutputText,
  formatCatalogForPrompt,
  getPhnomPenhClock,
  isAiAutoReplyEligible,
  parseAndFilterAiOutput,
  resolveEffectiveAiCtaAction,
  selectAiReplyButtonRows,
  selectRelevantCatalogForPrompt,
  type InteractionLike,
  type PromptCatalogCategory,
  type PromptCatalogProduct,
} from "./ai-reply-pure.js"
import { redactTelegramSecrets } from "./media.js"
import {
  enforcePaymentSlipGuardOnOutput,
  getPaymentSlipReply,
  hasRecentPaymentSlipInbound,
  isPaymentTransferClaimText,
  resolvePaymentSlipLocale,
} from "./payment-slip-guard-pure.js"
import { redis } from "./redis.js"
import { publishInboxEvent } from "./ws-hub.js"

export class AiReplyNotConfiguredError extends Error {
  constructor(message = "GEMINI_API_KEY is not configured") {
    super(message)
    this.name = "AiReplyNotConfiguredError"
  }
}

export class AiReplyGenerationError extends Error {
  constructor(message = "Failed to generate AI reply") {
    super(message)
    this.name = "AiReplyGenerationError"
  }
}

export type AiInteractionInputPart =
  | { type: "text"; text: string }
  | {
      type: "image"
      data: string
      mime_type: "image/jpeg" | "image/png" | "image/webp"
    }

export type AiInteractionCreateParams = {
  model: string
  input: string | AiInteractionInputPart[]
  system_instruction: string
  store: false
  stream?: false
  generation_config: {
    max_output_tokens: number
  }
  response_format: {
    type: "text"
    mime_type: "application/json"
    schema: Record<string, unknown>
  }
}

export type AiGenAiClientLike = {
  interactions: {
    create(
      params: AiInteractionCreateParams,
      options?: {
        timeout_ms?: number
        fetchOptions?: Omit<RequestInit, "method" | "body">
      }
    ): Promise<InteractionLike>
  }
}

export type AiCapRedisLike = {
  incr(key: string): Promise<number>
  decr(key: string): Promise<number>
  expire(key: string, seconds: number): Promise<unknown>
}

export type AiGroundedGenerationDeps = {
  aiClient?: AiGenAiClientLike | null
  apiKey?: string | null
  timeoutMs?: number
  loadCatalog?: (storeId: string) => Promise<{
    categories: PromptCatalogCategory[]
    products: PromptCatalogProduct[]
  }>
  loadRecentMessages?: (input: {
    storeId: string
    conversationId: string
    limit: number
  }) => Promise<InboxMessage[]>
}

export type AiAutoReplyDeps = AiGroundedGenerationDeps & {
  redis?: AiCapRedisLike
  countStoreAiRepliesSince?: (storeId: string, since: Date) => Promise<number>
  perChatDailyCap?: number
}

export type AiEscalationDeps = {
  markConversationPending?: (
    storeId: string,
    conversationId: string,
    now: Date
  ) => Promise<void>
  publishInboxEvent?: typeof publishInboxEvent
  emitStoreNotifications?: typeof emitStoreNotifications
  loadAlertRecipients?: (
    storeId: string
  ) => Promise<Array<{ telegramChatId: number | null }>>
  enqueueTelegramBulk?: (jobs: readonly TelegramOutboundJob[]) => Promise<void>
  appBaseUrl?: string
}

export type TelegramAiAutoReplyDeps = AiAutoReplyDeps &
  AiEscalationDeps & {
    useOutboxAdapter?: () => boolean
    findConversationByChat?: (
      storeId: string,
      chatId: number
    ) => Promise<InboxConversation | null>
    ensureConversation?: typeof findOrCreateConversation
    pauseConversation?: (
      storeId: string,
      conversationId: string,
      now: Date
    ) => Promise<void>
    persistOutboundMessage?: typeof createOutboundMessage
    persistOutboundMessageWithOutbox?: typeof createOutboundMessageWithOutbox
    enqueueChannelOutbound?: typeof safeEnqueueChannelOutbound
    updateDeliveryStatus?: typeof updateMessageDeliveryStatus
    miniAppBaseUrl?: string
  }

let cachedApiKey: string | undefined
let cachedClient: AiGenAiClientLike | null = null

/** Resolves a cached GoogleGenAI client when an API key is available, or null when unset. */
export function resolveAiClient(
  overrideClient?: AiGenAiClientLike | null,
  overrideApiKey?: string | null
): AiGenAiClientLike | null {
  if (overrideClient !== undefined) {
    return overrideClient
  }
  const key =
    overrideApiKey !== undefined ? overrideApiKey?.trim() : env.GEMINI_API_KEY?.trim()
  if (!key) return null
  if (cachedClient && cachedApiKey === key) {
    return cachedClient
  }
  cachedApiKey = key
  cachedClient = new GoogleGenAI({ apiKey: key })
  return cachedClient
}

export function isAiAutoReplyConfigured(deps?: {
  aiClient?: AiGenAiClientLike | null
  apiKey?: string | null
}): boolean {
  return resolveAiClient(deps?.aiClient, deps?.apiKey) !== null
}

export async function callInteractionWithTimeout(
  aiClient: AiGenAiClientLike,
  params: AiInteractionCreateParams,
  timeoutMs: number
): Promise<InteractionLike> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(
          new AiReplyGenerationError(
            `Gemini request timed out after ${timeoutMs}ms`
          )
        )
      }, timeoutMs)
      timer.unref?.()
    })
    return await Promise.race([
      aiClient.interactions.create(params, {
        timeout_ms: timeoutMs,
        fetchOptions: { signal: controller.signal },
      }),
      timeoutPromise,
    ])
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer)
    }
  }
}

/**
 * Atomically checks and reserves both the per-store and per-chat daily AI reply caps in Redis,
 * falling back to `countStoreAiRepliesSince` if Redis is unavailable.
 */
export async function reserveAiReplyQuota(
  input: {
    storeId: string
    chatId: string | number
    dailyReplyCap: number
    perChatDailyCap?: number
    now?: Date
  },
  deps?: {
    redis?: AiCapRedisLike
    countStoreAiRepliesSince?: (storeId: string, since: Date) => Promise<number>
  }
): Promise<
  | { allowed: true; release: () => Promise<void> }
  | { allowed: false; reason: "store_cap" | "chat_cap" }
> {
  const redisClient = deps?.redis ?? redis
  const countFallback =
    deps?.countStoreAiRepliesSince ??
    ((storeId: string, since: Date) => countStoreAiRepliesSince(storeId, since))
  const clock = getPhnomPenhClock(input.now)
  const storeCap = Math.max(1, Math.trunc(input.dailyReplyCap))
  const perChatCap = Math.max(
    1,
    Math.min(storeCap, Math.trunc(input.perChatDailyCap ?? AI_PER_CHAT_DAILY_CAP))
  )
  const storeKey = aiStoreCapRedisKey(input.storeId, clock.dateKey)
  const chatKey = aiChatCapRedisKey(input.storeId, input.chatId, clock.dateKey)
  const ttlSeconds = clock.secondsUntilNextDay + 3_600

  let reservedStore = false
  let reservedChat = false
  let released = false

  const release = async (): Promise<void> => {
    if (released) return
    released = true
    const ops: Array<Promise<unknown>> = []
    if (reservedChat) ops.push(redisClient.decr(chatKey))
    if (reservedStore) ops.push(redisClient.decr(storeKey))
    if (ops.length > 0) {
      await Promise.allSettled(ops)
    }
  }

  try {
    const storeCount = await redisClient.incr(storeKey)
    reservedStore = true
    if (storeCount === 1) {
      await redisClient.expire(storeKey, ttlSeconds)
    }
    if (storeCount > storeCap) {
      await release()
      return { allowed: false, reason: "store_cap" }
    }

    const chatCount = await redisClient.incr(chatKey)
    reservedChat = true
    if (chatCount === 1) {
      await redisClient.expire(chatKey, ttlSeconds)
    }
    if (chatCount > perChatCap) {
      await release()
      return { allowed: false, reason: "chat_cap" }
    }

    return { allowed: true, release }
  } catch {
    await release().catch(() => undefined)
    try {
      const dbCount = await countFallback(input.storeId, clock.dayStartUtc)
      if (dbCount >= storeCap) {
        return { allowed: false, reason: "store_cap" }
      }
      return { allowed: true, release: async () => {} }
    } catch {
      return { allowed: false, reason: "store_cap" }
    }
  }
}

/**
 * Generates a strictly catalog- and policy-grounded AI reply via Gemini 3.5 Flash-Lite
 * Interactions API, throwing `AiReplyNotConfiguredError` or `AiReplyGenerationError` on failure.
 */
export async function generateGroundedAiReply(
  input: {
    store: Pick<
      Store,
      | "id"
      | "name"
      | "location"
      | "currency"
      | "supportHandle"
      | "businessType"
      | "aiAutoReplyConfigJson"
    >
    conversationId: string | null
    latestCustomerText?: string | null
    customerLanguageCode?: string | null
  },
  deps?: AiGroundedGenerationDeps
): Promise<{
  result: AiAutoReplyModelOutput
  catalogProducts: PromptCatalogProduct[]
  paymentSlipEnforced: boolean
}> {
  const aiClient = resolveAiClient(deps?.aiClient, deps?.apiKey)
  if (!aiClient) {
    throw new AiReplyNotConfiguredError()
  }

  const loadCatalog = deps?.loadCatalog ?? ((storeId: string) => publicCatalog(storeId))
  const loadRecentMessages =
    deps?.loadRecentMessages ??
    (async ({
      storeId,
      conversationId,
      limit,
    }: {
      storeId: string
      conversationId: string
      limit: number
    }) => {
      const res = await listConversationMessages({
        storeId,
        conversationId,
        query: { limit },
      })
      return res?.data ?? []
    })

  const [catalog, recentMessages] = await Promise.all([
    loadCatalog(input.store.id),
    input.conversationId
      ? loadRecentMessages({
          storeId: input.store.id,
          conversationId: input.conversationId,
          limit: AI_REPLY_MAX_HISTORY_MESSAGES,
        })
      : Promise.resolve([]),
  ])

  const isPaymentClaim =
    isPaymentTransferClaimText(input.latestCustomerText) ||
    hasRecentPaymentSlipInbound(recentMessages)
  if (isPaymentClaim) {
    const slipLocale = resolvePaymentSlipLocale({
      text: input.latestCustomerText,
      recentMessages,
      customerLanguageCode: input.customerLanguageCode,
    })
    return {
      result: {
        replyText: getPaymentSlipReply(slipLocale),
        needsHuman: true,
        matchedProductIds: [],
        ctaAction: "contact_support",
      },
      catalogProducts: [],
      paymentSlipEnforced: true,
    }
  }

  const queryParts: string[] = []
  if (input.latestCustomerText?.trim()) {
    queryParts.push(input.latestCustomerText.trim())
  } else {
    for (let i = recentMessages.length - 1; i >= 0; i -= 1) {
      const msg = recentMessages[i]
      if (msg?.direction === "inbound" && msg.body?.trim()) {
        queryParts.push(msg.body.trim())
        if (queryParts.length >= 2) break
      }
    }
  }

  const selectedCatalog = selectRelevantCatalogForPrompt(
    catalog,
    queryParts.join(" ")
  )
  const catalogText = formatCatalogForPrompt(
    selectedCatalog.categories,
    selectedCatalog.products,
    input.store.currency
  )
  const promptInput = buildAiReplyPromptInput({
    store: input.store,
    customPolicyNote: input.store.aiAutoReplyConfigJson?.customPolicyNote ?? "",
    catalogText,
    recentMessages,
    latestCustomerText: input.latestCustomerText,
    customerLanguageCode: input.customerLanguageCode,
  })

  let interaction: InteractionLike
  try {
    interaction = await callInteractionWithTimeout(
      aiClient,
      {
        model: AI_REPLY_MODEL,
        store: false,
        system_instruction: buildAiReplySystemInstruction(),
        input: promptInput,
        generation_config: {
          max_output_tokens: AI_REPLY_MAX_OUTPUT_TOKENS,
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: AI_REPLY_RESPONSE_JSON_SCHEMA,
        },
      },
      deps?.timeoutMs ?? AI_REPLY_TIMEOUT_MS
    )
  } catch (error) {
    if (error instanceof AiReplyGenerationError) throw error
    throw new AiReplyGenerationError(
      redactTelegramSecrets(
        error instanceof Error ? error.message : "Gemini request failed"
      )
    )
  }

  const rawText = extractInteractionOutputText(interaction)
  if (!rawText) {
    throw new AiReplyGenerationError("Gemini returned an empty response")
  }

  const parsed = parseAndFilterAiOutput(
    rawText,
    selectedCatalog.retrievedProductIds
  )
  if (!parsed) {
    throw new AiReplyGenerationError("Gemini returned invalid structured JSON")
  }

  const guarded = enforcePaymentSlipGuardOnOutput({
    output: parsed,
    customerText: input.latestCustomerText,
    recentMessages,
    customerLanguageCode: input.customerLanguageCode,
  })

  return {
    result: guarded.output,
    catalogProducts: guarded.enforced ? [] : selectedCatalog.products,
    paymentSlipEnforced: guarded.enforced,
  }
}

/**
 * Generates an automatic customer reply if eligible, within quota, and Gemini succeeds;
 * rolls back reserved quota and returns null safely on any failure or unconfigured key.
 */
export async function generateAiAutoReply(
  input: {
    store: Pick<
      Store,
      | "id"
      | "name"
      | "location"
      | "currency"
      | "supportHandle"
      | "businessType"
      | "aiAutoReplyConfigJson"
    >
    conversation: Pick<
      InboxConversation,
      "id" | "automationPausedAt" | "automationPauseExpiresAt"
    > | null
    chatId: number | string
    customerText: string
    customerLanguageCode?: string | null
    supportSessionActive?: boolean
    onFailure?: (reason: "cap_exceeded" | "failed") => void
    now?: Date
  },
  deps?: AiAutoReplyDeps
): Promise<{
  reply: AiAutoReplyModelOutput
  catalogProducts: PromptCatalogProduct[]
  paymentSlipEnforced: boolean
} | null> {
  const now = input.now ?? new Date()
  if (
    !isAiAutoReplyEligible(input.store.aiAutoReplyConfigJson, input.conversation, now, {
      supportSessionActive: input.supportSessionActive,
    })
  ) {
    return null
  }

  const aiClient = resolveAiClient(deps?.aiClient, deps?.apiKey)
  if (!aiClient) {
    return null
  }

  const quota = await reserveAiReplyQuota(
    {
      storeId: input.store.id,
      chatId: input.chatId,
      dailyReplyCap: input.store.aiAutoReplyConfigJson.dailyReplyCap,
      perChatDailyCap: deps?.perChatDailyCap,
      now,
    },
    {
      redis: deps?.redis,
      countStoreAiRepliesSince: deps?.countStoreAiRepliesSince,
    }
  )
  if (!quota.allowed) {
    input.onFailure?.("cap_exceeded")
    return null
  }

  try {
    const generated = await generateGroundedAiReply(
      {
        store: input.store,
        conversationId: input.conversation?.id ?? null,
        latestCustomerText: input.customerText,
        customerLanguageCode: input.customerLanguageCode,
      },
      { ...deps, aiClient }
    )
    return {
      reply: generated.result,
      catalogProducts: generated.catalogProducts,
      paymentSlipEnforced: generated.paymentSlipEnforced,
    }
  } catch (error) {
    await quota.release()
    input.onFailure?.("failed")
    console.error(
      JSON.stringify({
        scope: "ai-auto-reply",
        event: "generation_failed",
        storeId: input.store.id,
        message: redactTelegramSecrets(
          error instanceof Error ? error.message : "Unknown AI reply failure"
        ),
      })
    )
    return null
  }
}

async function defaultMarkConversationPending(
  storeId: string,
  conversationId: string,
  now: Date
): Promise<void> {
  await getDb()
    .update(conversations)
    .set({ status: "pending", updatedAt: now })
    .where(
      and(
        eq(conversations.id, conversationId),
        eq(conversations.storeId, storeId)
      )
    )
}

export async function handoverTelegramSupportToHuman(
  input: {
    store: Pick<Store, "id" | "name">
    customer: Customer
    chatId: number
    conversation?: InboxConversation | null
    connectionId?: string | null
    customerMessage: string
    now?: Date
  },
  deps?: AiEscalationDeps & {
    findConversationByChat?: typeof findStoreConversationByChat
    ensureConversation?: typeof findOrCreateConversation
    pauseConversation?: (
      storeId: string,
      conversationId: string,
      now: Date
    ) => Promise<void>
  }
): Promise<InboxConversation | null> {
  const now = input.now ?? new Date()
  let conversation = input.conversation ?? null
  if (!conversation) {
    const findConv = deps?.findConversationByChat ?? findStoreConversationByChat
    const ensureConv = deps?.ensureConversation ?? findOrCreateConversation
    conversation =
      (await findConv(input.store.id, input.chatId)) ??
      (await ensureConv({
        storeId: input.store.id,
        customerId: input.customer.id,
        channel: "telegram",
        externalChatId: input.chatId,
        connectionId: input.connectionId ?? null,
      }))
  }
  if (!conversation) return null

  const pauseConv =
    deps?.pauseConversation ??
    (async (storeId: string, conversationId: string, ts: Date) => {
      await getDb()
        .update(conversations)
        .set({
          status: "pending",
          automationPausedAt: ts,
          automationPauseExpiresAt: null,
          updatedAt: ts,
        })
        .where(
          and(
            eq(conversations.id, conversationId),
            eq(conversations.storeId, storeId)
          )
        )
    })

  await pauseConv(input.store.id, conversation.id, now)

  const pausedConversation: InboxConversation = {
    ...conversation,
    status: "pending",
    automationPausedAt: now.toISOString(),
    automationPauseExpiresAt: null,
    updatedAt: now.toISOString(),
  }

  const customerLabel = deriveCustomerLabel({
    firstName: input.customer.firstName,
    lastName: input.customer.lastName,
    telegramUsername: pausedConversation.customer.telegramUsername,
    telegramUserId: pausedConversation.customer.telegramUserId,
  })

  return escalateAiNeedsHuman(
    {
      store: input.store,
      conversation: pausedConversation,
      messageId: `human-support:${conversation.id}:${now.getTime()}`,
      customerId: input.customer.id,
      customerLabel,
      customerMessage: input.customerMessage,
      now,
    },
    deps
  )
}

/**
 * Escalates an AI-flagged conversation to human attention: marks status="pending",
 * broadcasts `inbox.conversation.updated`, emits `inbox.needs_human`, and notifies linked owners/managers.
 */
export async function escalateAiNeedsHuman(
  input: {
    store: Pick<Store, "id" | "name">
    conversation: InboxConversation
    messageId: string
    customerId: string
    customerLabel: string
    customerMessage: string
    now?: Date
  },
  deps?: AiEscalationDeps
): Promise<InboxConversation> {
  const now = input.now ?? new Date()
  const markPending =
    deps?.markConversationPending ?? defaultMarkConversationPending
  const publishEvent = deps?.publishInboxEvent ?? publishInboxEvent
  const emitNotifications =
    deps?.emitStoreNotifications ?? emitStoreNotifications
  const loadRecipients =
    deps?.loadAlertRecipients ?? ownerManagerTelegramAlertRecipients
  const enqueueAlerts = deps?.enqueueTelegramBulk ?? enqueueTelegramBulk
  const baseUrl = deps?.appBaseUrl ?? env.MINI_APP_BASE_URL

  await markPending(input.store.id, input.conversation.id, now)

  const pendingConversation: InboxConversation = {
    ...input.conversation,
    status: "pending",
    updatedAt: now.toISOString(),
  }

  publishEvent(input.store.id, {
    type: "inbox.conversation.updated",
    storeId: input.store.id,
    conversation: pendingConversation,
  })

  await emitNotifications({
    storeId: input.store.id,
    permission: "inbox:reply" satisfies StorePermission,
    type: "inbox.needs_human",
    severity: "warning",
    title: `Human reply needed · ${input.customerLabel}`,
    body: input.customerMessage.trim().slice(0, 180) || "Customer needs staff follow-up.",
    href: `/dashboard/inbox?conversationId=${input.conversation.id}`,
    entityType: "conversation",
    entityId: input.conversation.id,
    metadata: {
      conversationId: input.conversation.id,
      messageId: input.messageId,
      customerId: input.customerId,
    },
    dedupeKey: `inbox:needs_human:${input.messageId}`,
  })

  try {
    const recipients = await loadRecipients(input.store.id)
    const alertText = [
      `Human attention needed (${input.store.name})`,
      `Customer: ${input.customerLabel}`,
      `Message: ${input.customerMessage.trim().slice(0, 200)}`,
      `Inbox: ${baseUrl}/dashboard/inbox?conversationId=${input.conversation.id}`,
    ].join("\n")

    const jobs: TelegramOutboundJob[] = []
    for (const member of recipients) {
      if (member.telegramChatId === null) continue
      jobs.push({
        groupKey: input.store.id,
        storeId: input.store.id,
        chatId: member.telegramChatId,
        kind: "text",
        text: alertText,
      })
    }
    if (jobs.length > 0) {
      await enqueueAlerts(jobs)
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        scope: "ai-auto-reply",
        event: "needs_human_telegram_alert_failed",
        storeId: input.store.id,
        conversationId: input.conversation.id,
        message: redactTelegramSecrets(
          error instanceof Error ? error.message : "Failed to enqueue alert"
        ),
      })
    )
  }

  return pendingConversation
}

/**
 * Orchestrates Telegram AI auto-reply on incoming private customer text:
 * checks eligibility & quota, persists outbound message (`senderUserId: null`, `pauseAutomation: false`),
 * delivers via `ctx.reply` or outbox adapter, publishes realtime events, and escalates `needsHuman`.
 */
export type TelegramAiAutoReplyOutcome =
  | "replied"
  | "needs_human"
  | "cap_exceeded"
  | "failed"
  | "ineligible"

export async function handleTelegramAiAutoReply(
  input: {
    ctx: {
      chat?: { id: number }
      api: { sendChatAction(chatId: number, action: "typing"): Promise<unknown> }
      reply(
        text: string,
        other?: { reply_markup?: unknown }
      ): Promise<{ message_id: number }>
    }
    store: Store
    customer: Customer
    conversation: InboxConversation | null
    connectionId?: string | null
    text: string
    locale: "en" | "km"
    supportSessionActive?: boolean
    extraButtonRows?: Array<Array<BotButtonSpec>>
    onOutcome?: (outcome: TelegramAiAutoReplyOutcome) => Promise<void> | void
    now?: Date
  },
  deps?: TelegramAiAutoReplyDeps
): Promise<boolean> {
  const now = input.now ?? new Date()
  const chatId = input.ctx.chat?.id
  if (!chatId) return false

  let conversation = input.conversation
  const textIsPaymentClaim = isPaymentTransferClaimText(input.text)

  if (textIsPaymentClaim) {
    if (!shouldRunBotAutomation(conversation, { isCommand: false, now })) {
      await input.onOutcome?.("ineligible")
      return false
    }
    if (!conversation) {
      const findConv =
        deps?.findConversationByChat ?? findStoreConversationByChat
      const ensureConv = deps?.ensureConversation ?? findOrCreateConversation
      try {
        conversation =
          (await findConv(input.store.id, chatId)) ??
          (await ensureConv({
            storeId: input.store.id,
            customerId: input.customer.id,
            channel: "telegram",
            externalChatId: chatId,
            connectionId: input.connectionId ?? null,
          }))
      } catch (error) {
        console.error(
          JSON.stringify({
            scope: "ai-auto-reply",
            event: "ensure_conversation_failed",
            storeId: input.store.id,
            message: redactTelegramSecrets(
              error instanceof Error
                ? error.message
                : "Failed to ensure conversation"
            ),
          })
        )
        await input.onOutcome?.("failed")
        return false
      }
      if (!shouldRunBotAutomation(conversation, { isCommand: false, now })) {
        await input.onOutcome?.("ineligible")
        return false
      }
    }

    const slipLocale = resolvePaymentSlipLocale({
      text: input.text,
      customerLanguageCode: input.customer.languageCode,
      fallbackLocale: input.locale,
    })
    const slipReplyText = getPaymentSlipReply(slipLocale)
    const useOutbox = deps?.useOutboxAdapter
      ? deps.useOutboxAdapter()
      : env.OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED
    const publishEvent = deps?.publishInboxEvent ?? publishInboxEvent
    const pauseConv =
      deps?.pauseConversation ??
      (async (storeId: string, conversationId: string, ts: Date) => {
        await getDb()
          .update(conversations)
          .set({
            status: "pending",
            automationPausedAt: ts,
            automationPauseExpiresAt: null,
            updatedAt: ts,
          })
          .where(
            and(
              eq(conversations.id, conversationId),
              eq(conversations.storeId, storeId)
            )
          )
      })
    const slipCopy = getBotCopy(slipLocale)
    const slipButtonRows: Array<Array<BotButtonSpec>> = [
      [
        {
          text: slipCopy.talkToHumanButton,
          data: "sup:human",
          icon: "profile",
        },
      ],
    ]
    const slipMetadata: Record<string, unknown> = {
      senderType: "system",
      paymentSlipGuard: true,
      paymentSlipSource: "text_claim",
      needsHuman: true,
      ctaAction: "contact_support",
      ...(useOutbox ? { replyCallbackRows: slipButtonRows } : {}),
    }

    let savedSlipMessage: InboxMessage
    let nextSlipConversation: InboxConversation
    if (useOutbox) {
      const persistWithOutbox =
        deps?.persistOutboundMessageWithOutbox ?? createOutboundMessageWithOutbox
      const enqueueOutbox =
        deps?.enqueueChannelOutbound ?? safeEnqueueChannelOutbound
      const created = await persistWithOutbox({
        storeId: input.store.id,
        conversationId: conversation.id,
        senderUserId: null,
        pauseAutomation: true,
        type: "text",
        body: slipReplyText,
        metadata: slipMetadata,
      })
      await enqueueOutbox({
        outboxId: created.outbox.id,
        messageId: created.message.id,
        storeId: input.store.id,
        connectionId: created.outbox.connectionId,
        conversationId: created.conversation.id,
        provider: created.conversation.channel,
      })
      savedSlipMessage = created.message
      nextSlipConversation = created.conversation
    } else {
      const persistMessage = deps?.persistOutboundMessage ?? createOutboundMessage
      const updateStatus =
        deps?.updateDeliveryStatus ?? updateMessageDeliveryStatus
      const created = await persistMessage({
        storeId: input.store.id,
        conversationId: conversation.id,
        senderUserId: null,
        pauseAutomation: true,
        deliveryStatus: "pending",
        type: "text",
        body: slipReplyText,
        metadata: slipMetadata,
      })
      savedSlipMessage = created.message
      nextSlipConversation = created.conversation
      try {
        const slipReplyMarkup = inlineRows(slipButtonRows, {
          config: input.store.botUiConfigJson,
        })
        const sent = await input.ctx.reply(slipReplyText, {
          reply_markup: slipReplyMarkup,
        })
        const updatedMsg = await updateStatus({
          storeId: input.store.id,
          messageId: created.message.id,
          deliveryStatus: "sent",
          providerMessageId: String(sent.message_id),
        }).catch(() => null)
        savedSlipMessage = updatedMsg ?? {
          ...created.message,
          deliveryStatus: "sent",
          providerMessageId: String(sent.message_id),
        }
      } catch (error) {
        const errMsg = redactTelegramSecrets(
          error instanceof Error
            ? error.message
            : "Failed to deliver payment slip reply"
        ).slice(0, 500)
        const failedMsg = await updateStatus({
          storeId: input.store.id,
          messageId: created.message.id,
          deliveryStatus: "failed",
          deliveryError: errMsg,
        }).catch(() => null)
        if (failedMsg) savedSlipMessage = failedMsg
      }
    }

    await pauseConv(input.store.id, nextSlipConversation.id, now).catch(
      () => undefined
    )
    const pausedSlipConversation: InboxConversation = {
      ...nextSlipConversation,
      status: "pending",
      automationPausedAt: now.toISOString(),
      automationPauseExpiresAt: null,
      updatedAt: now.toISOString(),
    }

    publishEvent(input.store.id, {
      type: "inbox.message.created",
      storeId: input.store.id,
      conversationId: pausedSlipConversation.id,
      message: savedSlipMessage,
    })

    const customerLabel = deriveCustomerLabel({
      firstName: input.customer.firstName,
      lastName: input.customer.lastName,
      telegramUsername: pausedSlipConversation.customer.telegramUsername,
      telegramUserId: pausedSlipConversation.customer.telegramUserId,
    })
    await escalateAiNeedsHuman(
      {
        store: input.store,
        conversation: pausedSlipConversation,
        messageId: savedSlipMessage.id,
        customerId: input.customer.id,
        customerLabel,
        customerMessage: input.text,
        now,
      },
      deps
    )
    await input.onOutcome?.("needs_human")
    return true
  }

  const aiClient = resolveAiClient(deps?.aiClient, deps?.apiKey)
  if (!aiClient) {
    await input.onOutcome?.("ineligible")
    return false
  }

  if (
    !isAiAutoReplyEligible(input.store.aiAutoReplyConfigJson, conversation, now, {
      supportSessionActive: input.supportSessionActive,
    })
  ) {
    await input.onOutcome?.("ineligible")
    return false
  }

  if (!conversation) {
    const findConv =
      deps?.findConversationByChat ?? findStoreConversationByChat
    const ensureConv =
      deps?.ensureConversation ?? findOrCreateConversation
    try {
      conversation = await findConv(input.store.id, chatId)
      if (!conversation) {
        conversation = await ensureConv({
          storeId: input.store.id,
          customerId: input.customer.id,
          channel: "telegram",
          externalChatId: chatId,
          connectionId: input.connectionId ?? null,
        })
      }
    } catch (error) {
      console.error(
        JSON.stringify({
          scope: "ai-auto-reply",
          event: "ensure_conversation_failed",
          storeId: input.store.id,
          message: redactTelegramSecrets(
            error instanceof Error ? error.message : "Failed to ensure conversation"
          ),
        })
      )
      await input.onOutcome?.("failed")
      return false
    }

    if (
      !isAiAutoReplyEligible(input.store.aiAutoReplyConfigJson, conversation, now, {
        supportSessionActive: input.supportSessionActive,
      })
    ) {
      await input.onOutcome?.("ineligible")
      return false
    }
  }

  await input.ctx.api.sendChatAction(chatId, "typing").catch(() => undefined)

  let failureReason: "cap_exceeded" | "failed" | null = null
  const generated = await generateAiAutoReply(
    {
      store: input.store,
      conversation,
      chatId,
      customerText: input.text,
      customerLanguageCode: input.customer.languageCode,
      supportSessionActive: input.supportSessionActive,
      onFailure: (reason) => {
        failureReason = reason
      },
      now,
    },
    { ...deps, aiClient }
  )
  if (!generated) {
    await input.onOutcome?.(failureReason ?? "failed")
    return false
  }

  const { reply, paymentSlipEnforced } = generated
  const effectiveCtaAction = paymentSlipEnforced
    ? "contact_support"
    : resolveEffectiveAiCtaAction(reply)
  const copy = getBotCopy(input.locale)
  const combinedButtonRows = selectAiReplyButtonRows({
    reply,
    paymentSlipEnforced,
    storeSlug: input.store.slug,
    miniAppBaseUrl: deps?.miniAppBaseUrl ?? env.MINI_APP_BASE_URL,
    locale: input.locale,
    supportSessionActive: input.supportSessionActive,
    talkToHumanButton: {
      text: copy.talkToHumanButton,
      data: "sup:human",
      icon: "profile",
    },
    endAiChatButton: {
      text: copy.endAiChatButton,
      data: "sup:end",
      icon: "cross",
    },
    extraButtonRows: input.extraButtonRows,
  })
  const useOutbox = deps?.useOutboxAdapter
    ? deps.useOutboxAdapter()
    : env.OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED
  const publishEvent = deps?.publishInboxEvent ?? publishInboxEvent

  const metadata: Record<string, unknown> = {
    senderType: "ai",
    model: AI_REPLY_MODEL,
    needsHuman: reply.needsHuman,
    ctaAction: effectiveCtaAction,
    matchedProductIds: reply.matchedProductIds,
    ...(paymentSlipEnforced ? { paymentSlipGuard: true } : {}),
    ...(useOutbox && combinedButtonRows.length > 0
      ? { replyCallbackRows: combinedButtonRows }
      : {}),
  }

  let savedMessage: InboxMessage
  let nextConversation: InboxConversation

  if (useOutbox) {
    const persistWithOutbox =
      deps?.persistOutboundMessageWithOutbox ?? createOutboundMessageWithOutbox
    const enqueueOutbox =
      deps?.enqueueChannelOutbound ?? safeEnqueueChannelOutbound
    const created = await persistWithOutbox({
      storeId: input.store.id,
      conversationId: conversation.id,
      senderUserId: null,
      pauseAutomation: paymentSlipEnforced,
      type: "text",
      body: reply.replyText,
      metadata,
    })
    await enqueueOutbox({
      outboxId: created.outbox.id,
      messageId: created.message.id,
      storeId: input.store.id,
      connectionId: created.outbox.connectionId,
      conversationId: created.conversation.id,
      provider: created.conversation.channel,
    })
    savedMessage = created.message
    nextConversation = created.conversation
  } else {
    const persistMessage = deps?.persistOutboundMessage ?? createOutboundMessage
    const updateStatus = deps?.updateDeliveryStatus ?? updateMessageDeliveryStatus
    const created = await persistMessage({
      storeId: input.store.id,
      conversationId: conversation.id,
      senderUserId: null,
      pauseAutomation: paymentSlipEnforced,
      deliveryStatus: "pending",
      type: "text",
      body: reply.replyText,
      metadata,
    })
    savedMessage = created.message
    nextConversation = created.conversation

    const replyMarkup =
      combinedButtonRows.length > 0
        ? inlineRows(combinedButtonRows, { config: input.store.botUiConfigJson })
        : undefined
    try {
      const sent = await input.ctx.reply(reply.replyText, {
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      })
      const updatedMsg = await updateStatus({
        storeId: input.store.id,
        messageId: created.message.id,
        deliveryStatus: "sent",
        providerMessageId: String(sent.message_id),
      }).catch(() => null)
      savedMessage = updatedMsg ?? {
        ...created.message,
        deliveryStatus: "sent",
        providerMessageId: String(sent.message_id),
      }
    } catch (error) {
      const errMsg = redactTelegramSecrets(
        error instanceof Error ? error.message : "Failed to deliver AI reply"
      ).slice(0, 500)
      const failedMsg = await updateStatus({
        storeId: input.store.id,
        messageId: created.message.id,
        deliveryStatus: "failed",
        deliveryError: errMsg,
      }).catch(() => null)
      if (failedMsg) {
        savedMessage = failedMsg
      }
    }
  }

  publishEvent(input.store.id, {
    type: "inbox.message.created",
    storeId: input.store.id,
    conversationId: nextConversation.id,
    message: savedMessage,
  })

  if (paymentSlipEnforced) {
    const pauseConv =
      deps?.pauseConversation ??
      (async (storeId: string, conversationId: string, ts: Date) => {
        await getDb()
          .update(conversations)
          .set({
            status: "pending",
            automationPausedAt: ts,
            automationPauseExpiresAt: null,
            updatedAt: ts,
          })
          .where(
            and(
              eq(conversations.id, conversationId),
              eq(conversations.storeId, storeId)
            )
          )
      })
    await pauseConv(input.store.id, nextConversation.id, now).catch(
      () => undefined
    )
    nextConversation = {
      ...nextConversation,
      status: "pending",
      automationPausedAt: now.toISOString(),
      automationPauseExpiresAt: null,
      updatedAt: now.toISOString(),
    }
  }

  if (reply.needsHuman) {
    const customerLabel = deriveCustomerLabel({
      firstName: input.customer.firstName,
      lastName: input.customer.lastName,
      telegramUsername: nextConversation.customer.telegramUsername,
      telegramUserId: nextConversation.customer.telegramUserId,
    })
    await escalateAiNeedsHuman(
      {
        store: input.store,
        conversation: nextConversation,
        messageId: savedMessage.id,
        customerId: input.customer.id,
        customerLabel,
        customerMessage: input.text,
        now,
      },
      deps
    )
    await input.onOutcome?.("needs_human")
  } else {
    publishEvent(input.store.id, {
      type: "inbox.conversation.updated",
      storeId: input.store.id,
      conversation: nextConversation,
    })
    await input.onOutcome?.("replied")
  }

  return true
}

export { formatMinor }
