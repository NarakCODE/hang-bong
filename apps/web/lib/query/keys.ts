import type { PostedPostListQuery } from "@hangbong/contracts"

import {
  canonicalFilters,
  type AdminScope,
  type MerchantScope,
  type PublicPaymentScope,
  type StorefrontScope,
} from "@/lib/query/scope"

export const queryKeys = {
  merchantRoot: () => ["merchant"] as const,
  merchantPrincipal: (principalId: string) => ["merchant", principalId] as const,
  myStores: (principalId: string) =>
    ["merchant", principalId, "my-stores"] as const,
  merchantStore: (scope: MerchantScope) =>
    [
      "merchant",
      scope.principalId,
      scope.impersonationScope,
      scope.storeId,
    ] as const,

  store: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "store"] as const,

  deliverySettings: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "delivery-settings"] as const,

  storeQrAccounts: (
    scope: MerchantScope,
    filters: { activeOnly?: boolean; currency?: "USD" | "KHR" } = {}
  ) =>
    [
      ...queryKeys.merchantStore(scope),
      "qr-accounts",
      canonicalFilters(filters),
    ] as const,

  orderProofs: (scope: MerchantScope, orderId: string) =>
    [...queryKeys.orders(scope), "proofs", orderId] as const,

  storeBilling: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "billing"] as const,

  categories: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "categories"] as const,

  storeMedia: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "media"] as const,
  storeMediaInfinite: (
    scope: MerchantScope,
    filters: { q?: string; filter?: string; limit?: number } = {}
  ) =>
    [
      ...queryKeys.storeMedia(scope),
      "infinite",
      canonicalFilters(filters),
    ] as const,

  products: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "products"] as const,
  productInfinite: (
    scope: MerchantScope,
    filters: { limit?: number } = {}
  ) =>
    [
      ...queryKeys.products(scope),
      "infinite",
      canonicalFilters(filters),
    ] as const,
  productPage: (
    scope: MerchantScope,
    filters: { page: number; limit: number; q?: string; status: string }
  ) =>
    [
      ...queryKeys.products(scope),
      "page",
      canonicalFilters(filters),
    ] as const,
  productDetail: (scope: MerchantScope, productId: string) =>
    [...queryKeys.products(scope), "detail", productId] as const,
  captionDrafts: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "caption-drafts"] as const,
  stockHistory: (
    scope: MerchantScope,
    filters: { page: number; limit: number }
  ) =>
    [
      ...queryKeys.products(scope),
      "stock-history",
      canonicalFilters(filters),
    ] as const,

  orders: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "orders"] as const,
  orderInfinite: (
    scope: MerchantScope,
    filters: { status?: string; limit?: number } = {}
  ) =>
    [
      ...queryKeys.orders(scope),
      "infinite",
      canonicalFilters(filters),
    ] as const,
  orderDetail: (scope: MerchantScope, orderId: string) =>
    [...queryKeys.orders(scope), "detail", orderId] as const,
  orderTransactions: (scope: MerchantScope, orderId: string) =>
    [...queryKeys.orders(scope), "transactions", orderId] as const,
  orderDocumentContext: (scope: MerchantScope, orderId: string) =>
    [...queryKeys.orders(scope), "document-context", orderId] as const,

  customers: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "customers"] as const,
  customerPage: (
    scope: MerchantScope,
    filters: {
      page: number
      limit: number
      q?: string
      status: string
      provider?: string
      labelId?: string
    }
  ) =>
    [
      ...queryKeys.customers(scope),
      "page",
      canonicalFilters(filters),
    ] as const,
  customerDetail: (scope: MerchantScope, customerId: string) =>
    [...queryKeys.customers(scope), "detail", customerId] as const,
  customerLabels: (scope: MerchantScope) =>
    [...queryKeys.customers(scope), "labels"] as const,

  broadcasts: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "broadcasts"] as const,
  broadcastPage: (
    scope: MerchantScope,
    filters: { page: number; limit: number; q?: string; status?: string }
  ) =>
    [
      ...queryKeys.broadcasts(scope),
      "page",
      canonicalFilters(filters),
    ] as const,
  broadcastDetail: (scope: MerchantScope, broadcastId: string) =>
    [...queryKeys.broadcasts(scope), "detail", broadcastId] as const,

  growthSettings: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "growth-settings"] as const,
  printSettings: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "print-settings"] as const,
  customerAcquisition: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "customer-acquisition"] as const,
  contentCalendar: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "content-calendar"] as const,
  contentCalendarRange: (
    scope: MerchantScope,
    range: { from: string; to: string }
  ) =>
    [
      ...queryKeys.contentCalendar(scope),
      "range",
      canonicalFilters(range),
    ] as const,
  plannedPost: (scope: MerchantScope, postId: string) =>
    [...queryKeys.contentCalendar(scope), "post", postId] as const,
  postedPosts: (scope: MerchantScope, filters: PostedPostListQuery) =>
    [
      ...queryKeys.contentCalendar(scope),
      "posted",
      canonicalFilters(filters),
    ] as const,
  liveSelling: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "live-selling"] as const,
  liveSessions: (scope: MerchantScope) =>
    [...queryKeys.liveSelling(scope), "sessions"] as const,
  liveSessionDetail: (scope: MerchantScope, sessionId: string) =>
    [...queryKeys.liveSelling(scope), "session", sessionId] as const,
  channelPosts: (scope: MerchantScope, page: number) =>
    [...queryKeys.merchantStore(scope), "channel-posts", page] as const,
  storeWebhooks: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "webhooks"] as const,
  webhookDeliveries: (scope: MerchantScope, webhookId: string) =>
    [...queryKeys.storeWebhooks(scope), webhookId, "deliveries"] as const,

  analyticsRoot: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "analytics"] as const,
  analytics: (scope: MerchantScope, range: "today" | "7d" | "30d") =>
    [...queryKeys.analyticsRoot(scope), range] as const,

  team: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "team"] as const,
  members: (scope: MerchantScope) =>
    [...queryKeys.team(scope), "members"] as const,
  invitations: (scope: MerchantScope) =>
    [...queryKeys.team(scope), "invitations"] as const,

  finance: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "finance"] as const,
  paywayConfig: (scope: MerchantScope) =>
    [...queryKeys.finance(scope), "payway-config"] as const,
  deliveryZones: (scope: MerchantScope) =>
    [...queryKeys.finance(scope), "delivery-zones"] as const,
  reconciliation: (
    scope: MerchantScope,
    filters: Record<string, unknown> = {}
  ) =>
    [
      ...queryKeys.finance(scope),
      "reconciliation",
      canonicalFilters(filters),
    ] as const,

  channels: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "channels"] as const,
  messengerPages: (scope: MerchantScope, opaqueTokenKey: string) =>
    [...queryKeys.channels(scope), "messenger-pages", opaqueTokenKey] as const,
  instagramAccounts: (scope: MerchantScope, opaqueTokenKey: string) =>
    [...queryKeys.channels(scope), "instagram-accounts", opaqueTokenKey] as const,

  inbox: (scope: MerchantScope) =>
    [...queryKeys.merchantStore(scope), "inbox"] as const,
  conversationsRoot: (scope: MerchantScope) =>
    [...queryKeys.inbox(scope), "conversations"] as const,
  conversations: (
    scope: MerchantScope,
    filters: Record<string, unknown> = {}
  ) =>
    [
      ...queryKeys.conversationsRoot(scope),
      canonicalFilters(filters),
    ] as const,
  conversationDetail: (scope: MerchantScope, conversationId: string) =>
    [...queryKeys.inbox(scope), "conversation", conversationId] as const,
  messagesRoot: (scope: MerchantScope, conversationId: string) =>
    [...queryKeys.inbox(scope), "messages", conversationId] as const,
  messages: (
    scope: MerchantScope,
    conversationId: string,
    filters: Record<string, unknown> = {}
  ) =>
    [
      ...queryKeys.messagesRoot(scope, conversationId),
      canonicalFilters(filters),
    ] as const,
  quickReplies: (scope: MerchantScope) =>
    [...queryKeys.inbox(scope), "quick-replies"] as const,
  entryKit: (scope: MerchantScope) =>
    [...queryKeys.inbox(scope), "entry-kit"] as const,
  orderDrafts: (scope: MerchantScope, conversationId: string) =>
    [...queryKeys.inbox(scope), "order-drafts", conversationId] as const,
  paymentRequestsRoot: (scope: MerchantScope) =>
    [...queryKeys.inbox(scope), "payment-requests"] as const,
  paymentRequests: (
    scope: MerchantScope,
    filters: Record<string, unknown> = {}
  ) =>
    [
      ...queryKeys.paymentRequestsRoot(scope),
      canonicalFilters(filters),
    ] as const,

  notificationsRoot: () => ["notifications"] as const,
  notifications: (
    principalId: string,
    impersonationScope: string | null,
    storeId?: string | null
  ) =>
    [
      "notifications",
      principalId,
      impersonationScope,
      storeId ?? null,
    ] as const,
  notificationsUnread: (
    principalId: string,
    impersonationScope: string | null
  ) =>
    [
      ...queryKeys.notifications(principalId, impersonationScope),
      "unread",
    ] as const,

  adminRoot: () => ["admin"] as const,
  adminScope: (scope: AdminScope) =>
    ["admin", scope.principalId, scope.impersonationScope] as const,
  adminOverview: (scope: AdminScope) =>
    [...queryKeys.adminScope(scope), "overview"] as const,
  adminSystemHealth: (scope: AdminScope) =>
    [...queryKeys.adminScope(scope), "system-health"] as const,
  adminDeadLetterOutbox: (
    scope: AdminScope,
    filters: { storeId?: string; limit?: number; minAttempts?: number } = {}
  ) =>
    [
      ...queryKeys.adminScope(scope),
      "dead-letter-outbox",
      canonicalFilters(filters),
    ] as const,
  adminCountryAccess: (scope: AdminScope) =>
    [...queryKeys.adminScope(scope), "country-access"] as const,
  adminStores: (
    scope: AdminScope,
    filters: { q?: string; status?: string; limit?: number } = {}
  ) =>
    [
      ...queryKeys.adminScope(scope),
      "stores",
      canonicalFilters(filters),
    ] as const,
  adminStoreSubscriptionAlerts: (
    scope: AdminScope,
    storeId: string,
    filters: { limit?: number } = {}
  ) =>
    [
      ...queryKeys.adminScope(scope),
      "stores",
      storeId,
      "subscription-alerts",
      canonicalFilters(filters),
    ] as const,
  adminUsers: (
    scope: AdminScope,
    filters: { q?: string; status?: string; limit?: number } = {}
  ) =>
    [
      ...queryKeys.adminScope(scope),
      "users",
      canonicalFilters(filters),
    ] as const,
  adminKyc: (scope: AdminScope) =>
    [...queryKeys.adminScope(scope), "kyc"] as const,
  adminPlatformQrs: (scope: AdminScope) =>
    [...queryKeys.adminScope(scope), "platform-qrs"] as const,
  adminPlans: (scope: AdminScope) =>
    [...queryKeys.adminScope(scope), "plans"] as const,
  adminBillingSubmissions: (
    scope: AdminScope,
    filters: { status?: string; storeId?: string; limit?: number } = {}
  ) =>
    [
      ...queryKeys.adminScope(scope),
      "billing-submissions",
      canonicalFilters(filters),
    ] as const,
  adminPlatformRevenue: (
    scope: AdminScope,
    filters: { from?: string; to?: string } = {}
  ) =>
    [
      ...queryKeys.adminScope(scope),
      "platform-revenue",
      canonicalFilters(filters),
    ] as const,
  adminAuditLogs: (
    scope: AdminScope,
    filters: {
      storeId?: string
      actorUserId?: string
      action?: string
      targetType?: string
      from?: string
      to?: string
      q?: string
      limit?: number
    } = {}
  ) =>
    [
      ...queryKeys.adminScope(scope),
      "audit-logs",
      canonicalFilters(filters),
    ] as const,

  publicRoot: () => ["public"] as const,
  storefront: (scope: StorefrontScope) =>
    ["public", "storefront", scope.slug] as const,
  storefrontWallet: (scope: StorefrontScope, customerKey: string) =>
    ["public", "storefront", scope.slug, "wallet", customerKey] as const,
  publicPaymentRoot: () => ["public", "pay"] as const,
  publicPayment: (scope: PublicPaymentScope) =>
    ["public", "pay", scope.opaqueId] as const,
} as const
