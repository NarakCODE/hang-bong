import type { FastifyRequest } from "fastify"
import { z } from "zod"

import {
  contentCalendarQuerySchema,
  createPlannedPostBodySchema,
  hasStorePermission,
  postedPostListQuerySchema,
  recordPostedBodySchema,
  updatePlannedPostBodySchema,
} from "@hangbong/contracts"

import type { ZodApp } from "../../types.js"
import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"

import {
  createPlannedPost,
  deletePlannedPost,
  getContentCalendar,
  getPlannedPost,
  getPostedPosts,
  markPosted,
  recordPosted,
  updatePlannedPost,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const postParams = storeParams.extend({ postId: z.uuid() })

function canSeeSales(
  request: Pick<FastifyRequest, "impersonation" | "storeRole">
): boolean {
  return (
    Boolean(request.impersonation) ||
    (request.storeRole !== undefined &&
      hasStorePermission(request.storeRole, "analytics:view"))
  )
}

export async function registerContentCalendarRoutes(
  app: ZodApp
): Promise<void> {
  const read = [
    requireUser,
    requireStoreAccess("catalog:edit", { isWrite: false }),
  ]
  const write = [
    requireUser,
    requireStoreAccess("catalog:edit", { isWrite: true }),
  ]

  app.get(
    "/api/v1/stores/:storeId/content-calendar",
    {
      preHandler: read,
      schema: { params: storeParams, querystring: contentCalendarQuerySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getContentCalendar(request.params.storeId, request.query, {
          withStats: canSeeSales(request),
        }),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/posted-posts",
    {
      preHandler: read,
      schema: { params: storeParams, querystring: postedPostListQuerySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getPostedPosts(request.params.storeId, request.query, {
          withStats: canSeeSales(request),
        }),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/posted-posts",
    {
      preHandler: write,
      schema: { params: storeParams, body: recordPostedBodySchema },
    },
    async (request, reply) => {
      const data = await recordPosted(
        request.params.storeId,
        request.auth!.userId,
        request.body
      )
      return reply.status(201).send({ data })
    }
  )

  app.post(
    "/api/v1/stores/:storeId/planned-posts",
    {
      preHandler: write,
      schema: { params: storeParams, body: createPlannedPostBodySchema },
    },
    async (request, reply) => {
      const data = await createPlannedPost(
        request.params.storeId,
        request.auth!.userId,
        request.body
      )
      return reply.status(201).send({ data })
    }
  )

  app.get(
    "/api/v1/stores/:storeId/planned-posts/:postId",
    { preHandler: read, schema: { params: postParams } },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getPlannedPost(
          request.params.storeId,
          request.params.postId
        ),
      }
    }
  )

  app.put(
    "/api/v1/stores/:storeId/planned-posts/:postId",
    {
      preHandler: write,
      schema: { params: postParams, body: updatePlannedPostBodySchema },
    },
    async (request) => ({
      data: await updatePlannedPost(
        request.params.storeId,
        request.params.postId,
        request.body
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/planned-posts/:postId/posted",
    { preHandler: write, schema: { params: postParams } },
    async (request) => ({
      data: await markPosted(request.params.storeId, request.params.postId),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId/planned-posts/:postId",
    { preHandler: write, schema: { params: postParams } },
    async (request) => {
      await deletePlannedPost(request.params.storeId, request.params.postId)
      return { data: { deleted: true } }
    }
  )
}
