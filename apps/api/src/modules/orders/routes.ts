import { z } from "zod"

import {
  analyticsQuerySchema,
  createOrderBodySchema,
  fulfillBodySchema,
  hasStorePermission,
  markOrdersPrintedBodySchema,
  orderDocumentsBatchContextBodySchema,
  orderListQuerySchema,
  sendOrderDocumentBodySchema,
  updateStorePrintConfigBodySchema,
  verifyPaymentBodySchema,
} from "@hangbong/contracts"

import type { ZodApp } from "../../types.js"
import { requireUser } from "../../middleware/auth-merchant.js"
import { optionalIdempotency, requireIdempotency } from "../../middleware/idempotency.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import { requireCustomer } from "../customers/service.js"
import { loadStore } from "../stores/service.js"

import {
  getOrderDocumentContext,
  getOrdersBatchDocumentContext,
  getStorePrintSettings,
  markOrdersPrinted,
  sendOrderDocumentToChat,
  updateStorePrintSettings,
} from "./printing-service.js"
import {
  cancelOrder,
  createCheckout,
  decidePayment,
  fulfillOrder,
  getOrder,
  getStoreAnalytics,
  listStoreOrders,
  resendDelivery,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const orderParams = z.object({ storeId: z.uuid(), orderId: z.uuid() })
const staffOrderBody = createOrderBodySchema.extend({
  customerId: z.uuid(),
  freeShipping: z.boolean().optional(),
  manualDeliveryFeeMinor: z
    .number()
    .int()
    .nonnegative()
    .max(100_000_000_000)
    .nullable()
    .optional(),
})

export async function registerOrderRoutes(app: ZodApp): Promise<void> {
  const view = [
    requireUser,
    requireStoreAccess("orders:view", { isWrite: false }),
  ]
  const verify = [
    requireUser,
    requireStoreAccess("payment:verify", { isWrite: true }),
    requireIdempotency,
  ]
  const fulfill = [
    requireUser,
    requireStoreAccess("orders:fulfill", { isWrite: true }),
  ]
  const cancel = [
    requireUser,
    requireStoreAccess("orders:cancel", { isWrite: true }),
  ]

  app.get(
    "/api/v1/stores/:storeId/analytics",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("analytics:view", { isWrite: false }),
      ],
      schema: { params: storeParams, querystring: analyticsQuerySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getStoreAnalytics(
          request.params.storeId,
          request.query.range
        ),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/orders",
    {
      preHandler: view,
      schema: { params: storeParams, querystring: orderListQuerySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return listStoreOrders(request.params.storeId, {
        cursor: request.query.cursor,
        limit: request.query.limit,
        status: request.query.status,
        updatedAfter: request.query.updatedAfter,
      })
    }
  )

  app.post(
    "/api/v1/stores/:storeId/orders",
    {
      preHandler: [...fulfill, requireIdempotency],
      schema: { params: storeParams, body: staffOrderBody },
    },
    async (request, reply) => {
      const { store, entitlement } = await loadStore(request.params.storeId)
      const customer = await requireCustomer(store.id, request.body.customerId)
      const order = await createCheckout({
        store,
        entitlement,
        customer,
        items: request.body.items,
        paymentMethod: request.body.paymentMethod,
        qrAccountId: request.body.qrAccountId,
        fulfillmentMode: request.body.fulfillmentMode,
        deliveryProviderId: request.body.deliveryProviderId,
        deliveryRateId: request.body.deliveryRateId,
        deliveryZoneId: request.body.deliveryZoneId,
        deliveryQuote: request.body.deliveryQuote,
        freeShipping: request.body.freeShipping,
        manualDeliveryFeeMinor: request.body.manualDeliveryFeeMinor,
        canOverrideDeliveryFee: request.storeRole
          ? hasStorePermission(request.storeRole, "orders:override_delivery_fee")
          : false,
        channel: "dashboard",
        phone: request.body.phone,
        address: request.body.address,
        deliveryLocation: request.body.deliveryLocation,
        note: request.body.note,
      })
      return reply.code(201).send({ data: order })
    }
  )

  app.get(
    "/api/v1/stores/:storeId/orders/:orderId",
    { preHandler: view, schema: { params: orderParams } },
    async (request) => ({
      data: await getOrder(request.params.storeId, request.params.orderId),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/orders/:orderId/verify-payment",
    {
      preHandler: verify,
      schema: { params: orderParams, body: verifyPaymentBodySchema },
    },
    async (request) => ({
      data: await decidePayment(
        request.params.storeId,
        request.params.orderId,
        request.body.decision,
        request.body.reason,
        request.auth?.userId,
        {
          transactionRef: request.body.transactionRef,
          proofId: request.body.proofId,
        }
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/orders/:orderId/fulfill",
    {
      preHandler: [...fulfill, optionalIdempotency],
      schema: { params: orderParams, body: fulfillBodySchema },
    },
    async (request) => ({
      data: await fulfillOrder(
        request.params.storeId,
        request.params.orderId,
        request.body
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/orders/:orderId/cancel",
    { preHandler: [...cancel, optionalIdempotency], schema: { params: orderParams } },
    async (request) => ({
      data: await cancelOrder(request.params.storeId, request.params.orderId),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/orders/:orderId/resend",
    { preHandler: fulfill, schema: { params: orderParams } },
    async (request) => ({
      data: await resendDelivery(
        request.params.storeId,
        request.params.orderId
      ),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/print-settings",
    { preHandler: view, schema: { params: storeParams } },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getStorePrintSettings(request.params.storeId),
      }
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/print-settings",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("settings:delivery", { isWrite: true }),
      ],
      schema: {
        params: storeParams,
        body: updateStorePrintConfigBodySchema,
      },
    },
    async (request) => ({
      data: await updateStorePrintSettings(
        request.params.storeId,
        request.body
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/orders/mark-printed",
    {
      preHandler: [...fulfill, optionalIdempotency],
      schema: {
        params: storeParams,
        body: markOrdersPrintedBodySchema,
      },
    },
    async (request) => ({
      data: await markOrdersPrinted(
        request.params.storeId,
        request.auth?.userId,
        request.body
      ),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/orders/:orderId/document-context",
    { preHandler: view, schema: { params: orderParams } },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getOrderDocumentContext(
          request.params.storeId,
          request.params.orderId
        ),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/orders/documents/batch-context",
    {
      preHandler: fulfill,
      schema: {
        params: storeParams,
        body: orderDocumentsBatchContextBodySchema,
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getOrdersBatchDocumentContext(
          request.params.storeId,
          request.body
        ),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/orders/:orderId/send-document",
    {
      bodyLimit: 8_500_000,
      preHandler: [
        requireUser,
        requireStoreAccess("inbox:reply", { isWrite: true }),
        requireIdempotency,
      ],
      schema: {
        params: orderParams,
        body: sendOrderDocumentBodySchema,
      },
    },
    async (request, reply) => {
      const result = await sendOrderDocumentToChat(
        request.params.storeId,
        request.params.orderId,
        request.auth!.userId,
        request.body
      )
      return reply.code(201).send({ data: result })
    }
  )
}
