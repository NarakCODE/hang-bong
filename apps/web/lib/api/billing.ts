"use server"

import {
  adminBillingSubmissionsQuerySchema,
  createPlanUpgradeRequestBodySchema,
  createPlatformQrAccountBodySchema,
  createSubscriptionInvoiceBodySchema,
  patchPlatformQrAccountBodySchema,
  patchSubscriptionPlanBodySchema,
  planUpgradeRequestSchema,
  platformQrAccountSchema,
  platformRevenueQuerySchema,
  platformRevenueResponseSchema,
  reviewSubscriptionSubmissionBodySchema,
  slipBodySchema,
  storeBillingOverviewSchema,
  submitSubscriptionPaymentProofBodySchema,
  subscriptionInvoiceSchema,
  subscriptionPaymentSubmissionSchema,
  subscriptionPlanCodeSchema,
  subscriptionPlanSchema,
  type AdminBillingSubmissionsQuery,
  type CreatePlatformQrAccountBody,
  type CreateSubscriptionInvoiceBody,
  type PatchPlatformQrAccountBody,
  type PatchSubscriptionPlanBody,
  type PlatformQrAccountDto,
  type PlatformRevenueQuery,
  type PlatformRevenueResponse,
  type ReviewSubscriptionSubmissionBody,
  type StoreBillingOverviewDto,
  type SubmitSubscriptionPaymentProofBody,
  type SubscriptionInvoiceDto,
  type SubscriptionPaymentSubmissionDto,
  type SubscriptionPlanCode,
  type SubscriptionPlanDto,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData, apiPage } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"

const uploadedQrSchema = z.object({
  url: z.string().min(1),
})

const deletedPlatformQrSchema = z.object({
  id: z.uuid(),
  archived: z.boolean().optional(),
  deleted: z.boolean().optional(),
})

const submitBillingProofResponseSchema = z.object({
  invoice: subscriptionInvoiceSchema,
  submission: subscriptionPaymentSubmissionSchema,
})

const reviewBillingSubmissionResponseSchema = z.object({
  submission: subscriptionPaymentSubmissionSchema,
  invoice: subscriptionInvoiceSchema,
  alreadyReviewed: z.boolean().optional(),
})

function keyFor(call?: ApiCall): string {
  return call?.idempotencyKey ?? crypto.randomUUID()
}

export async function getStoreBillingOverview(
  storeId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `/api/v1/stores/${requireUuid(storeId, "Store id")}/billing`,
      storeBillingOverviewSchema,
      call
    )
  )
}

export async function createStoreBillingInvoice(
  storeId: string,
  input: z.input<typeof createSubscriptionInvoiceBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createSubscriptionInvoiceBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `/api/v1/stores/${requireUuid(storeId, "Store id")}/billing/invoices`,
      subscriptionInvoiceSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor(call),
        impersonationSessionId: call?.impersonationSessionId,
      }
    )
  })
}

export async function requestStorePlanUpgrade(
  storeId: string,
  input: z.input<typeof createPlanUpgradeRequestBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createPlanUpgradeRequestBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `/api/v1/stores/${requireUuid(storeId, "Store id")}/billing/upgrade-requests`,
      planUpgradeRequestSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor(call),
        impersonationSessionId: call?.impersonationSessionId,
      }
    )
  })
}

export async function submitStoreBillingProof(
  storeId: string,
  invoiceId: string,
  input: z.input<typeof submitSubscriptionPaymentProofBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = submitSubscriptionPaymentProofBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `/api/v1/stores/${requireUuid(storeId, "Store id")}/billing/invoices/${requireUuid(invoiceId, "Invoice id")}/submit-proof`,
      submitBillingProofResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor(call),
        impersonationSessionId: call?.impersonationSessionId,
      }
    )
  })
}

export async function listAdminPlatformQrAccounts(
  query?: { activeOnly?: boolean; currency?: "USD" | "KHR" },
  call?: ApiCall
) {
  return settle(() =>
    apiData(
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
}

export async function createAdminPlatformQrAccount(
  input: z.input<typeof createPlatformQrAccountBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createPlatformQrAccountBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      "/api/v1/admin/platform-qr-accounts",
      platformQrAccountSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function patchAdminPlatformQrAccount(
  qrAccountId: string,
  input: z.input<typeof patchPlatformQrAccountBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = patchPlatformQrAccountBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `/api/v1/admin/platform-qr-accounts/${requireUuid(qrAccountId, "Platform QR id")}`,
      platformQrAccountSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function deleteAdminPlatformQrAccount(
  qrAccountId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `/api/v1/admin/platform-qr-accounts/${requireUuid(qrAccountId, "Platform QR id")}`,
      deletedPlatformQrSchema,
      {
        method: "DELETE",
        ...call,
      }
    )
  )
}

export async function uploadAdminPlatformQrAccountImage(
  input: z.input<typeof slipBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = slipBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData("/api/v1/admin/platform-qr-accounts/media", uploadedQrSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function listAdminSubscriptionPlans(call?: ApiCall) {
  return settle(() =>
    apiData("/api/v1/admin/plans", z.array(subscriptionPlanSchema), call)
  )
}

export async function patchAdminSubscriptionPlan(
  code: SubscriptionPlanCode,
  input: z.input<typeof patchSubscriptionPlanBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsedCode = subscriptionPlanCodeSchema.safeParse(code)
    if (!parsedCode.success) invalidInput(parsedCode.error)
    const parsed = patchSubscriptionPlanBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `/api/v1/admin/plans/${encodeURIComponent(parsedCode.data)}`,
      subscriptionPlanSchema,
      {
        method: "PATCH",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function listAdminBillingSubmissions(
  query?: Partial<AdminBillingSubmissionsQuery>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = adminBillingSubmissionsQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    return apiPage(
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
}

export async function reviewAdminBillingSubmission(
  submissionId: string,
  input: z.input<typeof reviewSubscriptionSubmissionBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = reviewSubscriptionSubmissionBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `/api/v1/admin/billing/submissions/${requireUuid(submissionId, "Submission id")}/review`,
      reviewBillingSubmissionResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor(call),
        impersonationSessionId: call?.impersonationSessionId,
      }
    )
  })
}

export async function getAdminPlatformRevenue(
  query?: PlatformRevenueQuery,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = platformRevenueQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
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
}

export type {
  AdminBillingSubmissionsQuery,
  CreatePlatformQrAccountBody,
  CreateSubscriptionInvoiceBody,
  PatchPlatformQrAccountBody,
  PatchSubscriptionPlanBody,
  PlatformQrAccountDto,
  PlatformRevenueQuery,
  PlatformRevenueResponse,
  ReviewSubscriptionSubmissionBody,
  StoreBillingOverviewDto,
  SubmitSubscriptionPaymentProofBody,
  SubscriptionInvoiceDto,
  SubscriptionPaymentSubmissionDto,
  SubscriptionPlanCode,
  SubscriptionPlanDto,
}
