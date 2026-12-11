import { z } from "zod"

import {
  broadcastAudienceInputSchema,
  broadcastListQuerySchema,
  createBroadcastBodySchema,
} from "@hangbong/contracts"

import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"

import {
  createStoreBroadcast,
  getStoreBroadcastDetail,
  listStoreBroadcasts,
  previewStoreBroadcastAudience,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const broadcastParams = z.object({ storeId: z.uuid(), broadcastId: z.uuid() })

export async function registerBroadcastRoutes(app: ZodApp): Promise<void> {
  const view = [
    requireUser,
    requireStoreAccess("broadcasts:view", { isWrite: false }),
  ]
  const send = [
    requireUser,
    requireStoreAccess("broadcasts:send", { isWrite: true }),
  ]

  app.post(
    "/api/v1/stores/:storeId/broadcasts/preview",
    {
      preHandler: view,
      schema: { params: storeParams, body: broadcastAudienceInputSchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await previewStoreBroadcastAudience(
          request.params.storeId,
          request.body
        ),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/broadcasts",
    {
      preHandler: view,
      schema: { params: storeParams, querystring: broadcastListQuerySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return listStoreBroadcasts(request.params.storeId, request.query)
    }
  )

  app.get(
    "/api/v1/stores/:storeId/broadcasts/:broadcastId",
    {
      preHandler: view,
      schema: { params: broadcastParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getStoreBroadcastDetail(
          request.params.storeId,
          request.params.broadcastId
        ),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/broadcasts",
    {
      preHandler: send,
      schema: { params: storeParams, body: createBroadcastBodySchema },
    },
    async (request, reply) => {
      reply.code(201)
      return {
        data: await createStoreBroadcast({
          storeId: request.params.storeId,
          actorUserId: request.auth!.userId,
          body: request.body,
        }),
      }
    }
  )
}
