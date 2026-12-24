import { z } from "zod"

import { MANUAL_QR_IMAGE_MIME_TYPES } from "./manual-qr.js"
import { CURRENCIES } from "./money.js"

export const SUBSCRIPTION_PLAN_CODES = [
  "free",
  "starter",
  "growth",
  "pro",
] as const
export const subscriptionPlanCodeSchema = z.enum(SUBSCRIPTION_PLAN_CODES)
export type SubscriptionPlanCode = z.infer<typeof subscriptionPlanCodeSchema>

export const PAID_SUBSCRIPTION_PLAN_CODES = ["starter", "growth", "pro"] as const
export const paidSubscriptionPlanCodeSchema = z.enum(
  PAID_SUBSCRIPTION_PLAN_CODES
)
export type PaidSubscriptionPlanCode = z.infer<
  typeof paidSubscriptionPlanCodeSchema
>

export const SUBSCRIPTION_BILLING_CYCLES = ["monthly", "yearly"] as const
export const subscriptionBillingCycleSchema = z.enum(
  SUBSCRIPTION_BILLING_CYCLES
)
export type SubscriptionBillingCycle = z.infer<
  typeof subscriptionBillingCycleSchema
>

export const STORE_SUBSCRIPTION_STATUSES = [
  "trialing",
  "active",
  "past_due",
  "expired",
  "cancelled",
] as const
export const storeSubscriptionStatusSchema = z.enum(STORE_SUBSCRIPTION_STATUSES)
export type StoreSubscriptionStatus = z.infer<
  typeof storeSubscriptionStatusSchema
>

export const SUBSCRIPTION_INVOICE_STATUSES = [
  "open",
  "awaiting_verification",
  "paid",
  "rejected",
  "void",
  "expired",
] as const
export const subscriptionInvoiceStatusSchema = z.enum(
  SUBSCRIPTION_INVOICE_STATUSES
)
export type SubscriptionInvoiceStatus = z.infer<
  typeof subscriptionInvoiceStatusSchema
>

export const SUBSCRIPTION_SUBMISSION_STATUSES = [
  "pending",
  "approved",
  "rejected",
] as const
export const subscriptionSubmissionStatusSchema = z.enum(
  SUBSCRIPTION_SUBMISSION_STATUSES
)
export type SubscriptionSubmissionStatus = z.infer<
  typeof subscriptionSubmissionStatusSchema
>

export const SUBSCRIPTION_ALERT_MILESTONES = [
  "7d",
  "3d",
  "1d",
  "past_due",
  "expired",
  "manual",
] as const
export const subscriptionAlertMilestoneSchema = z.enum(
  SUBSCRIPTION_ALERT_MILESTONES
)
export type SubscriptionAlertMilestone = z.infer<
  typeof subscriptionAlertMilestoneSchema
>

export const SUBSCRIPTION_ALERT_CHANNELS = [
  "email",
  "telegram",
  "in_app",
] as const
export const subscriptionAlertChannelSchema = z.enum(
  SUBSCRIPTION_ALERT_CHANNELS
)
export type SubscriptionAlertChannel = z.infer<
  typeof subscriptionAlertChannelSchema
>

export const SUBSCRIPTION_ALERT_DELIVERY_STATUSES = [
  "pending",
  "sent",
  "failed",
  "skipped",
] as const
export const subscriptionAlertDeliveryStatusSchema = z.enum(
  SUBSCRIPTION_ALERT_DELIVERY_STATUSES
)
export type SubscriptionAlertDeliveryStatus = z.infer<
  typeof subscriptionAlertDeliveryStatusSchema
>

export const ADMIN_PLAN_ACTIVATION_STATUSES = ["active", "trialing"] as const
export const adminPlanActivationStatusSchema = z.enum(
  ADMIN_PLAN_ACTIVATION_STATUSES
)
export type AdminPlanActivationStatus = z.infer<
  typeof adminPlanActivationStatusSchema
>

export const subscriptionAlertDeliverySchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  periodKey: z.string(),
  milestone: subscriptionAlertMilestoneSchema,
  channel: subscriptionAlertChannelSchema,
  recipient: z.string(),
  status: subscriptionAlertDeliveryStatusSchema,
  providerMessageId: z.string().nullable(),
  errorMessage: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  triggeredByUserId: z.uuid().nullable(),
  sentAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type SubscriptionAlertDeliveryDto = z.infer<
  typeof subscriptionAlertDeliverySchema
>

export const adminSubscriptionAlertHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
})
export type AdminSubscriptionAlertHistoryQuery = z.infer<
  typeof adminSubscriptionAlertHistoryQuerySchema
>

export const adminTriggerSubscriptionReminderBodySchema = z.object({
  milestone: subscriptionAlertMilestoneSchema.default("manual"),
  channels: z.array(subscriptionAlertChannelSchema).min(1).max(3).optional(),
  note: z.string().trim().max(500).optional(),
})
export type AdminTriggerSubscriptionReminderBody = z.infer<
  typeof adminTriggerSubscriptionReminderBodySchema
>

export const adminTriggerSubscriptionReminderResponseSchema = z.object({
  storeId: z.uuid(),
  milestone: subscriptionAlertMilestoneSchema,
  periodKey: z.string(),
  emailSentCount: z.number().int().nonnegative(),
  telegramSentCount: z.number().int().nonnegative(),
  inAppSentCount: z.number().int().nonnegative(),
  deliveries: z.array(subscriptionAlertDeliverySchema),
})
export type AdminTriggerSubscriptionReminderResponse = z.infer<
  typeof adminTriggerSubscriptionReminderResponseSchema
>

const platformQrUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .refine(
    (value) =>
      value.startsWith("https://") ||
      value.startsWith("http://") ||
      value.startsWith("/media/") ||
      value.startsWith("r2:"),
    { message: "Invalid QR image URL" }
  )

export const platformQrAccountSchema = z.object({
  id: z.uuid(),
  bankName: z.string(),
  accountName: z.string(),
  accountNumberMasked: z.string().nullable(),
  currency: z.enum(CURRENCIES),
  qrImageUrl: z.string(),
  instructions: z.string(),
  isDefault: z.boolean(),
  active: z.boolean(),
  sortOrder: z.number().int(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type PlatformQrAccountDto = z.infer<typeof platformQrAccountSchema>

export const createPlatformQrAccountBodySchema = z.object({
  bankName: z.string().trim().min(1).max(80),
  accountName: z.string().trim().min(1).max(120),
  accountNumberMasked: z.string().trim().max(64).nullable().optional(),
  currency: z.enum(CURRENCIES),
  qrImageUrl: platformQrUrlSchema,
  instructions: z.string().trim().max(500).default(""),
  isDefault: z.boolean().optional(),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
})
export type CreatePlatformQrAccountBody = z.infer<
  typeof createPlatformQrAccountBodySchema
>

export const patchPlatformQrAccountBodySchema = createPlatformQrAccountBodySchema
  .partial()
  .refine(
    (data) =>
      data.bankName !== undefined ||
      data.accountName !== undefined ||
      data.accountNumberMasked !== undefined ||
      data.currency !== undefined ||
      data.qrImageUrl !== undefined ||
      data.instructions !== undefined ||
      data.isDefault !== undefined ||
      data.active !== undefined ||
      data.sortOrder !== undefined,
    { message: "At least one field must be provided" }
  )
export type PatchPlatformQrAccountBody = z.infer<
  typeof patchPlatformQrAccountBodySchema
>

export const subscriptionPlanSchema = z.object({
  code: subscriptionPlanCodeSchema,
  name: z.string(),
  tagline: z.string(),
  monthlyPriceUsdMinor: z.number().int().nonnegative(),
  yearlyPriceUsdMinor: z.number().int().nonnegative(),
  maxStores: z.number().int().positive(),
  maxProducts: z.number().int().positive(),
  maxStaff: z.number().int().positive(),
  maxBroadcastsPerMonth: z.number().int().nonnegative(),
  maxMediaStorageMb: z.number().int().positive().default(50),
  maxMediaAssets: z.number().int().positive().default(150),
  khqrTier: z.enum(["tier1", "tier2"]),
  walletEnabled: z.boolean(),
  features: z.array(z.string()),
  active: z.boolean(),
  sortOrder: z.number().int(),
})
export type SubscriptionPlanDto = z.infer<typeof subscriptionPlanSchema>

export const patchSubscriptionPlanBodySchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    tagline: z.string().trim().max(240).optional(),
    monthlyPriceUsdMinor: z.number().int().nonnegative().max(100_000_000).optional(),
    yearlyPriceUsdMinor: z.number().int().nonnegative().max(1_000_000_000).optional(),
    maxStores: z.number().int().min(1).max(1_000).optional(),
    maxProducts: z.number().int().min(1).max(100_000).optional(),
    maxStaff: z.number().int().min(1).max(1_000).optional(),
    maxBroadcastsPerMonth: z.number().int().min(0).max(10_000).optional(),
    maxMediaStorageMb: z.number().int().min(1).max(1_048_576).optional(),
    maxMediaAssets: z.number().int().min(1).max(1_000_000).optional(),
    khqrTier: z.enum(["tier1", "tier2"]).optional(),
    walletEnabled: z.boolean().optional(),
    features: z.array(z.string().trim().min(1).max(160)).max(12).optional(),
    active: z.boolean().optional(),
  })
  .refine(
    (data) => Object.values(data).some((value) => value !== undefined),
    { message: "At least one field must be provided" }
  )
export type PatchSubscriptionPlanBody = z.infer<
  typeof patchSubscriptionPlanBodySchema
>

export const ADMIN_PLAN_DURATION_MODES = [
  "cycle",
  "custom_days",
  "no_expiry",
] as const
export const adminPlanDurationModeSchema = z.enum(ADMIN_PLAN_DURATION_MODES)
export type AdminPlanDurationMode = z.infer<typeof adminPlanDurationModeSchema>

export const adminAssignedUserPlanSchema = z.object({
  planCode: subscriptionPlanCodeSchema,
  billingCycle: subscriptionBillingCycleSchema,
  durationMode: adminPlanDurationModeSchema,
  durationDays: z.number().int().min(1).max(3650).nullable(),
  subscriptionStatus: adminPlanActivationStatusSchema.default("active"),
  appliedAt: z.string().nullable(),
})
export type AdminAssignedUserPlanDto = z.infer<
  typeof adminAssignedUserPlanSchema
>

export const adminPlanAssignmentSchema = z
  .object({
    planCode: subscriptionPlanCodeSchema,
    billingCycle: subscriptionBillingCycleSchema.default("monthly"),
    durationMode: adminPlanDurationModeSchema.default("cycle"),
    durationDays: z.number().int().min(1).max(3650).optional(),
    subscriptionStatus: adminPlanActivationStatusSchema.default("active"),
  })
  .superRefine((data, ctx) => {
    if (
      data.planCode !== "free" &&
      data.durationMode === "custom_days" &&
      data.durationDays === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["durationDays"],
        message: "Duration days are required for custom duration",
      })
    }
    if (data.subscriptionStatus === "trialing" && data.planCode === "free") {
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
export type AdminPlanAssignmentInput = z.input<typeof adminPlanAssignmentSchema>

export const activateStorePlanBodySchema = z
  .object({
    planCode: subscriptionPlanCodeSchema,
    billingCycle: subscriptionBillingCycleSchema.default("monthly"),
    durationMode: adminPlanDurationModeSchema.default("cycle"),
    durationDays: z.number().int().min(1).max(3650).optional(),
    subscriptionStatus: adminPlanActivationStatusSchema.default("active"),
    extendCurrentPeriod: z.boolean().default(false),
    maxProducts: z.number().int().min(1).max(100_000).optional(),
    khqrTier: z.enum(["tier1", "tier2"]).optional(),
    walletEnabled: z.boolean().optional(),
    overrides: z.record(z.string(), z.unknown()).optional(),
    note: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.planCode !== "free" &&
      data.durationMode === "custom_days" &&
      data.durationDays === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["durationDays"],
        message: "Duration days are required for custom duration",
      })
    }
    if (data.subscriptionStatus === "trialing" && data.planCode === "free") {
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
export type ActivateStorePlanBody = z.infer<typeof activateStorePlanBodySchema>

export const activateUserPlanBodySchema = z
  .object({
    storeId: z.uuid().optional(),
    planCode: subscriptionPlanCodeSchema,
    billingCycle: subscriptionBillingCycleSchema.default("monthly"),
    durationMode: adminPlanDurationModeSchema.default("cycle"),
    durationDays: z.number().int().min(1).max(3650).optional(),
    subscriptionStatus: adminPlanActivationStatusSchema.default("active"),
    extendCurrentPeriod: z.boolean().default(false),
    note: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.planCode !== "free" &&
      data.durationMode === "custom_days" &&
      data.durationDays === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["durationDays"],
        message: "Duration days are required for custom duration",
      })
    }
    if (data.subscriptionStatus === "trialing" && data.planCode === "free") {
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
export type ActivateUserPlanBody = z.infer<typeof activateUserPlanBodySchema>

export const storeSubscriptionSchema = z.object({
  storeId: z.uuid(),
  planCode: subscriptionPlanCodeSchema,
  billingCycle: subscriptionBillingCycleSchema,
  status: storeSubscriptionStatusSchema,
  currentPeriodStart: z.string(),
  currentPeriodEnd: z.string().nullable(),
  graceEndsAt: z.string().nullable(),
  lastRemindedAt: z.string().nullable(),
  daysRemaining: z.number().int().nullable(),
  isExpiringSoon: z.boolean(),
  updatedAt: z.string(),
})
export type StoreSubscriptionDto = z.infer<typeof storeSubscriptionSchema>

export const subscriptionPaymentSubmissionSchema = z.object({
  id: z.uuid(),
  invoiceId: z.uuid(),
  invoiceNumber: z.string().optional(),
  storeId: z.uuid(),
  storeName: z.string().optional(),
  storeSlug: z.string().optional(),
  ownerEmail: z.string().optional(),
  planCode: subscriptionPlanCodeSchema.optional(),
  billingCycle: subscriptionBillingCycleSchema.optional(),
  invoiceAmountMinor: z.number().int().nonnegative().optional(),
  invoiceCurrency: z.enum(CURRENCIES).optional(),
  platformQrAccountId: z.uuid().nullable(),
  submittedByUserId: z.uuid().nullable(),
  transactionRef: z.string(),
  senderBankName: z.string(),
  senderAccountName: z.string().nullable(),
  transferredAmountMinor: z.number().int().positive(),
  currency: z.enum(CURRENCIES),
  transferredAt: z.string().nullable(),
  slipImageUrl: z.string().nullable(),
  hasSlipImage: z.boolean(),
  slipHashSha256: z.string().nullable(),
  duplicateSlipCount: z.number().int().nonnegative().default(0),
  status: subscriptionSubmissionStatusSchema,
  reviewedByUserId: z.uuid().nullable(),
  reviewedByEmail: z.string().nullable().optional(),
  reviewedAt: z.string().nullable(),
  reviewNote: z.string().nullable(),
  bankStatementRef: z.string().nullable(),
  createdAt: z.string(),
})
export type SubscriptionPaymentSubmissionDto = z.infer<
  typeof subscriptionPaymentSubmissionSchema
>

export const subscriptionInvoiceSchema = z.object({
  id: z.uuid(),
  invoiceNumber: z.string(),
  storeId: z.uuid(),
  storeName: z.string().optional(),
  storeSlug: z.string().optional(),
  planCode: subscriptionPlanCodeSchema,
  planName: z.string(),
  billingCycle: subscriptionBillingCycleSchema,
  currency: z.enum(CURRENCIES),
  amountMinor: z.number().int().positive(),
  usdToKhrRate: z.number().int().positive(),
  periodStart: z.string(),
  periodEnd: z.string(),
  status: subscriptionInvoiceStatusSchema,
  platformQrAccountId: z.uuid().nullable(),
  qrBankName: z.string().nullable(),
  qrAccountName: z.string().nullable(),
  qrAccountNumberMasked: z.string().nullable(),
  qrImageUrl: z.string().nullable(),
  qrInstructions: z.string().nullable(),
  dueAt: z.string(),
  paidAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  latestSubmission: subscriptionPaymentSubmissionSchema.nullable().optional(),
})
export type SubscriptionInvoiceDto = z.infer<typeof subscriptionInvoiceSchema>

export const createSubscriptionInvoiceBodySchema = z.object({
  planCode: paidSubscriptionPlanCodeSchema,
  billingCycle: subscriptionBillingCycleSchema.default("monthly"),
  currency: z.enum(CURRENCIES).default("USD"),
  platformQrAccountId: z.uuid().optional(),
})
export type CreateSubscriptionInvoiceBody = z.infer<
  typeof createSubscriptionInvoiceBodySchema
>

export const createPlanUpgradeRequestBodySchema = z.object({
  planCode: paidSubscriptionPlanCodeSchema,
  billingCycle: subscriptionBillingCycleSchema.default("monthly"),
  contact: z
    .string()
    .trim()
    .min(3, "Enter a Telegram username, phone number or email.")
    .max(120, "Contact must be 120 characters or fewer."),
  message: z
    .string()
    .trim()
    .max(500, "Message must be 500 characters or fewer.")
    .optional(),
})
export type CreatePlanUpgradeRequestBody = z.infer<
  typeof createPlanUpgradeRequestBodySchema
>

/** A plan change that a store asked the super admin for and that is still open. */
export const planUpgradeRequestSchema = z.object({
  id: z.uuid(),
  planCode: paidSubscriptionPlanCodeSchema,
  billingCycle: subscriptionBillingCycleSchema,
  contact: z.string(),
  message: z.string().nullable(),
  createdAt: z.string(),
})
export type PlanUpgradeRequestDto = z.infer<typeof planUpgradeRequestSchema>

export const submitSubscriptionPaymentProofBodySchema = z
  .object({
    platformQrAccountId: z.uuid().optional(),
    transactionRef: z.string().trim().min(2).max(120),
    senderBankName: z.string().trim().min(1).max(80),
    senderAccountName: z.string().trim().max(120).optional(),
    transferredAmountMinor: z.number().int().positive().max(100_000_000_000),
    currency: z.enum(CURRENCIES),
    transferredAt: z.iso.datetime({ offset: true }).optional(),
    imageBase64: z.string().min(32).max(8_000_000).optional(),
    contentType: z.enum(MANUAL_QR_IMAGE_MIME_TYPES).optional(),
  })
  .refine((data) => !data.imageBase64 || Boolean(data.contentType), {
    message: "contentType is required when imageBase64 is provided",
  })
export type SubmitSubscriptionPaymentProofBody = z.infer<
  typeof submitSubscriptionPaymentProofBodySchema
>

export const reviewSubscriptionSubmissionBodySchema = z
  .object({
    decision: z.enum(["approved", "rejected"]),
    bankStatementRef: z.string().trim().max(120).optional(),
    reviewNote: z.string().trim().max(500).optional(),
  })
  .refine(
    (data) =>
      data.decision !== "rejected" ||
      Boolean(data.reviewNote && data.reviewNote.trim().length >= 3),
    { message: "A rejection reason (at least 3 characters) is required" }
  )
export type ReviewSubscriptionSubmissionBody = z.infer<
  typeof reviewSubscriptionSubmissionBodySchema
>

export const adminBillingSubmissionsQuerySchema = z.object({
  status: subscriptionSubmissionStatusSchema.optional(),
  storeId: z.uuid().optional(),
  cursor: z.string().min(1).max(256).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})
export type AdminBillingSubmissionsQuery = z.infer<
  typeof adminBillingSubmissionsQuerySchema
>

export const platformRevenueQuerySchema = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
})
export type PlatformRevenueQuery = z.infer<typeof platformRevenueQuerySchema>

export const platformRevenueCurrencyTotalSchema = z.object({
  collectedMinor: z.number().int().nonnegative(),
  invoiceCount: z.number().int().nonnegative(),
})

export const platformRevenueResponseSchema = z.object({
  from: z.string(),
  to: z.string(),
  totalsByCurrency: z.object({
    USD: platformRevenueCurrencyTotalSchema,
    KHR: platformRevenueCurrencyTotalSchema,
  }),
  activeSubscriptionsByPlan: z.object({
    free: z.number().int().nonnegative(),
    starter: z.number().int().nonnegative(),
    growth: z.number().int().nonnegative(),
    pro: z.number().int().nonnegative(),
  }),
  pendingSubmissionsCount: z.number().int().nonnegative(),
  expiringSoonCount: z.number().int().nonnegative(),
  mrrEstimatedUsdMinor: z.number().int().nonnegative(),
  dailySeries: z.array(
    z.object({
      date: z.string(),
      currency: z.enum(CURRENCIES),
      collectedMinor: z.number().int().nonnegative(),
      invoiceCount: z.number().int().nonnegative(),
    })
  ),
})
export type PlatformRevenueResponse = z.infer<
  typeof platformRevenueResponseSchema
>

export const storeBillingOverviewSchema = z.object({
  subscription: storeSubscriptionSchema,
  entitlement: z.object({
    plan: subscriptionPlanCodeSchema,
    maxProducts: z.number().int().positive(),
    khqrTier: z.enum(["tier1", "tier2"]),
    walletEnabled: z.boolean(),
  }),
  usage: z.object({
    productsCount: z.number().int().nonnegative(),
    staffCount: z.number().int().nonnegative(),
    storesCount: z.number().int().nonnegative(),
  }),
  plans: z.array(subscriptionPlanSchema),
  invoices: z.array(subscriptionInvoiceSchema),
  platformQrAccounts: z.array(platformQrAccountSchema),
  pendingUpgradeRequest: planUpgradeRequestSchema.nullable().default(null),
  usdToKhrRate: z.number().int().positive(),
})
export type StoreBillingOverviewDto = z.infer<typeof storeBillingOverviewSchema>

export function computeNextSubscriptionPeriod(
  currentPeriodEnd: Date | null | undefined,
  now: Date,
  billingCycle: SubscriptionBillingCycle
): { periodStart: Date; periodEnd: Date } {
  const base =
    currentPeriodEnd && currentPeriodEnd.getTime() > now.getTime()
      ? new Date(currentPeriodEnd.getTime())
      : new Date(now.getTime())
  const periodStart = new Date(base.getTime())
  const periodEnd = new Date(base.getTime())
  if (billingCycle === "yearly") {
    periodEnd.setUTCFullYear(periodEnd.getUTCFullYear() + 1)
  } else {
    periodEnd.setUTCMonth(periodEnd.getUTCMonth() + 1)
  }
  return { periodStart, periodEnd }
}

export function computeManualSubscriptionPeriod(input: {
  planCode: SubscriptionPlanCode
  billingCycle: SubscriptionBillingCycle
  durationMode: AdminPlanDurationMode
  durationDays?: number | null
  currentPeriodEnd?: Date | null
  extendCurrentPeriod?: boolean
  now?: Date
}): { periodStart: Date; periodEnd: Date | null } {
  const now = input.now ?? new Date()
  if (input.planCode === "free" || input.durationMode === "no_expiry") {
    return { periodStart: now, periodEnd: null }
  }
  const canExtend =
    Boolean(input.extendCurrentPeriod) &&
    input.currentPeriodEnd instanceof Date &&
    input.currentPeriodEnd.getTime() > now.getTime()
  if (input.durationMode === "custom_days") {
    const days = Math.max(1, Math.min(3650, Math.trunc(input.durationDays ?? 30)))
    const base = canExtend && input.currentPeriodEnd ? input.currentPeriodEnd : now
    return {
      periodStart: new Date(base.getTime()),
      periodEnd: new Date(base.getTime() + days * 86_400_000),
    }
  }
  return computeNextSubscriptionPeriod(
    canExtend ? input.currentPeriodEnd : null,
    now,
    input.billingCycle
  )
}
