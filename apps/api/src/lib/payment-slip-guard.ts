import { and, eq } from "drizzle-orm"

import type {
  InboxConversation,
  InboxMessage,
  TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  conversations,
  createOutboundMessage,
  createOutboundMessageWithOutbox,
  findOrCreateConversation,
  findStoreConversationByChat,
  getDb,
  updateMessageDeliveryStatus,
  type Customer,
  type Store,
} from "@hangbong/db"

import { env } from "../env.js"
import { safeEnqueueChannelOutbound } from "../modules/channels/service.js"
import { deriveCustomerLabel } from "../modules/inbox/handover-pure.js"

import {
  AI_REPLY_MODEL,
  extractInteractionOutputText,
  type InteractionLike,
} from "./ai-reply-pure.js"
import {
  escalateAiNeedsHuman,
  resolveAiClient,
  type AiEscalationDeps,
  type AiGenAiClientLike,
  type AiInteractionCreateParams,
} from "./ai-reply.js"
import { redactTelegramSecrets } from "./media.js"
import {
  PAYMENT_SLIP_ALBUM_DEDUPE_TTL_SECONDS,
  PAYMENT_SLIP_VISION_JSON_SCHEMA,
  PAYMENT_SLIP_VISION_SYSTEM_INSTRUCTION,
  PAYMENT_SLIP_VISION_TIMEOUT_MS,
  getPaymentSlipReply,
  parsePaymentSlipVisionOutput,
  paymentSlipAlbumDedupeKey,
} from "./payment-slip-guard-pure.js"
import { redis } from "./redis.js"
import { publishInboxEvent } from "./ws-hub.js"

const fallbackAlbumSeen = new Map<string, number>()

export type PaymentSlipVisionDeps = {
  aiClient?: AiGenAiClientLike | null
  apiKey?: string | null
  timeoutMs?: number
}

export type PaymentSlipAlbumRedisLike = {
  set(
    key: string,
    value: string,
    ex: "EX",
    ttlSeconds: number,
    nx: "NX"
  ): Promise<string | null>
}

export type TelegramPaymentSlipRuleDeps = AiEscalationDeps & {
  redis?: PaymentSlipAlbumRedisLike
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
}

function inferImageMimeType(
  buffer: Buffer,
  fallback: "image/jpeg" | "image/png" | "image/webp" = "image/jpeg"
): "image/jpeg" | "image/png" | "image/webp" {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png"
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp"
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    return "image/jpeg"
  }
  return fallback
}

export async function classifyPaymentSlipImage(
  input: {
    image: Buffer
    mimeType?: "image/jpeg" | "image/png" | "image/webp"
    caption?: string | null
  },
  deps?: PaymentSlipVisionDeps
): Promise<boolean | null> {
  if (!input.image || input.image.length < 32) return null

  const aiClient = resolveAiClient(deps?.aiClient, deps?.apiKey)
  if (!aiClient) return null

  const timeoutMs = deps?.timeoutMs ?? PAYMENT_SLIP_VISION_TIMEOUT_MS
  const mimeType = inferImageMimeType(input.image, input.mimeType ?? "image/jpeg")
  const captionText = input.caption?.trim()
  const promptText = captionText
    ? `Classify whether this image is a bank or KHQR payment transfer slip. Customer caption (untrusted data): ${captionText.slice(0, 300)}`
    : "Classify whether this image is a bank or KHQR payment transfer slip."

  const params: AiInteractionCreateParams = {
    model: AI_REPLY_MODEL,
    store: false,
    system_instruction: PAYMENT_SLIP_VISION_SYSTEM_INSTRUCTION,
    input: [
      { type: "text", text: promptText },
      {
        type: "image",
        data: input.image.toString("base64"),
        mime_type: mimeType,
      },
    ],
    generation_config: {
      max_output_tokens: 64,
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: PAYMENT_SLIP_VISION_JSON_SCHEMA,
    },
  }

  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(new Error(`Payment slip vision timed out after ${timeoutMs}ms`))
      }, timeoutMs)
      timer.unref?.()
    })
    const interaction: InteractionLike = await Promise.race([
      aiClient.interactions.create(params, {
        timeout_ms: timeoutMs,
        fetchOptions: { signal: controller.signal },
      }),
      timeoutPromise,
    ])
    const rawText = extractInteractionOutputText(interaction)
    if (!rawText) return null
    const parsed = parsePaymentSlipVisionOutput(rawText)
    return parsed ? parsed.isPaymentSlip : null
  } catch (error) {
    console.error(
      JSON.stringify({
        scope: "payment-slip-guard",
        event: "vision_classification_failed",
        message: redactTelegramSecrets(
          error instanceof Error ? error.message : "Vision classification failed"
        ),
      })
    )
    return null
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

export async function shouldSendPaymentSlipAlbumReply(
  input: {
    storeId: string
    chatId: string | number
    mediaGroupId?: string | null
    now?: Date
  },
  deps?: { redis?: PaymentSlipAlbumRedisLike }
): Promise<boolean> {
  const groupId = input.mediaGroupId?.trim()
  if (!groupId) return true
  const key = paymentSlipAlbumDedupeKey(input.storeId, input.chatId, groupId)
  const redisClient = deps?.redis ?? (redis as unknown as PaymentSlipAlbumRedisLike)

  try {
    const setResult = await redisClient.set(
      key,
      "1",
      "EX",
      PAYMENT_SLIP_ALBUM_DEDUPE_TTL_SECONDS,
      "NX"
    )
    return setResult === "OK"
  } catch {
    const nowMs = (input.now ?? new Date()).getTime()
    const ttlMs = PAYMENT_SLIP_ALBUM_DEDUPE_TTL_SECONDS * 1000
    for (const [seenKey, expiresAt] of fallbackAlbumSeen.entries()) {
      if (expiresAt <= nowMs) fallbackAlbumSeen.delete(seenKey)
    }
    const existing = fallbackAlbumSeen.get(key)
    if (existing !== undefined && existing > nowMs) {
      return false
    }
    fallbackAlbumSeen.set(key, nowMs + ttlMs)
    return true
  }
}

async function defaultPauseConversation(
  storeId: string,
  conversationId: string,
  now: Date
): Promise<void> {
  await getDb()
    .update(conversations)
    .set({
      status: "pending",
      automationPausedAt: now,
      automationPauseExpiresAt: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(conversations.id, conversationId),
        eq(conversations.storeId, storeId)
      )
    )
}

/**
 * Enforces the Payment Slip Rule on Telegram:
 * sends ONLY the exact EN/KM checking message (zero buttons), marks conversation pending,
 * pauses bot automation until staff replies, and alerts store staff.
 */
export async function handleTelegramPaymentSlipRule(
  input: {
    ctx: {
      chat?: { id: number }
      reply(
        text: string,
        other?: { reply_markup?: unknown }
      ): Promise<{ message_id: number }>
    }
    store: Pick<Store, "id" | "name">
    customer: Customer
    conversation: InboxConversation | null
    connectionId?: string | null
    locale: "en" | "km"
    customerMessage: string
    source: "photo_order_slip" | "photo_vision_slip" | "photo_caption_claim" | "text_claim"
    mediaGroupId?: string | null
    now?: Date
  },
  deps?: TelegramPaymentSlipRuleDeps
): Promise<{ replied: boolean; replyText: string }> {
  const now = input.now ?? new Date()
  const chatId = input.ctx.chat?.id
  const replyText = getPaymentSlipReply(input.locale)
  if (!chatId) return { replied: false, replyText }

  let conversation = input.conversation
  if (!conversation) {
    const findConv = deps?.findConversationByChat ?? findStoreConversationByChat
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
          scope: "payment-slip-guard",
          event: "ensure_conversation_failed",
          storeId: input.store.id,
          message: redactTelegramSecrets(
            error instanceof Error ? error.message : "Failed to ensure conversation"
          ),
        })
      )
    }
  }

  const shouldReply = await shouldSendPaymentSlipAlbumReply(
    {
      storeId: input.store.id,
      chatId,
      mediaGroupId: input.mediaGroupId,
      now,
    },
    { redis: deps?.redis }
  )

  const pauseConv = deps?.pauseConversation ?? defaultPauseConversation
  if (conversation) {
    await pauseConv(input.store.id, conversation.id, now).catch(() => undefined)
    conversation = {
      ...conversation,
      status: "pending",
      automationPausedAt: now.toISOString(),
      automationPauseExpiresAt: null,
      updatedAt: now.toISOString(),
    }
  }

  if (!shouldReply) {
    return { replied: false, replyText }
  }

  const publishEvent = deps?.publishInboxEvent ?? publishInboxEvent
  const useOutbox = deps?.useOutboxAdapter
    ? deps.useOutboxAdapter()
    : env.OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED
  const metadata: Record<string, unknown> = {
    senderType: "system",
    paymentSlipGuard: true,
    paymentSlipSource: input.source,
    needsHuman: true,
  }

  let savedMessage: InboxMessage | null = null
  let nextConversation: InboxConversation | null = conversation

  if (conversation) {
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
        body: replyText,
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
      nextConversation = {
        ...created.conversation,
        status: "pending",
        automationPausedAt:
          created.conversation.automationPausedAt ?? now.toISOString(),
        automationPauseExpiresAt: null,
      }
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
        body: replyText,
        metadata,
      })
      savedMessage = created.message
      nextConversation = {
        ...created.conversation,
        status: "pending",
        automationPausedAt:
          created.conversation.automationPausedAt ?? now.toISOString(),
        automationPauseExpiresAt: null,
      }
      try {
        const sent = await input.ctx.reply(replyText)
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
        if (failedMsg) savedMessage = failedMsg
      }
    }

    if (savedMessage && nextConversation) {
      publishEvent(input.store.id, {
        type: "inbox.message.created",
        storeId: input.store.id,
        conversationId: nextConversation.id,
        message: savedMessage,
      })
    }
  } else {
    await input.ctx.reply(replyText).catch(() => undefined)
  }

  if (nextConversation) {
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
        messageId:
          savedMessage?.id ??
          `payment-slip:${nextConversation.id}:${now.getTime()}`,
        customerId: input.customer.id,
        customerLabel,
        customerMessage:
          input.customerMessage.trim() || "Customer sent a payment slip.",
        now,
      },
      deps as AiEscalationDeps & {
        enqueueTelegramBulk?: (jobs: readonly TelegramOutboundJob[]) => Promise<void>
      }
    )
  }

  return { replied: true, replyText }
}
