import { z } from "zod"

import {
  deliveryFeeCollectionModeSchema,
  deliveryFeeSourceSchema,
  deliveryQuoteExpectationSchema,
  orderFulfillmentModeSchema,
} from "./delivery.js"
import { CURRENCIES } from "./money.js"

export const ORDER_DRAFT_STATUSES = [
  "draft",
  "confirmed",
  "cancelled",
  "expired",
] as const
export const orderDraftStatusSchema = z.enum(ORDER_DRAFT_STATUSES)
export type OrderDraftStatus = z.infer<typeof orderDraftStatusSchema>

export const PAYMENT_REQUEST_STATUSES = [
  "pending",
  "verified",
  "rejected",
  "expired",
  "review_required",
  "cancelled",
] as const
export const paymentRequestStatusSchema = z.enum(PAYMENT_REQUEST_STATUSES)
export type PaymentRequestStatus = z.infer<typeof paymentRequestStatusSchema>

export const PAYMENT_VERIFICATION_SOURCES = [
  "provider_verified",
  "staff_confirmed",
] as const
export const paymentVerificationSourceSchema = z.enum(
  PAYMENT_VERIFICATION_SOURCES
)
export type PaymentVerificationSource = z.infer<
  typeof paymentVerificationSourceSchema
>

export const orderDraftItemSchema = z
  .object({
    kind: z.enum(["catalog", "custom"]),
    variantId: z.string().uuid().optional(),
    productId: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(200),
    qty: z.number().int().min(1).max(999),
    unitPriceMinor: z.number().int().nonnegative().max(100_000_000_000),
    lineTotalMinor: z.number().int().nonnegative().max(100_000_000_000),
    note: z.string().trim().max(240).optional(),
  })
  .refine((item) => item.kind !== "catalog" || item.variantId !== undefined, {
    message: "Catalog order draft items require variantId",
  })
export type OrderDraftItem = z.infer<typeof orderDraftItemSchema>

export const orderDraftSchema = z.object({
  id: z.string().uuid(),
  storeId: z.string().uuid(),
  conversationId: z.string().uuid(),
  customerId: z.string().uuid(),
  createdByUserId: z.string().uuid().nullable(),
  status: orderDraftStatusSchema,
  currency: z.enum(CURRENCIES),
  items: z.array(orderDraftItemSchema),
  subtotalMinor: z.number().int().nonnegative(),
  deliveryFeeMinor: z.number().int().nonnegative(),
  courierPayableFeeMinor: z.number().int().nonnegative().default(0),
  fulfillmentMode: orderFulfillmentModeSchema.default("delivery"),
  deliveryProviderId: z.string().uuid().nullable().default(null),
  deliveryRateId: z.string().uuid().nullable().default(null),
  deliveryZoneId: z.string().uuid().nullable().default(null),
  deliveryRateVersion: z.number().int().positive().nullable().default(null),
  deliveryQuoteVersion: z.number().int().positive().nullable().default(null),
  deliveryFeeCollectionMode:
    deliveryFeeCollectionModeSchema.default("included_in_order"),
  deliveryFeeSource: deliveryFeeSourceSchema.default("store_fallback"),
  freeShippingOverride: z.boolean().default(false),
  manualDeliveryFeeMinor: z.number().int().nonnegative().nullable().default(null),
  totalMinor: z.number().int().nonnegative(),
  note: z.string().nullable(),
  confirmedOrderId: z.string().uuid().nullable(),
  confirmedAt: z.string().nullable(),
  confirmedByUserId: z.string().uuid().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type OrderDraft = z.infer<typeof orderDraftSchema>

export const createOrderDraftItemInputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("catalog"),
    variantId: z.string().uuid(),
    qty: z.number().int().min(1).max(999),
    note: z.string().trim().max(240).optional(),
  }),
  z.object({
    kind: z.literal("custom"),
    title: z.string().trim().min(1).max(200),
    qty: z.number().int().min(1).max(999),
    unitPriceMinor: z.number().int().nonnegative().max(100_000_000_000),
    note: z.string().trim().max(240).optional(),
  }),
])
export type CreateOrderDraftItemInput = z.infer<
  typeof createOrderDraftItemInputSchema
>

export const createOrderDraftBodySchema = z.object({
  items: z.array(createOrderDraftItemInputSchema).min(1).max(50),
  currency: z.enum(CURRENCIES).optional(),
  fulfillmentMode: orderFulfillmentModeSchema.default("delivery"),
  deliveryProviderId: z.string().uuid().nullable().optional(),
  deliveryRateId: z.string().uuid().nullable().optional(),
  deliveryZoneId: z.string().uuid().nullable().optional(),
  freeShipping: z.boolean().optional(),
  manualDeliveryFeeMinor: z
    .number()
    .int()
    .nonnegative()
    .max(100_000_000_000)
    .nullable()
    .optional(),
  deliveryQuote: deliveryQuoteExpectationSchema.optional(),
  deliveryFeeMinor: z
    .number()
    .int()
    .nonnegative()
    .max(100_000_000_000)
    .default(0),
  note: z.string().trim().max(500).optional(),
})
export type CreateOrderDraftBody = z.infer<typeof createOrderDraftBodySchema>

export const updateOrderDraftBodySchema = createOrderDraftBodySchema
export type UpdateOrderDraftBody = z.infer<typeof updateOrderDraftBodySchema>

export const confirmOrderDraftBodySchema = z.object({
  paymentMethod: z
    .enum(["khqr_direct", "aba_payway", "cod", "wallet"])
    .default("khqr_direct"),
  fulfillmentMode: orderFulfillmentModeSchema.optional(),
  deliveryProviderId: z.string().uuid().nullable().optional(),
  deliveryRateId: z.string().uuid().nullable().optional(),
  deliveryZoneId: z.string().uuid().optional(),
  freeShipping: z.boolean().optional(),
  manualDeliveryFeeMinor: z
    .number()
    .int()
    .nonnegative()
    .max(100_000_000_000)
    .nullable()
    .optional(),
  deliveryQuote: deliveryQuoteExpectationSchema.optional(),
  phone: z.string().trim().max(32).optional(),
  address: z.string().trim().max(300).optional(),
  note: z.string().trim().max(500).optional(),
})
export type ConfirmOrderDraftBody = z.infer<typeof confirmOrderDraftBodySchema>

export const paymentRequestSchema = z.object({
  id: z.string().uuid(),
  storeId: z.string().uuid(),
  conversationId: z.string().uuid().nullable(),
  customerId: z.string().uuid().nullable(),
  orderId: z.string().uuid().nullable(),
  createdByUserId: z.string().uuid().nullable(),
  publicToken: z.string(),
  status: paymentRequestStatusSchema,
  amountMinor: z.number().int().positive(),
  currency: z.enum(CURRENCIES),
  settlementAmountMinor: z.number().int().positive().nullable().optional(),
  settlementCurrency: z.enum(CURRENCIES).nullable().optional(),
  exchangeRateKhr: z.number().int().positive().nullable().optional(),
  title: z.string(),
  note: z.string().nullable(),
  khqrTier: z.enum(["tier1", "tier2"]),
  recipientBakongAccountId: z.string(),
  recipientMerchantName: z.string(),
  recipientMerchantCity: z.string(),
  khqrString: z.string().nullable(),
  khqrMd5: z.string().nullable(),
  khqrImageUrl: z.string().nullable(),
  qrAccountId: z.string().uuid().nullable().optional(),
  qrBankName: z.string().nullable().optional(),
  qrAccountName: z.string().nullable().optional(),
  qrAccountNumberMasked: z.string().nullable().optional(),
  qrInstructions: z.string().nullable().optional(),
  submittedTxRef: z.string().nullable().optional(),
  hasSlipProof: z.boolean().optional(),
  verificationSource: paymentVerificationSourceSchema.nullable(),
  providerTxRef: z.string().nullable(),
  providerRaw: z.record(z.string(), z.unknown()).nullable(),
  slipAttachmentId: z.string().uuid().nullable(),
  verifiedByUserId: z.string().uuid().nullable(),
  verifiedAt: z.string().nullable(),
  auditNote: z.string().nullable(),
  receiptMessageId: z.string().uuid().nullable(),
  expiresAt: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type PaymentRequest = z.infer<typeof paymentRequestSchema>

export const publicPaymentRequestStoreSchema = z.object({
  name: z.string(),
  slug: z.string(),
  logoUrl: z.string().nullable(),
  supportHandle: z.string().nullable(),
})
export type PublicPaymentRequestStore = z.infer<
  typeof publicPaymentRequestStoreSchema
>

export const publicPaymentRequestSchema = z.object({
  id: z.string().uuid(),
  publicToken: z.string(),
  status: paymentRequestStatusSchema,
  amountMinor: z.number().int().positive(),
  currency: z.enum(CURRENCIES),
  settlementAmountMinor: z.number().int().positive().nullable().optional(),
  settlementCurrency: z.enum(CURRENCIES).nullable().optional(),
  exchangeRateKhr: z.number().int().positive().nullable().optional(),
  title: z.string(),
  note: z.string().nullable(),
  khqrTier: z.enum(["tier1", "tier2"]),
  recipientMerchantName: z.string(),
  recipientMerchantCity: z.string(),
  khqrString: z.string().nullable(),
  khqrImageUrl: z.string().nullable(),
  qrBankName: z.string().nullable().optional(),
  qrAccountName: z.string().nullable().optional(),
  qrAccountNumberMasked: z.string().nullable().optional(),
  qrInstructions: z.string().nullable().optional(),
  submittedTxRef: z.string().nullable().optional(),
  hasSlipProof: z.boolean().optional(),
  rejectionReason: z.string().nullable().optional(),
  verificationSource: paymentVerificationSourceSchema.nullable(),
  verifiedAt: z.string().nullable(),
  expiresAt: z.string(),
  createdAt: z.string(),
  store: publicPaymentRequestStoreSchema,
})
export type PublicPaymentRequest = z.infer<typeof publicPaymentRequestSchema>

export const currencyPaymentSummarySchema = z.object({
  verifiedMinor: z.number().int().nonnegative(),
  pendingMinor: z.number().int().nonnegative(),
  count: z.number().int().nonnegative(),
})
export type CurrencyPaymentSummary = z.infer<
  typeof currencyPaymentSummarySchema
>

export const paymentRequestCurrencyTotalsSchema = z.object({
  USD: currencyPaymentSummarySchema,
  KHR: currencyPaymentSummarySchema,
})
export type PaymentRequestCurrencyTotals = z.infer<
  typeof paymentRequestCurrencyTotalsSchema
>

export const paymentRequestListQuerySchema = z.object({
  status: paymentRequestStatusSchema.optional(),
  conversationId: z.string().uuid().optional(),
  currency: z.enum(CURRENCIES).optional(),
  cursor: z.string().min(1).max(256).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})
export type PaymentRequestListQuery = z.infer<
  typeof paymentRequestListQuerySchema
>

export const paymentRequestListMetaSchema = z.object({
  hasMore: z.boolean(),
  nextCursor: z.string().nullable(),
  totalsByCurrency: paymentRequestCurrencyTotalsSchema,
})
export type PaymentRequestListMeta = z.infer<
  typeof paymentRequestListMetaSchema
>

export const createPaymentRequestBodySchema = z
  .object({
    conversationId: z.string().uuid().optional(),
    orderId: z.string().uuid().optional(),
    qrAccountId: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(160),
    amountMinor: z.number().int().positive().max(100_000_000_000).optional(),
    currency: z.enum(CURRENCIES).optional(),
    expiresInMinutes: z.number().int().min(1).max(10_080).default(15),
    note: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) => data.orderId !== undefined || data.amountMinor !== undefined,
    {
      message: "amountMinor is required when orderId is not provided",
    }
  )
export type CreatePaymentRequestBody = z.infer<
  typeof createPaymentRequestBodySchema
>

export const confirmPaymentRequestStaffBodySchema = z.object({
  auditNote: z.string().trim().min(3).max(500),
  slipAttachmentId: z.string().uuid().optional(),
  transactionRef: z.string().trim().min(2).max(120).optional(),
})
export type ConfirmPaymentRequestStaffBody = z.infer<
  typeof confirmPaymentRequestStaffBodySchema
>

export const sendProductCardBodySchema = z.object({
  productId: z.string().uuid(),
  locale: z.enum(["en", "km"]).optional(),
})
export type SendProductCardBody = z.infer<typeof sendProductCardBodySchema>

export const inboxProductSearchQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})
export type InboxProductSearchQuery = z.infer<
  typeof inboxProductSearchQuerySchema
>

export const inboxProductVariantSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  sku: z.string(),
  priceMinor: z.number().int().nonnegative(),
  currency: z.enum(CURRENCIES),
  stockQty: z.number().int().nonnegative(),
  reservedQty: z.number().int().nonnegative(),
  availableQty: z.number().int().nonnegative(),
})
export type InboxProductVariant = z.infer<typeof inboxProductVariantSchema>

export const inboxProductItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  nameKm: z.string(),
  description: z.string(),
  fulfillmentType: z.enum(["physical", "digital_key", "service"]),
  active: z.boolean(),
  imageUrl: z.string().nullable(),
  currency: z.enum(CURRENCIES),
  minPriceMinor: z.number().int().nonnegative(),
  maxPriceMinor: z.number().int().nonnegative(),
  totalAvailableQty: z.number().int().nonnegative(),
  deepLink: z.string().nullable(),
  variants: z.array(inboxProductVariantSchema),
})
export type InboxProductItem = z.infer<typeof inboxProductItemSchema>
