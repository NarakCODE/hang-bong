"use server"

import {
  activateStorePlanBodySchema,
  activateUserPlanBodySchema,
  adminStoreQuerySchema,
  adminUserQuerySchema,
  entitlementPatchSchema,
  reviewKycBodySchema,
  reviewUserApprovalBodySchema,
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

const auditQuerySchema = z.object({
  cursor: z.string().min(1).max(256).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  storeId: z.uuid().optional(),
})

function storePath(storeId: string, suffix = ""): string {
  return `/api/v1/admin/stores/${requireUuid(storeId, "Store id")}${suffix}`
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

export async function createStoreImpersonation(
  storeId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(storePath(storeId, "/impersonation"), impersonationSchema, {
      method: "POST",
      ...call,
    })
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
  query?: { cursor?: string; limit?: number; storeId?: string },
  call?: ApiCall
) {
  return settle(() => {
    const parsed = auditQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    return apiPage("/api/v1/admin/audit-logs", auditLogSchema, {
      ...call,
      query: parsed.data,
    })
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
