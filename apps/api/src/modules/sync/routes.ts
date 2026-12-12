import { performance } from "node:perf_hooks"
import { z } from "zod"
import { storeSyncDeltaQuerySchema } from "@hangbong/contracts"

import type { ZodApp } from "../../types.js"
import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"

import { getStoreSyncDelta } from "./service.js"
import { recordSyncDeltaMetric } from "./sync-metrics.js"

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
      const startedAt = performance.now()
      const response = await getStoreSyncDelta({
        storeId: request.params.storeId,
        role: request.storeRole,
        isImpersonation: Boolean(request.impersonation),
        afterSeq: request.query.afterSeq,
        limit: request.query.limit,
        entities: request.query.entities,
      })
      const durationMs = performance.now() - startedAt
      const { meta } = response.data
      recordSyncDeltaMetric({
        source: meta.source,
        durationMs,
        actionCount: meta.actionCount,
        coalescedCount: meta.coalescedCount,
        resyncRequired: meta.resyncRequired,
      })
      reply.header("cache-control", "no-store")
      reply.header("x-hangbong-sync-source", meta.source)
      reply.header("server-timing", `sync;dur=${durationMs.toFixed(1)}`)
      return response
    }
  )
}
