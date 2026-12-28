import { z } from "zod"

import {
  captionOptionsSchema,
  saveCaptionDraftBodySchema,
} from "@hangbong/contracts"

import type { ZodApp } from "../../types.js"
import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"

import {
  generateCaptions,
  getCaptionEditor,
  saveCaptionDraft,
} from "./service.js"

const params = z.object({ storeId: z.uuid(), productId: z.uuid() })

export async function registerCaptionRoutes(app: ZodApp): Promise<void> {
  const edit = [
    requireUser,
    requireStoreAccess("catalog:edit", { isWrite: true }),
  ]

  app.get(
    "/api/v1/stores/:storeId/products/:productId/caption",
    {
      preHandler: [
        requireUser,
        requireStoreAccess("catalog:edit", { isWrite: false }),
      ],
      schema: { params },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await getCaptionEditor(
          request.params.storeId,
          request.params.productId
        ),
      }
    }
  )

  app.put(
    "/api/v1/stores/:storeId/products/:productId/caption",
    {
      preHandler: edit,
      schema: { params, body: saveCaptionDraftBodySchema },
    },
    async (request) => ({
      data: await saveCaptionDraft(
        request.params.storeId,
        request.params.productId,
        request.body
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/products/:productId/captions/generate",
    {
      preHandler: edit,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { params, body: captionOptionsSchema },
    },
    async (request) => ({
      data: await generateCaptions(
        request.params.storeId,
        request.params.productId,
        request.body
      ),
    })
  )
}
