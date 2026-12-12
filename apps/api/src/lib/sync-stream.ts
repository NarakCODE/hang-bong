import type { SyncActionOp, SyncEntityType } from "@hangbong/contracts"
import {
  recordStoreSyncAction,
  type StoreSyncActionRecord,
} from "@hangbong/db"

import { redis } from "./redis.js"

const SYNC_STREAM_MAXLEN = 500
const SYNC_STREAM_TTL_SECONDS = 24 * 60 * 60

export function storeSyncStreamKey(storeId: string): string {
  return `sync:store:${storeId}:actions`
}

export type SyncStreamEntry = {
  seq: number
  entityType: SyncEntityType
  entityId: string
  op: SyncActionOp
  occurredAt: string
}

export function emitStoreSyncAction(input: {
  storeId: string
  entityType: SyncEntityType
  entityId: string
  op?: SyncActionOp
}): void {
  const op: SyncActionOp = input.op ?? "upsert"
  void recordStoreSyncAction({
    storeId: input.storeId,
    entityType: input.entityType,
    entityId: input.entityId,
    op,
  })
    .then(async (recorded) => {
      await appendSyncActionToRedisStream(recorded)
    })
    .catch(() => {})
}

export async function appendSyncActionToRedisStream(
  action: StoreSyncActionRecord
): Promise<void> {
  const key = storeSyncStreamKey(action.storeId)
  const payload = JSON.stringify({
    seq: action.seq,
    entityType: action.entityType,
    entityId: action.entityId,
    op: action.op,
    occurredAt: action.occurredAt,
  } satisfies SyncStreamEntry)
  try {
    await redis
      .multi()
      .xadd(key, "MAXLEN", "~", String(SYNC_STREAM_MAXLEN), "*", "p", payload)
      .expire(key, SYNC_STREAM_TTL_SECONDS)
      .exec()
  } catch {
    // Postgres store_sync_actions remains authoritative on Redis write failure.
  }
}

function parseStreamEntry(fields: string[]): SyncStreamEntry | null {
  for (let i = 0; i < fields.length - 1; i += 2) {
    if (fields[i] !== "p") continue
    const raw = fields[i + 1]
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw) as Partial<SyncStreamEntry>
      if (
        typeof parsed.seq === "number" &&
        Number.isInteger(parsed.seq) &&
        parsed.seq > 0 &&
        typeof parsed.entityType === "string" &&
        typeof parsed.entityId === "string" &&
        (parsed.op === "upsert" || parsed.op === "delete") &&
        typeof parsed.occurredAt === "string"
      ) {
        return parsed as SyncStreamEntry
      }
    } catch {
      return null
    }
  }
  return null
}

export async function readStoreSyncStreamEntries(
  storeId: string
): Promise<SyncStreamEntry[] | null> {
  try {
    const raw = (await redis.xrange(
      storeSyncStreamKey(storeId),
      "-",
      "+",
      "COUNT",
      SYNC_STREAM_MAXLEN + 100
    )) as [string, string[]][]
    if (!Array.isArray(raw) || raw.length === 0) return []
    const entries: SyncStreamEntry[] = []
    for (const [, fields] of raw) {
      const parsed = parseStreamEntry(fields)
      if (parsed) entries.push(parsed)
    }
    entries.sort((a, b) => a.seq - b.seq)
    return entries
  } catch {
    return null
  }
}
