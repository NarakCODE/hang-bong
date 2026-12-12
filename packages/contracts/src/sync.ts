import { z } from "zod"

export const SYNC_ENTITY_TYPES = [
  "order",
  "product",
  "category",
  "customer",
  "store",
  "team",
  "delivery",
  "qr",
  "billing",
  "broadcast",
] as const

export type SyncEntityType = (typeof SYNC_ENTITY_TYPES)[number]
export const syncEntityTypeSchema = z.enum(SYNC_ENTITY_TYPES)

export const SYNC_ACTION_OPS = ["upsert", "delete"] as const
export type SyncActionOp = (typeof SYNC_ACTION_OPS)[number]
export const syncActionOpSchema = z.enum(SYNC_ACTION_OPS)

export const storeSyncActionMetaSchema = z.object({
  seq: z.number().int().positive(),
  entityType: syncEntityTypeSchema,
  entityId: z.uuid(),
  op: syncActionOpSchema,
  occurredAt: z.string(),
})
export type StoreSyncActionMeta = z.infer<typeof storeSyncActionMetaSchema>

export const storeSyncDeltaQuerySchema = z.object({
  afterSeq: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  entities: z.string().trim().max(256).optional(),
})
export type StoreSyncDeltaQuery = z.infer<typeof storeSyncDeltaQuerySchema>

export const SYNC_DELTA_SOURCES = [
  "redis_hot_tail",
  "hybrid_tail",
  "postgres",
  "bootstrap",
] as const
export type SyncDeltaSource = (typeof SYNC_DELTA_SOURCES)[number]
export const syncDeltaSourceSchema = z.enum(SYNC_DELTA_SOURCES)

export const storeSyncDeltaMetaSchema = z.object({
  source: syncDeltaSourceSchema,
  fromSeq: z.number().int().min(0),
  nextSeq: z.number().int().min(0),
  latestSeq: z.number().int().min(0),
  hasMore: z.boolean(),
  resyncRequired: z.boolean(),
  actionCount: z.number().int().min(0),
  coalescedCount: z.number().int().min(0),
  serverTime: z.string(),
})
export type StoreSyncDeltaMeta = z.infer<typeof storeSyncDeltaMetaSchema>
