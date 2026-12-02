import { z } from "zod"

export const NOTIFICATION_TYPES = [
  "order.created",
  "order.awaiting_verification",
  "order.paid",
  "order.expired",
  "inventory.low_stock",
  "team.invite_accepted",
  "kyc.submitted",
  "kyc.approved",
  "kyc.rejected",
  "store.suspended",
  "store.reactivated",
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
    type: z.literal("store.subscribed"),
    storeId: z.string().uuid(),
  }),
  z.object({
    type: z.literal("store.unsubscribed"),
    storeId: z.string().uuid(),
    reason: z.string().optional(),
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
