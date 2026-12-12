import type {
  StoreRole,
  StoreSyncDeltaMeta,
  SyncDeltaSource,
  SyncEntityType,
} from "@hangbong/contracts"
import {
  coalesceSyncActions,
  getStoreSyncSeqBounds,
  listStoreSyncActionsAfterSeq,
} from "@hangbong/db"

import {
  readStoreSyncStreamEntries,
  type SyncStreamEntry,
} from "../../lib/sync-stream.js"
import {
  hydrateCategoriesByIds,
  hydrateProductsByIds,
} from "../catalog/service.js"
import { hydrateOrdersByIds } from "../orders/service.js"

import {
  allowedSyncEntitiesForRole,
  partitionCoalescedForStage2,
  planStage1FromHotTail,
  reconcileHydratedWithTombstones,
  resolveRequestedSyncEntities,
} from "./sync-pure.js"

export async function getStoreSyncDelta(input: {
  storeId: string
  role: StoreRole | undefined
  isImpersonation: boolean
  afterSeq?: number
  limit: number
  entities?: string
}) {
  const serverTime = new Date().toISOString()
  const allowed = allowedSyncEntitiesForRole(input.role, input.isImpersonation)
  const targetEntities = resolveRequestedSyncEntities(input.entities, allowed)

  const { earliestSeq, latestSeq } = await getStoreSyncSeqBounds(input.storeId)

  if (input.afterSeq === undefined) {
    const meta: StoreSyncDeltaMeta = {
      source: "bootstrap",
      fromSeq: latestSeq,
      nextSeq: latestSeq,
      latestSeq,
      hasMore: false,
      resyncRequired: false,
      actionCount: 0,
      coalescedCount: 0,
      serverTime,
    }
    return {
      data: {
        meta,
        upserts: { orders: [], products: [], categories: [] },
        deletes: { orders: [], products: [], categories: [] },
        invalidations: [] as SyncEntityType[],
      },
    }
  }

  const afterSeq = input.afterSeq
  const streamEntries = await readStoreSyncStreamEntries(input.storeId)

  const plan = planStage1FromHotTail({
    afterSeq,
    limit: input.limit,
    allowedEntities: targetEntities,
    streamEntries,
    dbEarliestSeq: earliestSeq,
    dbLatestSeq: latestSeq,
  })

  let source: SyncDeltaSource
  let stage1Actions: SyncStreamEntry[]
  let hasMore = false
  let nextSeq = afterSeq
  let resyncRequired = false

  if (plan.kind === "resolved") {
    source = plan.source
    stage1Actions = plan.actions
    hasMore = plan.hasMore
    nextSeq = plan.nextSeq
    resyncRequired = plan.resyncRequired
  } else if (plan.kind === "need_postgres_tail") {
    const tail =
      plan.remainingLimit > 0
        ? await listStoreSyncActionsAfterSeq({
            storeId: input.storeId,
            afterSeq: plan.tailAfterSeq,
            entityTypes: targetEntities,
            limit: plan.remainingLimit,
          })
        : { actions: [], hasMore: true }
    source = "hybrid_tail"
    stage1Actions = [...plan.hotActions, ...tail.actions]
    hasMore = tail.hasMore
    nextSeq = hasMore
      ? (stage1Actions.at(-1)?.seq ?? plan.tailAfterSeq)
      : latestSeq
  } else {
    const pgResult = await listStoreSyncActionsAfterSeq({
      storeId: input.storeId,
      afterSeq,
      entityTypes: targetEntities,
      limit: input.limit,
    })
    source = "postgres"
    stage1Actions = pgResult.actions
    hasMore = pgResult.hasMore
    nextSeq = hasMore ? (stage1Actions.at(-1)?.seq ?? afterSeq) : latestSeq
  }

  if (resyncRequired) {
    const meta: StoreSyncDeltaMeta = {
      source,
      fromSeq: afterSeq,
      nextSeq: latestSeq,
      latestSeq,
      hasMore: false,
      resyncRequired: true,
      actionCount: 0,
      coalescedCount: 0,
      serverTime,
    }
    return {
      data: {
        meta,
        upserts: { orders: [], products: [], categories: [] },
        deletes: { orders: [], products: [], categories: [] },
        invalidations: [] as SyncEntityType[],
      },
    }
  }

  // Stage 1 -> Stage 2 handoff: collapse duplicate edits per (entityType, entityId)
  // so Stage 2 batch-hydrates each surviving entity at most once.
  const coalesced = coalesceSyncActions(stage1Actions)
  const stage2 = partitionCoalescedForStage2(coalesced)

  const [hydratedOrders, hydratedProducts, hydratedCategories] =
    await Promise.all([
      stage2.hydrateOrderIds.length > 0
        ? hydrateOrdersByIds(input.storeId, stage2.hydrateOrderIds)
        : Promise.resolve([]),
      stage2.hydrateProductIds.length > 0
        ? hydrateProductsByIds(input.storeId, stage2.hydrateProductIds)
        : Promise.resolve([]),
      stage2.hydrateCategoryIds.length > 0
        ? hydrateCategoriesByIds(input.storeId, stage2.hydrateCategoryIds)
        : Promise.resolve([]),
    ])

  const ordersDelta = reconcileHydratedWithTombstones({
    requestedIds: stage2.hydrateOrderIds,
    hydratedRows: hydratedOrders,
    explicitDeletedIds: stage2.deletedOrderIds,
  })
  const productsDelta = reconcileHydratedWithTombstones({
    requestedIds: stage2.hydrateProductIds,
    hydratedRows: hydratedProducts,
    explicitDeletedIds: stage2.deletedProductIds,
  })
  const categoriesDelta = reconcileHydratedWithTombstones({
    requestedIds: stage2.hydrateCategoryIds,
    hydratedRows: hydratedCategories,
    explicitDeletedIds: stage2.deletedCategoryIds,
  })

  const meta: StoreSyncDeltaMeta = {
    source,
    fromSeq: afterSeq,
    nextSeq,
    latestSeq,
    hasMore,
    resyncRequired: false,
    actionCount: stage1Actions.length,
    coalescedCount: coalesced.length,
    serverTime,
  }

  return {
    data: {
      meta,
      upserts: {
        orders: ordersDelta.upserts,
        products: productsDelta.upserts,
        categories: categoriesDelta.upserts,
      },
      deletes: {
        orders: ordersDelta.deletes,
        products: productsDelta.deletes,
        categories: categoriesDelta.deletes,
      },
      invalidations: stage2.invalidations,
    },
  }
}
