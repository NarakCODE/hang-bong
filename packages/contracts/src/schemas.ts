import { z } from "zod"

import {
  businessTypeSchema,
  onboardingMetaSchema,
} from "./business-presets.js"
import { botUiConfigSchema } from "./bot-ui.js"
import {
  deliveryQuoteExpectationSchema,
  orderFulfillmentModeSchema,
} from "./delivery.js"
import { structuredLocationInputSchema } from "./location.js"
import {
  adminPlanActivationStatusSchema,
  adminPlanDurationModeSchema,
  adminPlanAssignmentSchema,
  subscriptionBillingCycleSchema,
} from "./billing.js"
import { CURRENCIES } from "./money.js"
import {
  MAX_PRODUCT_IMAGES,
  PRODUCT_IMAGE_URL_MAX_LENGTH,
  isAllowedProductImageUrl,
} from "./media.js"
import { cursorQuerySchema, pageMetaSchema } from "./pagination.js"
import { paymentConfigSchema } from "./payment-config.js"
import { STORE_ROLES } from "./rbac.js"
import { uiConfigSchema } from "./ui-config.js"

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .min(2)
  .max(48)

const optionalGeoVerificationToken = z
  .string()
  .trim()
  .min(16)
  .max(2048)
  .optional()

const optionalTurnstileToken = z.string().trim().min(1).max(4096).optional()

export const registerBodySchema = z.object({
  email: z.email().max(254),
  password: z.string().min(10).max(200),
  displayName: z.string().trim().min(1).max(80),
  geoVerificationToken: optionalGeoVerificationToken,
  turnstileToken: optionalTurnstileToken,
})

/** The name is asked for after the email is verified. Older clients still send it here. */
export const registerStartBodySchema = z.object({
  email: z.email().max(254),
  displayName: z.string().trim().min(1).max(80).optional(),
  geoVerificationToken: optionalGeoVerificationToken,
  turnstileToken: optionalTurnstileToken,
})

export const registerVerifyBodySchema = z.object({
  verificationToken: z.string().trim().min(16).max(512),
  code: z.string().trim().regex(/^\d{6}$/),
})

export const registerResendBodySchema = z.object({
  verificationToken: z.string().trim().min(16).max(512),
  turnstileToken: optionalTurnstileToken,
})

export const registerCompleteBodySchema = z.object({
  completionToken: z.string().trim().min(16).max(512),
  displayName: z.string().trim().min(1).max(80).optional(),
  password: z.string().min(10).max(200),
  geoVerificationToken: optionalGeoVerificationToken,
})

export const loginBodySchema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(200),
  turnstileToken: optionalTurnstileToken,
})

export const forgotPasswordBodySchema = z.object({
  email: z.email().max(254),
  turnstileToken: optionalTurnstileToken,
})

export const forgotPasswordVerifyBodySchema = z.object({
  verificationToken: z.string().trim().min(16).max(512),
  code: z.string().trim().regex(/^\d{6}$/),
})

export const forgotPasswordResendBodySchema = z.object({
  verificationToken: z.string().trim().min(16).max(512),
  turnstileToken: optionalTurnstileToken,
})

export const resetPasswordBodySchema = z.object({
  token: z.string().trim().min(20).max(512),
  password: z.string().min(10).max(200),
  turnstileToken: optionalTurnstileToken,
})

export const changePasswordBodySchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10).max(200),
})

export const mfaVerifyBodySchema = z.object({
  challengeToken: z.string().min(20).max(4000),
  code: z.string().regex(/^\d{6}$/),
})

export const mfaSetupBodySchema = z.object({
  password: z.string().min(1).max(200).optional(),
  currentCode: z.string().regex(/^\d{6}$/).optional(),
})

export const mfaConfirmBodySchema = z.object({
  code: z.string().regex(/^\d{6}$/),
})

export const googleOAuthStartBodySchema = z.object({
  redirectUri: z.string().url().max(500).optional(),
  nextPath: z.string().max(500).optional(),
})

export const googleOAuthCallbackBodySchema = z.object({
  code: z.string().min(1).max(2000),
  state: z.string().min(16).max(512),
  redirectUri: z.string().url().max(500).optional(),
  geoVerificationToken: optionalGeoVerificationToken,
})

export const telegramOAuthStartBodySchema = z.object({
  redirectUri: z.string().url().max(500).optional(),
  nextPath: z.string().max(500).optional(),
})

export const telegramOAuthCallbackBodySchema = z.object({
  code: z.string().min(1).max(2000),
  state: z.string().min(16).max(512),
  redirectUri: z.string().url().max(500).optional(),
  geoVerificationToken: optionalGeoVerificationToken,
})

export const facebookOAuthStartBodySchema = z.object({
  redirectUri: z.string().url().max(500).optional(),
  nextPath: z.string().max(500).optional(),
})

export const facebookOAuthCallbackBodySchema = z.object({
  code: z.string().min(1).max(2000),
  state: z.string().min(16).max(512),
  redirectUri: z.string().url().max(500).optional(),
  geoVerificationToken: optionalGeoVerificationToken,
})

export const updateProfileBodySchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  avatarUrl: z.string().trim().max(500).nullable().optional(),
})

export const setupPasswordBodySchema = z.object({
  password: z.string().min(10).max(200),
})

export const bindEmailStartBodySchema = z.object({
  email: z.email().max(254),
})

export const bindEmailResendBodySchema = z.object({
  verificationToken: z.string().trim().min(16).max(512),
})

export const bindEmailVerifyBodySchema = z.object({
  verificationToken: z.string().trim().min(16).max(512),
  code: z.string().trim().regex(/^\d{6}$/),
})

export const createStoreBodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: slugSchema.optional(),
  location: z.string().trim().max(120).optional(),
  locationDetail: structuredLocationInputSchema.optional(),
  currency: z.enum(CURRENCIES),
  businessType: businessTypeSchema.default("general_retail"),
  seedCategories: z.boolean().default(true),
  starterCategories: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
})

export const telegramChannelIdSchema = z
  .string()
  .trim()
  .regex(
    /^(@[A-Za-z][A-Za-z0-9_]{3,31}|-100\d{5,20})$/,
    "Use @channelusername or numeric channel ID (-100...)"
  )

export const patchStoreBodySchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  slug: slugSchema.optional(),
  location: z.string().trim().max(120).nullable().optional(),
  locationDetail: structuredLocationInputSchema.nullable().optional(),
  currency: z.enum(CURRENCIES).optional(),
  supportHandle: z.string().trim().max(64).nullable().optional(),
  telegramChannelId: telegramChannelIdSchema.nullable().optional(),
  businessType: businessTypeSchema.optional(),
  onboardingMeta: onboardingMetaSchema.partial().optional(),
})

export const analyticsQuerySchema = z.object({
  range: z.enum(["today", "7d", "30d"]).default("today"),
})

export const USER_APPROVAL_STATUSES = [
  "pending",
  "approved",
  "rejected",
] as const
export type UserApprovalStatus = (typeof USER_APPROVAL_STATUSES)[number]
export const userApprovalStatusSchema = z.enum(USER_APPROVAL_STATUSES)

export const reviewKycBodySchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  note: z.string().trim().max(500).optional(),
})

export const reviewUserApprovalBodySchema = z
  .object({
    decision: userApprovalStatusSchema,
    note: z.string().trim().max(500).optional(),
    assignedPlan: adminPlanAssignmentSchema.nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.decision === "rejected" || data.decision === "pending") &&
      (!data.note || data.note.length === 0)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["note"],
        message:
          data.decision === "rejected"
            ? "Review note is required when rejecting an account"
            : "Review note is required when moving an account to pending",
      })
    }
  })

export const connectBotBodySchema = z.object({
  botToken: z
    .string()
    .trim()
    .regex(/^\d{6,16}:[A-Za-z0-9_-]{20,}$/),
})

export const patchBotUiBodySchema = botUiConfigSchema
export const patchUiBodySchema = uiConfigSchema
export const patchPaymentBodySchema = paymentConfigSchema

export const fulfillmentTypeSchema = z.enum([
  "physical",
  "digital_key",
  "service",
])

export const categoryBodySchema = z.object({
  name: z.string().trim().min(1).max(80),
  nameKm: z.string().trim().max(80).default(""),
  parentId: z.uuid().nullable().optional(),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  active: z.boolean().default(true),
})

export const categoryPatchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  nameKm: z.string().trim().max(80).optional(),
  parentId: z.uuid().nullable().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  active: z.boolean().optional(),
})

export const variantInputSchema = z.object({
  id: z.uuid().optional(),
  title: z.string().trim().min(1).max(80),
  sku: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  priceMinor: z.number().int().nonnegative().max(100_000_000_000),
  stockQty: z.number().int().nonnegative().max(1_000_000).default(0),
  lowStockThreshold: z.number().int().nonnegative().max(1_000_000).default(0),
  barcode: z.string().trim().max(64).nullable().optional(),
  liveCode: z
    .string()
    .trim()
    .max(32)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "Live code must be alphanumeric")
    .nullable()
    .optional(),
})

export const productImageUrlSchema = z
  .string()
  .trim()
  .max(PRODUCT_IMAGE_URL_MAX_LENGTH)
  .refine(isAllowedProductImageUrl, {
    message: "Image URL must be a valid https:// URL",
  })

export const productBodySchema = z.object({
  name: z.string().trim().min(1).max(120),
  nameKm: z.string().trim().max(120).default(""),
  description: z.string().trim().max(4000).default(""),
  categoryId: z.uuid().nullable().optional(),
  fulfillmentType: fulfillmentTypeSchema,
  active: z.boolean().default(true),
  imageLabel: z.string().trim().max(80).default(""),
  imageUrl: productImageUrlSchema.nullable().optional(),
  galleryUrls: z.array(productImageUrlSchema).max(MAX_PRODUCT_IMAGES).optional(),
  postToChannel: z.boolean().optional(),
  variants: z.array(variantInputSchema).min(1).max(30),
})

export const productPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  nameKm: z.string().trim().max(120).optional(),
  description: z.string().trim().max(4000).optional(),
  categoryId: z.uuid().nullable().optional(),
  fulfillmentType: fulfillmentTypeSchema.optional(),
  active: z.boolean().optional(),
  imageLabel: z.string().trim().max(80).optional(),
  imageUrl: productImageUrlSchema.nullable().optional(),
  galleryUrls: z.array(productImageUrlSchema).max(MAX_PRODUCT_IMAGES).optional(),
  postToChannel: z.boolean().optional(),
  variants: z.array(variantInputSchema).min(1).max(30).optional(),
})

export const stockAdjustmentBodySchema = z.object({
  variantId: z.uuid(),
  delta: z
    .number()
    .int()
    .min(-1_000_000)
    .max(1_000_000)
    .refine((value) => value !== 0, {
      message: "Delta must be non-zero",
    }),
  reason: z.enum([
    "restock",
    "damaged",
    "recount",
    "return",
    "order_deduction",
    "correction",
  ]),
  note: z.string().trim().max(500).optional(),
})

export const digitalKeysBulkBodySchema = z.object({
  keysText: z.string().min(1).max(500_000),
})

export const checkoutItemSchema = z.object({
  variantId: z.uuid(),
  qty: z.number().int().min(1).max(99),
  note: z.string().trim().max(240).optional(),
})

export const saveStorefrontDraftBodySchema = z.object({
  items: z.array(checkoutItemSchema).min(1).max(20),
  postToken: z.string().trim().min(1).max(64).optional(),
})
export type SaveStorefrontDraftBody = z.infer<
  typeof saveStorefrontDraftBodySchema
>

export const createOrderBodySchema = z.object({
  items: z.array(checkoutItemSchema).min(1).max(20),
  postToken: z.string().trim().min(1).max(64).optional(),
  paymentMethod: z.enum(["khqr_direct", "aba_payway", "cod", "wallet"]),
  qrAccountId: z.uuid().optional(),
  fulfillmentMode: orderFulfillmentModeSchema.default("delivery"),
  deliveryProviderId: z.uuid().optional(),
  deliveryRateId: z.uuid().optional(),
  deliveryZoneId: z.uuid().optional(),
  deliveryQuote: deliveryQuoteExpectationSchema.optional(),
  phone: z.string().trim().max(32).optional(),
  address: z.string().trim().max(300).optional(),
  deliveryLocation: structuredLocationInputSchema.optional(),
  note: z.string().trim().max(500).optional(),
})

export const verifyPaymentBodySchema = z.object({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(300).optional(),
  transactionRef: z.string().trim().min(2).max(120).optional(),
  proofId: z.uuid().optional(),
})

export const slipBodySchema = z.object({
  imageBase64: z.string().min(32).max(8_000_000),
  contentType: z.enum([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/avif",
    "image/heic",
    "image/heif",
  ]),
})

export const fulfillBodySchema = z.object({
  status: z.enum(["preparing", "shipped", "ready_for_pickup", "completed"]),
  deliveryProviderId: z.uuid().optional(),
  trackingNumber: z.string().trim().max(120).optional(),
  trackingUrl: z.string().url().max(500).optional(),
})

export const topupBodySchema = z.object({
  amountMinor: z.number().int().positive().max(100_000_000_000),
})

export const invitationBodySchema = z.object({
  email: z.email().max(254),
  role: z.enum(STORE_ROLES),
})

export const memberPatchSchema = z.object({
  role: z.enum(STORE_ROLES).optional(),
  receiveOrderAlerts: z.boolean().optional(),
})

export const suspendStoreBodySchema = z.object({
  reason: z.string().trim().min(1).max(300),
})

export const entitlementPatchSchema = z
  .object({
    plan: z.enum(["free", "starter", "growth", "pro"]),
    maxProducts: z.number().int().min(1).max(100_000),
    khqrTier: z.enum(["tier1", "tier2"]),
    walletEnabled: z.boolean(),
    overrides: z.record(z.string(), z.unknown()).optional(),
    billingCycle: subscriptionBillingCycleSchema.optional(),
    durationMode: adminPlanDurationModeSchema.optional(),
    durationDays: z.number().int().min(1).max(3650).optional(),
    subscriptionStatus: adminPlanActivationStatusSchema.optional(),
    extendCurrentPeriod: z.boolean().optional(),
    note: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.plan !== "free" &&
      data.durationMode === "custom_days" &&
      data.durationDays === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["durationDays"],
        message: "Duration days are required for custom duration",
      })
    }
    if (data.subscriptionStatus === "trialing" && data.plan === "free") {
      ctx.addIssue({
        code: "custom",
        path: ["subscriptionStatus"],
        message: "Free plan cannot be activated as a trial",
      })
    }
    if (
      data.subscriptionStatus === "trialing" &&
      data.durationMode === "no_expiry"
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["subscriptionStatus"],
        message: "Trial subscriptions require an expiration date",
      })
    }
  })

export const adminStoreQuerySchema = cursorQuerySchema.extend({
  status: z.enum(["draft", "active", "suspended"]).optional(),
})

export const adminUserQuerySchema = cursorQuerySchema.extend({
  status: userApprovalStatusSchema.optional(),
})

export const productStatusFilterSchema = z.enum(["all", "published", "draft"])

export type ProductStatusFilter = z.infer<typeof productStatusFilterSchema>

export const productListQuerySchema = cursorQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: productStatusFilterSchema.optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).optional(),
  updatedAfter: z.iso.datetime({ offset: true }).optional(),
})

export type ProductListQuery = z.infer<typeof productListQuerySchema>

export const productStatusCountsSchema = z.object({
  all: z.number().int().min(0),
  published: z.number().int().min(0),
  draft: z.number().int().min(0),
})

export type ProductStatusCounts = z.infer<typeof productStatusCountsSchema>

export const productListMetaSchema = pageMetaSchema.extend({
  counts: productStatusCountsSchema.optional(),
})

export type ProductListMeta = z.infer<typeof productListMetaSchema>

export const stockAdjustmentListQuerySchema = z.object({
  cursor: z.string().min(1).max(256).optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

export type StockAdjustmentListQuery = z.infer<
  typeof stockAdjustmentListQuerySchema
>

export const ORDER_PAYMENT_STATUSES = [
  "unpaid",
  "awaiting_verification",
  "partially_paid",
  "paid",
  "partially_refunded",
  "refunded",
  "failed",
  "expired",
  "rejected",
] as const
export const orderPaymentStatusSchema = z.enum(ORDER_PAYMENT_STATUSES)
export type OrderPaymentStatus = z.infer<typeof orderPaymentStatusSchema>

export const ORDER_FULFILLMENT_STATUSES = [
  "pending",
  "preparing",
  "shipped",
  "ready_for_pickup",
  "completed",
  "cancelled",
] as const
export const orderFulfillmentStatusSchema = z.enum(ORDER_FULFILLMENT_STATUSES)
export type OrderFulfillmentStatus = z.infer<typeof orderFulfillmentStatusSchema>

export const ORDER_ORIGINS = ["telegram", "storefront", "inbox", "pos"] as const
export const orderOriginSchema = z.enum(ORDER_ORIGINS)
export type OrderOrigin = z.infer<typeof orderOriginSchema>

export const orderStatusFilterSchema = z.enum([
  "pending_payment",
  "awaiting_verification",
  "partially_paid",
  "paid",
  "preparing",
  "shipped",
  "ready_for_pickup",
  "completed",
  "rejected",
  "expired",
  "cancelled",
  "refunded",
  "partially_refunded",
])
export type OrderStatusFilter = z.infer<typeof orderStatusFilterSchema>

export const orderListQuerySchema = cursorQuerySchema.omit({ q: true }).extend({
  status: orderStatusFilterSchema.optional(),
  paymentStatus: orderPaymentStatusSchema.optional(),
  fulfillmentStatus: orderFulfillmentStatusSchema.optional(),
  origin: orderOriginSchema.optional(),
  updatedAfter: z.iso.datetime({ offset: true }).optional(),
})
