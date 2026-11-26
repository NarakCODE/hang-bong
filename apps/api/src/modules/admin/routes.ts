import { z } from "zod"

import {
  ERROR_CODES,
  adminStoreQuerySchema,
  cursorQuerySchema,
  entitlementPatchSchema,
  reviewKycBodySchema,
  suspendStoreBodySchema,
} from "@hangbong/contracts"

import { AppError } from "../../lib/errors.js"
import type { ZodApp } from "../../types.js"
import { requirePlatformPermission } from "../../middleware/auth-merchant.js"

import {
  adminStore,
  createImpersonation,
  listAdminStores,
  listAuditLogs,
  listKycSubmissions,
  overrideEntitlement,
  reactivateStore,
  resyncStoreWebhook,
  reviewKycSubmission,
  suspendStore,
  syncAdminStoreBotLogo,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const kycParams = z.object({ submissionId: z.uuid() })
const auditQuery = cursorQuerySchema.extend({ storeId: z.uuid().optional() })

export async function registerAdminRoutes(app: ZodApp): Promise<void> {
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
}
