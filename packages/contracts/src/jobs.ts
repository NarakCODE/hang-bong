import { z } from "zod"

import { botIconKeySchema } from "./bot-icons.js"
import { channelProviderSchema } from "./channels.js"

export const QUEUE_NAMES = {
  telegramOutbound: "telegram-outbound",
  channelInbound: "channel-inbound",
  channelOutbound: "channel-outbound",
  reservationExpiry: "reservation-expiry",
  khqrPoller: "khqr-poller",
  paywayReconcile: "payway-reconcile",
  dailyOpsSummary: "daily-ops-summary",
  growthScheduler: "growth-scheduler",
  webhookDelivery: "webhook-delivery",
  subscriptionLifecycle: "subscription-lifecycle",
  orderReviewPrompt: "order-review-prompt",
} as const

const replyButtonSchema = z
  .object({
    text: z.string().min(1).max(64),
    callbackData: z.string().min(1).max(64).optional(),
    webAppUrl: z.string().url().max(2000).optional(),
    iconKey: botIconKeySchema.optional(),
    iconCustomEmojiId: z.string().trim().regex(/^\d+$/).max(32).optional(),
    style: z.enum(["primary", "success", "danger"]).optional(),
  })
  .refine((btn) => Boolean(btn.callbackData) !== Boolean(btn.webAppUrl), {
    message: "Reply button requires either callbackData or webAppUrl",
  })

const replyUrlButtonSchema = z.object({
  text: z.string().min(1).max(64),
  url: z.string().url().max(2000),
  iconKey: botIconKeySchema.optional(),
  iconCustomEmojiId: z.string().trim().regex(/^\d+$/).max(32).optional(),
  style: z.enum(["primary", "success", "danger"]).optional(),
})

export const telegramOutboundJobSchema = z.object({
  groupKey: z.uuid(),
  storeId: z.uuid(),
  chatId: z.number().int(),
  kind: z.enum(["text", "photo", "digital_keys", "channel_product_sync"]),
  text: z.string().max(4000).optional(),
  parseMode: z.enum(["HTML"]).optional(),
  orderId: z.uuid().optional(),
  productId: z.uuid().optional(),
  photoFileId: z.string().max(256).optional(),
  photoUrl: z.string().url().max(2000).optional(),
  photoCacheUrl: z.string().min(1).max(2000).optional(),
  photoBase64: z.string().max(8_000_000).optional(),
  inboxMessageId: z.uuid().optional(),
  conversationId: z.uuid().optional(),
  attachmentObjectKey: z.string().max(512).optional(),
  broadcastId: z.uuid().optional(),
  broadcastRecipientId: z.uuid().optional(),
  replyRows: z.array(z.array(replyButtonSchema).max(8)).max(8).optional(),
  replyUrlButtons: z.array(replyUrlButtonSchema).max(8).optional(),
})

export type TelegramOutboundJob = z.infer<typeof telegramOutboundJobSchema>

export const channelInboundJobSchema = z.object({
  inboundEventId: z.uuid(),
  storeId: z.uuid(),
  connectionId: z.uuid(),
  provider: channelProviderSchema,
})
export type ChannelInboundJob = z.infer<typeof channelInboundJobSchema>

export const channelOutboundJobSchema = z.object({
  outboxId: z.uuid(),
  messageId: z.uuid(),
  storeId: z.uuid(),
  connectionId: z.uuid(),
  conversationId: z.uuid(),
  provider: channelProviderSchema,
})
export type ChannelOutboundJob = z.infer<typeof channelOutboundJobSchema>

export const reservationSweepJobSchema = z.object({
  limit: z.number().int().min(1).max(200).default(50),
})

export const khqrPollJobSchema = z.object({
  limit: z.number().int().min(1).max(100).default(25),
})

export const paywayReconcileJobSchema = z.object({
  limit: z.number().int().min(1).max(100).default(25),
  olderThanMs: z.number().int().min(0).default(120_000),
})

export const dailyOpsSummaryJobSchema = z.object({
  lookbackHours: z.number().int().min(1).max(168).default(24),
})

export const growthSchedulerJobSchema = z.object({
  limit: z.number().int().min(1).max(200).default(50),
})

export const webhookDeliveryJobSchema = z.object({
  deliveryId: z.string().uuid(),
  storeId: z.string().uuid(),
  webhookId: z.string().uuid(),
})
export type WebhookDeliveryJob = z.infer<typeof webhookDeliveryJobSchema>

export const subscriptionLifecycleJobSchema = z.object({
  limit: z.number().int().min(1).max(200).default(100),
})
export type SubscriptionLifecycleJob = z.infer<
  typeof subscriptionLifecycleJobSchema
>

export const orderReviewPromptJobSchema = z.object({
  storeId: z.uuid(),
  orderId: z.uuid(),
  customerId: z.uuid(),
})
export type OrderReviewPromptJob = z.infer<typeof orderReviewPromptJobSchema>
