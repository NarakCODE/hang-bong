import { z } from "zod"

import {
  ERROR_CODES,
  adminBillingSubmissionsQuerySchema,
  createPlanUpgradeRequestBodySchema,
  createPlatformQrAccountBodySchema,
  createSubscriptionInvoiceBodySchema,
  patchPlatformQrAccountBodySchema,
  patchSubscriptionPlanBodySchema,
  platformRevenueQuerySchema,
  reviewSubscriptionSubmissionBodySchema,
  slipBodySchema,
  submitSubscriptionPaymentProofBodySchema,
  subscriptionPlanCodeSchema,
} from "@hangbong/contracts"

import { AppError } from "../../lib/errors.js"
import {
  requirePlatformPermission,
  requireUser,
} from "../../middleware/auth-merchant.js"
import { requireIdempotency } from "../../middleware/idempotency.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"

import {
  createAdminPlatformQr,
  createMerchantBillingInvoice,
  createMerchantPlanUpgradeRequest,
  deleteAdminPlatformQr,
  exportAdminPlatformRevenueCsv,
  getAdminPlatformRevenue,
  getMerchantStoreBillingOverview,
  listAdminBillingSubmissionPage,
  listAdminPlans,
  listAdminPlatformQrs,
  patchAdminPlan,
  patchAdminPlatformQr,
  readAdminSubmissionSlipImage,
  readMerchantInvoiceSlipImage,
  reviewAdminBillingSubmission,
  submitMerchantBillingProof,
  uploadAdminPlatformQrImage,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const invoiceParams = z.object({ storeId: z.uuid(), invoiceId: z.uuid() })
const qrParams = z.object({ qrAccountId: z.uuid() })
const planParams = z.object({ code: subscriptionPlanCodeSchema })
const submissionParams = z.object({ submissionId: z.uuid() })
const qrListQuery = z.object({
  activeOnly: z.coerce.boolean().default(false),
  currency: z.enum(["USD", "KHR"]).optional(),
})

export async function registerBillingRoutes(app: ZodApp): Promise<void> {
  // Merchant subscription billing (strictly separated from store order finance)
  app.get(
    "/api/v1/stores/:storeId/billing",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:billing", { isWrite: false }),
      ],
      schema: { params: storeParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getMerchantStoreBillingOverview(request.params.storeId),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/billing/invoices",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:billing", { isWrite: true }),
        requireIdempotency,
      ],
      schema: {
        params: storeParams,
        body: createSubscriptionInvoiceBodySchema,
      },
    },
    async (request, reply) => {
      const created = await createMerchantBillingInvoice({
        storeId: request.params.storeId,
        actorUserId: request.auth!.userId,
        body: request.body,
      })
      return reply.code(201).send({ data: created })
    }
  )

  app.post(
    "/api/v1/stores/:storeId/billing/upgrade-requests",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:billing", { isWrite: true }),
        requireIdempotency,
      ],
      schema: {
        params: storeParams,
        body: createPlanUpgradeRequestBodySchema,
      },
    },
    async (request, reply) => {
      const created = await createMerchantPlanUpgradeRequest(
        {
          storeId: request.params.storeId,
          actorUserId: request.auth!.userId,
          requestId: request.id,
          body: request.body,
        },
        { logger: request.log }
      )
      return reply.code(201).send({ data: created })
    }
  )

  app.post(
    "/api/v1/stores/:storeId/billing/invoices/:invoiceId/submit-proof",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:billing", { isWrite: true }),
        requireIdempotency,
      ],
      schema: {
        params: invoiceParams,
        body: submitSubscriptionPaymentProofBodySchema,
      },
      bodyLimit: 8_000_000,
    },
    async (request, reply) => {
      const result = await submitMerchantBillingProof({
        storeId: request.params.storeId,
        invoiceId: request.params.invoiceId,
        actorUserId: request.auth!.userId,
        body: request.body,
      })
      return reply.code(201).send({ data: result })
    }
  )

  app.get(
    "/api/v1/stores/:storeId/billing/invoices/:invoiceId/slip",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:billing", { isWrite: false }),
      ],
      schema: { params: invoiceParams },
    },
    async (request, reply) => {
      const media = await readMerchantInvoiceSlipImage(
        request.params.storeId,
        request.params.invoiceId
      )
      return reply
        .header("cache-control", "private, no-store")
        .header("x-content-type-options", "nosniff")
        .type(media.contentType)
        .send(media.body)
    }
  )

  // Super Admin platform QR accounts & subscription billing review
  app.get(
    "/api/v1/admin/platform-qr-accounts",
    {
      preHandler: requirePlatformPermission("billing:read"),
      schema: { querystring: qrListQuery },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listAdminPlatformQrs({
          activeOnly: request.query.activeOnly,
          currency: request.query.currency,
        }),
      }
    }
  )

  app.post(
    "/api/v1/admin/platform-qr-accounts",
    {
      preHandler: requirePlatformPermission("platform_qr:write"),
      schema: { body: createPlatformQrAccountBodySchema },
    },
    async (request, reply) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      const created = await createAdminPlatformQr({
        actorUserId: actor.userId,
        requestId: request.id,
        body: request.body,
      })
      return reply.code(201).send({ data: created })
    }
  )

  app.patch(
    "/api/v1/admin/platform-qr-accounts/:qrAccountId",
    {
      preHandler: requirePlatformPermission("platform_qr:write"),
      schema: { params: qrParams, body: patchPlatformQrAccountBodySchema },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await patchAdminPlatformQr({
          qrAccountId: request.params.qrAccountId,
          actorUserId: actor.userId,
          requestId: request.id,
          body: request.body,
        }),
      }
    }
  )

  app.delete(
    "/api/v1/admin/platform-qr-accounts/:qrAccountId",
    {
      preHandler: requirePlatformPermission("platform_qr:write"),
      schema: { params: qrParams },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await deleteAdminPlatformQr({
          qrAccountId: request.params.qrAccountId,
          actorUserId: actor.userId,
          requestId: request.id,
        }),
      }
    }
  )

  app.post(
    "/api/v1/admin/platform-qr-accounts/media",
    {
      preHandler: requirePlatformPermission("platform_qr:write"),
      schema: { body: slipBodySchema },
      bodyLimit: 8_000_000,
    },
    async (request, reply) => {
      const uploaded = await uploadAdminPlatformQrImage(request.body)
      return reply.code(201).send({ data: uploaded })
    }
  )

  app.get(
    "/api/v1/admin/plans",
    { preHandler: requirePlatformPermission("billing:read") },
    async (_request, reply) => {
      reply.header("cache-control", "no-store")
      return { data: await listAdminPlans() }
    }
  )

  app.patch(
    "/api/v1/admin/plans/:code",
    {
      preHandler: requirePlatformPermission("platform_qr:write"),
      schema: { params: planParams, body: patchSubscriptionPlanBodySchema },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await patchAdminPlan({
          code: request.params.code,
          actorUserId: actor.userId,
          requestId: request.id,
          body: request.body,
        }),
      }
    }
  )

  app.get(
    "/api/v1/admin/billing/submissions",
    {
      preHandler: requirePlatformPermission("billing:read"),
      schema: { querystring: adminBillingSubmissionsQuerySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return listAdminBillingSubmissionPage(request.query)
    }
  )

  app.get(
    "/api/v1/admin/billing/submissions/:submissionId/slip",
    {
      preHandler: requirePlatformPermission("billing:read"),
      schema: { params: submissionParams },
    },
    async (request, reply) => {
      const media = await readAdminSubmissionSlipImage(
        request.params.submissionId
      )
      return reply
        .header("cache-control", "private, no-store")
        .header("x-content-type-options", "nosniff")
        .type(media.contentType)
        .send(media.body)
    }
  )

  app.post(
    "/api/v1/admin/billing/submissions/:submissionId/review",
    {
      preHandler: [
        requirePlatformPermission("billing:verify"),
        requireIdempotency,
      ],
      schema: {
        params: submissionParams,
        body: reviewSubscriptionSubmissionBodySchema,
      },
    },
    async (request) => {
      const actor = request.auth
      if (!actor) {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      return {
        data: await reviewAdminBillingSubmission({
          submissionId: request.params.submissionId,
          actorUserId: actor.userId,
          requestId: request.id,
          body: request.body,
        }),
      }
    }
  )

  app.get(
    "/api/v1/admin/billing/revenue",
    {
      preHandler: requirePlatformPermission("billing:read"),
      schema: { querystring: platformRevenueQuerySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return { data: await getAdminPlatformRevenue(request.query) }
    }
  )

  app.get(
    "/api/v1/admin/billing/export",
    {
      preHandler: requirePlatformPermission("billing:read"),
      schema: { querystring: platformRevenueQuerySchema },
    },
    async (request, reply) => {
      const result = await exportAdminPlatformRevenueCsv(request.query)
      return reply
        .header("cache-control", "no-store")
        .header(
          "content-disposition",
          `attachment; filename="${result.filename}"`
        )
        .header("x-content-type-options", "nosniff")
        .type(result.contentType)
        .send(result.body)
    }
  )
}
