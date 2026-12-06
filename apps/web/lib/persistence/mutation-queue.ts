import { isRetryableQueryError } from "@/lib/query/policies"
import { createScopeFingerprint } from "@/lib/persistence/allowlist"
import type { PersistenceDriver } from "@/lib/persistence/indexeddb-persister"
import { isMerchantScopeReady, type MerchantScope } from "@/lib/query/scope"

export const MUTATION_QUEUE_SCHEMA_VERSION = "v1"
export const MUTATION_QUEUE_MAX_ITEMS = 100
export const MUTATION_MAX_AUTO_ATTEMPTS = 8

const FORBIDDEN_SECRET_KEYS = new Set([
  "bottoken",
  "password",
  "secret",
  "token",
  "access_token",
  "refresh_token",
  "authorization",
])

export type MutationDedupeMode = "replace" | "dedupe_identical"

export type QueuedMutationStatus = "pending" | "syncing" | "failed" | "conflict"

export type QueuedMutationEntityType =
  | "order"
  | "product"
  | "variant"
  | "payment"
  | "conversation"
  | "category"
  | "store"
  | "staff"

export type QueuedMutationEntityRef = {
  entityType: QueuedMutationEntityType
  entityId: string
  expectedUpdatedAt?: string | null
  label?: string
}

export type QueuedMutationError = {
  status: number
  code: string
  message: string
  retryAfterMs?: number
}

export type QueuedMutation = {
  id: string
  kind: string
  label: string
  dedupeKey: string
  dedupeMode: MutationDedupeMode
  critical: boolean
  entityRef: QueuedMutationEntityRef | null
  idempotencyKey: string
  payload: unknown
  payloadHash: string
  status: QueuedMutationStatus
  attempts: number
  nextRetryAt: number
  createdAt: number
  updatedAt: number
  lastError: QueuedMutationError | null
}

export type EnqueueMutationInput = {
  kind: string
  label: string
  dedupeKey: string
  dedupeMode: MutationDedupeMode
  critical: boolean
  entityRef?: QueuedMutationEntityRef | null
  idempotencyKey?: string
  payload: unknown
}

type MutationQueueEnvelope = {
  version: typeof MUTATION_QUEUE_SCHEMA_VERSION
  scopeFingerprint: string
  updatedAt: number
  items: QueuedMutation[]
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function containsForbiddenSecretKey(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || typeof value !== "object") return false
  if (Array.isArray(value)) {
    return value.some((item) => containsForbiddenSecretKey(item, depth + 1))
  }
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_SECRET_KEYS.has(key.toLowerCase())) {
      return true
    }
    if (containsForbiddenSecretKey(child, depth + 1)) {
      return true
    }
  }
  return false
}

export function canonicalMutationStringify(value: unknown): string {
  if (value === null || value === undefined) return "null"
  if (typeof value !== "object") return JSON.stringify(value)
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalMutationStringify(item)).join(",")}]`
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries
    .map(([key, item]) => `${JSON.stringify(key)}:${canonicalMutationStringify(item)}`)
    .join(",")}}`
}

export function canonicalMutationHash(value: unknown): string {
  const text = canonicalMutationStringify(value)
  let h1 = 0x811c9dc5
  let h2 = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    h1 ^= code
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= code + i
    h2 = Math.imul(h2, 0x01000193)
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }
  const rand = Math.random().toString(36).slice(2, 12)
  return `mq_${Date.now().toString(36)}_${rand}`
}

export function createMutationQueueStorageKey(scope: MerchantScope): string {
  return `hb_mqueue_${MUTATION_QUEUE_SCHEMA_VERSION}_${createScopeFingerprint(scope)}`
}

export function computeMutationBackoffMs(
  attempts: number,
  retryAfterMs?: number,
  jitterRatio = Math.random()
): number {
  if (
    typeof retryAfterMs === "number" &&
    Number.isFinite(retryAfterMs) &&
    retryAfterMs > 0
  ) {
    return Math.min(Math.round(retryAfterMs), 60_000)
  }
  const exponent = Math.max(0, Math.min(attempts - 1, 6))
  const base = Math.min(1_000 * 2 ** exponent, 60_000)
  const boundedRatio = Math.max(0, Math.min(1, jitterRatio))
  const jitter = Math.round(base * 0.15 * boundedRatio)
  return Math.min(base + jitter, 60_000)
}

export function isRetryableMutationFailure(error: {
  status: number
  code: string
  message: string
  retryAfterMs?: number
}): boolean {
  if (error.status === 0) return true
  if (error.code === "UNAVAILABLE" || error.code === "REQUEST_FAILED") {
    return true
  }
  return isRetryableQueryError(error)
}

export function enqueueMutationInQueue(
  queue: readonly QueuedMutation[],
  input: EnqueueMutationInput,
  now = Date.now()
): { queue: QueuedMutation[]; item: QueuedMutation; deduplicated: boolean } {
  if (containsForbiddenSecretKey(input.payload)) {
    throw new Error("Sensitive credential fields cannot be persisted in the mutation queue.")
  }

  const payloadHash = canonicalMutationHash(input.payload)
  const existingIdx = queue.findIndex((entry) => entry.dedupeKey === input.dedupeKey)

  if (existingIdx >= 0) {
    const existing = queue[existingIdx]!
    if (existing.payloadHash === payloadHash && existing.status !== "conflict") {
      return { queue: [...queue], item: existing, deduplicated: true }
    }

    if (input.dedupeMode === "replace" && existing.status !== "syncing") {
      const updated: QueuedMutation = {
        ...existing,
        kind: input.kind,
        label: input.label,
        critical: input.critical,
        entityRef: input.entityRef ?? existing.entityRef,
        idempotencyKey: input.idempotencyKey ?? generateId(),
        payload: input.payload,
        payloadHash,
        status: "pending",
        attempts: 0,
        nextRetryAt: now,
        updatedAt: now,
        lastError: null,
      }
      const next = [...queue]
      next[existingIdx] = updated
      return { queue: next, item: updated, deduplicated: true }
    }
  }

  const created: QueuedMutation = {
    id: generateId(),
    kind: input.kind,
    label: input.label,
    dedupeKey: input.dedupeKey,
    dedupeMode: input.dedupeMode,
    critical: input.critical,
    entityRef: input.entityRef ?? null,
    idempotencyKey: input.idempotencyKey ?? generateId(),
    payload: input.payload,
    payloadHash,
    status: "pending",
    attempts: 0,
    nextRetryAt: now,
    createdAt: now,
    updatedAt: now,
    lastError: null,
  }

  const next = [...queue, created]
  if (next.length > MUTATION_QUEUE_MAX_ITEMS) {
    // Evict oldest settled-failure non-critical items first while preserving critical records.
    const dropIdx = next.findIndex(
      (entry) => !entry.critical && (entry.status === "failed" || entry.status === "conflict")
    )
    if (dropIdx >= 0) {
      next.splice(dropIdx, 1)
    } else {
      const oldestNonCritical = next.findIndex((entry) => !entry.critical)
      next.splice(oldestNonCritical >= 0 ? oldestNonCritical : 0, 1)
    }
  }
  return { queue: next, item: created, deduplicated: false }
}

export function markMutationSyncing(
  queue: readonly QueuedMutation[],
  id: string,
  now = Date.now()
): QueuedMutation[] {
  return queue.map((entry) =>
    entry.id === id
      ? { ...entry, status: "syncing", updatedAt: now }
      : entry
  )
}

export function resolveMutationSuccess(
  queue: readonly QueuedMutation[],
  id: string
): QueuedMutation[] {
  return queue.filter((entry) => entry.id !== id)
}

export function resolveMutationFailure(
  queue: readonly QueuedMutation[],
  id: string,
  error: QueuedMutationError,
  now = Date.now(),
  jitterRatio = Math.random()
): { queue: QueuedMutation[]; item: QueuedMutation | null } {
  let updatedItem: QueuedMutation | null = null
  const next = queue.map((entry) => {
    if (entry.id !== id) return entry
    const attempts = entry.attempts + 1
    const retryable = isRetryableMutationFailure(error)
    const isConflict =
      !retryable &&
      (error.status === 409 || error.code === "CONFLICT" || entry.critical)

    if (retryable && attempts < MUTATION_MAX_AUTO_ATTEMPTS) {
      const delayMs = computeMutationBackoffMs(
        attempts,
        error.retryAfterMs,
        jitterRatio
      )
      updatedItem = {
        ...entry,
        status: "pending",
        attempts,
        nextRetryAt: now + delayMs,
        updatedAt: now,
        lastError: error,
      }
      return updatedItem
    }

    updatedItem = {
      ...entry,
      status: isConflict ? "conflict" : "failed",
      attempts,
      nextRetryAt: Number.MAX_SAFE_INTEGER,
      updatedAt: now,
      lastError: error,
    }
    return updatedItem
  })
  return { queue: next, item: updatedItem }
}

export function detectServerDeltaConflicts(
  queue: readonly QueuedMutation[],
  deltas: ReadonlyArray<{
    entityType: QueuedMutationEntityType
    entityId: string
    updatedAt: string | null | undefined
  }>,
  now = Date.now()
): { queue: QueuedMutation[]; conflicted: QueuedMutation[] } {
  if (queue.length === 0 || deltas.length === 0) {
    return { queue: [...queue], conflicted: [] }
  }

  const deltaByKey = new Map<string, string>()
  for (const delta of deltas) {
    if (!delta.updatedAt) continue
    deltaByKey.set(`${delta.entityType}:${delta.entityId}`, delta.updatedAt)
  }

  const conflicted: QueuedMutation[] = []
  const next = queue.map((entry) => {
    if (!entry.critical || !entry.entityRef) return entry
    if (entry.status !== "pending" && entry.status !== "failed") return entry
    const serverUpdatedAt = deltaByKey.get(
      `${entry.entityRef.entityType}:${entry.entityRef.entityId}`
    )
    if (
      !serverUpdatedAt ||
      !entry.entityRef.expectedUpdatedAt ||
      serverUpdatedAt === entry.entityRef.expectedUpdatedAt
    ) {
      return entry
    }
    const flagged: QueuedMutation = {
      ...entry,
      status: "conflict",
      nextRetryAt: Number.MAX_SAFE_INTEGER,
      updatedAt: now,
      lastError: {
        status: 409,
        code: "CONFLICT",
        message:
          "Updated on server while offline — review server state before retrying.",
      },
    }
    conflicted.push(flagged)
    return flagged
  })

  return { queue: next, conflicted }
}

export function resetFailedMutationsForRetry(
  queue: readonly QueuedMutation[],
  now = Date.now(),
  onlyId?: string
): QueuedMutation[] {
  return queue.map((entry) => {
    if (onlyId && entry.id !== onlyId) return entry
    if (entry.status === "syncing") return entry
    if (entry.status === "conflict" && !onlyId) {
      // Never auto-replay conflicting business-critical mutations during batch retry.
      return entry
    }
    return {
      ...entry,
      status: "pending",
      attempts: 0,
      nextRetryAt: now,
      updatedAt: now,
    }
  })
}

export function nextFlushDelayMs(
  queue: readonly QueuedMutation[],
  now = Date.now()
): number | null {
  let earliest: number | null = null
  for (const entry of queue) {
    if (entry.status !== "pending") continue
    if (earliest === null || entry.nextRetryAt < earliest) {
      earliest = entry.nextRetryAt
    }
  }
  if (earliest === null) return null
  return Math.max(0, earliest - now)
}

export function serializeMutationQueueEnvelope(
  scope: MerchantScope,
  items: readonly QueuedMutation[],
  now = Date.now()
): string | null {
  if (!isMerchantScopeReady(scope)) return null
  const envelope: MutationQueueEnvelope = {
    version: MUTATION_QUEUE_SCHEMA_VERSION,
    scopeFingerprint: createScopeFingerprint(scope),
    updatedAt: now,
    items: [...items],
  }
  return JSON.stringify(envelope)
}

export function parseMutationQueueEnvelope(
  raw: string,
  expectedScope: MerchantScope
): QueuedMutation[] {
  if (!isMerchantScopeReady(expectedScope)) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!isPlainRecord(parsed)) return []
  if (
    parsed.version !== MUTATION_QUEUE_SCHEMA_VERSION ||
    parsed.scopeFingerprint !== createScopeFingerprint(expectedScope) ||
    !Array.isArray(parsed.items)
  ) {
    return []
  }

  const sanitized: QueuedMutation[] = []
  for (const rawItem of parsed.items) {
    if (!isPlainRecord(rawItem)) continue
    if (
      typeof rawItem.id !== "string" ||
      typeof rawItem.kind !== "string" ||
      typeof rawItem.label !== "string" ||
      typeof rawItem.dedupeKey !== "string" ||
      typeof rawItem.idempotencyKey !== "string" ||
      typeof rawItem.payloadHash !== "string"
    ) {
      continue
    }
    if (containsForbiddenSecretKey(rawItem.payload)) continue
    const status =
      rawItem.status === "syncing"
        ? "pending"
        : rawItem.status === "pending" ||
            rawItem.status === "failed" ||
            rawItem.status === "conflict"
          ? rawItem.status
          : "pending"
    sanitized.push({
      id: rawItem.id,
      kind: rawItem.kind,
      label: rawItem.label,
      dedupeKey: rawItem.dedupeKey,
      dedupeMode:
        rawItem.dedupeMode === "replace" ? "replace" : "dedupe_identical",
      critical: Boolean(rawItem.critical),
      entityRef: isPlainRecord(rawItem.entityRef)
        ? (rawItem.entityRef as QueuedMutationEntityRef)
        : null,
      idempotencyKey: rawItem.idempotencyKey,
      payload: rawItem.payload,
      payloadHash: rawItem.payloadHash,
      status,
      attempts: typeof rawItem.attempts === "number" ? Math.max(0, rawItem.attempts) : 0,
      nextRetryAt:
        typeof rawItem.nextRetryAt === "number" ? rawItem.nextRetryAt : Date.now(),
      createdAt:
        typeof rawItem.createdAt === "number" ? rawItem.createdAt : Date.now(),
      updatedAt:
        typeof rawItem.updatedAt === "number" ? rawItem.updatedAt : Date.now(),
      lastError: isPlainRecord(rawItem.lastError)
        ? (rawItem.lastError as QueuedMutationError)
        : null,
    })
  }
  return sanitized
}

export async function loadPersistentMutationQueue(
  driver: PersistenceDriver,
  scope: MerchantScope
): Promise<QueuedMutation[]> {
  if (!isMerchantScopeReady(scope)) return []
  try {
    const raw = await driver.getItem(createMutationQueueStorageKey(scope))
    return raw ? parseMutationQueueEnvelope(raw, scope) : []
  } catch {
    return []
  }
}

export async function savePersistentMutationQueue(
  driver: PersistenceDriver,
  scope: MerchantScope,
  items: readonly QueuedMutation[],
  now = Date.now()
): Promise<void> {
  if (!isMerchantScopeReady(scope)) return
  const key = createMutationQueueStorageKey(scope)
  if (items.length === 0) {
    await driver.removeItem(key).catch(() => {})
    return
  }
  const serialized = serializeMutationQueueEnvelope(scope, items, now)
  if (!serialized) return
  await driver.setItem(key, serialized).catch(() => {})
}
