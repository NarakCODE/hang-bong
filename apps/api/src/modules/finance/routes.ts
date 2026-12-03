import { z } from "zod"

import {
  codStatusPatchBodySchema,
  createDeliveryZoneBodySchema,
  financeExportQuerySchema,
  orderRefundBodySchema,
  patchDeliveryZoneBodySchema,
  paywayCallbackBodySchema,
  paywayCheckoutBodySchema,
  reconciliationQuerySchema,
  upsertStorePaywayConfigBodySchema,
} from "@hangbong/contracts"

import { requireUser } from "../../middleware/auth-merchant.js"
import { requireIdempotency } from "../../middleware/idempotency.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"

import {
  createStoreDeliveryZone,
  deleteStoreDeliveryZone,
  getStoreFinanceReconciliation,
  getStorePaywayConfig,
  handlePaywayCallback,
  initiatePaywayCheckout,
  listOrderPaymentTransactions,
  listStoreDeliveryZones,
  patchOrderCodStatus,
  prepareFinanceExport,
  refundStoreOrder,
  saveStorePaywayConfig,
  updateStoreDeliveryZone,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const zoneParams = z.object({ storeId: z.uuid(), zoneId: z.uuid() })
const orderParams = z.object({ storeId: z.uuid(), orderId: z.uuid() })

export async function registerFinanceRoutes(app: ZodApp): Promise<void> {
  app.get(
    "/api/v1/stores/:storeId/payment-config/payway",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("finance:view", { isWrite: false }),
      ],
      schema: { params: storeParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getStorePaywayConfig(request.params.storeId),
      }
    }
  )

  app.put(
    "/api/v1/stores/:storeId/payment-config/payway",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:payment", { isWrite: true }),
      ],
      schema: {
        params: storeParams,
        body: upsertStorePaywayConfigBodySchema,
      },
    },
    async (request) => ({
      data: await saveStorePaywayConfig(request.params.storeId, request.body),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/delivery-zones",
    {
      preHandler: [requireUser, requireStoreAccess(null, { isWrite: false })],
      schema: { params: storeParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listStoreDeliveryZones(request.params.storeId),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/delivery-zones",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:payment", { isWrite: true }),
      ],
      schema: {
        params: storeParams,
        body: createDeliveryZoneBodySchema,
      },
    },
    async (request, reply) => {
      const created = await createStoreDeliveryZone(
        request.params.storeId,
        request.body
      )
      return reply.code(201).send({ data: created })
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/delivery-zones/:zoneId",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:payment", { isWrite: true }),
      ],
      schema: {
        params: zoneParams,
        body: patchDeliveryZoneBodySchema,
      },
    },
    async (request) => ({
      data: await updateStoreDeliveryZone(
        request.params.storeId,
        request.params.zoneId,
        request.body
      ),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId/delivery-zones/:zoneId",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:payment", { isWrite: true }),
      ],
      schema: { params: zoneParams },
    },
    async (request) => ({
      data: await deleteStoreDeliveryZone(
        request.params.storeId,
        request.params.zoneId
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/payments/payway/checkout",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("orders:view", { isWrite: true }),
        requireIdempotency,
      ],
      schema: {
        params: storeParams,
        body: paywayCheckoutBodySchema,
      },
    },
    async (request, reply) => {
      const checkout = await initiatePaywayCheckout(
        request.params.storeId,
        request.body
      )
      return reply.code(201).send({ data: checkout })
    }
  )

  app.post(
    "/api/v1/webhooks/aba-payway",
    {
      config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
      schema: { body: paywayCallbackBodySchema },
    },
    async (request) => ({
      data: await handlePaywayCallback(request.body),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/orders/:orderId/refund",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("finance:refund", { isWrite: true }),
        requireIdempotency,
      ],
      schema: {
        params: orderParams,
        body: orderRefundBodySchema,
      },
    },
    async (request) => ({
      data: await refundStoreOrder(
        request.params.storeId,
        request.params.orderId,
        request.auth!.userId,
        request.body
      ),
    })
  )

  app.patch(
    "/api/v1/stores/:storeId/orders/:orderId/cod-status",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("orders:verify_payment", { isWrite: true }),
      ],
      schema: {
        params: orderParams,
        body: codStatusPatchBodySchema,
      },
    },
    async (request) => ({
      data: await patchOrderCodStatus(
        request.params.storeId,
        request.params.orderId,
        request.auth!.userId,
        request.body
      ),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/orders/:orderId/transactions",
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
        data: await listOrderPaymentTransactions(
          request.params.storeId,
          request.params.orderId
        ),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/finance/reconciliation",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("finance:view", { isWrite: false }),
      ],
      schema: {
        params: storeParams,
        querystring: reconciliationQuerySchema,
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getStoreFinanceReconciliation(
          request.params.storeId,
          request.query
        ),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/finance/export",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("finance:export", { isWrite: false }),
      ],
      schema: {
        params: storeParams,
        querystring: financeExportQuerySchema,
      },
    },
    async (request, reply) => {
      const result = await prepareFinanceExport(
        request.params.storeId,
        request.query
      )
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
