import { z } from "zod"

import {
  ERROR_CODES,
  createStoreQrAccountBodySchema,
  hasStorePermission,
  patchStoreQrAccountBodySchema,
  slipBodySchema,
  submitOrderPaymentProofBodySchema,
} from "@hangbong/contracts"

import { AppError } from "../../lib/errors.js"
import { requireUser } from "../../middleware/auth-merchant.js"
import { requireIdempotency } from "../../middleware/idempotency.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"

import {
  createQrAccountForStore,
  deleteQrAccountForStore,
  listOrderProofsForStore,
  listQrAccountsForStore,
  patchQrAccountForStore,
  readOrderPaymentProofImage,
  submitOrderPaymentProofByStaff,
  uploadStoreQrImage,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const qrParams = z.object({ storeId: z.uuid(), qrAccountId: z.uuid() })
const orderParams = z.object({ storeId: z.uuid(), orderId: z.uuid() })
const prParams = z.object({ storeId: z.uuid(), paymentRequestId: z.uuid() })
const proofParams = z.object({ storeId: z.uuid(), proofId: z.uuid() })
const listQuery = z.object({
  activeOnly: z.coerce.boolean().default(false),
  currency: z.enum(["USD", "KHR"]).optional(),
})

export async function registerManualQrRoutes(app: ZodApp): Promise<void> {
  const readStore = [requireUser, requireStoreAccess(null, { isWrite: false })]
  const writePayment = [
    requireUser,
    requireStoreAccess("settings:payment", { isWrite: true }),
  ]

  app.get(
    "/api/v1/stores/:storeId/qr-accounts",
    { preHandler: readStore, schema: { params: storeParams, querystring: listQuery } },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listQrAccountsForStore(request.params.storeId, {
          activeOnly: request.query.activeOnly,
          currency: request.query.currency,
        }),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/qr-accounts",
    {
      preHandler: writePayment,
      schema: { params: storeParams, body: createStoreQrAccountBodySchema },
    },
    async (request, reply) => {
      const created = await createQrAccountForStore(
        request.params.storeId,
        request.body
      )
      return reply.code(201).send({ data: created })
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/qr-accounts/:qrAccountId",
    {
      preHandler: writePayment,
      schema: { params: qrParams, body: patchStoreQrAccountBodySchema },
    },
    async (request) => ({
      data: await patchQrAccountForStore(
        request.params.storeId,
        request.params.qrAccountId,
        request.body
      ),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId/qr-accounts/:qrAccountId",
    { preHandler: writePayment, schema: { params: qrParams } },
    async (request) => ({
      data: await deleteQrAccountForStore(
        request.params.storeId,
        request.params.qrAccountId
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/qr-accounts/media",
    {
      preHandler: writePayment,
      schema: { params: storeParams, body: slipBodySchema },
      bodyLimit: 8_000_000,
    },
    async (request, reply) => {
      const uploaded = await uploadStoreQrImage(
        request.params.storeId,
        request.body
      )
      return reply.code(201).send({ data: uploaded })
    }
  )

  app.get(
    "/api/v1/stores/:storeId/orders/:orderId/proofs",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("orders:view", { isWrite: false }),
      ],
      schema: { params: orderParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listOrderProofsForStore(request.params.storeId, {
          orderId: request.params.orderId,
        }),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/orders/:orderId/proofs",
    {
      preHandler: [
        requireUser,
        requireStoreAccess(null, { isWrite: true }),
        requireIdempotency,
      ],
      schema: { params: orderParams, body: submitOrderPaymentProofBodySchema },
      bodyLimit: 8_000_000,
    },
    async (request, reply) => {
      const role = request.storeRole
      if (
        !role ||
        (!hasStorePermission(role, "inbox:reply") &&
          !hasStorePermission(role, "orders:verify_payment") &&
          !hasStorePermission(role, "orders:fulfill"))
      ) {
        throw new AppError(ERROR_CODES.FORBIDDEN, 403, "Store permission denied")
      }
      const created = await submitOrderPaymentProofByStaff({
        storeId: request.params.storeId,
        orderId: request.params.orderId,
        actorUserId: request.auth!.userId,
        body: request.body,
      })
      return reply.code(201).send({ data: created })
    }
  )

  app.get(
    "/api/v1/stores/:storeId/inbox/payment-requests/:paymentRequestId/proofs",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("inbox:view", { isWrite: false }),
      ],
      schema: { params: prParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listOrderProofsForStore(request.params.storeId, {
          paymentRequestId: request.params.paymentRequestId,
        }),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/payment-proofs/:proofId/image",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("orders:view", { isWrite: false }),
      ],
      schema: { params: proofParams },
    },
    async (request, reply) => {
      const media = await readOrderPaymentProofImage(
        request.params.storeId,
        request.params.proofId
      )
      return reply
        .header("cache-control", "private, no-store")
        .header("x-content-type-options", "nosniff")
        .type(media.contentType)
        .send(media.body)
    }
  )
}
