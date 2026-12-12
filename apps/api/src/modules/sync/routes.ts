import { z } from "zod"
import { storeSyncDeltaQuerySchema } from "@hangbong/contracts"

import type { ZodApp } from "../../types.js"
import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"

import { getStoreSyncDelta } from "./service.js"

const storeParams = z.object({ storeId: z.uuid() })

export async function registerSyncRoutes(app: ZodApp): Promise<void> {
  app.get(
    "/api/v1/stores/:storeId/sync/delta",
    {
      preHandler: [
        requireUser,
        requireStoreAccess(null, { isWrite: false }),
      ],
      schema: {
        params: storeParams,
        querystring: storeSyncDeltaQuerySchema,
      },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return getStoreSyncDelta({
        storeId: request.params.storeId,
        role: request.storeRole,
        isImpersonation: Boolean(request.impersonation),
        afterSeq: request.query.afterSeq,
        limit: request.query.limit,
        entities: request.query.entities,
      })
    }
  )
}
