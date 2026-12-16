"use server"

import {
  activateStorePlanBodySchema,
  activateUserPlanBodySchema,
  adminAuditLogQuerySchema,
  adminCountryAccessPolicyDtoSchema,
  adminDeadLetterOutboxItemSchema,
  adminDeadLetterOutboxQuerySchema,
  adminGeoVerificationTokenResultSchema,
  adminOverviewSchema,
  adminRequeueOutboxBodySchema,
  adminRequeueOutboxResultSchema,
  adminStoreQuerySchema,
  adminTriggerSubscriptionReminderBodySchema,
  adminTriggerSubscriptionReminderResponseSchema,
  adminUserQuerySchema,
  countryAccessPolicyOverrideSchema,
  createImpersonationBodySchema,
  entitlementPatchSchema,
  issueGeoVerificationTokenBodySchema,
  reviewKycBodySchema,
  reviewUserApprovalBodySchema,
  revokeImpersonationResultSchema,
  revokeUserSessionsResultSchema,
  slipBodySchema,
  suspendStoreBodySchema,
  type UserApprovalStatus,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData, apiPage } from "@/lib/api/http"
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
  impersonationSchema,
  kycSubmissionSchema,
  storeRecordSchema,
} from "@/lib/api/schemas"

function storePath(storeId: string, suffix = ""): string {
  return `/api/v1/admin/stores/${requireUuid(storeId, "Store id")}${suffix}`
}

export async function getAdminOverview(call?: ApiCall) {
  return settle(() =>
    apiData("/api/v1/admin/overview", adminOverviewSchema, call)
  )
}

export async function listAdminStores(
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
    return apiPage("/api/v1/admin/stores", adminStoreRecordSchema, {
      ...call,
      query: {
        cursor: parsed.data.cursor,
        limit: parsed.data.limit,
        q: parsed.data.q ? parsed.data.q : undefined,
        status: parsed.data.status,
      },
    })
  })
}

export async function getAdminStore(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId), adminStoreRecordSchema, call)
  )
}

export async function suspendAdminStore(
  storeId: string,
  input: z.input<typeof suspendStoreBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = suspendStoreBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/suspend"), storeRecordSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function overrideStoreEntitlement(
  storeId: string,
  input: z.input<typeof entitlementPatchSchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = entitlementPatchSchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/entitlement"), storeRecordSchema, {
      method: "PATCH",
      body: parsed.data,
      ...call,
    })
  })
}

export async function activateAdminStorePlan(
  storeId: string,
  input: z.input<typeof activateStorePlanBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = activateStorePlanBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/plan/activate"), adminStoreRecordSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function triggerAdminStoreSubscriptionReminder(
  storeId: string,
  input?: z.input<typeof adminTriggerSubscriptionReminderBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = adminTriggerSubscriptionReminderBodySchema.safeParse(
      input ?? {}
    )
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/subscription-alerts/remind"),
      adminTriggerSubscriptionReminderResponseSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function createStoreImpersonation(
  storeId: string,
  input?: z.input<typeof createImpersonationBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = createImpersonationBodySchema.safeParse(input ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/impersonation"), impersonationSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function revokeStoreImpersonation(
  sessionId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `/api/v1/admin/impersonation/${requireUuid(sessionId, "Impersonation session id")}`,
      revokeImpersonationResultSchema,
      {
        method: "DELETE",
        ...call,
      }
    )
  )
}

export async function reactivateAdminStore(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId, "/reactivate"), storeRecordSchema, {
      method: "POST",
      ...call,
    })
  )
}

export async function resyncAdminWebhook(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId, "/webhook/resync"), storeRecordSchema, {
      method: "POST",
      ...call,
    })
  )
}

export async function syncAdminStoreLogo(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId, "/logo/sync"), storeRecordSchema, {
      method: "POST",
      ...call,
    })
  )
}

export async function uploadAdminStoreCover(
  storeId: string,
  input: z.input<typeof slipBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = slipBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/cover"), storeRecordSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function removeAdminStoreCover(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId, "/cover"), storeRecordSchema, {
      method: "DELETE",
      ...call,
    })
  )
}

export async function listAdminKyc(call?: ApiCall) {
  return settle(() =>
    apiData("/api/v1/admin/kyc", z.array(kycSubmissionSchema), call)
  )
}

export async function reviewAdminKyc(
  submissionId: string,
  input: z.input<typeof reviewKycBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = reviewKycBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `/api/v1/admin/kyc/${requireUuid(submissionId, "KYC submission id")}/review`,
      kycSubmissionSchema.nullable(),
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function listAuditLogs(
  query?: z.input<typeof adminAuditLogQuerySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = adminAuditLogQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    return apiPage("/api/v1/admin/audit-logs", auditLogSchema, {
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
}

export async function revokeAdminUserSessions(userId: string, call?: ApiCall) {
  return settle(() =>
    apiData(
      `/api/v1/admin/users/${requireUuid(userId, "User id")}/revoke-sessions`,
      revokeUserSessionsResultSchema,
      {
        method: "POST",
        body: {},
        ...call,
      }
    )
  )
}

export async function listAdminDeadLetterOutbox(
  query?: z.input<typeof adminDeadLetterOutboxQuerySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = adminDeadLetterOutboxQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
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
}

export async function requeueAdminDeadLetterOutbox(
  body: z.input<typeof adminRequeueOutboxBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = adminRequeueOutboxBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      "/api/v1/admin/outbox/requeue",
      adminRequeueOutboxResultSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function getAdminCountryAccess(call?: ApiCall) {
  return settle(() =>
    apiData(
      "/api/v1/admin/country-access",
      adminCountryAccessPolicyDtoSchema,
      call
    )
  )
}

export async function updateAdminCountryAccess(
  body: z.input<typeof countryAccessPolicyOverrideSchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = countryAccessPolicyOverrideSchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      "/api/v1/admin/country-access",
      adminCountryAccessPolicyDtoSchema,
      {
        method: "PUT",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function resetAdminCountryAccess(call?: ApiCall) {
  return settle(() =>
    apiData(
      "/api/v1/admin/country-access",
      adminCountryAccessPolicyDtoSchema,
      {
        method: "DELETE",
        ...call,
      }
    )
  )
}

export async function issueAdminGeoVerificationToken(
  body: z.input<typeof issueGeoVerificationTokenBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = issueGeoVerificationTokenBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      "/api/v1/admin/country-access/verification-token",
      adminGeoVerificationTokenResultSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function listAdminUsers(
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
    return apiPage("/api/v1/admin/users", adminUserRecordSchema, {
      ...call,
      query: {
        cursor: parsed.data.cursor,
        limit: parsed.data.limit,
        q: parsed.data.q ? parsed.data.q : undefined,
        status: parsed.data.status,
      },
    })
  })
}

export async function reviewAdminUserApproval(
  userId: string,
  input: z.input<typeof reviewUserApprovalBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = reviewUserApprovalBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `/api/v1/admin/users/${requireUuid(userId, "User id")}/review`,
      adminUserRecordSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

export async function activateAdminUserPlan(
  userId: string,
  input: z.input<typeof activateUserPlanBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = activateUserPlanBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `/api/v1/admin/users/${requireUuid(userId, "User id")}/plan/activate`,
      adminUserRecordSchema,
      {
        method: "POST",
        body: parsed.data,
        ...call,
      }
    )
  })
}

const superAdminEmailResultSchema = z.object({
  sent: z.boolean(),
  recipient: z.string(),
  merchantId: z.string(),
  sentAt: z.string(),
})

export async function emailSuperAdminForMerchant(
  userId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `/api/v1/admin/users/${requireUuid(userId, "User id")}/email-super-admin`,
      superAdminEmailResultSchema,
      {
        method: "POST",
        body: {},
        ...call,
      }
    )
  )
}

export async function requestSuperAdminApprovalEmail(call?: ApiCall) {
  return settle(() =>
    apiData(
      "/api/v1/auth/me/email-super-admin",
      superAdminEmailResultSchema,
      {
        method: "POST",
        body: {},
        ...call,
      }
    )
  )
}
