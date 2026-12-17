import { z } from "zod"

import {
  listStoreMediaQuerySchema,
  uploadStoreMediaBodySchema,
} from "@hangbong/contracts"

import type { ZodApp } from "../../types.js"
import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"
import {
  deleteStoreMedia,
  listStoreMedia,
  uploadStoreMedia,
} from "./service.js"

const storeParamsSchema = z.object({
  storeId: z.uuid(),
})

const assetParamsSchema = z.object({
  storeId: z.uuid(),
  assetId: z.uuid(),
})

export async function registerMediaRoutes(app: ZodApp): Promise<void> {
  const read = [
    requireUser,
    requireStoreAccess("catalog:view", { isWrite: false }),
  ]
  const write = [
    requireUser,
    requireStoreAccess("catalog:edit", { isWrite: true }),
  ]
  const remove = [
    requireUser,
    requireStoreAccess("media:delete", { isWrite: true }),
  ]

  app.get(
    "/api/v1/stores/:storeId/media",
    {
      preHandler: read,
      schema: {
        params: storeParamsSchema,
        querystring: listStoreMediaQuerySchema,
      },
    },
    async (request) =>
      listStoreMedia(request.params.storeId, request.query)
  )

  app.post(
    "/api/v1/stores/:storeId/media",
    {
      preHandler: write,
      schema: {
        params: storeParamsSchema,
        body: uploadStoreMediaBodySchema,
      },
      bodyLimit: 8_000_000,
    },
    async (request, reply) => {
      const data = await uploadStoreMedia(
        request.params.storeId,
        request.auth?.userId ?? null,
        request.body
      )
      return reply.code(201).send({ data })
    }
  )

  app.delete(
    "/api/v1/stores/:storeId/media/:assetId",
    {
      preHandler: remove,
      schema: {
        params: assetParamsSchema,
      },
    },
    async (request) => ({
      data: await deleteStoreMedia(
        request.params.storeId,
        request.params.assetId
      ),
    })
  )
}
