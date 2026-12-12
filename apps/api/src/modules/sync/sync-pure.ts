import {
  SYNC_ENTITY_TYPES,
  hasStorePermission,
  type StorePermission,
  type StoreRole,
  type SyncDeltaSource,
  type SyncEntityType,
} from "@hangbong/contracts"
import type { CoalescedSyncAction } from "@hangbong/db"

import type { SyncStreamEntry } from "../../lib/sync-stream.js"

const ENTITY_REQUIRED_PERMISSION: Record<
  SyncEntityType,
  StorePermission | null
> = {
  order: "orders:view",
  product: "catalog:view",
  category: "catalog:view",
  customer: "customers:view",
  store: null,
  team: "team:view",
  delivery: null,
  qr: null,
  billing: "settings:billing",
  broadcast: "broadcasts:view",
}

const VALID_ENTITY_SET = new Set<string>(SYNC_ENTITY_TYPES)

export function allowedSyncEntitiesForRole(
  role: StoreRole | undefined,
  isImpersonation: boolean
): SyncEntityType[] {
  if (isImpersonation) return [...SYNC_ENTITY_TYPES]
  if (!role) return []
  return SYNC_ENTITY_TYPES.filter((entity) => {
    const required = ENTITY_REQUIRED_PERMISSION[entity]
    return required === null || hasStorePermission(role, required)
  })
}

export function resolveRequestedSyncEntities(
  rawEntities: string | undefined,
  allowed: readonly SyncEntityType[]
): SyncEntityType[] {
  if (!rawEntities || rawEntities.trim().length === 0) {
    return [...allowed]
  }
  const allowedSet = new Set(allowed)
  const requested = rawEntities
    .split(",")
    .map((part) => part.trim())
    .filter((part): part is SyncEntityType =>
      VALID_ENTITY_SET.has(part) && allowedSet.has(part as SyncEntityType)
    )
  return [...new Set(requested)]
}

export type Stage1PlanResult =
  | {
      kind: "resolved"
      source: SyncDeltaSource
      actions: SyncStreamEntry[]
      hasMore: boolean
      nextSeq: number
      resyncRequired: boolean
    }
  | {
      kind: "need_postgres_tail"
      hotActions: SyncStreamEntry[]
      tailAfterSeq: number
      remainingLimit: number
    }
  | {
      kind: "fallback_postgres"
    }

export function planStage1FromHotTail(input: {
  afterSeq: number
  limit: number
  allowedEntities: readonly SyncEntityType[]
  streamEntries: readonly SyncStreamEntry[] | null
  dbEarliestSeq: number | null
  dbLatestSeq: number
}): Stage1PlanResult {
  const {
    afterSeq,
    limit,
    allowedEntities,
    streamEntries,
    dbEarliestSeq,
    dbLatestSeq,
  } = input

  if (
    afterSeq > 0 &&
    dbEarliestSeq !== null &&
    afterSeq + 1 < dbEarliestSeq &&
    dbLatestSeq >= dbEarliestSeq
  ) {
    return {
      kind: "resolved",
      source: "postgres",
      actions: [],
      hasMore: false,
      nextSeq: dbLatestSeq,
      resyncRequired: true,
    }
  }

  if (dbLatestSeq > 0 && afterSeq > dbLatestSeq) {
    return {
      kind: "resolved",
      source: "postgres",
      actions: [],
      hasMore: false,
      nextSeq: dbLatestSeq,
      resyncRequired: true,
    }
  }

  if (dbLatestSeq <= afterSeq) {
    return {
      kind: "resolved",
      source: streamEntries !== null ? "redis_hot_tail" : "postgres",
      actions: [],
      hasMore: false,
      nextSeq: Math.max(afterSeq, dbLatestSeq),
      resyncRequired: false,
    }
  }

  if (!streamEntries || streamEntries.length === 0) {
    return { kind: "fallback_postgres" }
  }

  const firstStreamSeq = streamEntries[0]!.seq
  const lastStreamSeq = streamEntries[streamEntries.length - 1]!.seq

  // Hot tail only covers the gap if its earliest seq is at or before the next unseen seq
  // (or equals the earliest row in Postgres when afterSeq is 0 or before first store action).
  const coversStart =
    firstStreamSeq <= afterSeq + 1 ||
    (dbEarliestSeq !== null && firstStreamSeq <= dbEarliestSeq)
  if (!coversStart) {
    return { kind: "fallback_postgres" }
  }

  const allowedSet = new Set(allowedEntities)
  const unseenAll: SyncStreamEntry[] = []
  const unseenAllowed: SyncStreamEntry[] = []
  for (const entry of streamEntries) {
    if (entry.seq <= afterSeq) continue
    unseenAll.push(entry)
    if (allowedSet.has(entry.entityType)) {
      unseenAllowed.push(entry)
    }
  }

  if (unseenAllowed.length > limit) {
    const page = unseenAllowed.slice(0, limit)
    return {
      kind: "resolved",
      source: "redis_hot_tail",
      actions: page,
      hasMore: true,
      nextSeq: page[page.length - 1]!.seq,
      resyncRequired: false,
    }
  }

  // Linear Postgres-tail guarantee: if Postgres has newer committed seqs than Redis,
  // append only the tail (seq > lastStreamSeq) from Postgres so CDC lag never drops writes.
  if (dbLatestSeq > lastStreamSeq) {
    return {
      kind: "need_postgres_tail",
      hotActions: unseenAllowed,
      tailAfterSeq: Math.max(afterSeq, lastStreamSeq),
      remainingLimit: limit - unseenAllowed.length,
    }
  }

  return {
    kind: "resolved",
    source: "redis_hot_tail",
    actions: unseenAllowed,
    hasMore: false,
    nextSeq:
      unseenAll.length > 0
        ? unseenAll[unseenAll.length - 1]!.seq
        : dbLatestSeq,
    resyncRequired: false,
  }
}

export type Stage2Plan = {
  hydrateOrderIds: string[]
  hydrateProductIds: string[]
  hydrateCategoryIds: string[]
  deletedOrderIds: string[]
  deletedProductIds: string[]
  deletedCategoryIds: string[]
  invalidations: SyncEntityType[]
}

export function partitionCoalescedForStage2(
  coalesced: readonly CoalescedSyncAction[]
): Stage2Plan {
  const hydrateOrderIds: string[] = []
  const hydrateProductIds: string[] = []
  const hydrateCategoryIds: string[] = []
  const deletedOrderIds: string[] = []
  const deletedProductIds: string[] = []
  const deletedCategoryIds: string[] = []
  const invalidationSet = new Set<SyncEntityType>()

  for (const item of coalesced) {
    if (item.entityType === "order") {
      if (item.op === "delete") deletedOrderIds.push(item.entityId)
      else hydrateOrderIds.push(item.entityId)
    } else if (item.entityType === "product") {
      if (item.op === "delete") deletedProductIds.push(item.entityId)
      else hydrateProductIds.push(item.entityId)
    } else if (item.entityType === "category") {
      if (item.op === "delete") deletedCategoryIds.push(item.entityId)
      else hydrateCategoryIds.push(item.entityId)
    } else {
      invalidationSet.add(item.entityType)
    }
  }

  return {
    hydrateOrderIds,
    hydrateProductIds,
    hydrateCategoryIds,
    deletedOrderIds,
    deletedProductIds,
    deletedCategoryIds,
    invalidations: Array.from(invalidationSet),
  }
}

export function reconcileHydratedWithTombstones<T extends { id: string }>(input: {
  requestedIds: readonly string[]
  hydratedRows: readonly T[]
  explicitDeletedIds: readonly string[]
}): { upserts: T[]; deletes: string[] } {
  const foundIds = new Set(input.hydratedRows.map((row) => row.id))
  const deletedSet = new Set(input.explicitDeletedIds)
  for (const id of input.requestedIds) {
    if (!foundIds.has(id)) {
      deletedSet.add(id)
    }
  }
  return {
    upserts: [...input.hydratedRows],
    deletes: Array.from(deletedSet),
  }
}
