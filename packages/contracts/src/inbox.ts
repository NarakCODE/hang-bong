import { z } from "zod"

import {
  CHANNEL_PROVIDERS,
  OUTBOUND_STATUSES,
  channelCapabilitiesSchema,
  channelProviderSchema,
  connectionStatusSchema,
  messagingWindowStateSchema,
} from "./channels.js"

export const RESERVED_INBOX_SLASH_COMMANDS = [
  "khqr",
  "item",
  "order",
  "km",
  "en",
] as const
export type ReservedInboxSlashCommand =
  (typeof RESERVED_INBOX_SLASH_COMMANDS)[number]

export const INBOX_HANDOVER_TTL_MS = 45 * 60 * 1000

export const PLAN_INBOX_RETENTION_DAYS = {
  free: 14,
  starter: 30,
  growth: 90,
  pro: 365,
} as const
export type InboxRetentionPlan = keyof typeof PLAN_INBOX_RETENTION_DAYS

export const CONVERSATION_CHANNELS = CHANNEL_PROVIDERS
export const conversationChannelSchema = z.enum(CONVERSATION_CHANNELS)
export type ConversationChannel = z.infer<typeof conversationChannelSchema>

export const CONVERSATION_STATUSES = ["open", "pending", "resolved"] as const
export const conversationStatusSchema = z.enum(CONVERSATION_STATUSES)
export type ConversationStatus = z.infer<typeof conversationStatusSchema>

export const MESSAGE_DIRECTIONS = ["inbound", "outbound", "system"] as const
export const messageDirectionSchema = z.enum(MESSAGE_DIRECTIONS)
export type MessageDirection = z.infer<typeof messageDirectionSchema>

export const MESSAGE_TYPES = [
  "text",
  "image",
  "product_card",
  "payment_request",
  "receipt",
] as const
export const messageTypeSchema = z.enum(MESSAGE_TYPES)
export type MessageType = z.infer<typeof messageTypeSchema>

export const MESSAGE_DELIVERY_STATUSES = OUTBOUND_STATUSES
export const messageDeliveryStatusSchema = z.enum(MESSAGE_DELIVERY_STATUSES)
export type MessageDeliveryStatus = z.infer<typeof messageDeliveryStatusSchema>

export const ATTACHMENT_PROCESSING_STATES = [
  "pending",
  "ready",
  "failed",
] as const
export const attachmentProcessingStateSchema = z.enum(
  ATTACHMENT_PROCESSING_STATES
)
export type AttachmentProcessingState = z.infer<
  typeof attachmentProcessingStateSchema
>

export const inboxAttachmentSchema = z.object({
  id: z.string().uuid(),
  storeId: z.string().uuid(),
  messageId: z.string().uuid().nullable(),
  objectKey: z.string(),
  mimeType: z.string(),
  byteSize: z.number().int().nonnegative(),
  telegramFileId: z.string().nullable(),
  providerMediaId: z.string().nullable().optional(),
  processingState: attachmentProcessingStateSchema.optional(),
  createdAt: z.string(),
})
export type InboxAttachment = z.infer<typeof inboxAttachmentSchema>

export const inboxMessageSchema = z.object({
  id: z.string().uuid(),
  seq: z.number().int().min(1),
  storeId: z.string().uuid(),
  conversationId: z.string().uuid(),
  connectionId: z.string().uuid().nullable().optional(),
  direction: messageDirectionSchema,
  type: messageTypeSchema,
  body: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  senderUserId: z.string().uuid().nullable(),
  providerMessageId: z.string().nullable(),
  deliveryStatus: messageDeliveryStatusSchema,
  deliveryError: z.string().nullable(),
  normalizedErrorCode: z.string().nullable().optional(),
  providerSentAt: z.string().nullable().optional(),
  providerDeliveredAt: z.string().nullable().optional(),
  providerReadAt: z.string().nullable().optional(),
  attachments: z.array(inboxAttachmentSchema).default([]),
  createdAt: z.string(),
})
export type InboxMessage = z.infer<typeof inboxMessageSchema>

export const inboxConversationCustomerSchema = z.object({
  id: z.string().uuid(),
  telegramUserId: z.number().int().nullable(),
  telegramUsername: z.string().nullable(),
  externalUserId: z.string().nullable().optional(),
  handle: z.string().nullable().optional(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  phone: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  languageCode: z.string().nullable(),
})
export type InboxConversationCustomer = z.infer<
  typeof inboxConversationCustomerSchema
>

export const inboxConversationSchema = z.object({
  id: z.string().uuid(),
  storeId: z.string().uuid(),
  customerId: z.string().uuid(),
  channel: conversationChannelSchema,
  externalChatId: z.number().int().nullable(),
  connectionId: z.string().uuid().nullable().optional(),
  contactId: z.string().uuid().nullable().optional(),
  externalThreadId: z.string().nullable().optional(),
  lastInboundAt: z.string().nullable().optional(),
  policyWindowExpiresAt: z.string().nullable().optional(),
  connectionStatus: connectionStatusSchema.nullable().optional(),
  capabilities: channelCapabilitiesSchema.optional(),
  messagingWindow: messagingWindowStateSchema.optional(),
  status: conversationStatusSchema,
  automationPausedAt: z.string().nullable(),
  automationPauseExpiresAt: z.iso.datetime().nullable().optional(),
  automationPausedBy: z.string().uuid().nullable(),
  lastMessageSeq: z.number().int().nonnegative(),
  lastMessagePreview: z.string().nullable(),
  lastMessageAt: z.string().nullable(),
  customer: inboxConversationCustomerSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type InboxConversation = z.infer<typeof inboxConversationSchema>

export const inboxConversationItemSchema = inboxConversationSchema.extend({
  unreadCount: z.number().int().nonnegative(),
  lastReadSeq: z.number().int().nonnegative().optional(),
})
export type InboxConversationItem = z.infer<typeof inboxConversationItemSchema>

export const inboxConversationListMetaSchema = z.object({
  hasMore: z.boolean(),
  nextCursor: z.string().nullable(),
  unreadTotal: z.number().int().nonnegative(),
})
export type InboxConversationListMeta = z.infer<
  typeof inboxConversationListMetaSchema
>

export const inboxMessageListMetaSchema = z.object({
  hasMore: z.boolean(),
  nextBeforeSeq: z.number().int().positive().nullable(),
  latestSeq: z.number().int().nonnegative(),
  truncated: z.boolean().optional(),
})
export type InboxMessageListMeta = z.infer<typeof inboxMessageListMetaSchema>

export const inboxQuickReplySchema = z.object({
  id: z.string().uuid(),
  storeId: z.string().uuid(),
  shortcut: z.string(),
  title: z.string(),
  bodyEn: z.string(),
  bodyKm: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type InboxQuickReply = z.infer<typeof inboxQuickReplySchema>

export const inboxEntryKitSchema = z.object({
  storeId: z.string().uuid(),
  botUsername: z.string().nullable(),
  deepLink: z.string().nullable(),
  qrPayload: z.string().nullable(),
  botConnected: z.boolean(),
})
export type InboxEntryKit = z.infer<typeof inboxEntryKitSchema>

export const conversationListQuerySchema = z.object({
  status: conversationStatusSchema.optional(),
  provider: channelProviderSchema.optional(),
  connectionId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  cursor: z.string().min(1).max(256).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})
export type ConversationListQuery = z.infer<typeof conversationListQuerySchema>

export const messageListQuerySchema = z
  .object({
    beforeSeq: z.coerce.number().int().positive().optional(),
    afterSeq: z.coerce.number().int().nonnegative().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine(
    (data) => !(data.beforeSeq !== undefined && data.afterSeq !== undefined),
    {
      message: "beforeSeq and afterSeq cannot both be specified",
    }
  )
export type MessageListQuery = z.infer<typeof messageListQuerySchema>

export const sendInboxMessageBodySchema = z
  .object({
    type: z.enum(["text", "image"]).default("text"),
    body: z.string().trim().max(4000).optional(),
    attachmentIds: z.array(z.string().uuid()).max(5).optional(),
    clientMessageId: z.string().uuid().optional(),
  })
  .refine(
    (data) => {
      const hasBody = typeof data.body === "string" && data.body.length > 0
      const hasAttachments =
        Array.isArray(data.attachmentIds) && data.attachmentIds.length > 0
      if (data.type === "image") {
        return hasAttachments
      }
      return hasBody || hasAttachments
    },
    {
      message:
        "Message must contain body text or at least one attachment for image messages",
    }
  )
export type SendInboxMessageBody = z.infer<typeof sendInboxMessageBodySchema>

export const patchConversationBodySchema = z
  .object({
    status: conversationStatusSchema.optional(),
    automationPaused: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.status !== undefined || data.automationPaused !== undefined,
    {
      message: "At least one field must be provided",
    }
  )
export type PatchConversationBody = z.infer<typeof patchConversationBodySchema>

export const markConversationReadBodySchema = z.object({
  lastReadSeq: z.number().int().nonnegative().optional(),
})
export type MarkConversationReadBody = z.infer<
  typeof markConversationReadBodySchema
>

const RESERVED_INBOX_SLASH_COMMAND_SET = new Set<string>(
  RESERVED_INBOX_SLASH_COMMANDS
)

const quickReplyShortcutSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/^\/+/, "").toLowerCase())
  .pipe(
    z
      .string()
      .min(1)
      .max(32)
      .regex(
        /^[a-z0-9][a-z0-9_-]*$/,
        "Shortcut must start with a letter or digit and contain only lowercase letters, numbers, '-' or '_'"
      )
      .refine((value) => !RESERVED_INBOX_SLASH_COMMAND_SET.has(value), {
        message:
          "Shortcut cannot use reserved slash commands (khqr, item, order, km, en)",
      })
  )

export const quickReplyBodySchema = z
  .object({
    shortcut: quickReplyShortcutSchema,
    title: z.string().trim().min(1).max(80),
    bodyEn: z.string().trim().max(2000).default(""),
    bodyKm: z.string().trim().max(2000).default(""),
  })
  .refine((data) => data.bodyEn.length > 0 || data.bodyKm.length > 0, {
    message: "At least one of bodyEn or bodyKm is required",
  })
export type QuickReplyBody = z.infer<typeof quickReplyBodySchema>

export const quickReplyPatchSchema = z
  .object({
    shortcut: quickReplyShortcutSchema.optional(),
    title: z.string().trim().min(1).max(80).optional(),
    bodyEn: z.string().trim().max(2000).optional(),
    bodyKm: z.string().trim().max(2000).optional(),
  })
  .refine(
    (data) =>
      data.shortcut !== undefined ||
      data.title !== undefined ||
      data.bodyEn !== undefined ||
      data.bodyKm !== undefined,
    {
      message: "At least one field must be provided",
    }
  )
export type QuickReplyPatch = z.infer<typeof quickReplyPatchSchema>
