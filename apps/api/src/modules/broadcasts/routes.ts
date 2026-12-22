import { randomUUID } from "node:crypto"
import sharp from "sharp"
import { z } from "zod"

import {
  ERROR_CODES,
  broadcastAudienceInputSchema,
  broadcastListQuerySchema,
  createBroadcastBodySchema,
  slipBodySchema,
  updateBroadcastBodySchema,
} from "@hangbong/contracts"

import { AppError } from "../../lib/errors.js"
import { resolveMediaUrl, uploadMedia } from "../../lib/media.js"
import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import type { ZodApp } from "../../types.js"

import {
  createStoreBroadcast,
  deleteStoreBroadcast,
  getStoreBroadcastDetail,
  listStoreBroadcasts,
  previewStoreBroadcastAudience,
  updateStoreBroadcast,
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
    "/api/v1/stores/:storeId/broadcasts/media",
    {
      preHandler: send,
      schema: { params: storeParams, body: slipBodySchema },
      bodyLimit: 8_000_000,
    },
    async (request, reply) => {
      const buffer = Buffer.from(request.body.imageBase64, "base64")
      if (buffer.length < 32 || buffer.length > 5_000_000) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          400,
          "Broadcast image must be between 32 bytes and 5 MB"
        )
      }
      let keepPng = request.body.contentType === "image/png"
      try {
        const meta = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata()
        if (!meta.width || !meta.height) throw new Error("Missing dimensions")
        if (meta.hasAlpha) keepPng = true
      } catch {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          400,
          "Unsupported or corrupted image file"
        )
      }
      const pipeline = sharp(buffer, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      const normalized = keepPng
        ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
        : await pipeline.jpeg({ quality: 86, mozjpeg: true }).toBuffer()
      const ext = keepPng ? "png" : "jpg"
      const mimeType = keepPng ? "image/png" : "image/jpeg"
      const objectKey = `stores/${request.params.storeId}/broadcasts/${randomUUID()}.${ext}`
      const stored = await uploadMedia(objectKey, normalized, mimeType)
      const url = (await resolveMediaUrl(stored)) ?? stored
      return reply.code(201).send({
        data: {
          objectKey,
          url,
          mimeType,
          byteSize: normalized.length,
        },
      })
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

  app.patch(
    "/api/v1/stores/:storeId/broadcasts/:broadcastId",
    {
      preHandler: send,
      schema: { params: broadcastParams, body: updateBroadcastBodySchema },
    },
    async (request) => {
      return {
        data: await updateStoreBroadcast({
          storeId: request.params.storeId,
          broadcastId: request.params.broadcastId,
          body: request.body,
        }),
      }
    }
  )

  app.delete(
    "/api/v1/stores/:storeId/broadcasts/:broadcastId",
    {
      preHandler: send,
      schema: { params: broadcastParams },
    },
    async (request) => {
      return {
        data: await deleteStoreBroadcast({
          storeId: request.params.storeId,
          broadcastId: request.params.broadcastId,
        }),
      }
    }
  )
}
