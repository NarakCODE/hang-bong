import {
  dehydrate,
  type DehydratedState,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query"

import {
  createOpaqueTokenKey,
  isMerchantScopeReady,
  type MerchantScope,
} from "@/lib/query/scope"

export const PERSISTENCE_SCHEMA_VERSION = "v1"
export const PERSISTENCE_BUSTER = "workspace-v2"
export const PERSISTENCE_MAX_AGE_MS = 60 * 60_000
export const PERSISTENCE_MAX_BYTES = 5 * 1024 * 1024
export const PERSISTENCE_MAX_PAGES = 3
export const PERSISTENCE_MAX_ORDER_PAGES = 1

export type PersistenceEnvelope = {
  version: typeof PERSISTENCE_SCHEMA_VERSION
  buster: string
  scopeFingerprint: string
  updatedAt: number
  state: DehydratedState
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function createScopeFingerprint(scope: MerchantScope): string {
  return createOpaqueTokenKey(
    `${PERSISTENCE_SCHEMA_VERSION}:${PERSISTENCE_BUSTER}:${scope.principalId}:${scope.impersonationScope ?? ""}:${scope.storeId}`
  )
}

export function createScopeStorageKey(scope: MerchantScope): string {
  return `hb_qcache_${PERSISTENCE_SCHEMA_VERSION}_${createScopeFingerprint(scope)}`
}

export function isPersistableCatalogKey(
  queryKey: QueryKey,
  scope: MerchantScope
): boolean {
  if (!isMerchantScopeReady(scope) || !Array.isArray(queryKey)) return false
  if (
    queryKey[0] !== "merchant" ||
    queryKey[1] !== scope.principalId ||
    queryKey[2] !== scope.impersonationScope ||
    queryKey[3] !== scope.storeId
  ) {
    return false
  }
  if (
    queryKey.length === 5 &&
    (queryKey[4] === "categories" || queryKey[4] === "delivery-settings")
  ) {
    return true
  }
  if (queryKey.length !== 7) {
    return false
  }
  const domain = queryKey[4]
  const kind = queryKey[5]
  const filters = queryKey[6]
  if (!isPlainRecord(filters)) return false
  if (domain === "orders") {
    return (
      kind === "infinite" &&
      (filters.status === undefined || filters.status === "")
    )
  }
  if (domain !== "products") {
    return false
  }
  if (kind === "infinite") {
    return true
  }
  if (kind === "page") {
    const page = filters.page
    const q = filters.q
    const status = filters.status
    return (
      page === 1 &&
      (q === undefined || q === "") &&
      (status === undefined || status === "all")
    )
  }
  return false
}

function trimInfinitePages(data: unknown, queryKey: QueryKey): unknown {
  if (!isPlainRecord(data)) return data
  if (!Array.isArray(data.pages) || !Array.isArray(data.pageParams)) {
    return data
  }
  const maxPages =
    Array.isArray(queryKey) && queryKey[4] === "orders"
      ? PERSISTENCE_MAX_ORDER_PAGES
      : PERSISTENCE_MAX_PAGES
  if (data.pages.length <= maxPages) return data
  return {
    ...data,
    pages: data.pages.slice(0, maxPages),
    pageParams: data.pageParams.slice(0, maxPages),
  }
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength
}

export function buildPersistenceEnvelope(
  queryClient: QueryClient,
  scope: MerchantScope,
  now = Date.now(),
  maxBytes = PERSISTENCE_MAX_BYTES
): { envelope: PersistenceEnvelope; serialized: string } | null {
  if (!isMerchantScopeReady(scope)) return null

  const rawState = dehydrate(queryClient, {
    shouldDehydrateMutation: () => false,
    shouldDehydrateQuery: (query) => {
      if (query.state.status !== "success") return false
      if (query.state.data === undefined) return false
      const updatedAt = query.state.dataUpdatedAt
      if (!Number.isFinite(updatedAt) || updatedAt <= 0) return false
      if (now - updatedAt >= PERSISTENCE_MAX_AGE_MS) return false
      return isPersistableCatalogKey(query.queryKey, scope)
    },
  })

  if (rawState.queries.length === 0) return null

  const boundedQueries = rawState.queries
    .map((query) => ({
      ...query,
      state: {
        ...query.state,
        data: trimInfinitePages(query.state.data, query.queryKey),
      },
    }))
    .sort(
      (a, b) => (b.state.dataUpdatedAt ?? 0) - (a.state.dataUpdatedAt ?? 0)
    )

  const scopeFingerprint = createScopeFingerprint(scope)
  const queries = [...boundedQueries]

  while (queries.length > 0) {
    const envelope: PersistenceEnvelope = {
      version: PERSISTENCE_SCHEMA_VERSION,
      buster: PERSISTENCE_BUSTER,
      scopeFingerprint,
      updatedAt: now,
      state: {
        mutations: [],
        queries,
      },
    }
    const serialized = JSON.stringify(envelope)
    if (utf8ByteLength(serialized) <= maxBytes) {
      return { envelope, serialized }
    }
    queries.pop()
  }

  return null
}

export function parsePersistenceEnvelope(
  raw: string,
  expectedScope: MerchantScope,
  now = Date.now()
): { status: "ok"; state: DehydratedState } | { status: "invalid" | "expired" } {
  if (!isMerchantScopeReady(expectedScope)) {
    return { status: "invalid" }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { status: "invalid" }
  }

  if (!isPlainRecord(parsed)) return { status: "invalid" }
  if (
    parsed.version !== PERSISTENCE_SCHEMA_VERSION ||
    parsed.buster !== PERSISTENCE_BUSTER ||
    parsed.scopeFingerprint !== createScopeFingerprint(expectedScope)
  ) {
    return { status: "invalid" }
  }

  if (
    typeof parsed.updatedAt !== "number" ||
    !Number.isFinite(parsed.updatedAt) ||
    now - parsed.updatedAt >= PERSISTENCE_MAX_AGE_MS
  ) {
    return { status: "expired" }
  }

  if (!isPlainRecord(parsed.state) || !Array.isArray(parsed.state.queries)) {
    return { status: "invalid" }
  }

  const validQueries = parsed.state.queries.filter((query) => {
    if (!isPlainRecord(query) || !Array.isArray(query.queryKey)) return false
    if (!isPersistableCatalogKey(query.queryKey, expectedScope)) return false
    if (!isPlainRecord(query.state)) return false
    if (query.state.status !== "success") return false
    const updatedAt = query.state.dataUpdatedAt
    if (typeof updatedAt !== "number" || !Number.isFinite(updatedAt)) {
      return false
    }
    return now - updatedAt < PERSISTENCE_MAX_AGE_MS
  })

  if (validQueries.length === 0) {
    return { status: "expired" }
  }

  return {
    status: "ok",
    state: {
      mutations: [],
      queries: validQueries as DehydratedState["queries"],
    },
  }
}
