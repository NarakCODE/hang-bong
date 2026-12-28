import {
  adminAuditLogQuerySchema,
  captionDraftListSchema,
  contentCalendarSchema,
  liveCapturesListQuerySchema,
  liveCommentCaptureSchema,
  liveSessionDetailSchema,
  liveSessionSchema,
  liveSessionsListQuerySchema,
  plannedPostSchema,
  postedPostListSchema,
  type PostedPostListQuery,
  adminBillingSubmissionsQuerySchema,
  adminCountryAccessPolicyDtoSchema,
  adminDeadLetterOutboxItemSchema,
  adminDeadLetterOutboxQuerySchema,
  adminOverviewSchema,
  adminStoreQuerySchema,
  adminSubscriptionAlertHistoryQuerySchema,
  adminUserQuerySchema,
  analyticsQuerySchema,
  broadcastDetailDtoSchema,
  broadcastDtoSchema,
  broadcastListMetaSchema,
  broadcastListQuerySchema,
  channelConnectionDtoSchema,
  channelEntitlementSummarySchema,
  channelProviderSchema,
  conversationListQuerySchema,
  channelPostListSchema,
  customerAcquisitionDtoSchema,
  customerDetailDtoSchema,
  customerLabelDtoSchema,
  customerListMetaSchema,
  customerListQuerySchema,
  customerSummaryDtoSchema,
  storeGrowthConfigSchema,
  storePrintConfigSchema,
  storeWebhookDeliveryDtoSchema,
  storeWebhookDtoSchema,
  deliveryProviderPresetSchema,
  deliveryZoneSchema,
  inboxConversationItemSchema,
  inboxConversationListMetaSchema,
  inboxEntryKitSchema,
  inboxMessageListMetaSchema,
  inboxMessageSchema,
  inboxProductItemSchema,
  inboxProductSearchQuerySchema,
  inboxQuickReplySchema,
  instagramAccountOptionSchema,
  messageListQuerySchema,
  messengerPageOptionSchema,
  notificationItemSchema,
  notificationListMetaSchema,
  notificationListQuerySchema,
  numberedPageMetaSchema,
  orderDocumentContextSchema,
  orderDraftSchema,
  orderListQuerySchema,
  orderPaymentProofSchema,
  paymentRequestListMetaSchema,
  paymentRequestListQuerySchema,
  paymentRequestSchema,
  platformQrAccountSchema,
  platformRevenueQuerySchema,
  platformRevenueResponseSchema,
  productListMetaSchema,
  productListQuerySchema,
  reconciliationQuerySchema,
  reconciliationResponseSchema,
  stockAdjustmentListQuerySchema,
  storeBillingOverviewSchema,
  storeDeliverySettingsBundleSchema,
  storePaywayConfigDtoSchema,
  storeQrAccountSchema,
  storeSyncDeltaMetaSchema,
  storeSyncDeltaQuerySchema,
  subscriptionAlertDeliverySchema,
  subscriptionPlanSchema,
  subscriptionPaymentSubmissionSchema,
  syncEntityTypeSchema,
  type AdminBillingSubmissionsQuery,
  type ConversationListQuery,
  type InboxProductSearchQuery,
  type MessageListQuery,
  type NotificationListQuery,
  type PaymentRequestListQuery,
  type PlatformRevenueQuery,
  type UserApprovalStatus,
} from "@hangbong/contracts"
import { z } from "zod"

import type { ReadTransport } from "@/lib/api/client-http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"
import {
  adminStoreRecordSchema,
  adminUserRecordSchema,
  auditLogSchema,
  categorySchema,
  invitationSchema,
  kycSubmissionSchema,
  memberSchema,
  orderSchema,
  orderTransactionSchema,
  productSchema,
  stockAdjustmentLogSchema,
  storeAnalyticsSchema,
  storeRecordSchema,
  type OrderStatus,
} from "@/lib/api/schemas"
import { rawMembershipSchema } from "@/lib/models/membership"

const channelFlagsSchema = z.object({
  telegramAdapterEnabled: z.boolean(),
  durableInboundEnabled: z.boolean(),
  messengerEnabled: z.boolean(),
  instagramEnabled: z.boolean().default(false),
})

const storeChannelsOverviewSchema = z.object({
  connections: z.array(channelConnectionDtoSchema),
  supportedProviders: z.array(channelProviderSchema),
  entitlements: channelEntitlementSummarySchema,
  flags: channelFlagsSchema,
})

const customerOrderSummarySchema = z.object({
  id: z.string(),
  orderNumber: z.string(),
  status: z.string(),
  paymentMethod: z.string(),
  totalMinor: z.number().int(),
  currency: z.string(),
  createdAt: z.string(),
})

const customerStatsSchema = z.object({
  totalOrders: z.number().int().nonnegative(),
  paidOrders: z.number().int().nonnegative(),
  totalSpentMinor: z.number().int().nonnegative(),
})

const conversationDetailSchema = z.object({
  conversation: inboxConversationItemSchema,
  customerOrders: z.array(customerOrderSummarySchema),
  customerStats: customerStatsSchema,
})

const entryKitProductLinkSchema = z.object({
  id: z.string(),
  name: z.string(),
  nameKm: z.string().default(""),
  deepLink: z.string().nullable(),
})

const entryKitResponseSchema = inboxEntryKitSchema.extend({
  productLinks: z.array(entryKitProductLinkSchema).optional(),
  products: z.array(entryKitProductLinkSchema).optional(),
})

type InboxEntryKitData = z.infer<typeof inboxEntryKitSchema> & {
  productLinks: z.infer<typeof entryKitProductLinkSchema>[]
}

const storeSyncDeltaResponseSchema = z.object({
  meta: storeSyncDeltaMetaSchema,
  upserts: z.object({
    orders: z.array(orderSchema),
    products: z.array(productSchema),
    categories: z.array(categorySchema),
  }),
  deletes: z.object({
    orders: z.array(z.string()),
    products: z.array(z.string()),
    categories: z.array(z.string()),
  }),
  invalidations: z.array(syncEntityTypeSchema),
})

const storeSubscriptionAlertHistorySchema = z.object({
  items: z.array(subscriptionAlertDeliverySchema),
})

function storePath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}${suffix}`
}

function orderPath(storeId: string, orderId: string, suffix = ""): string {
  return `${storePath(storeId)}/orders/${requireUuid(orderId, "Order id")}${suffix}`
}

function inboxPath(storeId: string, suffix = ""): string {
  return `${storePath(storeId)}/inbox${suffix}`
}

function conversationPath(
  storeId: string,
  conversationId: string,
  suffix = ""
): string {
  return `${inboxPath(storeId, "/conversations")}/${requireUuid(conversationId, "Conversation id")}${suffix}`
}

function adminStorePath(storeId: string, suffix = ""): string {
  return `/api/v1/admin/stores/${requireUuid(storeId, "Store id")}${suffix}`
}

export function createReadApi(transport: ReadTransport) {
  return {
    listMyStores(call?: ApiCall) {
      return settle(() =>
        transport.data("/api/v1/stores", rawMembershipSchema.array(), call)
      )
    },

    getStoreRecord(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(storePath(storeId), storeRecordSchema, call)
      )
    },

    listCategories(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(storePath(storeId, "/categories"), z.array(categorySchema), call)
      )
    },

    listProducts(
      storeId: string,
      query?: z.input<typeof productListQuerySchema>,
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = productListQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        const { cursor, limit, q, page, status, updatedAfter } = parsed.data
        return transport.page(storePath(storeId, "/products"), productSchema, {
          ...call,
          metaSchema: productListMetaSchema,
          query: {
            cursor,
            limit,
            q: q || undefined,
            page,
            status: status === "all" ? undefined : status,
            updatedAfter,
          },
        })
      })
    },

    getProduct(storeId: string, productId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          `${storePath(storeId)}/products/${requireUuid(productId, "Product id")}`,
          productSchema,
          call
        )
      )
    },

    listStockAdjustments(
      storeId: string,
      query?: z.input<typeof stockAdjustmentListQuerySchema>,
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = stockAdjustmentListQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        const { cursor, page, limit } = parsed.data
        return transport.page(
          storePath(storeId, "/stock-adjustments"),
          stockAdjustmentLogSchema,
          {
            ...call,
            metaSchema: numberedPageMetaSchema,
            query: { cursor, page, limit },
          }
        )
      })
    },

    getStoreAnalytics(
      storeId: string,
      range: "today" | "7d" | "30d" = "today",
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = analyticsQuerySchema.safeParse({ range })
        if (!parsed.success) invalidInput(parsed.error)
        return transport.data(storePath(storeId, "/analytics"), storeAnalyticsSchema, {
          ...call,
          query: { range: parsed.data.range },
        })
      })
    },

    listOrders(
      storeId: string,
      query?: {
        cursor?: string
        limit?: number
        status?: OrderStatus
        updatedAfter?: string
      },
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = orderListQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.page(storePath(storeId, "/orders"), orderSchema, {
          ...call,
          query: {
            cursor: parsed.data.cursor,
            limit: parsed.data.limit,
            status: parsed.data.status,
            updatedAfter: parsed.data.updatedAfter,
          },
        })
      })
    },

    getOrder(storeId: string, orderId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(orderPath(storeId, orderId), orderSchema, call)
      )
    },

    listOrderTransactions(storeId: string, orderId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          orderPath(storeId, orderId, "/transactions"),
          orderTransactionSchema.array(),
          call
        )
      )
    },

    getStoreReconciliation(
      storeId: string,
      query: z.input<typeof reconciliationQuerySchema> = {},
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = reconciliationQuerySchema.safeParse(query)
        if (!parsed.success) invalidInput(parsed.error)
        return transport.data(
          storePath(storeId, "/finance/reconciliation"),
          reconciliationResponseSchema,
          {
            query: parsed.data,
            ...call,
          }
        )
      })
    },

    getStorePaywayConfig(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/payment-config/payway"),
          storePaywayConfigDtoSchema,
          call
        )
      )
    },

    listDeliveryZones(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/delivery-zones"),
          deliveryZoneSchema.array(),
          call
        )
      )
    },

    getDeliveryPresets(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/delivery-providers/presets"),
          deliveryProviderPresetSchema.array(),
          call
        )
      )
    },

    getStoreDeliverySettings(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/delivery-settings"),
          storeDeliverySettingsBundleSchema,
          call
        )
      )
    },

    listStoreChannels(storeId: string, impersonationSessionId?: string) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/channels"),
          storeChannelsOverviewSchema,
          { impersonationSessionId }
        )
      )
    },

    listMessengerSelectablePages(
      storeId: string,
      selectionToken: string,
      impersonationSessionId?: string
    ) {
      return settle(() => {
        const parsed = z.string().trim().min(16).max(4000).safeParse(selectionToken)
        if (!parsed.success) invalidInput(parsed.error)
        return transport.data(
          storePath(storeId, "/channels/messenger/pages"),
          z.array(messengerPageOptionSchema),
          {
            query: { selectionToken: parsed.data },
            impersonationSessionId,
          }
        )
      })
    },

    listInstagramSelectableAccounts(
      storeId: string,
      selectionToken: string,
      impersonationSessionId?: string
    ) {
      return settle(() => {
        const parsed = z.string().trim().min(16).max(4000).safeParse(selectionToken)
        if (!parsed.success) invalidInput(parsed.error)
        return transport.data(
          storePath(storeId, "/channels/instagram/accounts"),
          z.array(instagramAccountOptionSchema),
          {
            query: { selectionToken: parsed.data },
            impersonationSessionId,
          }
        )
      })
    },

    listConversations(
      storeId: string,
      query?: Partial<ConversationListQuery>,
      impersonationSessionId?: string
    ) {
      return settle(() => {
        const parsed = conversationListQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.page(
          inboxPath(storeId, "/conversations"),
          inboxConversationItemSchema,
          {
            impersonationSessionId,
            metaSchema: inboxConversationListMetaSchema,
            query: {
              status: parsed.data.status,
              archived:
                parsed.data.archived !== undefined
                  ? String(parsed.data.archived)
                  : undefined,
              provider: parsed.data.provider,
              connectionId: parsed.data.connectionId,
              search: parsed.data.search || undefined,
              cursor: parsed.data.cursor,
              limit: parsed.data.limit,
            },
          }
        )
      })
    },

    getConversation(
      storeId: string,
      conversationId: string,
      impersonationSessionId?: string
    ) {
      return settle(() =>
        transport.data(
          conversationPath(storeId, conversationId),
          conversationDetailSchema,
          { impersonationSessionId }
        )
      )
    },

    listConversationMessages(
      storeId: string,
      conversationId: string,
      query?: Partial<MessageListQuery>,
      impersonationSessionId?: string
    ) {
      return settle(() => {
        const parsed = messageListQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.page(
          conversationPath(storeId, conversationId, "/messages"),
          inboxMessageSchema,
          {
            impersonationSessionId,
            metaSchema: inboxMessageListMetaSchema,
            query: {
              beforeSeq: parsed.data.beforeSeq,
              afterSeq: parsed.data.afterSeq,
              limit: parsed.data.limit,
            },
          }
        )
      })
    },

    listQuickReplies(storeId: string, impersonationSessionId?: string) {
      return settle(() =>
        transport.data(
          inboxPath(storeId, "/quick-replies"),
          z.array(inboxQuickReplySchema),
          { impersonationSessionId }
        )
      )
    },

    getEntryKit(storeId: string, impersonationSessionId?: string) {
      return settle(async (): Promise<InboxEntryKitData> => {
        const raw = await transport.data(
          inboxPath(storeId, "/entry-kit"),
          entryKitResponseSchema,
          { impersonationSessionId }
        )
        return {
          storeId: raw.storeId,
          botUsername: raw.botUsername,
          deepLink: raw.deepLink,
          qrPayload: raw.qrPayload,
          botConnected: raw.botConnected,
          productLinks: raw.productLinks ?? raw.products ?? [],
        }
      })
    },

    searchInboxProducts(
      storeId: string,
      query?: string | Partial<InboxProductSearchQuery>,
      impersonationSessionId?: string
    ) {
      return settle(() => {
        const rawQuery =
          typeof query === "string" ? { search: query } : (query ?? {})
        const parsed = inboxProductSearchQuerySchema.safeParse(rawQuery)
        if (!parsed.success) invalidInput(parsed.error)
        return transport.data(
          inboxPath(storeId, "/products"),
          z.array(inboxProductItemSchema),
          {
            impersonationSessionId,
            query: {
              search: parsed.data.search || undefined,
              limit: parsed.data.limit,
            },
          }
        )
      })
    },

    listConversationOrderDrafts(
      storeId: string,
      conversationId: string,
      impersonationSessionId?: string
    ) {
      return settle(() =>
        transport.data(
          conversationPath(storeId, conversationId, "/order-drafts"),
          z.array(orderDraftSchema),
          { impersonationSessionId }
        )
      )
    },

    listStorePaymentRequests(
      storeId: string,
      query?: Partial<PaymentRequestListQuery>,
      impersonationSessionId?: string
    ) {
      return settle(() => {
        const parsed = paymentRequestListQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.page(
          inboxPath(storeId, "/payment-requests"),
          paymentRequestSchema,
          {
            impersonationSessionId,
            metaSchema: paymentRequestListMetaSchema,
            query: {
              status: parsed.data.status,
              conversationId: parsed.data.conversationId,
              currency: parsed.data.currency,
              cursor: parsed.data.cursor,
              limit: parsed.data.limit,
            },
          }
        )
      })
    },

    listMembers(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(storePath(storeId, "/members"), memberSchema.array(), call)
      )
    },

    listInvitations(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/invitations"),
          invitationSchema.array(),
          call
        )
      )
    },

    listStoreQrAccounts(
      storeId: string,
      query?: { activeOnly?: boolean; currency?: "USD" | "KHR" },
      call?: ApiCall
    ) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/qr-accounts"),
          z.array(storeQrAccountSchema),
          {
            ...call,
            query: {
              activeOnly: query?.activeOnly,
              currency: query?.currency,
            },
          }
        )
      )
    },

    listOrderPaymentProofs(storeId: string, orderId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          orderPath(storeId, orderId, "/proofs"),
          z.array(orderPaymentProofSchema),
          call
        )
      )
    },

    listPaymentRequestProofs(
      storeId: string,
      paymentRequestId: string,
      call?: ApiCall
    ) {
      return settle(() =>
        transport.data(
          `${inboxPath(storeId, "/payment-requests")}/${requireUuid(paymentRequestId, "Payment request id")}/proofs`,
          z.array(orderPaymentProofSchema),
          call
        )
      )
    },

    getStoreBillingOverview(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/billing"),
          storeBillingOverviewSchema,
          call
        )
      )
    },

    listNotifications(query?: Partial<NotificationListQuery>) {
      return settle(() => {
        const parsed = notificationListQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.page("/api/v1/notifications", notificationItemSchema, {
          query: {
            beforeSeq: parsed.data.beforeSeq,
            afterSeq: parsed.data.afterSeq,
            limit: parsed.data.limit,
            unreadOnly: parsed.data.unreadOnly,
            storeId: parsed.data.storeId,
          },
          metaSchema: notificationListMetaSchema,
        })
      })
    },

    listAdminStores(
      query?: {
        cursor?: string
        limit?: number
        q?: string
        status?: "draft" | "active" | "suspended"
      },
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = adminStoreQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.page("/api/v1/admin/stores", adminStoreRecordSchema, {
          ...call,
          query: {
            cursor: parsed.data.cursor,
            limit: parsed.data.limit,
            q: parsed.data.q ? parsed.data.q : undefined,
            status: parsed.data.status,
          },
        })
      })
    },

    getAdminStore(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(adminStorePath(storeId), adminStoreRecordSchema, call)
      )
    },

    listAdminStoreSubscriptionAlerts(
      storeId: string,
      query?: z.input<typeof adminSubscriptionAlertHistoryQuerySchema>,
      call?: ApiCall
    ) {
      return settle(async () => {
        const parsed = adminSubscriptionAlertHistoryQuerySchema.safeParse(
          query ?? {}
        )
        if (!parsed.success) invalidInput(parsed.error)
        const result = await transport.data(
          adminStorePath(storeId, "/subscription-alerts"),
          storeSubscriptionAlertHistorySchema,
          {
            ...call,
            query: { limit: parsed.data.limit },
          }
        )
        return result.items
      })
    },

    listAdminUsers(
      query?: {
        cursor?: string
        limit?: number
        q?: string
        status?: UserApprovalStatus
      },
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = adminUserQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.page("/api/v1/admin/users", adminUserRecordSchema, {
          ...call,
          query: {
            cursor: parsed.data.cursor,
            limit: parsed.data.limit,
            q: parsed.data.q ? parsed.data.q : undefined,
            status: parsed.data.status,
          },
        })
      })
    },

    listAdminKyc(call?: ApiCall) {
      return settle(() =>
        transport.data("/api/v1/admin/kyc", z.array(kycSubmissionSchema), call)
      )
    },

    getAdminOverview(call?: ApiCall) {
      return settle(() =>
        transport.data("/api/v1/admin/overview", adminOverviewSchema, call)
      )
    },

    listAdminDeadLetterOutbox(
      query?: z.input<typeof adminDeadLetterOutboxQuerySchema>,
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = adminDeadLetterOutboxQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.data(
          "/api/v1/admin/outbox/dead-letter",
          z.array(adminDeadLetterOutboxItemSchema),
          {
            ...call,
            query: {
              storeId: parsed.data.storeId,
              limit: parsed.data.limit,
              minAttempts: parsed.data.minAttempts,
            },
          }
        )
      })
    },

    getAdminCountryAccess(call?: ApiCall) {
      return settle(() =>
        transport.data(
          "/api/v1/admin/country-access",
          adminCountryAccessPolicyDtoSchema,
          call
        )
      )
    },

    listAuditLogs(
      query?: z.input<typeof adminAuditLogQuerySchema>,
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = adminAuditLogQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.page("/api/v1/admin/audit-logs", auditLogSchema, {
          ...call,
          query: {
            cursor: parsed.data.cursor,
            limit: parsed.data.limit,
            q: parsed.data.q || undefined,
            storeId: parsed.data.storeId,
            actorUserId: parsed.data.actorUserId,
            action: parsed.data.action,
            targetType: parsed.data.targetType,
            from: parsed.data.from,
            to: parsed.data.to,
          },
        })
      })
    },

    listAdminPlatformQrAccounts(
      query?: { activeOnly?: boolean; currency?: "USD" | "KHR" },
      call?: ApiCall
    ) {
      return settle(() =>
        transport.data(
          "/api/v1/admin/platform-qr-accounts",
          z.array(platformQrAccountSchema),
          {
            ...call,
            query: {
              activeOnly: query?.activeOnly,
              currency: query?.currency,
            },
          }
        )
      )
    },

    listAdminSubscriptionPlans(call?: ApiCall) {
      return settle(() =>
        transport.data(
          "/api/v1/admin/plans",
          z.array(subscriptionPlanSchema),
          call
        )
      )
    },

    listAdminBillingSubmissions(
      query?: Partial<AdminBillingSubmissionsQuery>,
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = adminBillingSubmissionsQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.page(
          "/api/v1/admin/billing/submissions",
          subscriptionPaymentSubmissionSchema,
          {
            ...call,
            query: {
              status: parsed.data.status,
              storeId: parsed.data.storeId,
              cursor: parsed.data.cursor,
              limit: parsed.data.limit,
            },
          }
        )
      })
    },

    getAdminPlatformRevenue(query?: PlatformRevenueQuery, call?: ApiCall) {
      return settle(() => {
        const parsed = platformRevenueQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.data(
          "/api/v1/admin/billing/revenue",
          platformRevenueResponseSchema,
          {
            ...call,
            query: {
              from: parsed.data.from,
              to: parsed.data.to,
            },
          }
        )
      })
    },

    listCustomers(
      storeId: string,
      query?: z.input<typeof customerListQuerySchema>,
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = customerListQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.page(
          storePath(storeId, "/customers"),
          customerSummaryDtoSchema,
          {
            ...call,
            metaSchema: customerListMetaSchema,
            query: {
              cursor: parsed.data.cursor,
              page: parsed.data.page,
              limit: parsed.data.limit,
              q: parsed.data.q || undefined,
              status: parsed.data.status,
              provider: parsed.data.provider,
              labelId: parsed.data.labelId,
            },
          }
        )
      })
    },

    getCustomer(storeId: string, customerId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          `${storePath(storeId)}/customers/${requireUuid(customerId, "Customer id")}`,
          customerDetailDtoSchema,
          call
        )
      )
    },

    listCustomerLabels(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/customer-labels"),
          z.array(customerLabelDtoSchema),
          call
        )
      )
    },

    listBroadcasts(
      storeId: string,
      query?: z.input<typeof broadcastListQuerySchema>,
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = broadcastListQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.page(
          storePath(storeId, "/broadcasts"),
          broadcastDtoSchema,
          {
            ...call,
            metaSchema: broadcastListMetaSchema,
            query: {
              cursor: parsed.data.cursor,
              page: parsed.data.page,
              limit: parsed.data.limit,
              q: parsed.data.q || undefined,
              status: parsed.data.status,
            },
          }
        )
      })
    },

    getBroadcast(storeId: string, broadcastId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          `${storePath(storeId)}/broadcasts/${requireUuid(broadcastId, "Broadcast id")}`,
          broadcastDetailDtoSchema,
          call
        )
      )
    },

    getGrowthSettings(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/growth-settings"),
          storeGrowthConfigSchema,
          call
        )
      )
    },

    getPrintSettings(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/print-settings"),
          storePrintConfigSchema,
          call
        )
      )
    },

    getOrderDocumentContext(storeId: string, orderId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          `${storePath(storeId)}/orders/${requireUuid(orderId, "Order id")}/document-context`,
          orderDocumentContextSchema,
          call
        )
      )
    },

    listChannelPosts(
      storeId: string,
      query: { page: number; limit: number },
      call?: ApiCall
    ) {
      return settle(() =>
        transport.data(
          storePath(
            storeId,
            `/channel-posts?page=${query.page}&limit=${query.limit}`
          ),
          channelPostListSchema,
          call
        )
      )
    },

    getContentCalendar(
      storeId: string,
      range: { from: string; to: string },
      call?: ApiCall
    ) {
      return settle(() =>
        transport.data(
          storePath(
            storeId,
            `/content-calendar?${new URLSearchParams(range).toString()}`
          ),
          contentCalendarSchema,
          call
        )
      )
    },

    getPlannedPost(storeId: string, postId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(
            storeId,
            `/planned-posts/${requireUuid(postId, "Post id")}`
          ),
          plannedPostSchema,
          call
        )
      )
    },

    listPostedPosts(
      storeId: string,
      query: PostedPostListQuery,
      call?: ApiCall
    ) {
      const params = new URLSearchParams({
        page: String(query.page),
        limit: String(query.limit),
        sort: query.sort,
      })
      if (query.search) params.set("search", query.search)
      if (query.network) params.set("network", query.network)
      return settle(() =>
        transport.data(
          storePath(storeId, `/posted-posts?${params.toString()}`),
          postedPostListSchema,
          call
        )
      )
    },

    listCaptionDrafts(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/caption-drafts"),
          captionDraftListSchema,
          call
        )
      )
    },

    listLiveSessions(
      storeId: string,
      query?: z.input<typeof liveSessionsListQuerySchema>,
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = liveSessionsListQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.data(
          storePath(storeId, "/live-sessions"),
          z
            .array(liveSessionSchema)
            .or(
              z
                .object({ sessions: z.array(liveSessionSchema) })
                .transform((r) => r.sessions)
            )
            .or(
              z
                .object({ items: z.array(liveSessionSchema) })
                .transform((r) => r.items)
            ),
          {
            ...call,
            query: {
              status: parsed.data.status,
              limit: parsed.data.limit,
            },
          }
        )
      })
    },

    getLiveSessionDetail(
      storeId: string,
      sessionId: string,
      call?: ApiCall
    ) {
      return settle(() =>
        transport.data(
          storePath(
            storeId,
            `/live-sessions/${requireUuid(sessionId, "Session id")}`
          ),
          liveSessionDetailSchema,
          call
        )
      )
    },

    listLiveComments(
      storeId: string,
      query?: z.input<typeof liveCapturesListQuerySchema>,
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = liveCapturesListQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.data(
          storePath(storeId, "/live-comments"),
          z.array(liveCommentCaptureSchema),
          {
            ...call,
            query: {
              liveSessionId: parsed.data.liveSessionId,
              status: parsed.data.status,
              limit: parsed.data.limit,
            },
          }
        )
      })
    },

    getCustomerAcquisition(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/customers/acquisition"),
          customerAcquisitionDtoSchema,
          call
        )
      )
    },

    listStoreWebhooks(storeId: string, call?: ApiCall) {
      return settle(() =>
        transport.data(
          storePath(storeId, "/webhooks"),
          z.array(storeWebhookDtoSchema),
          call
        )
      )
    },

    listWebhookDeliveries(
      storeId: string,
      webhookId: string,
      call?: ApiCall
    ) {
      return settle(() =>
        transport.data(
          `${storePath(storeId)}/webhooks/${requireUuid(webhookId, "Webhook id")}/deliveries`,
          z.array(storeWebhookDeliveryDtoSchema),
          call
        )
      )
    },

    getStoreSyncDelta(
      storeId: string,
      query?: { afterSeq?: number; limit?: number; entities?: string },
      call?: ApiCall
    ) {
      return settle(() => {
        const parsed = storeSyncDeltaQuerySchema.safeParse(query ?? {})
        if (!parsed.success) invalidInput(parsed.error)
        return transport.data(
          storePath(storeId, "/sync/delta"),
          storeSyncDeltaResponseSchema,
          {
            ...call,
            query: {
              afterSeq: parsed.data.afterSeq,
              limit: parsed.data.limit,
              entities: parsed.data.entities,
            },
          }
        )
      })
    },
  }
}
