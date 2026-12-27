import { z } from "zod"

export const CHANNEL_PROVIDERS = [
  "telegram",
  "messenger",
  "instagram",
  "whatsapp",
] as const
export const channelProviderSchema = z.enum(CHANNEL_PROVIDERS)
export type ChannelProvider = z.infer<typeof channelProviderSchema>

export const CONNECTION_STATUSES = [
  "pending",
  "active",
  "degraded",
  "reauth_required",
  "disconnected",
] as const
export const connectionStatusSchema = z.enum(CONNECTION_STATUSES)
export type ConnectionStatus = z.infer<typeof connectionStatusSchema>

export const MESSAGE_KINDS = [
  "text",
  "image",
  "audio",
  "video",
  "file",
  "interactive",
  "unsupported",
] as const
export const messageKindSchema = z.enum(MESSAGE_KINDS)
export type MessageKind = z.infer<typeof messageKindSchema>

export const OUTBOUND_STATUSES = [
  "pending",
  "sending",
  "sent",
  "delivered",
  "read",
  "failed",
  "unknown",
  "blocked",
] as const
export const outboundStatusSchema = z.enum(OUTBOUND_STATUSES)
export type OutboundStatus = z.infer<typeof outboundStatusSchema>

export const MESSAGING_WINDOW_STATUSES = [
  "open",
  "closing_soon",
  "closed",
  "unknown",
] as const
export const messagingWindowStatusSchema = z.enum(MESSAGING_WINDOW_STATUSES)
export type MessagingWindowStatus = z.infer<typeof messagingWindowStatusSchema>

export const messagingWindowStateSchema = z.object({
  status: messagingWindowStatusSchema,
  expiresAt: z.string().nullable(),
  canSend: z.boolean(),
  blockCode: z.string().nullable(),
  blockReason: z.string().nullable(),
})
export type MessagingWindowState = z.infer<typeof messagingWindowStateSchema>

export const channelCapabilitiesSchema = z.object({
  supportedMessageKinds: z.array(messageKindSchema),
  supportsProductCard: z.boolean(),
  supportsDeliveryReceipt: z.boolean(),
  supportsReadReceipt: z.boolean(),
  supportsTyping: z.boolean(),
  supportsHistorySync: z.boolean(),
  supportsNativeStorefront: z.boolean(),
  requiresMessagingWindow: z.boolean(),
})
export type ChannelCapabilities = z.infer<typeof channelCapabilitiesSchema>

const DEFAULT_CAPABILITIES_BY_PROVIDER: Record<
  ChannelProvider,
  ChannelCapabilities
> = {
  telegram: {
    supportedMessageKinds: ["text", "image", "audio", "video", "file", "interactive"],
    supportsProductCard: true,
    supportsDeliveryReceipt: false,
    supportsReadReceipt: false,
    supportsTyping: true,
    supportsHistorySync: false,
    supportsNativeStorefront: true,
    requiresMessagingWindow: false,
  },
  messenger: {
    supportedMessageKinds: ["text", "image", "audio", "video", "file", "interactive"],
    supportsProductCard: true,
    supportsDeliveryReceipt: true,
    supportsReadReceipt: true,
    supportsTyping: true,
    supportsHistorySync: false,
    supportsNativeStorefront: false,
    requiresMessagingWindow: true,
  },
  instagram: {
    supportedMessageKinds: ["text", "image", "audio", "video", "interactive"],
    supportsProductCard: true,
    supportsDeliveryReceipt: false,
    supportsReadReceipt: true,
    supportsTyping: false,
    supportsHistorySync: false,
    supportsNativeStorefront: false,
    requiresMessagingWindow: true,
  },
  whatsapp: {
    supportedMessageKinds: ["text", "image", "audio", "video", "file", "interactive"],
    supportsProductCard: true,
    supportsDeliveryReceipt: true,
    supportsReadReceipt: true,
    supportsTyping: false,
    supportsHistorySync: false,
    supportsNativeStorefront: false,
    requiresMessagingWindow: true,
  },
}

export function getDefaultChannelCapabilities(
  provider: ChannelProvider
): ChannelCapabilities {
  const base = DEFAULT_CAPABILITIES_BY_PROVIDER[provider]
  return {
    ...base,
    supportedMessageKinds: [...base.supportedMessageKinds],
  }
}

export const channelContextSchema = z.object({
  storeId: z.string().uuid(),
  connectionId: z.string().uuid(),
  provider: channelProviderSchema,
  externalAccountId: z.string().min(1),
})
export type ChannelContext = z.infer<typeof channelContextSchema>

export const channelConnectionDtoSchema = z.object({
  id: z.string().uuid(),
  storeId: z.string().uuid(),
  provider: channelProviderSchema,
  externalAccountId: z.string().min(1),
  displayName: z.string().nullable(),
  handle: z.string().nullable(),
  status: connectionStatusSchema,
  capabilitiesVersion: z.number().int().positive(),
  capabilities: channelCapabilitiesSchema,
  metadata: z.record(z.string(), z.unknown()),
  lastWebhookAt: z.string().nullable(),
  lastSyncAt: z.string().nullable(),
  lastErrorCode: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type ChannelConnectionDto = z.infer<typeof channelConnectionDtoSchema>

export const NORMALIZED_ERROR_CATEGORIES = [
  "unauthorized",
  "forbidden_policy",
  "invalid_recipient",
  "unsupported_type",
  "rate_limited",
  "transient_failure",
  "ambiguous_outcome",
  "permanent_failure",
] as const
export const normalizedErrorCategorySchema = z.enum(NORMALIZED_ERROR_CATEGORIES)
export type NormalizedErrorCategory = z.infer<
  typeof normalizedErrorCategorySchema
>

export const normalizedSendErrorSchema = z.object({
  category: normalizedErrorCategorySchema,
  code: z.string().min(1),
  message: z.string().min(1),
  retryable: z.boolean(),
  retryAfterSeconds: z.number().int().nonnegative().nullable(),
  providerCode: z.string().nullable(),
  requiresReauth: z.boolean(),
})
export type NormalizedSendError = z.infer<typeof normalizedSendErrorSchema>

export const sendResultSchema = z.object({
  ok: z.boolean(),
  status: outboundStatusSchema,
  providerMessageId: z.string().nullable(),
  acceptedAt: z.string().nullable(),
  error: normalizedSendErrorSchema.nullable(),
})
export type SendResult = z.infer<typeof sendResultSchema>

export const normalizedAttachmentSchema = z.object({
  kind: z.enum(["image", "audio", "video", "file"]),
  externalMediaId: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  mimeType: z.string().nullable(),
  byteSize: z.number().int().nonnegative().nullable(),
  filename: z.string().nullable(),
})
export type NormalizedAttachment = z.infer<typeof normalizedAttachmentSchema>

export const normalizedActorSchema = z.object({
  externalUserId: z.string().min(1),
  username: z.string().nullable(),
  displayName: z.string().nullable(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  locale: z.string().nullable(),
})
export type NormalizedActor = z.infer<typeof normalizedActorSchema>

const normalizedEventBaseSchema = z.object({
  provider: channelProviderSchema,
  storeId: z.string().uuid(),
  connectionId: z.string().uuid(),
  dedupeKey: z.string().min(1),
  providerEventAt: z.string().nullable(),
  receivedAt: z.string(),
  providerMetadata: z.record(z.string(), z.unknown()).default({}),
})

export const normalizedChannelEventSchema = z.discriminatedUnion("kind", [
  normalizedEventBaseSchema.extend({
    kind: z.literal("message"),
    externalThreadId: z.string().min(1),
    externalMessageId: z.string().min(1),
    replyToExternalMessageId: z.string().nullable(),
    actor: normalizedActorSchema,
    messageKind: messageKindSchema,
    text: z.string().nullable(),
    attachments: z.array(normalizedAttachmentSchema).default([]),
  }),
  normalizedEventBaseSchema.extend({
    kind: z.literal("echo"),
    externalThreadId: z.string().min(1),
    externalMessageId: z.string().min(1),
    externalRecipientId: z.string().nullable(),
    messageKind: messageKindSchema,
    text: z.string().nullable(),
    attachments: z.array(normalizedAttachmentSchema).default([]),
  }),
  normalizedEventBaseSchema.extend({
    kind: z.literal("delivery_receipt"),
    externalThreadId: z.string().min(1),
    externalMessageIds: z.array(z.string().min(1)),
    watermarkAt: z.string().nullable(),
  }),
  normalizedEventBaseSchema.extend({
    kind: z.literal("read_receipt"),
    externalThreadId: z.string().min(1),
    externalMessageIds: z.array(z.string().min(1)),
    watermarkAt: z.string().nullable(),
  }),
  normalizedEventBaseSchema.extend({
    kind: z.literal("postback"),
    externalThreadId: z.string().min(1),
    externalEventId: z.string().min(1),
    actor: normalizedActorSchema,
    payload: z.string(),
    title: z.string().nullable(),
  }),
  normalizedEventBaseSchema.extend({
    kind: z.literal("comment"),
    externalCommentId: z.string().min(1),
    externalPostId: z.string().nullable(),
    externalParentCommentId: z.string().nullable(),
    actor: normalizedActorSchema,
    text: z.string(),
    isHidden: z.boolean().default(false),
  }),
  normalizedEventBaseSchema.extend({
    kind: z.literal("account_lifecycle"),
    externalAccountId: z.string().min(1),
    lifecycleEvent: z.enum([
      "connected",
      "reauth_required",
      "disconnected",
      "permissions_changed",
    ]),
    reason: z.string().nullable(),
  }),
  normalizedEventBaseSchema.extend({
    kind: z.literal("unsupported"),
    externalThreadId: z.string().nullable(),
    rawEventType: z.string().min(1),
    reason: z.string().nullable(),
  }),
])
export type NormalizedChannelEvent = z.infer<typeof normalizedChannelEventSchema>

export const outboundAttachmentRefSchema = z.object({
  id: z.string().uuid(),
  objectKey: z.string().min(1),
  mimeType: z.string().min(1),
  byteSize: z.number().int().nonnegative(),
  providerMediaId: z.string().nullable(),
})
export type OutboundAttachmentRef = z.infer<typeof outboundAttachmentRefSchema>

export const outboundMessagePayloadSchema = z.object({
  messageId: z.string().uuid(),
  conversationId: z.string().uuid(),
  storeId: z.string().uuid(),
  connectionId: z.string().uuid(),
  externalThreadId: z.string().min(1),
  kind: messageKindSchema,
  body: z.string().nullable(),
  attachments: z.array(outboundAttachmentRefSchema).default([]),
  replyToProviderMessageId: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).default({}),
})
export type OutboundMessagePayload = z.infer<typeof outboundMessagePayloadSchema>

export interface ChannelAdapter {
  readonly provider: ChannelProvider
  capabilities(ctx: ChannelContext): Promise<ChannelCapabilities>
  normalizeEvent(
    ctx: ChannelContext,
    verifiedEvent: unknown
  ): Promise<NormalizedChannelEvent[]>
  send(
    ctx: ChannelContext,
    message: OutboundMessagePayload
  ): Promise<SendResult>
}

export interface ChannelWebhookVerifier {
  readonly provider: ChannelProvider
  verifySignature(input: {
    headers: Record<string, string | string[] | undefined>
    rawBody: Buffer | string
    secretOrToken: string
  }): Promise<boolean>
}

export const PLAN_MAX_CONNECTIONS_PER_PROVIDER = {
  free: 1,
  starter: 2,
  growth: 5,
  pro: 20,
} as const
export type ChannelEntitlementPlan = keyof typeof PLAN_MAX_CONNECTIONS_PER_PROVIDER

export function resolveMaxConnectionsPerProvider(
  plan: string | null | undefined,
  overridesJson?: Record<string, unknown> | null
): number {
  const override = overridesJson?.maxConnectionsPerProvider
  if (typeof override === "number" && Number.isInteger(override) && override >= 1) {
    return override
  }
  if (
    plan &&
    Object.prototype.hasOwnProperty.call(PLAN_MAX_CONNECTIONS_PER_PROVIDER, plan)
  ) {
    return PLAN_MAX_CONNECTIONS_PER_PROVIDER[plan as ChannelEntitlementPlan]
  }
  return PLAN_MAX_CONNECTIONS_PER_PROVIDER.free
}

export const channelEntitlementSummarySchema = z.object({
  plan: z.enum(["free", "starter", "growth", "pro"]),
  maxConnectionsPerProvider: z.number().int().positive(),
  activeCountsByProvider: z
    .record(channelProviderSchema, z.number().int().nonnegative())
    .optional(),
})
export type ChannelEntitlementSummary = z.infer<
  typeof channelEntitlementSummarySchema
>

export const messengerConnectResponseSchema = z.object({
  authorizationUrl: z.string().url(),
  state: z.string().min(1),
})
export type MessengerConnectResponse = z.infer<
  typeof messengerConnectResponseSchema
>

export const messengerPageOptionSchema = z.object({
  pageId: z.string().min(1),
  name: z.string().min(1),
  category: z.string().nullable().optional(),
  pictureUrl: z.string().nullable().optional(),
  alreadyConnectedToStoreId: z.string().uuid().nullable().optional(),
})
export type MessengerPageOption = z.infer<typeof messengerPageOptionSchema>

export const messengerSelectPageBodySchema = z.object({
  selectionToken: z.string().min(16).max(4000),
  pageId: z.string().min(1).max(128),
})
export type MessengerSelectPageBody = z.infer<
  typeof messengerSelectPageBodySchema
>

export const instagramConnectResponseSchema = messengerConnectResponseSchema
export type InstagramConnectResponse = z.infer<
  typeof instagramConnectResponseSchema
>

export const instagramAccountOptionSchema = z.object({
  instagramAccountId: z.string().min(1),
  username: z.string().nullable().optional(),
  name: z.string().min(1),
  pictureUrl: z.string().nullable().optional(),
  linkedPageId: z.string().min(1),
  linkedPageName: z.string().min(1),
  alreadyConnectedToStoreId: z.string().uuid().nullable().optional(),
})
export type InstagramAccountOption = z.infer<
  typeof instagramAccountOptionSchema
>

export const instagramSelectAccountBodySchema = z.object({
  selectionToken: z.string().min(16).max(4000),
  instagramAccountId: z.string().min(1).max(128),
})
export type InstagramSelectAccountBody = z.infer<
  typeof instagramSelectAccountBodySchema
>

export interface ChannelOnboardingPort {
  readonly provider: ChannelProvider
  createAuthorizationUrl(input: {
    storeId: string
    userId: string
    state: string
    redirectUri: string
  }): Promise<{ url: string }>
  completeAuthorization(input: {
    storeId: string
    userId: string
    code: string
    redirectUri: string
  }): Promise<{
    externalAccountId: string
    displayName: string | null
    handle: string | null
    scopes: string[]
    tokenExpiresAt: string | null
  }>
}
