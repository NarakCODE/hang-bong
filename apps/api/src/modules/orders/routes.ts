import { z } from "zod"

import {
  analyticsQuerySchema,
  createOrderBodySchema,
  fulfillBodySchema,
  orderListQuerySchema,
  verifyPaymentBodySchema,
} from "@hangbong/contracts"

import type { ZodApp } from "../../types.js"
import { subscribeStoreOrderEvents } from "../../lib/order-events.js"
import { requireUser } from "../../middleware/auth-merchant.js"
import { requireIdempotency } from "../../middleware/idempotency.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import { requireCustomer } from "../customers/service.js"
import { loadStore } from "../stores/service.js"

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
const staffOrderBody = createOrderBodySchema.extend({ customerId: z.uuid() })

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
      })
    }
  )

  app.get(
    "/api/v1/stores/:storeId/orders/events",
    {
      preHandler: view,
      schema: { params: storeParams },
    },
    async (request, reply) => {
      reply.hijack()
      const raw = reply.raw
      raw.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
      })
      raw.write(": connected\n\n")

      let closed = false
      let heartbeat: ReturnType<typeof setInterval> | null = null
      let unsubscribe: (() => Promise<void>) | null = null

      const cleanup = () => {
        if (closed) return
        closed = true
        if (heartbeat) {
          clearInterval(heartbeat)
          heartbeat = null
        }
        if (unsubscribe) {
          const fn = unsubscribe
          unsubscribe = null
          void fn()
        }
        if (!raw.writableEnded) {
          raw.end()
        }
      }

      request.raw.on("close", cleanup)
      request.raw.on("error", cleanup)

      try {
        unsubscribe = await subscribeStoreOrderEvents(
          request.params.storeId,
          (event) => {
            if (closed || raw.writableEnded) return
            raw.write(`event: order\ndata: ${JSON.stringify(event)}\n\n`)
          }
        )
        if (closed) {
          await unsubscribe()
          unsubscribe = null
          return
        }
        heartbeat = setInterval(() => {
          if (closed || raw.writableEnded) {
            cleanup()
            return
          }
          raw.write(": ping\n\n")
        }, 25_000)
      } catch {
        cleanup()
      }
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
        phone: request.body.phone,
        address: request.body.address,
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
        request.body.reason
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/orders/:orderId/fulfill",
    {
      preHandler: fulfill,
      schema: { params: orderParams, body: fulfillBodySchema },
    },
    async (request) => ({
      data: await fulfillOrder(
        request.params.storeId,
        request.params.orderId,
        request.body.status
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/orders/:orderId/cancel",
    { preHandler: cancel, schema: { params: orderParams } },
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
}
