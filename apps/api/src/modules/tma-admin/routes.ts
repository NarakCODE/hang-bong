import type { FastifyReply, FastifyRequest } from "fastify"
import { z } from "zod"

import {
  ERROR_CODES,
  hasStorePermission,
  tmaAdminFulfillOrderBodySchema,
  tmaAdminVerifySlipBodySchema,
  type Currency,
  type StorePermission,
  type StoreRole,
} from "@hangbong/contracts"
import { decryptSecret, getActiveTelegramConnection } from "@hangbong/db"

import { AppError } from "../../lib/errors.js"
import { resolveMediaUrl } from "../../lib/media.js"
import { verifyTelegramInitData } from "../../lib/tma-verify.js"
import type { ZodApp } from "../../types.js"
import { loadStoreBySlugCached } from "../stores/service.js"

import {
  fulfillTmaAdminOrder,
  getTmaAdminOverview,
  listTmaAdminLowStock,
  listTmaAdminOrders,
  resolveStoreStaffByTelegramUser,
  verifyTmaAdminSlip,
} from "./service.js"

declare module "fastify" {
  interface FastifyRequest {
    tmaStaff?: {
      userId: string
      role: StoreRole
      displayName: string
    }
  }
}

const slugParams = z.object({ storeSlug: z.string().min(2).max(48) })
const orderParams = slugParams.extend({ orderId: z.uuid() })
const ordersQuery = z.object({
  filter: z
    .enum(["awaiting_verification", "to_fulfill", "all"])
    .default("awaiting_verification"),
})

function requireTmaStaff(
  permission: StorePermission,
  options?: { isWrite?: boolean }
) {
  return async function tmaStaffGuard(
    request: FastifyRequest,
    _reply: FastifyReply
  ): Promise<void> {
    const header = request.headers.authorization
    if (typeof header !== "string" || !header.startsWith("tma ")) {
      throw new AppError(
        ERROR_CODES.UNAUTHENTICATED,
        401,
        "Telegram Mini App authorization is required"
      )
    }
    const slug = (request.params as { storeSlug?: string }).storeSlug
    if (!slug) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
    }
    const { store, entitlement } = await loadStoreBySlugCached(slug)
    const activeTelegram = await getActiveTelegramConnection(store.id)
    if (!activeTelegram) {
      throw new AppError(
        ERROR_CODES.BOT_TOKEN_INVALID,
        409,
        "Telegram bot is not connected for this store"
      )
    }
    const botToken = decryptSecret(activeTelegram.encryptedToken)
    const telegramUser = verifyTelegramInitData(header.slice(4).trim(), botToken)
    const staff = await resolveStoreStaffByTelegramUser(
      store.id,
      telegramUser.id
    )
    if (!staff) {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        403,
        "Your Telegram account is not linked to a staff member in this store"
      )
    }
    if (!hasStorePermission(staff.role, permission)) {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        403,
        "Your role does not permit this action"
      )
    }
    if (options?.isWrite && store.status === "suspended") {
      throw new AppError(
        ERROR_CODES.STORE_SUSPENDED,
        403,
        "Suspended stores cannot be changed"
      )
    }

    request.tmaStore = { store, entitlement }
    request.storeRole = staff.role
    request.tmaStaff = staff
  }
}

export async function registerTmaAdminRoutes(app: ZodApp): Promise<void> {
  app.get(
    "/api/v1/public/tma-admin/:storeSlug/meta",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: { params: slugParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      const { store } = await loadStoreBySlugCached(request.params.storeSlug)
      const [logoUrl, activeTg] = await Promise.all([
        resolveMediaUrl(store.logoUrl).catch(() => null),
        getActiveTelegramConnection(store.id),
      ])
      return {
        data: {
          name: store.name,
          slug: store.slug,
          logoUrl,
          currency: store.currency,
          botConnected: Boolean(activeTg),
        },
      }
    }
  )

  app.get(
    "/api/v1/tma-admin/:storeSlug/overview",
    {
      preHandler: [requireTmaStaff("orders:view")],
      schema: { params: slugParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      const { store } = request.tmaStore!
      const staff = request.tmaStaff!
      return {
        data: await getTmaAdminOverview({
          storeId: store.id,
          storeName: store.name,
          storeSlug: store.slug,
          currency: store.currency as Currency,
          logoUrl: store.logoUrl,
          role: staff.role,
          staffName: staff.displayName,
        }),
      }
    }
  )

  app.get(
    "/api/v1/tma-admin/:storeSlug/orders",
    {
      preHandler: [requireTmaStaff("orders:view")],
      schema: { params: slugParams, querystring: ordersQuery },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listTmaAdminOrders(
          request.tmaStore!.store.id,
          request.query.filter
        ),
      }
    }
  )

  app.post(
    "/api/v1/tma-admin/:storeSlug/orders/:orderId/verify-payment",
    {
      preHandler: [requireTmaStaff("payment:verify", { isWrite: true })],
      schema: { params: orderParams, body: tmaAdminVerifySlipBodySchema },
    },
    async (request) => ({
      data: await verifyTmaAdminSlip(
        request.tmaStore!.store.id,
        request.params.orderId,
        request.tmaStaff!.userId,
        request.body
      ),
    })
  )

  app.post(
    "/api/v1/tma-admin/:storeSlug/orders/:orderId/fulfill",
    {
      preHandler: [requireTmaStaff("orders:fulfill", { isWrite: true })],
      schema: { params: orderParams, body: tmaAdminFulfillOrderBodySchema },
    },
    async (request) => ({
      data: await fulfillTmaAdminOrder(
        request.tmaStore!.store.id,
        request.params.orderId,
        request.body
      ),
    })
  )

  app.get(
    "/api/v1/tma-admin/:storeSlug/low-stock",
    {
      preHandler: [requireTmaStaff("catalog:view")],
      schema: { params: slugParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listTmaAdminLowStock(request.tmaStore!.store.id),
      }
    }
  )
}
