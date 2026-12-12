import { SYNC_DELTA_SOURCES, type SyncDeltaSource } from "@hangbong/contracts"

const LATENCY_BUCKETS_MS = [10, 25, 50, 100, 250, 500, 1000] as const

export type SyncDeltaStats = {
  requestsBySource: Record<SyncDeltaSource, number>
  resyncRequiredTotal: number
  actionsScannedTotal: number
  actionsCoalescedTotal: number
  durationMsSum: number
  durationMsCount: number
  durationBuckets: Record<string, number>
}

function createInitialStats(): SyncDeltaStats {
  const requestsBySource = Object.fromEntries(
    SYNC_DELTA_SOURCES.map((source) => [source, 0])
  ) as Record<SyncDeltaSource, number>
  const durationBuckets: Record<string, number> = {}
  for (const bound of LATENCY_BUCKETS_MS) {
    durationBuckets[String(bound)] = 0
  }
  durationBuckets["+Inf"] = 0
  return {
    requestsBySource,
    resyncRequiredTotal: 0,
    actionsScannedTotal: 0,
    actionsCoalescedTotal: 0,
    durationMsSum: 0,
    durationMsCount: 0,
    durationBuckets,
  }
}

let stats: SyncDeltaStats = createInitialStats()

export function recordSyncDeltaMetric(input: {
  source: SyncDeltaSource
  durationMs: number
  actionCount: number
  coalescedCount: number
  resyncRequired: boolean
}): void {
  const safeDuration =
    Number.isFinite(input.durationMs) && input.durationMs >= 0
      ? input.durationMs
      : 0
  stats.requestsBySource[input.source] += 1
  if (input.resyncRequired) {
    stats.resyncRequiredTotal += 1
  }
  stats.actionsScannedTotal += Math.max(0, input.actionCount)
  stats.actionsCoalescedTotal += Math.max(0, input.coalescedCount)
  stats.durationMsSum += safeDuration
  stats.durationMsCount += 1
  for (const bound of LATENCY_BUCKETS_MS) {
    if (safeDuration <= bound) {
      stats.durationBuckets[String(bound)] =
        (stats.durationBuckets[String(bound)] ?? 0) + 1
    }
  }
  stats.durationBuckets["+Inf"] = (stats.durationBuckets["+Inf"] ?? 0) + 1
}

export function getSyncDeltaStats(): SyncDeltaStats {
  return {
    requestsBySource: { ...stats.requestsBySource },
    resyncRequiredTotal: stats.resyncRequiredTotal,
    actionsScannedTotal: stats.actionsScannedTotal,
    actionsCoalescedTotal: stats.actionsCoalescedTotal,
    durationMsSum: Number(stats.durationMsSum.toFixed(2)),
    durationMsCount: stats.durationMsCount,
    durationBuckets: { ...stats.durationBuckets },
  }
}

export function resetSyncDeltaStatsForTest(): void {
  stats = createInitialStats()
}

export function formatSyncDeltaPrometheusMetrics(
  snapshot: SyncDeltaStats
): string {
  const lines: string[] = [
    "# HELP hangbong_sync_delta_requests_total Total delta sync reads by Stage 1 source.",
    "# TYPE hangbong_sync_delta_requests_total counter",
    ...SYNC_DELTA_SOURCES.map(
      (source) =>
        `hangbong_sync_delta_requests_total{source="${source}"} ${snapshot.requestsBySource[source]}`
    ),
    "# HELP hangbong_sync_delta_resync_required_total Total delta sync reads requiring full resync.",
    "# TYPE hangbong_sync_delta_resync_required_total counter",
    `hangbong_sync_delta_resync_required_total ${snapshot.resyncRequiredTotal}`,
    "# HELP hangbong_sync_delta_actions_scanned_total Total Stage 1 actions scanned before coalescing.",
    "# TYPE hangbong_sync_delta_actions_scanned_total counter",
    `hangbong_sync_delta_actions_scanned_total ${snapshot.actionsScannedTotal}`,
    "# HELP hangbong_sync_delta_actions_coalesced_total Total Stage 2 entities after coalescing.",
    "# TYPE hangbong_sync_delta_actions_coalesced_total counter",
    `hangbong_sync_delta_actions_coalesced_total ${snapshot.actionsCoalescedTotal}`,
    "# HELP hangbong_sync_delta_duration_ms Delta sync read latency in milliseconds.",
    "# TYPE hangbong_sync_delta_duration_ms histogram",
    ...LATENCY_BUCKETS_MS.map(
      (bound) =>
        `hangbong_sync_delta_duration_ms_bucket{le="${bound}"} ${snapshot.durationBuckets[String(bound)] ?? 0}`
    ),
    `hangbong_sync_delta_duration_ms_bucket{le="+Inf"} ${snapshot.durationBuckets["+Inf"] ?? 0}`,
    `hangbong_sync_delta_duration_ms_sum ${snapshot.durationMsSum.toFixed(2)}`,
    `hangbong_sync_delta_duration_ms_count ${snapshot.durationMsCount}`,
  ]
  return `${lines.join("\n")}\n`
}
