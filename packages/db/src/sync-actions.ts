import { and, asc, desc, eq, gt, inArray, lt, sql } from "drizzle-orm"
import type { SyncActionOp, SyncEntityType } from "@hangbong/contracts"

import { getDb, type Database, type Transaction } from "./client.js"
import { storeSyncActions } from "./schema.js"

type DbExecutor = Database | Transaction

export type StoreSyncActionRecord = {
  seq: number
  storeId: string
  entityType: SyncEntityType
  entityId: string
  op: SyncActionOp
  occurredAt: string
}

export type CoalescedSyncAction = {
  entityType: SyncEntityType
  entityId: string
  op: SyncActionOp
  seq: number
  occurredAt: string
}

export async function recordStoreSyncAction(
  input: {
    storeId: string
    entityType: SyncEntityType
    entityId: string
    op: SyncActionOp
  },
  executor?: DbExecutor
): Promise<StoreSyncActionRecord> {
  const db = executor ?? getDb()
  const [row] = await db
    .insert(storeSyncActions)
    .values({
      storeId: input.storeId,
      entityType: input.entityType,
      entityId: input.entityId,
      op: input.op,
    })
    .returning({
      seq: storeSyncActions.seq,
      storeId: storeSyncActions.storeId,
      entityType: storeSyncActions.entityType,
      entityId: storeSyncActions.entityId,
      op: storeSyncActions.op,
      occurredAt: storeSyncActions.occurredAt,
    })
  if (!row) {
    throw new Error("Failed to insert store_sync_actions row")
  }
  return {
    seq: Number(row.seq),
    storeId: row.storeId,
    entityType: row.entityType as SyncEntityType,
    entityId: row.entityId,
    op: row.op as SyncActionOp,
    occurredAt: row.occurredAt.toISOString(),
  }
}

export async function getStoreSyncSeqBounds(
  storeId: string,
  executor?: DbExecutor
): Promise<{ earliestSeq: number | null; latestSeq: number }> {
  const db = executor ?? getDb()
  const [latestRow, earliestRow] = await Promise.all([
    db
      .select({ seq: storeSyncActions.seq })
      .from(storeSyncActions)
      .where(eq(storeSyncActions.storeId, storeId))
      .orderBy(desc(storeSyncActions.seq))
      .limit(1),
    db
      .select({ seq: storeSyncActions.seq })
      .from(storeSyncActions)
      .where(eq(storeSyncActions.storeId, storeId))
      .orderBy(asc(storeSyncActions.seq))
      .limit(1),
  ])
  return {
    earliestSeq: earliestRow[0] ? Number(earliestRow[0].seq) : null,
    latestSeq: latestRow[0] ? Number(latestRow[0].seq) : 0,
  }
}

export async function listStoreSyncActionsAfterSeq(
  input: {
    storeId: string
    afterSeq: number
    entityTypes?: readonly SyncEntityType[]
    limit: number
  },
  executor?: DbExecutor
): Promise<{
  actions: StoreSyncActionRecord[]
  hasMore: boolean
}> {
  const db = executor ?? getDb()
  if (input.entityTypes && input.entityTypes.length === 0) {
    return { actions: [], hasMore: false }
  }
  const rows = await db
    .select({
      seq: storeSyncActions.seq,
      storeId: storeSyncActions.storeId,
      entityType: storeSyncActions.entityType,
      entityId: storeSyncActions.entityId,
      op: storeSyncActions.op,
      occurredAt: storeSyncActions.occurredAt,
    })
    .from(storeSyncActions)
    .where(
      and(
        eq(storeSyncActions.storeId, input.storeId),
        gt(storeSyncActions.seq, input.afterSeq),
        input.entityTypes && input.entityTypes.length > 0
          ? inArray(storeSyncActions.entityType, [...input.entityTypes])
          : undefined
      )
    )
    .orderBy(asc(storeSyncActions.seq))
    .limit(input.limit + 1)

  const hasMore = rows.length > input.limit
  const page = hasMore ? rows.slice(0, input.limit) : rows
  return {
    actions: page.map((row) => ({
      seq: Number(row.seq),
      storeId: row.storeId,
      entityType: row.entityType as SyncEntityType,
      entityId: row.entityId,
      op: row.op as SyncActionOp,
      occurredAt: row.occurredAt.toISOString(),
    })),
    hasMore,
  }
}

export function coalesceSyncActions(
  actions: readonly Pick<
    StoreSyncActionRecord,
    "seq" | "entityType" | "entityId" | "op" | "occurredAt"
  >[]
): CoalescedSyncAction[] {
  const byKey = new Map<string, CoalescedSyncAction>()
  for (const action of actions) {
    const key = `${action.entityType}:${action.entityId}`
    const existing = byKey.get(key)
    if (!existing || action.seq >= existing.seq) {
      byKey.set(key, {
        entityType: action.entityType,
        entityId: action.entityId,
        op: action.op,
        seq: action.seq,
        occurredAt: action.occurredAt,
      })
    }
  }
  return Array.from(byKey.values()).sort((a, b) => a.seq - b.seq)
}

export async function pruneStoreSyncActions(
  olderThan: Date,
  options?: { batchSize?: number },
  executor?: DbExecutor
): Promise<number> {
  const db = executor ?? getDb()
  const batchSize = Math.min(5_000, Math.max(1, options?.batchSize ?? 1_000))
  const rows = await db
    .delete(storeSyncActions)
    .where(
      inArray(
        storeSyncActions.seq,
        db
          .select({ seq: storeSyncActions.seq })
          .from(storeSyncActions)
          .where(lt(storeSyncActions.occurredAt, olderThan))
          .limit(batchSize)
      )
    )
    .returning({ seq: sql<number>`${storeSyncActions.seq}` })
  return rows.length
}
