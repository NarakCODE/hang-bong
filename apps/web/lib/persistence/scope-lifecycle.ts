import { hydrate, type QueryClient } from "@tanstack/react-query"

import {
  buildPersistenceEnvelope,
  createScopeStorageKey,
  parsePersistenceEnvelope,
} from "@/lib/persistence/allowlist"
import {
  defaultPersistenceDriver,
  type PersistenceDriver,
} from "@/lib/persistence/indexeddb-persister"
import { isMerchantScopeReady, type MerchantScope } from "@/lib/query/scope"

const SCOPE_BROADCAST_CHANNEL = "hangbong-persistence-scope-v1"
const DEFAULT_DEBOUNCE_MS = 750

export type ScopeRevocationKind = "revoke_all" | "revoke_impersonation"

type ScopeBroadcastMessage = {
  kind: ScopeRevocationKind
  sentAt: number
}

export type RestoreOutcome =
  | "restored"
  | "miss"
  | "expired"
  | "invalid"
  | "stale"
  | "skipped"

export function createScopeLifecycle(driver: PersistenceDriver = defaultPersistenceDriver) {
  let scopeGeneration = 1
  let writesPaused = false
  let pendingTimer: ReturnType<typeof setTimeout> | null = null

  const clearPendingWrite = () => {
    if (pendingTimer !== null) {
      clearTimeout(pendingTimer)
      pendingTimer = null
    }
  }

  const bumpGeneration = () => {
    scopeGeneration += 1
    clearPendingWrite()
    return scopeGeneration
  }

  const pauseWrites = () => {
    writesPaused = true
    clearPendingWrite()
  }

  const resumeWrites = () => {
    writesPaused = false
  }

  const broadcastRevocation = (kind: ScopeRevocationKind) => {
    if (typeof BroadcastChannel === "undefined") return
    try {
      const channel = new BroadcastChannel(SCOPE_BROADCAST_CHANNEL)
      const payload: ScopeBroadcastMessage = { kind, sentAt: Date.now() }
      channel.postMessage(payload)
      channel.close()
    } catch {
      // Ignore environments where BroadcastChannel is blocked.
    }
  }

  const purge = async (options?: {
    kind?: ScopeRevocationKind
    broadcast?: boolean
  }) => {
    pauseWrites()
    bumpGeneration()
    try {
      await driver.clear()
    } finally {
      resumeWrites()
    }
    if (options?.broadcast) {
      broadcastRevocation(options.kind ?? "revoke_all")
    }
  }

  const restore = async (
    queryClient: QueryClient,
    scope: MerchantScope,
    now = Date.now()
  ): Promise<RestoreOutcome> => {
    if (!isMerchantScopeReady(scope)) return "skipped"

    const expectedGen = scopeGeneration
    const key = createScopeStorageKey(scope)
    let raw: string | null = null
    try {
      raw = await driver.getItem(key)
    } catch {
      return "miss"
    }

    if (expectedGen !== scopeGeneration) {
      return "stale"
    }
    if (!raw) return "miss"

    const parsed = parsePersistenceEnvelope(raw, scope, now)
    if (expectedGen !== scopeGeneration) {
      return "stale"
    }
    if (parsed.status !== "ok") {
      await driver.removeItem(key).catch(() => {})
      return parsed.status
    }

    hydrate(queryClient, parsed.state)
    return "restored"
  }

  const persistNow = async (
    queryClient: QueryClient,
    scope: MerchantScope,
    now = Date.now()
  ): Promise<boolean> => {
    if (writesPaused || !isMerchantScopeReady(scope)) return false
    const expectedGen = scopeGeneration
    const built = buildPersistenceEnvelope(queryClient, scope, now)
    if (!built) return false
    if (writesPaused || expectedGen !== scopeGeneration) return false
    await driver.setItem(createScopeStorageKey(scope), built.serialized)
    return true
  }

  const schedulePersist = (
    queryClient: QueryClient,
    scope: MerchantScope,
    debounceMs = DEFAULT_DEBOUNCE_MS
  ) => {
    if (writesPaused || !isMerchantScopeReady(scope)) return
    clearPendingWrite()
    const expectedGen = scopeGeneration
    pendingTimer = setTimeout(() => {
      pendingTimer = null
      if (writesPaused || expectedGen !== scopeGeneration) return
      void persistNow(queryClient, scope)
    }, debounceMs)
  }

  const subscribeRevocation = (
    onRevoke: (kind: ScopeRevocationKind) => void
  ): (() => void) => {
    if (typeof BroadcastChannel === "undefined") return () => {}
    try {
      const channel = new BroadcastChannel(SCOPE_BROADCAST_CHANNEL)
      const handler = (event: MessageEvent<unknown>) => {
        const data = event.data as Partial<ScopeBroadcastMessage> | null
        if (
          data &&
          (data.kind === "revoke_all" || data.kind === "revoke_impersonation")
        ) {
          pauseWrites()
          bumpGeneration()
          void driver.clear().finally(resumeWrites)
          onRevoke(data.kind)
        }
      }
      channel.addEventListener("message", handler)
      return () => {
        channel.removeEventListener("message", handler)
        channel.close()
      }
    } catch {
      return () => {}
    }
  }

  return {
    getGeneration: () => scopeGeneration,
    bumpGeneration,
    pauseWrites,
    resumeWrites,
    clearPendingWrite,
    restore,
    persistNow,
    schedulePersist,
    purge,
    subscribeRevocation,
  }
}

const defaultLifecycle = createScopeLifecycle()

export const getScopeGeneration = defaultLifecycle.getGeneration
export const bumpScopeGeneration = defaultLifecycle.bumpGeneration
export const clearPendingPersistenceWrites = defaultLifecycle.clearPendingWrite
export const restoreMerchantCatalogScope = defaultLifecycle.restore
export const persistMerchantCatalogScopeNow = defaultLifecycle.persistNow
export const schedulePersistMerchantCatalogScope =
  defaultLifecycle.schedulePersist
export const purgePersistenceScopes = defaultLifecycle.purge
export const subscribeScopeRevocation = defaultLifecycle.subscribeRevocation
