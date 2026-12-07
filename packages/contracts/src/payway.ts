import { z } from "zod"

import { deliveryZoneCoverageSchema } from "./location.js"
import { CURRENCIES, type Currency } from "./money.js"

export const PAYWAY_METHODS = [
  "khqr",
  "abapay",
  "cards",
  "cod",
  "wallet",
] as const
export type PaywayMethod = (typeof PAYWAY_METHODS)[number]

export const PAYWAY_OPTIONS = [
  "abapay_khqr",
  "abapay_deeplink",
  "cards",
  "cod",
  "wallet",
] as const
export type PaywayOption = (typeof PAYWAY_OPTIONS)[number]

export const PAYWAY_ENVIRONMENTS = ["sandbox", "production"] as const
export type PaywayEnvironment = (typeof PAYWAY_ENVIRONMENTS)[number]

export const PAYMENT_PROVIDERS = [
  "khqr_direct",
  "aba_payway",
  "cod",
  "wallet",
] as const
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number]

export const PAYMENT_TX_TYPES = [
  "full",
  "deposit",
  "balance",
  "refund",
] as const
export type PaymentTxType = (typeof PAYMENT_TX_TYPES)[number]

export const COD_STATUSES = ["unpaid", "collected", "failed"] as const
export type CodStatus = (typeof COD_STATUSES)[number]

export const DEFAULT_USD_TO_KHR_RATE = 4100

export const storePaywayConfigDtoSchema = z.object({
  storeId: z.uuid(),
  provider: z.enum(PAYMENT_PROVIDERS),
  environment: z.enum(PAYWAY_ENVIRONMENTS),
  hasMerchantId: z.boolean(),
  hasApiKey: z.boolean(),
  hasRsaPublicKey: z.boolean(),
  merchantIdMask: z.string().nullable(),
  configured: z.boolean(),
  enabledMethods: z.array(z.enum(PAYWAY_METHODS)),
  usdToKhrRate: z.number().int().min(1).max(100_000),
  allowDeposits: z.boolean(),
  defaultDepositPercent: z.number().int().min(1).max(99),
  updatedAt: z.string(),
})
export type StorePaywayConfigDto = z.infer<typeof storePaywayConfigDtoSchema>

export const upsertStorePaywayConfigBodySchema = z.object({
  environment: z.enum(PAYWAY_ENVIRONMENTS).default("sandbox"),
  merchantId: z.string().trim().max(128).nullable().optional(),
  apiKey: z.string().trim().max(512).nullable().optional(),
  rsaPublicKey: z.string().trim().max(8192).nullable().optional(),
  enabledMethods: z.array(z.enum(PAYWAY_METHODS)).min(1).max(5),
  usdToKhrRate: z.number().int().min(100).max(100_000).default(4100),
  allowDeposits: z.boolean().default(false),
  defaultDepositPercent: z.number().int().min(1).max(99).default(30),
})
export type UpsertStorePaywayConfigBody = z.infer<
  typeof upsertStorePaywayConfigBodySchema
>

export const paywayCheckoutBodySchema = z.object({
  orderId: z.uuid().optional(),
  paymentOption: z.enum(PAYWAY_OPTIONS),
  txType: z.enum(["full", "deposit", "balance"]).default("full"),
  amountMinor: z.number().int().positive().max(100_000_000_000).optional(),
  returnUrl: z.string().url().max(2000).optional(),
  cancelUrl: z.string().url().max(2000).optional(),
})
export type PaywayCheckoutBody = z.infer<typeof paywayCheckoutBodySchema>

export const paywayCheckoutResponseSchema = z.object({
  transactionId: z.uuid(),
  tranId: z.string(),
  orderId: z.uuid().nullable(),
  provider: z.enum(PAYMENT_PROVIDERS),
  paymentOption: z.enum(PAYWAY_OPTIONS),
  txType: z.enum(PAYMENT_TX_TYPES),
  amountMinor: z.number().int().positive(),
  currency: z.enum(CURRENCIES),
  settlementAmountMinor: z.number().int().positive().nullable().optional(),
  settlementCurrency: z.enum(CURRENCIES).nullable().optional(),
  exchangeRateKhr: z.number().int().positive(),
  khqrString: z.string().nullable(),
  abapayDeeplink: z.string().nullable(),
  checkoutUrl: z.string().nullable(),
  status: z.enum(["pending", "succeeded", "failed", "rejected"]),
  expiresAt: z.string().nullable(),
})
export type PaywayCheckoutResponse = z.infer<
  typeof paywayCheckoutResponseSchema
>

export const paywayCallbackBodySchema = z
  .object({
    tran_id: z.string().trim().min(1).max(128),
    status: z.union([z.string(), z.number()]).transform((v) => String(v)),
    apv: z.string().trim().max(128).optional(),
    return_params: z.string().max(2000).optional(),
    amount: z.union([z.string(), z.number()]).optional(),
    currency: z.string().max(16).optional(),
    hash: z.string().trim().min(1).max(512).optional(),
  })
  .passthrough()
export type PaywayCallbackBody = z.infer<typeof paywayCallbackBodySchema>

export const orderRefundBodySchema = z.object({
  amountMinor: z.number().int().positive().max(100_000_000_000).optional(),
  reason: z.string().trim().max(300).optional(),
})
export type OrderRefundBody = z.infer<typeof orderRefundBodySchema>

export const codStatusPatchBodySchema = z.object({
  codStatus: z.enum(COD_STATUSES),
  note: z.string().trim().max(300).optional(),
})
export type CodStatusPatchBody = z.infer<typeof codStatusPatchBodySchema>

export const deliveryZoneSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  name: z.string(),
  nameKm: z.string(),
  currency: z.enum(CURRENCIES).nullable().optional(),
  feeMinor: z.number().int().nonnegative(),
  freeShippingThresholdMinor: z.number().int().nonnegative().nullable(),
  coverage: deliveryZoneCoverageSchema.nullable().default(null),
  sortOrder: z.number().int(),
  active: z.boolean(),
  archivedAt: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type DeliveryZoneDto = z.infer<typeof deliveryZoneSchema>

export const createDeliveryZoneBodySchema = z.object({
  name: z.string().trim().min(1).max(120),
  nameKm: z.string().trim().max(120).default(""),
  feeMinor: z.number().int().nonnegative().max(100_000_000_000),
  freeShippingThresholdMinor: z
    .number()
    .int()
    .nonnegative()
    .max(100_000_000_000)
    .nullable()
    .optional(),
  coverage: deliveryZoneCoverageSchema.nullable().optional(),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  active: z.boolean().default(true),
})
export type CreateDeliveryZoneBody = z.infer<
  typeof createDeliveryZoneBodySchema
>

export const patchDeliveryZoneBodySchema = createDeliveryZoneBodySchema
  .partial()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.nameKm !== undefined ||
      data.feeMinor !== undefined ||
      data.freeShippingThresholdMinor !== undefined ||
      data.coverage !== undefined ||
      data.sortOrder !== undefined ||
      data.active !== undefined,
    { message: "At least one field must be provided" }
  )
export type PatchDeliveryZoneBody = z.infer<typeof patchDeliveryZoneBodySchema>

const isoDateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date format")

export const reconciliationQuerySchema = z.object({
  from: isoDateStringSchema.optional(),
  to: isoDateStringSchema.optional(),
  paymentMethod: z.string().trim().max(64).optional(),
})
export type ReconciliationQuery = z.infer<typeof reconciliationQuerySchema>

export const settlementSummaryRowSchema = z.object({
  settlementDate: z.string(),
  currency: z.enum(CURRENCIES),
  paymentMethod: z.string(),
  grossMinor: z.number().int(),
  refundMinor: z.number().int(),
  netMinor: z.number().int(),
  txCount: z.number().int().nonnegative(),
})
export type SettlementSummaryRow = z.infer<typeof settlementSummaryRowSchema>

export const reconciliationResponseSchema = z.object({
  from: z.string(),
  to: z.string(),
  totalsByCurrency: z.object({
    USD: z.object({
      grossMinor: z.number().int(),
      refundMinor: z.number().int(),
      netMinor: z.number().int(),
      txCount: z.number().int().nonnegative(),
    }),
    KHR: z.object({
      grossMinor: z.number().int(),
      refundMinor: z.number().int(),
      netMinor: z.number().int(),
      txCount: z.number().int().nonnegative(),
    }),
  }),
  rows: z.array(settlementSummaryRowSchema),
})
export type ReconciliationResponse = z.infer<
  typeof reconciliationResponseSchema
>

export const financeExportQuerySchema = z.object({
  format: z.enum(["csv", "xlsx"]).default("csv"),
  from: isoDateStringSchema.optional(),
  to: isoDateStringSchema.optional(),
})
export type FinanceExportQuery = z.infer<typeof financeExportQuerySchema>

export function convertMinorWithRate(
  amountMinor: number,
  fromCurrency: Currency,
  usdToKhrRate: number
): { currency: Currency; amountMinor: number } {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new Error("amountMinor must be a safe integer")
  }
  if (!Number.isFinite(usdToKhrRate) || usdToKhrRate <= 0) {
    throw new Error("usdToKhrRate must be greater than zero")
  }
  if (fromCurrency === "USD") {
    return {
      currency: "KHR",
      amountMinor: Math.round((amountMinor / 100) * usdToKhrRate),
    }
  }
  return {
    currency: "USD",
    amountMinor: Math.round((amountMinor / usdToKhrRate) * 100),
  }
}

export function computeDeliveryZoneFee(
  subtotalMinor: number,
  zone: { feeMinor: number; freeShippingThresholdMinor: number | null }
): number {
  if (!Number.isSafeInteger(subtotalMinor) || subtotalMinor < 0) {
    throw new Error("subtotalMinor must be a non-negative safe integer")
  }
  if (
    zone.freeShippingThresholdMinor !== null &&
    subtotalMinor >= zone.freeShippingThresholdMinor
  ) {
    return 0
  }
  return Math.max(0, zone.feeMinor)
}
