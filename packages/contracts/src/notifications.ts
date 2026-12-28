import { z } from "zod"

import { channelConnectionDtoSchema } from "./channels.js"
import { paymentRequestSchema } from "./chat-commerce.js"
import {
  inboxConversationSchema,
  inboxMessageSchema,
  messageDeliveryStatusSchema,
} from "./inbox.js"
import {
  liveBuyerMergedCartSchema,
  liveCommentCaptureSchema,
  liveSessionSchema,
} from "./live-selling.js"

export const NOTIFICATION_TYPES = [
  "order.created",
  "order.awaiting_verification",
  "order.paid",
  "order.expired",
  "payment_proof.submitted",
  "inventory.low_stock",
  "team.invite_accepted",
  "inbox.needs_human",
  "kyc.submitted",
  "kyc.approved",
  "kyc.rejected",
  "subscription.payment_submitted",
  "subscription.upgrade_requested",
  "subscription.approved",
  "subscription.rejected",
  "subscription.expiring_soon",
  "subscription.past_due",
  "subscription.expired",
  "store.suspended",
  "store.reactivated",
  "user.registration_pending",
  "auth.new_login",
  "live_comment.captured",
  "planned_post.reminder",
  "planned_post.stopped",
  "system.announcement",
] as const

export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES)
export type NotificationType = z.infer<typeof notificationTypeSchema>

export const NOTIFICATION_SEVERITIES = [
  "info",
  "success",
  "warning",
  "critical",
] as const

export const notificationSeveritySchema = z.enum(NOTIFICATION_SEVERITIES)
export type NotificationSeverity = z.infer<typeof notificationSeveritySchema>

export const notificationItemSchema = z.object({
  id: z.string().uuid(),
  seq: z.number().int().min(1),
  userId: z.string().uuid(),
  storeId: z.string().uuid().nullable(),
  type: notificationTypeSchema,
  severity: notificationSeveritySchema,
  title: z.string(),
  body: z.string(),
  href: z.string().nullable(),
  entityType: z.string().nullable(),
  entityId: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  readAt: z.string().nullable(),
  createdAt: z.string(),
})
export type NotificationItem = z.infer<typeof notificationItemSchema>

const optionalBooleanQuerySchema = z
  .union([z.boolean(), z.enum(["true", "false"])])
  .transform((value) => (typeof value === "boolean" ? value : value === "true"))
  .optional()

export const notificationListQuerySchema = z
  .object({
    beforeSeq: z.coerce.number().int().positive().optional(),
    afterSeq: z.coerce.number().int().nonnegative().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    unreadOnly: optionalBooleanQuerySchema,
    storeId: z.string().uuid().optional(),
  })
  .refine(
    (data) => !(data.beforeSeq !== undefined && data.afterSeq !== undefined),
    {
      message: "beforeSeq and afterSeq cannot both be specified",
    }
  )
export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>

export const notificationListMetaSchema = z.object({
  hasMore: z.boolean(),
  nextCursor: z.string().nullable(),
  unreadCount: z.number().int().min(0),
  latestSeq: z.number().int().min(0),
  truncated: z.boolean().optional(),
})
export type NotificationListMeta = z.infer<typeof notificationListMetaSchema>

export const markAllReadBodySchema = z.object({
  upToSeq: z.number().int().nonnegative(),
  storeId: z.string().uuid().optional(),
})
export type MarkAllReadBody = z.infer<typeof markAllReadBodySchema>

export const wsTicketResponseSchema = z.object({
  ticket: z.string().min(1),
  expiresInSeconds: z.number().int().positive(),
})
export type WsTicketResponse = z.infer<typeof wsTicketResponseSchema>

export const wsClientFrameSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("auth"),
    ticket: z.string().min(1).max(512),
  }),
  z.object({
    type: z.literal("subscribe_store"),
    storeId: z.string().uuid(),
    impersonationSessionId: z.string().uuid().optional(),
  }),
  z.object({
    type: z.literal("unsubscribe_store"),
    storeId: z.string().uuid(),
  }),
  z.object({
    type: z.literal("subscribe_inbox"),
    storeId: z.string().uuid(),
    impersonationSessionId: z.string().uuid().optional(),
  }),
  z.object({
    type: z.literal("unsubscribe_inbox"),
    storeId: z.string().uuid(),
  }),
  z.object({
    type: z.literal("ping"),
  }),
])
export type WsClientFrame = z.infer<typeof wsClientFrameSchema>

export const wsServerFrameSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("auth.ok"),
    latestSeq: z.number().int().nonnegative(),
    unreadCount: z.number().int().nonnegative(),
    serverTime: z.string(),
  }),
  z.object({
    type: z.literal("notification.created"),
    notification: notificationItemSchema,
  }),
  z.object({
    type: z.literal("notification.read"),
    id: z.string().uuid(),
    seq: z.number().int().positive(),
    readAt: z.string(),
  }),
  z.object({
    type: z.literal("notification.read_all"),
    upToSeq: z.number().int().nonnegative(),
    storeId: z.string().uuid().nullable(),
    readAt: z.string(),
  }),
  z.object({
    type: z.literal("order.changed"),
    storeId: z.string().uuid(),
    event: z.object({
      type: z.enum(["created", "updated"]),
      orderId: z.string(),
      orderNumber: z.string(),
      status: z.string(),
    }),
  }),
  z.object({
    type: z.literal("store.delivery_updated"),
    storeId: z.string().uuid(),
    quoteVersion: z.number().int().positive(),
  }),
  z.object({
    type: z.literal("store.qr_updated"),
    storeId: z.string().uuid(),
  }),
  z.object({
    type: z.literal("store.customers_updated"),
    storeId: z.string().uuid(),
    customerId: z.string().uuid().optional(),
  }),
  z.object({
    type: z.literal("store.broadcasts_updated"),
    storeId: z.string().uuid(),
    broadcastId: z.string().uuid().optional(),
  }),
  z.object({
    type: z.literal("store.billing_updated"),
    storeId: z.string().uuid(),
    planCode: z.string().optional(),
    status: z.string().optional(),
  }),
  z.object({
    type: z.literal("store.subscribed"),
    storeId: z.string().uuid(),
  }),
  z.object({
    type: z.literal("store.unsubscribed"),
    storeId: z.string().uuid(),
    reason: z.string().optional(),
  }),
  z.object({
    type: z.literal("inbox.subscribed"),
    storeId: z.string().uuid(),
  }),
  z.object({
    type: z.literal("inbox.unsubscribed"),
    storeId: z.string().uuid(),
    reason: z.string().optional(),
  }),
  z.object({
    type: z.literal("inbox.message.created"),
    storeId: z.string().uuid(),
    conversationId: z.string().uuid(),
    message: inboxMessageSchema,
  }),
  z.object({
    type: z.literal("inbox.message.status_changed"),
    storeId: z.string().uuid(),
    conversationId: z.string().uuid(),
    messageId: z.string().uuid(),
    deliveryStatus: messageDeliveryStatusSchema,
    providerMessageId: z.string().nullable(),
    deliveryError: z.string().nullable(),
  }),
  z.object({
    type: z.literal("inbox.message.updated"),
    storeId: z.string().uuid(),
    conversationId: z.string().uuid(),
    message: inboxMessageSchema,
  }),
  z.object({
    type: z.literal("inbox.conversation.updated"),
    storeId: z.string().uuid(),
    conversation: inboxConversationSchema.extend({
      unreadCount: z.number().int().nonnegative().optional(),
    }),
  }),
  z.object({
    type: z.literal("inbox.unread_count"),
    storeId: z.string().uuid(),
    unreadTotal: z.number().int().nonnegative(),
    userId: z.string().uuid().optional(),
    conversationId: z.string().uuid().optional(),
    conversationUnreadCount: z.number().int().nonnegative().optional(),
    lastReadSeq: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal("payment.verified"),
    storeId: z.string().uuid(),
    paymentRequest: paymentRequestSchema,
    conversationId: z.string().uuid().nullable(),
  }),
  z.object({
    type: z.literal("inbox.payment_request.updated"),
    storeId: z.string().uuid(),
    paymentRequest: paymentRequestSchema,
  }),
  z.object({
    type: z.literal("channel.connection.updated"),
    storeId: z.string().uuid(),
    connection: channelConnectionDtoSchema,
  }),
  z.object({
    type: z.literal("live.comment.captured"),
    storeId: z.string().uuid(),
    liveSessionId: z.string().uuid().nullable(),
    capture: liveCommentCaptureSchema,
    cart: liveBuyerMergedCartSchema.nullable().optional(),
  }),
  z.object({
    type: z.literal("live.session.updated"),
    storeId: z.string().uuid(),
    session: liveSessionSchema,
  }),
  z.object({
    type: z.literal("pong"),
    serverTime: z.string(),
  }),
  z.object({
    type: z.literal("error"),
    code: z.string(),
    message: z.string(),
  }),
])
export type WsServerFrame = z.infer<typeof wsServerFrameSchema>

export const sseInboxConnectedSchema = z.object({
  type: z.literal("inbox.connected"),
  storeId: z.string().uuid(),
  unreadTotal: z.number().int().nonnegative(),
  latestSeq: z.number().int().nonnegative(),
  serverTime: z.string(),
})
export type SseInboxConnectedEvent = z.infer<typeof sseInboxConnectedSchema>

export const sseInboxResyncSchema = z.object({
  type: z.literal("inbox.resync_required"),
  storeId: z.string().uuid(),
  reason: z.string(),
})
export type SseInboxResyncEvent = z.infer<typeof sseInboxResyncSchema>

export const sseInboxAccessRevokedSchema = z.object({
  type: z.literal("inbox.access_revoked"),
  storeId: z.string().uuid(),
  reason: z.string(),
})
export type SseInboxAccessRevokedEvent = z.infer<
  typeof sseInboxAccessRevokedSchema
>

export const sseSessionRevokedSchema = z.object({
  type: z.literal("session.revoked"),
  minSessionVersion: z.number().int().nonnegative(),
})
export type SseSessionRevokedEvent = z.infer<typeof sseSessionRevokedSchema>

export const sseHeartbeatSchema = z.object({
  type: z.literal("heartbeat"),
  serverTime: z.string(),
})
export type SseHeartbeatEvent = z.infer<typeof sseHeartbeatSchema>

export const inboxSseEventSchema = z.discriminatedUnion("type", [
  sseInboxConnectedSchema,
  z.object({
    type: z.literal("inbox.message.created"),
    storeId: z.string().uuid(),
    conversationId: z.string().uuid(),
    message: inboxMessageSchema,
  }),
  z.object({
    type: z.literal("inbox.message.status_changed"),
    storeId: z.string().uuid(),
    conversationId: z.string().uuid(),
    messageId: z.string().uuid(),
    deliveryStatus: messageDeliveryStatusSchema,
    providerMessageId: z.string().nullable(),
    deliveryError: z.string().nullable(),
  }),
  z.object({
    type: z.literal("inbox.message.updated"),
    storeId: z.string().uuid(),
    conversationId: z.string().uuid(),
    message: inboxMessageSchema,
  }),
  z.object({
    type: z.literal("inbox.conversation.updated"),
    storeId: z.string().uuid(),
    conversation: inboxConversationSchema.extend({
      unreadCount: z.number().int().nonnegative().optional(),
    }),
  }),
  z.object({
    type: z.literal("inbox.unread_count"),
    storeId: z.string().uuid(),
    unreadTotal: z.number().int().nonnegative(),
    userId: z.string().uuid().optional(),
    conversationId: z.string().uuid().optional(),
    conversationUnreadCount: z.number().int().nonnegative().optional(),
    lastReadSeq: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal("payment.verified"),
    storeId: z.string().uuid(),
    paymentRequest: paymentRequestSchema,
    conversationId: z.string().uuid().nullable(),
  }),
  z.object({
    type: z.literal("inbox.payment_request.updated"),
    storeId: z.string().uuid(),
    paymentRequest: paymentRequestSchema,
  }),
  z.object({
    type: z.literal("channel.connection.updated"),
    storeId: z.string().uuid(),
    connection: channelConnectionDtoSchema,
  }),
  z.object({
    type: z.literal("live.comment.captured"),
    storeId: z.string().uuid(),
    liveSessionId: z.string().uuid().nullable(),
    capture: liveCommentCaptureSchema,
    cart: liveBuyerMergedCartSchema.nullable().optional(),
  }),
  z.object({
    type: z.literal("live.session.updated"),
    storeId: z.string().uuid(),
    session: liveSessionSchema,
  }),
  sseInboxResyncSchema,
  sseInboxAccessRevokedSchema,
  sseSessionRevokedSchema,
  sseHeartbeatSchema,
])
export type InboxSseEvent = z.infer<typeof inboxSseEventSchema>

export const realtimeSseEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("auth.ok"),
    latestSeq: z.number().int().nonnegative(),
    unreadCount: z.number().int().nonnegative(),
    serverTime: z.string(),
  }),
  z.object({
    type: z.literal("notification.created"),
    notification: notificationItemSchema,
  }),
  z.object({
    type: z.literal("notification.read"),
    id: z.string().uuid(),
    seq: z.number().int().positive(),
    readAt: z.string(),
  }),
  z.object({
    type: z.literal("notification.read_all"),
    upToSeq: z.number().int().nonnegative(),
    storeId: z.string().uuid().nullable(),
    readAt: z.string(),
  }),
  z.object({
    type: z.literal("order.changed"),
    storeId: z.string().uuid(),
    event: z.object({
      type: z.enum(["created", "updated"]),
      orderId: z.string(),
      orderNumber: z.string(),
      status: z.string(),
    }),
  }),
  z.object({
    type: z.literal("store.delivery_updated"),
    storeId: z.string().uuid(),
    quoteVersion: z.number().int().positive(),
  }),
  z.object({
    type: z.literal("store.qr_updated"),
    storeId: z.string().uuid(),
  }),
  z.object({
    type: z.literal("store.customers_updated"),
    storeId: z.string().uuid(),
    customerId: z.string().uuid().optional(),
  }),
  z.object({
    type: z.literal("store.broadcasts_updated"),
    storeId: z.string().uuid(),
    broadcastId: z.string().uuid().optional(),
  }),
  z.object({
    type: z.literal("store.billing_updated"),
    storeId: z.string().uuid(),
    planCode: z.string().optional(),
    status: z.string().optional(),
  }),
  z.object({
    type: z.literal("store.subscribed"),
    storeId: z.string().uuid(),
  }),
  z.object({
    type: z.literal("store.unsubscribed"),
    storeId: z.string().uuid(),
    reason: z.string().optional(),
  }),
  z.object({
    type: z.literal("inbox.subscribed"),
    storeId: z.string().uuid(),
  }),
  z.object({
    type: z.literal("inbox.unsubscribed"),
    storeId: z.string().uuid(),
    reason: z.string().optional(),
  }),
  sseInboxConnectedSchema,
  z.object({
    type: z.literal("inbox.message.created"),
    storeId: z.string().uuid(),
    conversationId: z.string().uuid(),
    message: inboxMessageSchema,
  }),
  z.object({
    type: z.literal("inbox.message.status_changed"),
    storeId: z.string().uuid(),
    conversationId: z.string().uuid(),
    messageId: z.string().uuid(),
    deliveryStatus: messageDeliveryStatusSchema,
    providerMessageId: z.string().nullable(),
    deliveryError: z.string().nullable(),
  }),
  z.object({
    type: z.literal("inbox.message.updated"),
    storeId: z.string().uuid(),
    conversationId: z.string().uuid(),
    message: inboxMessageSchema,
  }),
  z.object({
    type: z.literal("inbox.conversation.updated"),
    storeId: z.string().uuid(),
    conversation: inboxConversationSchema.extend({
      unreadCount: z.number().int().nonnegative().optional(),
    }),
  }),
  z.object({
    type: z.literal("inbox.unread_count"),
    storeId: z.string().uuid(),
    unreadTotal: z.number().int().nonnegative(),
    userId: z.string().uuid().optional(),
    conversationId: z.string().uuid().optional(),
    conversationUnreadCount: z.number().int().nonnegative().optional(),
    lastReadSeq: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal("payment.verified"),
    storeId: z.string().uuid(),
    paymentRequest: paymentRequestSchema,
    conversationId: z.string().uuid().nullable(),
  }),
  z.object({
    type: z.literal("inbox.payment_request.updated"),
    storeId: z.string().uuid(),
    paymentRequest: paymentRequestSchema,
  }),
  z.object({
    type: z.literal("channel.connection.updated"),
    storeId: z.string().uuid(),
    connection: channelConnectionDtoSchema,
  }),
  z.object({
    type: z.literal("live.comment.captured"),
    storeId: z.string().uuid(),
    liveSessionId: z.string().uuid().nullable(),
    capture: liveCommentCaptureSchema,
    cart: liveBuyerMergedCartSchema.nullable().optional(),
  }),
  z.object({
    type: z.literal("live.session.updated"),
    storeId: z.string().uuid(),
    session: liveSessionSchema,
  }),
  sseInboxResyncSchema,
  sseInboxAccessRevokedSchema,
  sseSessionRevokedSchema,
  sseHeartbeatSchema,
  z.object({
    type: z.literal("error"),
    code: z.string(),
    message: z.string(),
  }),
])
export type RealtimeSseEvent = z.infer<typeof realtimeSseEventSchema>

export const publicPaymentStatusSseEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("payment.connected"),
    publicToken: z.string(),
    status: paymentRequestSchema.shape.status,
    verifiedAt: z.string().nullable(),
    verificationSource: paymentRequestSchema.shape.verificationSource,
    providerTxRef: z.string().nullable(),
    serverTime: z.string(),
  }),
  z.object({
    type: z.literal("payment.status_changed"),
    publicToken: z.string(),
    status: paymentRequestSchema.shape.status,
    verifiedAt: z.string().nullable(),
    verificationSource: paymentRequestSchema.shape.verificationSource,
    providerTxRef: z.string().nullable(),
    updatedAt: z.string(),
  }),
  sseHeartbeatSchema,
])
export type PublicPaymentStatusSseEvent = z.infer<
  typeof publicPaymentStatusSseEventSchema
>
