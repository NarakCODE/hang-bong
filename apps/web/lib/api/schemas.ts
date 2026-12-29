import {
  PLATFORM_ROLES,
  STORE_ROLES,
  adminAssignedUserPlanSchema,
  aiAutoReplyConfigSchema,
  botUiConfigSchema,
  businessTypeSchema,
  fulfillmentTypeSchema,
  numberedPageMetaSchema,
  onboardingMetaSchema,
  orderPaymentProofSchema,
  pageMetaSchema,
  paymentConfigSchema,
  productListMetaSchema,
  productStatusCountsSchema,
  productStatusFilterSchema,
  storeSubscriptionSchema,
  structuredLocationSnapshotSchema,
  uiConfigSchema,
  userApprovalStatusSchema,
  type NumberedPageMeta,
  type PageMeta,
  type ProductListMeta,
  type ProductStatusCounts,
  type ProductStatusFilter,
  type UserApprovalStatus,
} from "@hangbong/contracts"
import { z } from "zod"

export {
  numberedPageMetaSchema,
  pageMetaSchema,
  productListMetaSchema,
  productStatusCountsSchema,
  productStatusFilterSchema,
  type NumberedPageMeta,
  type PageMeta,
  type ProductListMeta,
  type ProductStatusCounts,
  type ProductStatusFilter,
}

export type Page<T, TMeta = PageMeta> = {
  data: T[]
  meta: TMeta
}

export const PRODUCT_STATUS_FILTERS = productStatusFilterSchema.options

const entitlementSchema = z.object({
  plan: z.enum(["free", "starter", "growth", "pro"]),
  maxProducts: z.number().int(),
  khqrTier: z.enum(["tier1", "tier2"]),
  walletEnabled: z.boolean(),
})

export const storeRecordSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  location: z.string().nullable(),
  locationDetail: structuredLocationSnapshotSchema.nullable().optional(),
  currency: z.enum(["USD", "KHR"]),
  status: z.enum(["draft", "active", "suspended"]),
  businessType: businessTypeSchema.default("general_retail"),
  onboardingMeta: onboardingMetaSchema.optional(),
  logoUrl: z.string().nullable(),
  supportHandle: z.string().nullable(),
  telegramChannelId: z.string().nullable().optional(),
  botId: z.string().nullable(),
  botUsername: z.string().nullable(),
  botConnected: z.boolean(),
  webhookConfigured: z.boolean(),
  botUiConfig: botUiConfigSchema,
  aiAutoReplyConfig: aiAutoReplyConfigSchema.optional(),
  uiConfig: uiConfigSchema,
  paymentConfig: paymentConfigSchema,
  entitlement: entitlementSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type StoreRecord = z.infer<typeof storeRecordSchema>

export const adminStoreRecordSchema = storeRecordSchema.extend({
  suspendedReason: z.string().nullable().optional(),
  suspendedAt: z.string().nullable().optional(),
  ownerName: z.string().optional(),
  ownerEmail: z.string().optional(),
  productCount: z.number().int().optional(),
  staffCount: z.number().int().optional(),
  orders24h: z.number().int().optional(),
  gmv24hMinorUsd: z.number().int().optional(),
  subscription: storeSubscriptionSchema.nullable().optional(),
})

export type AdminStoreApiRecord = z.infer<typeof adminStoreRecordSchema>

export const adminUserOwnedStoreSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  status: z.enum(["draft", "active", "suspended"]),
  plan: z.enum(["free", "starter", "growth", "pro"]),
  maxProducts: z.number().int(),
  khqrTier: z.enum(["tier1", "tier2"]),
  subscription: storeSubscriptionSchema.nullable().optional(),
})
export type AdminUserOwnedStoreRecord = z.infer<
  typeof adminUserOwnedStoreSchema
>

export const adminUserRecordSchema = z.object({
  id: z.uuid(),
  email: z.email().nullable(),
  displayName: z.string(),
  platformRole: z.enum(PLATFORM_ROLES),
  approvalStatus: userApprovalStatusSchema,
  signupCountryCode: z.string().nullable(),
  reviewedByUserId: z.uuid().nullable(),
  reviewedByEmail: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  reviewNote: z.string().nullable(),
  mfaEnabled: z.boolean(),
  storeCount: z.number().int(),
  assignedPlan: adminAssignedUserPlanSchema.nullable().optional(),
  ownedStores: z.array(adminUserOwnedStoreSchema).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type AdminUserApiRecord = z.infer<typeof adminUserRecordSchema>

export const kycSubmissionSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  storeName: z.string(),
  slug: z.string(),
  ownerName: z.string(),
  ownerEmail: z.string(),
  businessType: z.string(),
  registrationNo: z.string(),
  bakongAccountId: z.string(),
  bankName: z.string(),
  submittedAt: z.string(),
  status: z.enum(["pending", "approved", "rejected"]),
  reviewedBy: z.string().nullable(),
  reviewNote: z.string().nullable(),
  documents: z.array(
    z.object({
      label: z.string(),
      filename: z.string(),
      uploadedAt: z.string(),
    })
  ),
})

export type KycSubmissionApiRecord = z.infer<typeof kycSubmissionSchema>

export const stockAdjustmentLogSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  variantId: z.uuid(),
  productName: z.string(),
  variantTitle: z.string(),
  delta: z.number().int(),
  resultingAvailable: z.number().int(),
  reason: z.string(),
  note: z.string().nullable(),
  actorName: z.string(),
  createdAt: z.string(),
})

export type StockAdjustmentLogApiRecord = z.infer<
  typeof stockAdjustmentLogSchema
>

export const storeAnalyticsSchema = z.object({
  range: z.enum(["today", "7d", "30d"]),
  paidRevenueMinor: z.number().int(),
  paidOrderCount: z.number().int(),
  totalOrderCount: z.number().int(),
  awaitingVerificationCount: z.number().int(),
  conversionRate: z.number(),
})

export type StoreAnalyticsRecord = z.infer<typeof storeAnalyticsSchema>

export const storeSyncSchema = storeRecordSchema.extend({
  telegramSynced: z.boolean(),
})

export const botConnectionSchema = z.object({
  botId: z.string(),
  botUsername: z.string().nullable(),
  webhookUrl: z.string(),
  status: z.enum(["draft", "active", "suspended"]),
})

export const ownerLinkSchema = z.object({
  url: z.string().url(),
  expiresInSeconds: z.number().int(),
})

export const deletedStoreSchema = z.object({
  id: z.uuid(),
  deleted: z.literal(true),
})

export const memberSchema = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  email: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable().optional(),
  role: z.enum(STORE_ROLES),
  telegramLinked: z.boolean(),
  telegramUsername: z.string().nullable(),
  receiveOrderAlerts: z.boolean(),
  createdAt: z.string(),
})

export type MemberRecord = z.infer<typeof memberSchema>

export const invitationSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  role: z.enum(STORE_ROLES),
  expiresAt: z.string(),
  acceptedAt: z.string().nullable(),
  createdAt: z.string(),
})

export type InvitationRecord = z.infer<typeof invitationSchema>

export const createdInvitationSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  role: z.enum(STORE_ROLES),
  expiresAt: z.string(),
  inviteUrl: z.url(),
  emailSent: z.boolean(),
})

export type CreatedInvitation = z.infer<typeof createdInvitationSchema>

export const invitationPreviewSchema = z.object({
  storeName: z.string(),
  inviterName: z.string(),
  email: z.string(),
  role: z.enum(STORE_ROLES),
  expiresAt: z.string(),
  status: z.enum(["pending", "accepted", "expired"]),
})

export type InvitationPreview = z.infer<typeof invitationPreviewSchema>

export const acceptedInvitationSchema = z.object({
  storeId: z.uuid(),
  role: z.enum(STORE_ROLES),
})

export const categorySchema = z.object({
  id: z.uuid(),
  parentId: z.uuid().nullable().optional().default(null),
  name: z.string(),
  nameKm: z.string(),
  sortOrder: z.number().int(),
  active: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type CategoryRecord = z.infer<typeof categorySchema>

export const variantSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  sku: z.string(),
  priceMinor: z.number().int(),
  currency: z.enum(["USD", "KHR"]),
  stockQty: z.number().int(),
  reservedQty: z.number().int(),
  availableQty: z.number().int(),
  lowStockThreshold: z.number().int(),
  barcode: z.string().nullable().optional(),
  liveCode: z.string().nullable().optional(),
})

export const productSchema = z.object({
  id: z.uuid(),
  categoryId: z.uuid().nullable(),
  name: z.string(),
  nameKm: z.string(),
  description: z.string(),
  fulfillmentType: fulfillmentTypeSchema,
  active: z.boolean(),
  imageLabel: z.string(),
  imageUrl: z.string().nullable(),
  galleryUrls: z.array(z.string()).optional().default([]),
  telegramChannelMessageId: z.number().int().nullable().optional(),
  telegramChannelPostedAt: z.string().nullable().optional(),
  channelPostError: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  variants: z.array(variantSchema),
})

export type ProductRecord = z.infer<typeof productSchema>

export const deletedRecordSchema = z.union([
  z.object({ id: z.uuid(), deleted: z.literal(true) }),
  z.object({
    id: z.uuid(),
    deleted: z.literal(false),
    active: z.boolean(),
  }),
])

export const stockAdjustmentSchema = z.object({
  variantId: z.uuid(),
  stockQty: z.number().int(),
  resultingAvailable: z.number().int(),
  log: z.object({
    id: z.uuid(),
    variantId: z.uuid(),
    productId: z.uuid(),
    delta: z.number().int(),
    resultingAvailable: z.number().int(),
    reason: z.string(),
    note: z.string().nullable(),
    actorUserId: z.uuid().nullable(),
    createdAt: z.string(),
  }),
})

export const digitalKeyImportSchema = z.object({
  inserted: z.number().int(),
  stockQty: z.number().int(),
})

export const orderStatusSchema = z.enum([
  "pending_payment",
  "awaiting_verification",
  "partially_paid",
  "paid",
  "preparing",
  "shipped",
  "ready_for_pickup",
  "completed",
  "partially_refunded",
  "refunded",
  "rejected",
  "expired",
  "cancelled",
])

export type OrderStatus = z.infer<typeof orderStatusSchema>

export const orderCustomerSchema = z.object({
  id: z.uuid(),
  telegramUserId: z.number().int().nullable().optional(),
  telegramUsername: z.string().nullable(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  phone: z.string().nullable(),
  avatarUrl: z.string().nullable().optional(),
  languageCode: z.string().nullable(),
})

export const orderSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  status: orderStatusSchema,
  paymentStatus: z.string().optional(),
  fulfillmentStatus: z.string().optional(),
  origin: z.string().optional(),
  paymentMethod: z.enum(["khqr_direct", "aba_payway", "cod", "wallet"]),
  khqrTier: z.enum(["tier1", "tier2"]).nullable(),
  currency: z.enum(["USD", "KHR"]),
  subtotalMinor: z.number().int(),
  discountMinor: z.number().int().nonnegative().optional(),
  deliveryFeeMinor: z.number().int(),
  totalMinor: z.number().int(),
  paidMinor: z.number().int().nonnegative().optional(),
  refundedMinor: z.number().int().nonnegative().optional(),
  exchangeRateKhr: z.number().int().positive().optional(),
  codStatus: z.enum(["unpaid", "collected", "failed"]).nullable().optional(),
  deliveryZoneId: z.uuid().nullable().optional(),
  deliveryZoneName: z.string().nullable().optional(),
  fulfillmentMode: z.enum(["delivery", "pickup"]).optional(),
  deliveryProviderId: z.uuid().nullable().optional(),
  deliveryProviderCode: z.string().nullable().optional(),
  deliveryProviderName: z.string().nullable().optional(),
  deliveryProviderNameKm: z.string().nullable().optional(),
  deliveryRateId: z.uuid().nullable().optional(),
  deliveryRateName: z.string().nullable().optional(),
  deliveryRateNameKm: z.string().nullable().optional(),
  deliveryRateVersion: z.number().int().positive().nullable().optional(),
  deliveryQuoteVersion: z.number().int().positive().nullable().optional(),
  deliveryRateCurrency: z.enum(["USD", "KHR"]).nullable().optional(),
  deliveryRateAmountMinor: z.number().int().nonnegative().nullable().optional(),
  deliveryFreeShippingThresholdMinor: z
    .number()
    .int()
    .nonnegative()
    .nullable()
    .optional(),
  deliveryFeeCollectionMode: z
    .enum(["included_in_order", "pay_to_courier"])
    .optional(),
  deliveryFeeSource: z.string().optional(),
  courierPayableFeeMinor: z.number().int().nonnegative().optional(),
  trackingNumber: z.string().nullable().optional(),
  trackingUrl: z.string().nullable().optional(),
  trackingToken: z.string().optional(),
  sourcePost: z
    .object({
      plannedPostId: z.string().nullable(),
      channelPostId: z.string().nullable(),
      network: z.enum(["telegram", "facebook", "instagram", "tiktok"]),
      productName: z.string(),
      productNameKm: z.string(),
      externalPostId: z.string().nullable(),
    })
    .nullable()
    .optional(),
  totalLabel: z.string(),
  khqrString: z.string().nullable(),
  khqrImageUrl: z.string().nullable(),
  slipImageUrl: z.string().nullable(),
  qrAccountId: z.uuid().nullable().optional(),
  qrBankName: z.string().nullable().optional(),
  qrAccountName: z.string().nullable().optional(),
  qrCurrency: z.enum(["USD", "KHR"]).nullable().optional(),
  qrInstructions: z.string().nullable().optional(),
  paymentReference: z.string().nullable().optional(),
  latestProof: orderPaymentProofSchema.nullable().optional(),
  checkoutPhone: z.string().nullable(),
  checkoutAddress: z.string().nullable(),
  deliveryLocation: structuredLocationSnapshotSchema.nullable().optional(),
  checkoutNote: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  expiresAt: z.string().nullable(),
  paidAt: z.string().nullable(),
  printCount: z.number().int().nonnegative().optional(),
  printedAt: z.string().nullable().optional(),
  parcelLabelPrintCount: z.number().int().nonnegative().optional(),
  parcelLabelPrintedAt: z.string().nullable().optional(),
  receiptPrintCount: z.number().int().nonnegative().optional(),
  receiptPrintedAt: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
  customer: orderCustomerSchema.nullable().optional(),
  items: z.array(
    z.object({
      id: z.uuid(),
      productId: z.uuid().nullable(),
      variantId: z.uuid().nullable(),
      sku: z.string().nullable().optional(),
      name: z.string(),
      variantTitle: z.string(),
      fulfillmentType: fulfillmentTypeSchema,
      quantity: z.number().int(),
      unitPriceMinor: z.number().int(),
      lineTotalMinor: z.number().int(),
      itemNote: z.string().nullable().optional(),
    })
  ),
})

export type OrderRecord = z.infer<typeof orderSchema>

export const orderTransactionSchema = z.object({
  id: z.uuid(),
  provider: z.enum(["khqr_direct", "aba_payway", "cod", "wallet"]).optional(),
  tranId: z.string().nullable().optional(),
  txType: z.enum(["full", "deposit", "balance", "refund"]).optional(),
  paymentOption: z.string().nullable().optional(),
  amountMinor: z.number().int(),
  currency: z.enum(["USD", "KHR"]),
  exchangeRateKhr: z.number().int().nullable().optional(),
  status: z.string(),
  settledAt: z.string().nullable().optional(),
  createdAt: z.string(),
})

export type OrderTransactionRecord = z.infer<typeof orderTransactionSchema>

export const orderFinanceMutationSchema = z.object({
  order: z.union([orderSchema, z.object({ id: z.uuid() }).passthrough()]),
  transaction: z
    .union([orderTransactionSchema, z.object({ id: z.uuid() }).passthrough()])
    .nullable()
    .optional(),
})

export const resendDeliverySchema = z.object({
  id: z.uuid(),
  queued: z.literal(true),
})

export const impersonationSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  mode: z.string(),
  expiresAt: z.string(),
  header: z.string(),
})

export const auditLogSchema = z.object({
  id: z.uuid(),
  actorUserId: z.uuid(),
  action: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  storeId: z.uuid().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  requestId: z.string().nullable(),
  createdAt: z.string(),
})

export type AuditLogRecord = z.infer<typeof auditLogSchema>

export const mfaSetupSchema = z.object({
  secret: z.string().min(1),
  otpauthUrl: z.string().min(1),
})

export const accessUserSchema = z.object({
  id: z.uuid(),
  email: z.email().nullable(),
  displayName: z.string().min(1),
  platformRole: z.enum([
    "user",
    "platform_support",
    "platform_admin",
    "super_admin",
  ]),
  mfaEnabled: z.boolean(),
  onboardingComplete: z.boolean(),
})

export type AccessUser = z.infer<typeof accessUserSchema>

/** Server-only parse of a freshly issued session. Do not return this object. */
export const issuedAccessSchema = z.object({
  accessToken: z.string().min(20),
  user: accessUserSchema,
})
