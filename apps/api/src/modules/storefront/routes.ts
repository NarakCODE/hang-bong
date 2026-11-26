import { z } from "zod"

import {
  ERROR_CODES,
  createOrderBodySchema,
  cursorQuerySchema,
  slipBodySchema,
  topupBodySchema,
} from "@hangbong/contracts"

import type { ZodApp } from "../../types.js"
import { requireTma } from "../../middleware/auth-tma.js"
import { requireIdempotency } from "../../middleware/idempotency.js"
import { AppError } from "../../lib/errors.js"
import { resolveMediaUrl } from "../../lib/media.js"
import { publicCatalog } from "../catalog/service.js"
import { requireCustomer } from "../customers/service.js"
import {
  attachSlip,
  cancelOrder,
  checkTier2Payment,
  createCheckout,
  getOrder,
  listCustomerOrders,
} from "../orders/service.js"
import { loadStoreBySlug } from "../stores/service.js"
import {
  checkWalletTopup,
  createWalletTopup,
  creditStaticTestTopup,
  listWalletTransactions,
  walletSummary,
} from "../wallet/service.js"

const slugParams = z.object({ storeSlug: z.string().min(2).max(48) })
const orderParams = slugParams.extend({ orderId: z.uuid() })
const topupParams = slugParams.extend({ paymentId: z.uuid() })

export async function registerStorefrontRoutes(app: ZodApp): Promise<void> {
  app.get(
    "/api/v1/storefront/:storeSlug/catalog",
    { schema: { params: slugParams } },
    async (request) => {
      const { store, entitlement } = await loadStoreBySlug(
        request.params.storeSlug
      )
      if (store.status !== "active") {
        throw new AppError(
          ERROR_CODES.STORE_NOT_SHOPPABLE,
          403,
          "This store is not accepting orders"
        )
      }
      const catalog = await publicCatalog(store.id)
      const logoUrl = await resolveMediaUrl(store.logoUrl)
      return {
        data: {
          store: {
            id: store.id,
            name: store.name,
            slug: store.slug,
            currency: store.currency,
            logoUrl,
            botUsername: store.botUsername,
            supportHandle: store.supportHandle,
            uiConfig: store.uiConfigJson,
            walletEnabled: entitlement.walletEnabled,
            deliveryFeeMinor: store.paymentConfigJson.deliveryFeeMinor,
          },
          ...catalog,
        },
      }
    }
  )

  app.post(
    "/api/v1/storefront/:storeSlug/orders",
    {
      preHandler: [requireTma, requireIdempotency],
      schema: { params: slugParams, body: createOrderBodySchema },
    },
    async (request, reply) => {
      const loaded = await shopper(
        request.params.storeSlug,
        request.customer?.id
      )
      const order = await createCheckout({
        store: loaded.store,
        entitlement: loaded.entitlement,
        customer: loaded.customer,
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
    "/api/v1/storefront/:storeSlug/orders",
    {
      preHandler: requireTma,
      schema: { params: slugParams, querystring: cursorQuerySchema },
    },
    async (request) => {
      const loaded = await shopper(
        request.params.storeSlug,
        request.customer?.id
      )
      return listCustomerOrders(loaded.store.id, loaded.customer.id, {
        cursor: request.query.cursor,
        limit: request.query.limit,
      })
    }
  )

  app.get(
    "/api/v1/storefront/:storeSlug/orders/:orderId",
    { preHandler: requireTma, schema: { params: orderParams } },
    async (request) => {
      const loaded = await shopper(
        request.params.storeSlug,
        request.customer?.id
      )
      return {
        data: await getOrder(
          loaded.store.id,
          request.params.orderId,
          loaded.customer.id
        ),
      }
    }
  )

  app.post(
    "/api/v1/storefront/:storeSlug/orders/:orderId/check-payment",
    { preHandler: requireTma, schema: { params: orderParams } },
    async (request) => {
      const loaded = await shopper(
        request.params.storeSlug,
        request.customer?.id
      )
      return {
        data: await checkTier2Payment(
          loaded.store.id,
          request.params.orderId,
          loaded.customer.id
        ),
      }
    }
  )

  app.post(
    "/api/v1/storefront/:storeSlug/orders/:orderId/slip",
    {
      preHandler: requireTma,
      schema: { params: orderParams, body: slipBodySchema },
    },
    async (request) => {
      const loaded = await shopper(
        request.params.storeSlug,
        request.customer?.id
      )
      const image = Buffer.from(request.body.imageBase64, "base64")
      if (image.length < 32) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          400,
          "Slip image is empty"
        )
      }
      return {
        data: await attachSlip({
          storeId: loaded.store.id,
          orderId: request.params.orderId,
          customerId: loaded.customer.id,
          image,
          contentType: request.body.contentType,
        }),
      }
    }
  )

  app.post(
    "/api/v1/storefront/:storeSlug/orders/:orderId/cancel",
    { preHandler: requireTma, schema: { params: orderParams } },
    async (request) => {
      const loaded = await shopper(
        request.params.storeSlug,
        request.customer?.id
      )
      return {
        data: await cancelOrder(
          loaded.store.id,
          request.params.orderId,
          loaded.customer.id
        ),
      }
    }
  )

  app.get(
    "/api/v1/storefront/:storeSlug/wallet",
    { preHandler: requireTma, schema: { params: slugParams } },
    async (request) => {
      const loaded = await shopper(
        request.params.storeSlug,
        request.customer?.id
      )
      if (!loaded.entitlement.walletEnabled) {
        throw new AppError(ERROR_CODES.FORBIDDEN, 403, "Wallet is not enabled")
      }
      return {
        data: await walletSummary(
          loaded.store.id,
          loaded.customer.id,
          loaded.store.currency
        ),
      }
    }
  )

  app.get(
    "/api/v1/storefront/:storeSlug/wallet/transactions",
    {
      preHandler: requireTma,
      schema: { params: slugParams, querystring: cursorQuerySchema },
    },
    async (request) => {
      const loaded = await shopper(
        request.params.storeSlug,
        request.customer?.id
      )
      return listWalletTransactions(loaded.store.id, loaded.customer.id, {
        cursor: request.query.cursor,
        limit: request.query.limit,
      })
    }
  )

  app.post(
    "/api/v1/storefront/:storeSlug/wallet/static-topup",
    {
      preHandler: requireTma,
      schema: { params: slugParams, body: topupBodySchema },
    },
    async (request, reply) => {
      const loaded = await shopper(
        request.params.storeSlug,
        request.customer?.id
      )
      if (!loaded.entitlement.walletEnabled) {
        throw new AppError(ERROR_CODES.FORBIDDEN, 403, "Wallet is not enabled")
      }
      const data = await creditStaticTestTopup({
        store: loaded.store,
        customer: loaded.customer,
        amountMinor: request.body.amountMinor,
      })
      return reply.code(201).send({ data })
    }
  )

  app.post(
    "/api/v1/storefront/:storeSlug/wallet/topup-qr",
    {
      preHandler: [requireTma, requireIdempotency],
      schema: { params: slugParams, body: topupBodySchema },
    },
    async (request, reply) => {
      const loaded = await shopper(
        request.params.storeSlug,
        request.customer?.id
      )
      if (!loaded.entitlement.walletEnabled) {
        throw new AppError(ERROR_CODES.FORBIDDEN, 403, "Wallet is not enabled")
      }
      const payment = await createWalletTopup({
        store: loaded.store,
        customer: loaded.customer,
        amountMinor: request.body.amountMinor,
      })
      return reply.code(201).send({ data: payment })
    }
  )

  app.post(
    "/api/v1/storefront/:storeSlug/wallet/topups/:paymentId/check",
    { preHandler: requireTma, schema: { params: topupParams } },
    async (request) => {
      const loaded = await shopper(
        request.params.storeSlug,
        request.customer?.id
      )
      return {
        data: await checkWalletTopup(
          loaded.store.id,
          loaded.customer.id,
          request.params.paymentId
        ),
      }
    }
  )
}

async function shopper(slug: string, customerId: string | undefined) {
  if (!customerId) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  const { store, entitlement } = await loadStoreBySlug(slug)
  const customer = await requireCustomer(store.id, customerId)
  return { store, entitlement, customer }
}
