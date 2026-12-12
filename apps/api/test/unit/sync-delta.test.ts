import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { coalesceSyncActions } from "@hangbong/db"

import {
  formatSyncDeltaPrometheusMetrics,
  getSyncDeltaStats,
  recordSyncDeltaMetric,
  resetSyncDeltaStatsForTest,
} from "../../src/modules/sync/sync-metrics.js"
import {
  allowedSyncEntitiesForRole,
  partitionCoalescedForStage2,
  planStage1FromHotTail,
  reconcileHydratedWithTombstones,
  resolveRequestedSyncEntities,
} from "../../src/modules/sync/sync-pure.js"

const ID_1 = "11111111-1111-4111-8111-111111111111"
const ID_2 = "22222222-2222-4222-8222-222222222222"
const ID_3 = "33333333-3333-4333-8333-333333333333"

describe("two-stage delta sync engine", () => {
  it("coalesces repeated edits per entity and preserves latest op", () => {
    const result = coalesceSyncActions([
      { seq: 1, entityType: "order", entityId: ID_1, op: "upsert", occurredAt: "2026-12-12T00:00:01.000Z" },
      { seq: 2, entityType: "product", entityId: ID_2, op: "upsert", occurredAt: "2026-12-12T00:00:02.000Z" },
      { seq: 3, entityType: "order", entityId: ID_1, op: "upsert", occurredAt: "2026-12-12T00:00:03.000Z" },
      { seq: 4, entityType: "product", entityId: ID_2, op: "delete", occurredAt: "2026-12-12T00:00:04.000Z" },
    ])
    assert.equal(result.length, 2)
    assert.deepEqual(result[0], {
      entityType: "order",
      entityId: ID_1,
      op: "upsert",
      seq: 3,
      occurredAt: "2026-12-12T00:00:03.000Z",
    })
    assert.deepEqual(result[1], {
      entityType: "product",
      entityId: ID_2,
      op: "delete",
      seq: 4,
      occurredAt: "2026-12-12T00:00:04.000Z",
    })
  })

  it("plans Redis hot tail, hybrid Postgres tail, fallback, and retention resync", () => {
    const allowed = allowedSyncEntitiesForRole("catalog_editor", false)
    assert.ok(allowed.includes("product"))
    assert.ok(!allowed.includes("order"))
    assert.deepEqual(
      resolveRequestedSyncEntities("order,product,category", allowed),
      ["product", "category"]
    )

    const hotHit = planStage1FromHotTail({
      afterSeq: 10,
      limit: 50,
      allowedEntities: ["order", "product"],
      streamEntries: [
        { seq: 10, entityType: "order", entityId: ID_1, op: "upsert", occurredAt: "2026-12-12T00:00:00.000Z" },
        { seq: 11, entityType: "product", entityId: ID_2, op: "upsert", occurredAt: "2026-12-12T00:00:01.000Z" },
        { seq: 12, entityType: "team", entityId: ID_3, op: "upsert", occurredAt: "2026-12-12T00:00:02.000Z" },
      ],
      dbEarliestSeq: 1,
      dbLatestSeq: 12,
    })
    assert.equal(hotHit.kind, "resolved")
    if (hotHit.kind === "resolved") {
      assert.equal(hotHit.source, "redis_hot_tail")
      assert.equal(hotHit.actions.length, 1)
      assert.equal(hotHit.nextSeq, 12)
      assert.equal(hotHit.hasMore, false)
    }

    const hybridTail = planStage1FromHotTail({
      afterSeq: 10,
      limit: 50,
      allowedEntities: ["order", "product"],
      streamEntries: [
        { seq: 11, entityType: "product", entityId: ID_2, op: "upsert", occurredAt: "2026-12-12T00:00:01.000Z" },
      ],
      dbEarliestSeq: 1,
      dbLatestSeq: 14,
    })
    assert.equal(hybridTail.kind, "need_postgres_tail")
    if (hybridTail.kind === "need_postgres_tail") {
      assert.equal(hybridTail.tailAfterSeq, 11)
      assert.equal(hybridTail.remainingLimit, 49)
    }

    const fallback = planStage1FromHotTail({
      afterSeq: 5,
      limit: 50,
      allowedEntities: ["order"],
      streamEntries: [
        { seq: 10, entityType: "order", entityId: ID_1, op: "upsert", occurredAt: "2026-12-12T00:00:01.000Z" },
      ],
      dbEarliestSeq: 1,
      dbLatestSeq: 10,
    })
    assert.equal(fallback.kind, "fallback_postgres")

    const pruned = planStage1FromHotTail({
      afterSeq: 5,
      limit: 50,
      allowedEntities: ["order"],
      streamEntries: [],
      dbEarliestSeq: 20,
      dbLatestSeq: 40,
    })
    assert.equal(pruned.kind, "resolved")
    if (pruned.kind === "resolved") {
      assert.equal(pruned.resyncRequired, true)
      assert.equal(pruned.nextSeq, 40)
    }
  })

  it("partitions Stage 2 IDs and promotes missing hydrated rows to delete tombstones", () => {
    const stage2 = partitionCoalescedForStage2([
      { entityType: "order", entityId: ID_1, op: "upsert", seq: 1, occurredAt: "2026-12-12T00:00:01.000Z" },
      { entityType: "order", entityId: ID_2, op: "upsert", seq: 2, occurredAt: "2026-12-12T00:00:02.000Z" },
      { entityType: "product", entityId: ID_3, op: "delete", seq: 3, occurredAt: "2026-12-12T00:00:03.000Z" },
      { entityType: "customer", entityId: ID_1, op: "upsert", seq: 4, occurredAt: "2026-12-12T00:00:04.000Z" },
    ])
    assert.deepEqual(stage2.hydrateOrderIds, [ID_1, ID_2])
    assert.deepEqual(stage2.deletedProductIds, [ID_3])
    assert.deepEqual(stage2.invalidations, ["customer"])

    const reconciled = reconcileHydratedWithTombstones({
      requestedIds: stage2.hydrateOrderIds,
      hydratedRows: [{ id: ID_1 }],
      explicitDeletedIds: [],
    })
    assert.deepEqual(reconciled.upserts, [{ id: ID_1 }])
    assert.deepEqual(reconciled.deletes, [ID_2])
  })

  it("tracks sync source counters and latency buckets in Prometheus format", () => {
    resetSyncDeltaStatsForTest()
    recordSyncDeltaMetric({
      source: "redis_hot_tail",
      durationMs: 8.5,
      actionCount: 12,
      coalescedCount: 4,
      resyncRequired: false,
    })
    recordSyncDeltaMetric({
      source: "postgres",
      durationMs: 42.0,
      actionCount: 0,
      coalescedCount: 0,
      resyncRequired: true,
    })
    const snapshot = getSyncDeltaStats()
    assert.equal(snapshot.requestsBySource.redis_hot_tail, 1)
    assert.equal(snapshot.requestsBySource.postgres, 1)
    assert.equal(snapshot.resyncRequiredTotal, 1)
    assert.equal(snapshot.actionsScannedTotal, 12)
    assert.equal(snapshot.actionsCoalescedTotal, 4)
    const prom = formatSyncDeltaPrometheusMetrics(snapshot)
    assert.ok(prom.includes('hangbong_sync_delta_requests_total{source="redis_hot_tail"} 1'))
    assert.ok(prom.includes('hangbong_sync_delta_duration_ms_bucket{le="10"} 1'))
    assert.ok(prom.includes('hangbong_sync_delta_duration_ms_bucket{le="50"} 2'))
  })
})
