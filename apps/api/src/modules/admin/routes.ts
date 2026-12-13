import { z } from "zod"

import {
  ERROR_CODES,
  activateStorePlanBodySchema,
  activateUserPlanBodySchema,
  adminStoreQuerySchema,
  adminUserQuerySchema,
  countryAccessPolicyOverrideSchema,
  cursorQuerySchema,
  entitlementPatchSchema,
  issueGeoVerificationTokenBodySchema,
  reviewKycBodySchema,
  reviewUserApprovalBodySchema,
  suspendStoreBodySchema,
} from "@hangbong/contracts"

import type { EmailTransport } from "../../lib/email.js"
import { AppError } from "../../lib/errors.js"
import type { ZodApp } from "../../types.js"
import { requirePlatformPermission } from "../../middleware/auth-merchant.js"

import {
  activateAdminStorePlan,
  activateUserPlanAdmin,
  adminStore,
  createImpersonation,
  emailSuperAdminMerchantReview,
  getCountryAccessPolicyAdmin,
  issueCountryAccessVerificationTokenAdmin,
  listAdminDeadLetterOutbox,
  listAdminStores,
  listAdminUsers,
  listAuditLogs,
  listKycSubmissions,
  overrideEntitlement,
  reactivateStore,
  requeueAdminDeadLetterOutbox,
  resetCountryAccessPolicyAdmin,
  resyncStoreWebhook,
  reviewKycSubmission,
  reviewUserApproval,
  suspendStore,
  syncAdminStoreBotLogo,
  updateCountryAccessPolicyAdmin,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const userParams = z.object({ userId: z.uuid() })
const kycParams = z.object({ submissionId: z.uuid() })
const auditQuery = cursorQuerySchema.extend({ storeId: z.uuid().optional() })
const outboxDeadLetterQuery = z.object({
  storeId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  minAttempts: z.coerce.number().int().min(1).max(10).optional(),
})
const requeueOutboxBody = z
  .object({
    ids: z.array(z.uuid()).min(1).max(100).optional(),
    storeId: z.uuid().optional(),
    limit: z.number().int().min(1).max(200).default(50),
    includeAll: z.boolean().optional(),
  })
  .refine(
    (data) => Boolean(data.ids?.length || data.storeId || data.includeAll),
    "Specify ids, storeId, or includeAll=true"
  )

export async function registerAdminRoutes(
  app: ZodApp,
  options?: { emailTransport?: EmailTransport }
): Promise<void> {
  app.get(
    "/api/v1/admin/users",
    {
      preHandler: requirePlatformPermission("users:manage"),
      schema: { querystring: adminUserQuerySchema },
    },
    async (request) =>
      listAdminUsers({
        cursor: request.query.cursor,
        limit: request.query.limit,
        q: request.query.q,
        status: request.query.status,
      })
  )

  app.post(
    "/api/v1/admin/users/:userId/review",
    {
      preHandler: requirePlatformPermission("users:manage"),
      schema: { params: userParams, body: reviewUserApprovalBodySchema },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await reviewUserApproval(
          {
            userId: request.params.userId,
            actorUserId: actor.userId,
            decision: request.body.decision,
            note: request.body.note,
            assignedPlan: request.body.assignedPlan,
            requestId: request.id,
          },
          {
            emailTransport: options?.emailTransport,
            logger: request.log,
          }
        ),
      }
    }
  )

  app.post(
    "/api/v1/admin/users/:userId/plan/activate",
    {
      preHandler: requirePlatformPermission("users:manage"),
      schema: { params: userParams, body: activateUserPlanBodySchema },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await activateUserPlanAdmin({
          userId: request.params.userId,
          actorUserId: actor.userId,
          requestId: request.id,
          storeId: request.body.storeId,
          planCode: request.body.planCode,
          billingCycle: request.body.billingCycle,
          durationMode: request.body.durationMode,
          durationDays: request.body.durationDays,
          extendCurrentPeriod: request.body.extendCurrentPeriod,
          note: request.body.note,
        }),
      }
    }
  )

  app.post(
    "/api/v1/admin/users/:userId/email-super-admin",
    {
      preHandler: requirePlatformPermission("users:manage"),
      schema: { params: userParams },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await emailSuperAdminMerchantReview(
          {
            userId: request.params.userId,
            actorUserId: actor.userId,
            requestId: request.id,
          },
          {
            emailTransport: options?.emailTransport,
            logger: request.log,
          }
        ),
      }
    }
  )

  app.get(
    "/api/v1/admin/stores",
    {
      preHandler: requirePlatformPermission("stores:read"),
      schema: { querystring: adminStoreQuerySchema },
    },
    async (request) =>
      listAdminStores({
        cursor: request.query.cursor,
        limit: request.query.limit,
        q: request.query.q,
        status: request.query.status,
      })
  )

  app.get(
    "/api/v1/admin/stores/:storeId",
    {
      preHandler: requirePlatformPermission("stores:read"),
      schema: { params: storeParams },
    },
    async (request) => ({ data: await adminStore(request.params.storeId) })
  )

  app.post(
    "/api/v1/admin/stores/:storeId/suspend",
    {
      preHandler: requirePlatformPermission("stores:suspend"),
      schema: { params: storeParams, body: suspendStoreBodySchema },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await suspendStore({
          storeId: request.params.storeId,
          actorUserId: actor.userId,
          reason: request.body.reason,
          requestId: request.id,
        }),
      }
    }
  )

  app.patch(
    "/api/v1/admin/stores/:storeId/entitlement",
    {
      preHandler: requirePlatformPermission("entitlements:write"),
      schema: { params: storeParams, body: entitlementPatchSchema },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await overrideEntitlement({
          storeId: request.params.storeId,
          actorUserId: actor.userId,
          requestId: request.id,
          plan: request.body.plan,
          maxProducts: request.body.maxProducts,
          khqrTier: request.body.khqrTier,
          walletEnabled: request.body.walletEnabled,
          overrides: request.body.overrides,
          billingCycle: request.body.billingCycle,
          durationMode: request.body.durationMode,
          durationDays: request.body.durationDays,
          extendCurrentPeriod: request.body.extendCurrentPeriod,
          note: request.body.note,
        }),
      }
    }
  )

  app.post(
    "/api/v1/admin/stores/:storeId/plan/activate",
    {
      preHandler: requirePlatformPermission("entitlements:write"),
      schema: { params: storeParams, body: activateStorePlanBodySchema },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await activateAdminStorePlan({
          storeId: request.params.storeId,
          actorUserId: actor.userId,
          requestId: request.id,
          planCode: request.body.planCode,
          billingCycle: request.body.billingCycle,
          durationMode: request.body.durationMode,
          durationDays: request.body.durationDays,
          extendCurrentPeriod: request.body.extendCurrentPeriod,
          maxProducts: request.body.maxProducts,
          khqrTier: request.body.khqrTier,
          walletEnabled: request.body.walletEnabled,
          overrides: request.body.overrides,
          note: request.body.note,
        }),
      }
    }
  )

  app.post(
    "/api/v1/admin/stores/:storeId/impersonation",
    {
      preHandler: requirePlatformPermission("impersonate:create"),
      schema: { params: storeParams },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await createImpersonation({
          storeId: request.params.storeId,
          actorUserId: actor.userId,
          requestId: request.id,
        }),
      }
    }
  )

  app.post(
    "/api/v1/admin/stores/:storeId/reactivate",
    {
      preHandler: requirePlatformPermission("stores:suspend"),
      schema: { params: storeParams },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await reactivateStore({
          storeId: request.params.storeId,
          actorUserId: actor.userId,
          requestId: request.id,
        }),
      }
    }
  )

  app.post(
    "/api/v1/admin/stores/:storeId/webhook/resync",
    {
      preHandler: requirePlatformPermission("stores:suspend"),
      schema: { params: storeParams },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await resyncStoreWebhook({
          storeId: request.params.storeId,
          actorUserId: actor.userId,
          requestId: request.id,
        }),
      }
    }
  )

  app.post(
    "/api/v1/admin/stores/:storeId/logo/sync",
    {
      preHandler: requirePlatformPermission("stores:suspend"),
      schema: { params: storeParams },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await syncAdminStoreBotLogo({
          storeId: request.params.storeId,
          actorUserId: actor.userId,
          requestId: request.id,
        }),
      }
    }
  )

  app.get(
    "/api/v1/admin/kyc",
    {
      preHandler: requirePlatformPermission("stores:read"),
    },
    async () => ({ data: await listKycSubmissions() })
  )

  app.post(
    "/api/v1/admin/kyc/:submissionId/review",
    {
      preHandler: requirePlatformPermission("entitlements:write"),
      schema: { params: kycParams, body: reviewKycBodySchema },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await reviewKycSubmission({
          submissionId: request.params.submissionId,
          actorUserId: actor.userId,
          decision: request.body.decision,
          note: request.body.note,
          requestId: request.id,
        }),
      }
    }
  )

  app.get(
    "/api/v1/admin/audit-logs",
    {
      preHandler: requirePlatformPermission("audit:read"),
      schema: { querystring: auditQuery },
    },
    async (request) =>
      listAuditLogs({
        cursor: request.query.cursor,
        limit: request.query.limit,
        storeId: request.query.storeId,
      })
  )

  app.get(
    "/api/v1/admin/outbox/dead-letter",
    {
      preHandler: requirePlatformPermission("stores:read"),
      schema: { querystring: outboxDeadLetterQuery },
    },
    async (request) => ({
      data: await listAdminDeadLetterOutbox({
        storeId: request.query.storeId,
        limit: request.query.limit,
        minAttempts: request.query.minAttempts,
      }),
    })
  )

  app.post(
    "/api/v1/admin/outbox/requeue",
    {
      preHandler: requirePlatformPermission("stores:suspend"),
      schema: { body: requeueOutboxBody },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await requeueAdminDeadLetterOutbox({
          actorUserId: actor.userId,
          requestId: request.id,
          ids: request.body.ids,
          storeId: request.body.storeId,
          limit: request.body.limit,
        }),
      }
    }
  )

  app.get(
    "/api/v1/admin/country-access",
    { preHandler: requirePlatformPermission("audit:read") },
    async () => {
      return { data: await getCountryAccessPolicyAdmin() }
    }
  )

  app.put(
    "/api/v1/admin/country-access",
    {
      preHandler: requirePlatformPermission("users:manage"),
      schema: { body: countryAccessPolicyOverrideSchema },
    },
    async (request) => {
      const actor = request.auth!
      return {
        data: await updateCountryAccessPolicyAdmin({
          actorUserId: actor.userId,
          requestId: request.id,
          mode: request.body.mode,
          allowedCountries: request.body.allowedCountries,
        }),
      }
    }
  )

  app.delete(
    "/api/v1/admin/country-access",
    { preHandler: requirePlatformPermission("users:manage") },
    async (request) => {
      const actor = request.auth!
      return {
        data: await resetCountryAccessPolicyAdmin({
          actorUserId: actor.userId,
          requestId: request.id,
        }),
      }
    }
  )

  app.post(
    "/api/v1/admin/country-access/verification-token",
    {
      preHandler: requirePlatformPermission("users:manage"),
      schema: { body: issueGeoVerificationTokenBodySchema },
    },
    async (request, reply) => {
      const actor = request.auth!
      return reply.code(201).send({
        data: await issueCountryAccessVerificationTokenAdmin({
          actorUserId: actor.userId,
          requestId: request.id,
          countryCode: request.body.countryCode,
          ttlSeconds: request.body.ttlSeconds,
          note: request.body.note,
        }),
      })
    }
  )
}
