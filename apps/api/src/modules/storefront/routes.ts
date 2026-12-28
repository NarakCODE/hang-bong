import type { FastifyRequest } from "fastify"
import { z } from "zod"

import {
  ERROR_CODES,
  createOrderBodySchema,
  cursorQuerySchema,
  hasConfiguredKhqr,
  recordPlannedPostVisitBodySchema,
  resolveEffectiveCheckoutFlowMode,
  saveStorefrontDraftBodySchema,
  slipBodySchema,
  topupBodySchema,
} from "@hangbong/contracts"
import {
  getActiveTelegramConnection,
  getLiveOrderDraft,
  getPublicStoreDelivery,
  getStorePaywayConfigDto,
  listStoreQrAccounts,
  recordPlannedPostVisit,
  toPublicStoreQrAccountDto,
} from "@hangbong/db"

import { AppError } from "../../lib/errors.js"
import { resolveMediaUrl } from "../../lib/media.js"
import { requireTma } from "../../middleware/auth-tma.js"
import { requireIdempotency } from "../../middleware/idempotency.js"
import type { ZodApp } from "../../types.js"
import {
  clearMiniAppDraft,
  getActiveMiniAppDraft,
  saveMiniAppDraftAndHandoff,
} from "../../bot/waiter.js"
import { publicCatalog } from "../catalog/service.js"
import {
  attachSlip,
  cancelOrder,
  checkTier2Payment,
  createCheckout,
  getOrder,
  listCustomerOrders,
} from "../orders/service.js"
import { loadStoreBySlugCached } from "../stores/service.js"
import {
  checkWalletTopup,
  createWalletTopup,
  listWalletTransactions,
  walletSummary,
} from "../wallet/service.js"

const slugParams = z.object({ storeSlug: z.string().min(2).max(48) })
const publicSlugParams = z.object({ slug: z.string().min(2).max(48) })
const publicLiveDraftParams = publicSlugParams.extend({ draftId: z.uuid() })
const orderParams = slugParams.extend({ orderId: z.uuid() })
const topupParams = slugParams.extend({ paymentId: z.uuid() })
const storefrontCreateOrderBodySchema = createOrderBodySchema.extend({
  draftId: z.uuid().optional(),
})

async function loadPublicStorefrontContext(storeSlug: string) {
  const { store, entitlement } = await loadStoreBySlugCached(storeSlug)
  if (store.status !== "active") {
    throw new AppError(
      ERROR_CODES.STORE_NOT_SHOPPABLE,
      403,
      "This store is not accepting orders"
    )
  }
  const [logoUrl, coverImageUrl, delivery, paywayConfig, activeTelegram, qrRows] =
    await Promise.all([
      resolveMediaUrl(store.logoUrl),
      resolveMediaUrl(store.uiConfigJson.coverImageUrl ?? null),
      getPublicStoreDelivery(store.id),
      getStorePaywayConfigDto(store.id),
      getActiveTelegramConnection(store.id),
      listStoreQrAccounts(store.id, { activeOnly: true }),
    ])
  const qrAccounts = await Promise.all(
    qrRows.map(async (row) => {
      const dto = toPublicStoreQrAccountDto(row)
      return {
        ...dto,
        qrImageUrl: (await resolveMediaUrl(dto.qrImageUrl)) ?? dto.qrImageUrl,
      }
    })
  )
  const khqrAvailable =
    hasConfiguredKhqr(store.paymentConfigJson) || qrRows.length > 0
  const payway = {
    enabledMethods: khqrAvailable
      ? paywayConfig.enabledMethods
      : paywayConfig.enabledMethods.filter((method) => method !== "khqr"),
    usdToKhrRate: paywayConfig.usdToKhrRate,
    allowDeposits: paywayConfig.allowDeposits,
    defaultDepositPercent: paywayConfig.defaultDepositPercent,
  }
  const uiConfig = coverImageUrl
    ? { ...store.uiConfigJson, coverImageUrl }
    : store.uiConfigJson
  return {
    storeId: store.id,
    store: {
      id: store.id,
      name: store.name,
      slug: store.slug,
      location: store.location,
      locationDetail: store.locationJson ?? null,
      currency: store.currency,
      logoUrl,
      botUsername: activeTelegram?.connection.handle ?? null,
      supportHandle: store.supportHandle,
      uiConfig,
      checkoutFlowMode: resolveEffectiveCheckoutFlowMode(store.botUiConfigJson),
      walletEnabled: entitlement.walletEnabled,
      deliveryFeeMinor: delivery.settings.fallbackFlatFeeMinor,
      payway,
    },
    deliveryZones: delivery.zones,
    delivery,
    qrAccounts,
    payway,
  }
}

export async function registerStorefrontRoutes(app: ZodApp): Promise<void> {
  app.post(
    "/api/v1/public/stores/:slug/post-visits",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        params: publicSlugParams,
        body: recordPlannedPostVisitBodySchema,
      },
    },
    async (request) => {
      const { store } = await loadStoreBySlugCached(request.params.slug)
      if (store.status !== "active") {
        throw new AppError(
          ERROR_CODES.STORE_NOT_SHOPPABLE,
          403,
          "This store is not accepting orders"
        )
      }
      const visit = await recordPlannedPostVisit({
        storeId: store.id,
        token: request.body.token,
        visitorKey: request.body.visitorKey,
      })
      return { data: visit }
    }
  )

  app.get(
    "/api/v1/public/stores/:slug/live-drafts/:draftId",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: { params: publicLiveDraftParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      const { store } = await loadStoreBySlugCached(request.params.slug)
      if (store.status !== "active") {
        throw new AppError(
          ERROR_CODES.STORE_NOT_SHOPPABLE,
          403,
          "This store is not accepting orders"
        )
      }
      const draft = await getLiveOrderDraft(store.id, request.params.draftId)
      if (!draft) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Live draft not found")
      }
      return {
        data: {
          draftId: draft.draftId,
          liveSessionId: draft.liveSessionId,
          status: draft.status,
          currency: draft.currency,
          items: draft.items,
          subtotalMinor: draft.subtotalMinor,
          totalMinor: draft.totalMinor,
          holdExpiresAt: draft.holdExpiresAt,
        },
      }
    }
  )

  app.get(
    "/api/v1/storefront/:storeSlug",
    { schema: { params: slugParams } },
    async (request) => {
      const ctx = await loadPublicStorefrontContext(request.params.storeSlug)
      return {
        data: {
          store: ctx.store,
          deliveryZones: ctx.deliveryZones,
          delivery: ctx.delivery,
          qrAccounts: ctx.qrAccounts,
          payway: ctx.payway,
        },
      }
    }
  )

  app.get(
    "/api/v1/storefront/:storeSlug/catalog",
    { schema: { params: slugParams } },
    async (request) => {
      const ctx = await loadPublicStorefrontContext(request.params.storeSlug)
      const catalog = await publicCatalog(ctx.storeId)
      return {
        data: {
          store: ctx.store,
          deliveryZones: ctx.deliveryZones,
          delivery: ctx.delivery,
          qrAccounts: ctx.qrAccounts,
          payway: ctx.payway,
          ...catalog,
        },
      }
    }
  )

  app.get(
    "/api/v1/storefront/:storeSlug/drafts/active",
    { preHandler: requireTma, schema: { params: slugParams } },
    async (request) => {
      const loaded = requireShopperContext(request)
      return {
        data: await getActiveMiniAppDraft({
          storeId: loaded.store.id,
          customerId: loaded.customer.id,
        }),
      }
    }
  )

  app.delete(
    "/api/v1/storefront/:storeSlug/drafts/active",
    { preHandler: requireTma, schema: { params: slugParams } },
    async (request) => {
      const loaded = requireShopperContext(request)
      await clearMiniAppDraft({
        storeId: loaded.store.id,
        customerId: loaded.customer.id,
      })
      return { data: { cleared: true } }
    }
  )

  app.post(
    "/api/v1/storefront/:storeSlug/drafts",
    {
      preHandler: [requireTma, requireIdempotency],
      schema: { params: slugParams, body: saveStorefrontDraftBodySchema },
    },
    async (request, reply) => {
      const loaded = requireShopperContext(request)
      const result = await saveMiniAppDraftAndHandoff({
        store: loaded.store,
        entitlement: loaded.entitlement,
        customer: loaded.customer,
        items: request.body.items,
        postToken: request.body.postToken,
      })
      return reply.code(201).send({ data: result })
    }
  )

  app.post(
    "/api/v1/storefront/:storeSlug/orders",
    {
      preHandler: [requireTma, requireIdempotency],
      schema: { params: slugParams, body: storefrontCreateOrderBodySchema },
    },
    async (request, reply) => {
      const loaded = requireShopperContext(request)
      const order = await createCheckout({
        store: loaded.store,
        entitlement: loaded.entitlement,
        customer: loaded.customer,
        items: request.body.items,
        postToken: request.body.postToken,
        draftId: request.body.draftId,
        paymentMethod: request.body.paymentMethod,
        qrAccountId: request.body.qrAccountId,
        fulfillmentMode: request.body.fulfillmentMode,
        deliveryProviderId: request.body.deliveryProviderId,
        deliveryRateId: request.body.deliveryRateId,
        deliveryZoneId: request.body.deliveryZoneId,
        deliveryQuote: request.body.deliveryQuote,
        canOverrideDeliveryFee: false,
        channel: "telegram_mini_app",
        phone: request.body.phone,
        address: request.body.address,
        deliveryLocation: request.body.deliveryLocation,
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
      const loaded = requireShopperContext(request)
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
      const loaded = requireShopperContext(request)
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
      const loaded = requireShopperContext(request)
      return {
        data: await checkTier2Payment(
          loaded.store.id,
          request.params.orderId,
          loaded.customer.id
        ),
      }
    }
  )

  const storefrontSlipBodySchema = slipBodySchema.extend({
    transactionRef: z.string().trim().min(2).max(120).optional(),
    senderBankName: z.string().trim().min(1).max(80).optional(),
    claimedAmountMinor: z
      .number()
      .int()
      .nonnegative()
      .max(100_000_000_000)
      .optional(),
    transferredAt: z.iso.datetime({ offset: true }).optional(),
  })

  app.post(
    "/api/v1/storefront/:storeSlug/orders/:orderId/slip",
    {
      preHandler: requireTma,
      schema: { params: orderParams, body: storefrontSlipBodySchema },
    },
    async (request) => {
      const loaded = requireShopperContext(request)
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
          transactionRef: request.body.transactionRef,
          senderBankName: request.body.senderBankName,
          claimedAmountMinor: request.body.claimedAmountMinor,
          transferredAt: request.body.transferredAt,
        }),
      }
    }
  )

  app.post(
    "/api/v1/storefront/:storeSlug/orders/:orderId/cancel",
    { preHandler: requireTma, schema: { params: orderParams } },
    async (request) => {
      const loaded = requireShopperContext(request)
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
      const loaded = requireShopperContext(request)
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
      const loaded = requireShopperContext(request)
      return listWalletTransactions(loaded.store.id, loaded.customer.id, {
        cursor: request.query.cursor,
        limit: request.query.limit,
      })
    }
  )

  app.post(
    "/api/v1/storefront/:storeSlug/wallet/topup-qr",
    {
      preHandler: [requireTma, requireIdempotency],
      schema: { params: slugParams, body: topupBodySchema },
    },
    async (request, reply) => {
      const loaded = requireShopperContext(request)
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
      const loaded = requireShopperContext(request)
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

function requireShopperContext(request: FastifyRequest) {
  if (!request.tmaStore || !request.tmaCustomer) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  return {
    store: request.tmaStore.store,
    entitlement: request.tmaStore.entitlement,
    customer: request.tmaCustomer,
  }
}
