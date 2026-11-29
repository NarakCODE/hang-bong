import type { ApiResult } from "@/lib/api/result"

export const DEFAULT_STALE_TIME_MS = 15_000
export const DEFAULT_GC_TIME_MS = 5 * 60_000
const MAX_CACHE_ENTRIES = 200

export type CachedQueryRecord<T = unknown> = {
  kind: "query"
  data: T
  updatedAt: number
}

export type CachedCursorRecord<T = unknown> = {
  kind: "cursor"
  items: T[]
  nextCursor: string | null
  hasMore: boolean
  updatedAt: number
}

export type CacheEntry<T = unknown> = CachedQueryRecord<T> | CachedCursorRecord<T>

type Listener = () => void

const store = new Map<string, CacheEntry>()
const inflight = new Map<string, Promise<ApiResult<unknown>>>()
const keyListeners = new Map<string, Set<Listener>>()
const globalListeners = new Set<Listener>()

function notifyKey(key: string): void {
  const set = keyListeners.get(key)
  if (set) {
    for (const listener of set) listener()
  }
  for (const listener of globalListeners) listener()
}

function touchEntry(key: string, entry: CacheEntry): void {
  if (store.has(key)) store.delete(key)
  store.set(key, entry)
  while (store.size > MAX_CACHE_ENTRIES) {
    const oldestKey = store.keys().next().value
    if (typeof oldestKey !== "string") break
    store.delete(oldestKey)
  }
}

export function readQueryCache(
  key: string,
  options?: { staleTimeMs?: number; gcTimeMs?: number; now?: number }
): {
  entry: CacheEntry | null
  isFresh: boolean
  isStale: boolean
} {
  const entry = store.get(key)
  if (!entry) return { entry: null, isFresh: false, isStale: true }
  const now = options?.now ?? Date.now()
  const gcTimeMs = options?.gcTimeMs ?? DEFAULT_GC_TIME_MS
  const staleTimeMs = options?.staleTimeMs ?? DEFAULT_STALE_TIME_MS
  const age = now - entry.updatedAt
  if (age >= gcTimeMs) {
    store.delete(key)
    return { entry: null, isFresh: false, isStale: true }
  }
  const isFresh = entry.updatedAt > 0 && age < staleTimeMs
  return { entry, isFresh, isStale: !isFresh }
}

export function writeQueryCache<T>(
  key: string,
  data: T,
  now = Date.now()
): CachedQueryRecord<T> {
  const entry: CachedQueryRecord<T> = { kind: "query", data, updatedAt: now }
  touchEntry(key, entry)
  notifyKey(key)
  return entry
}

export function writeCursorCache<T>(
  key: string,
  payload: {
    items: T[]
    nextCursor: string | null
    hasMore: boolean
  },
  now = Date.now()
): CachedCursorRecord<T> {
  const entry: CachedCursorRecord<T> = {
    kind: "cursor",
    items: payload.items,
    nextCursor: payload.nextCursor,
    hasMore: payload.hasMore,
    updatedAt: now,
  }
  touchEntry(key, entry)
  notifyKey(key)
  return entry
}

export function dedupeInflight<T>(
  key: string,
  work: () => Promise<ApiResult<T>>
): Promise<ApiResult<T>> {
  const existing = inflight.get(key)
  if (existing) return existing as Promise<ApiResult<T>>
  const promise = work().finally(() => {
    if (inflight.get(key) === promise) {
      inflight.delete(key)
    }
  })
  inflight.set(key, promise as Promise<ApiResult<unknown>>)
  return promise
}

export function subscribeQueryCache(key: string, listener: Listener): () => void {
  let set = keyListeners.get(key)
  if (!set) {
    set = new Set()
    keyListeners.set(key, set)
  }
  set.add(listener)
  return () => {
    set.delete(listener)
    if (set.size === 0) keyListeners.delete(key)
  }
}

export function subscribeQueryCacheAny(listener: Listener): () => void {
  globalListeners.add(listener)
  return () => {
    globalListeners.delete(listener)
  }
}

export function invalidateQueryCache(prefix?: string): void {
  const matching: string[] = []
  for (const [key, entry] of store.entries()) {
    if (!prefix || key.startsWith(prefix)) {
      store.set(key, { ...entry, updatedAt: 0 })
      matching.push(key)
    }
  }
  for (const key of matching) notifyKey(key)
}

export function clearQueryCache(): void {
  const keys = [...store.keys()]
  store.clear()
  inflight.clear()
  for (const key of keys) notifyKey(key)
  for (const listener of globalListeners) listener()
}
