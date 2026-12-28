import { z } from "zod"

import {
  createLiveCaptureBodySchema,
  createLiveSessionBodySchema,
  liveCapturesListQuerySchema,
  liveSessionsListQuerySchema,
  replyLiveCaptureBodySchema,
} from "@hangbong/contracts"

import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"

import {
  captureStoreLiveComment,
  dismissStoreLiveComment,
  endStoreLiveSession,
  getStoreLiveSessionDetail,
  listStoreLiveComments,
  listStoreLiveSessions,
  replyToStoreLiveComment,
  startStoreLiveSession,
} from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })
const sessionParams = storeParams.extend({ sessionId: z.uuid() })
const captureParams = storeParams.extend({ captureId: z.uuid() })

export async function registerLiveRoutes(app: ZodApp): Promise<void> {
  const read = [
    requireUser,
    requireStoreAccess("orders:view", {
      isWrite: false,
      orPermission: "catalog:edit",
    }),
  ]
  const write = [
    requireUser,
    requireStoreAccess("orders:fulfill", {
      isWrite: true,
      orPermission: "catalog:edit",
    }),
  ]

  app.get(
    "/api/v1/stores/:storeId/live-sessions",
    {
      preHandler: read,
      schema: { params: storeParams, querystring: liveSessionsListQuerySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listStoreLiveSessions(
          request.params.storeId,
          request.query
        ),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/live-sessions",
    {
      preHandler: write,
      schema: { params: storeParams, body: createLiveSessionBodySchema },
    },
    async (request, reply) => {
      const session = await startStoreLiveSession(
        request.params.storeId,
        request.auth!.userId,
        request.body
      )
      return reply.code(201).send({ data: session })
    }
  )

  app.get(
    "/api/v1/stores/:storeId/live-sessions/:sessionId",
    {
      preHandler: read,
      schema: { params: sessionParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getStoreLiveSessionDetail(
          request.params.storeId,
          request.params.sessionId
        ),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/live-sessions/:sessionId/end",
    {
      preHandler: write,
      schema: { params: sessionParams },
    },
    async (request) => ({
      data: await endStoreLiveSession(
        request.params.storeId,
        request.params.sessionId
      ),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/live-comments",
    {
      preHandler: read,
      schema: { params: storeParams, querystring: liveCapturesListQuerySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await listStoreLiveComments(
          request.params.storeId,
          request.query
        ),
      }
    }
  )

  app.post(
    "/api/v1/stores/:storeId/live-sessions/:sessionId/captures",
    {
      preHandler: write,
      schema: { params: sessionParams, body: createLiveCaptureBodySchema },
    },
    async (request, reply) => {
      const result = await captureStoreLiveComment(
        request.params.storeId,
        request.params.sessionId,
        request.body
      )
      return reply.code(201).send({ data: result })
    }
  )

  app.post(
    "/api/v1/stores/:storeId/live-comments/:captureId/dismiss",
    {
      preHandler: write,
      schema: { params: captureParams },
    },
    async (request) => ({
      data: await dismissStoreLiveComment(
        request.params.storeId,
        request.params.captureId
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/live-comments/:captureId/reply",
    {
      preHandler: write,
      schema: { params: captureParams, body: replyLiveCaptureBodySchema },
    },
    async (request) => ({
      data: await replyToStoreLiveComment(
        request.params.storeId,
        request.params.captureId,
        request.body
      ),
    })
  )
}
