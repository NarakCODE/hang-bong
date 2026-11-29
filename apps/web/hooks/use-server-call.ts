"use client"

import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import {
  DEFAULT_GC_TIME_MS,
  DEFAULT_STALE_TIME_MS,
  dedupeInflight,
  readQueryCache,
  subscribeQueryCache,
  writeCursorCache,
  writeQueryCache,
} from "@/hooks/query-cache"
import type { ApiResult } from "@/lib/api/result"
import type { Page } from "@/lib/api/schemas"

export type ApiFailure = Extract<ApiResult<never>, { ok: false }>

export type QueryStatus = {
  loading: boolean
  refreshing: boolean
  error: string | null
  updatedAt?: number | null
  retry: () => Promise<unknown>
}

export type CursorQueryStatus = QueryStatus & {
  hasMore: boolean
  loadingMore: boolean
  loadMore: () => Promise<void>
}

export type CallFields = {
  idempotencyKey?: string
  impersonationSessionId?: string
}

export type ReadScope = {
  enabled?: boolean
  impersonationSessionId?: string
}

export function splitCall<T extends CallFields>(
  input: T
): { body: Omit<T, keyof CallFields>; call: CallFields } {
  const { idempotencyKey, impersonationSessionId, ...body } = input
  return {
    body: body as Omit<T, keyof CallFields>,
    call: { idempotencyKey, impersonationSessionId },
  }
}

export function impersonationCall(
  impersonationSessionId?: string
): CallFields | undefined {
  return impersonationSessionId ? { impersonationSessionId } : undefined
}

function replaced(): ApiFailure {
  return {
    ok: false,
    status: 0,
    code: "REQUEST_FAILED",
    message: "Request was replaced.",
  }
}

export function missingId(label: string): ApiFailure {
  return {
    ok: false,
    status: 400,
    code: "VALIDATION_ERROR",
    message: `${label} is required.`,
  }
}

function isNextControl(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof error.digest === "string" &&
    error.digest.startsWith("NEXT_")
  )
}

export async function runServerAction<T>(
  work: () => Promise<ApiResult<T>>
): Promise<ApiResult<T>> {
  try {
    return await work()
  } catch (error) {
    if (isNextControl(error)) throw error
    return {
      ok: false,
      status: 0,
      code: "REQUEST_FAILED",
      message: error instanceof Error ? error.message : "Request failed",
    }
  }
}

export function useServerQuery<T>(options: {
  key: string
  enabled?: boolean
  staleTimeMs?: number
  gcTimeMs?: number
  query: () => Promise<ApiResult<T>>
}) {
  const enabled = options.enabled ?? true
  const staleTimeMs = options.staleTimeMs ?? DEFAULT_STALE_TIME_MS
  const gcTimeMs = options.gcTimeMs ?? DEFAULT_GC_TIME_MS
  const queryRef = useRef(options.query)
  const requestId = useRef(0)
  const hasDataRef = useRef(false)
  const [activeKey, setActiveKey] = useState(options.key)
  const [data, setData] = useState<T | undefined>(() => {
    const { entry } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
    return entry?.kind === "query" ? (entry.data as T) : undefined
  })
  const [updatedAt, setUpdatedAt] = useState<number | null>(() => {
    const { entry } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
    return entry?.kind === "query" ? entry.updatedAt : null
  })
  const [error, setError] = useState<ApiFailure | null>(null)
  const [inflight, setInflight] = useState(() => {
    if (!enabled) return false
    const { isFresh } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
    return !isFresh
  })

  const hasData = data !== undefined

  if (activeKey !== options.key) {
    const { entry, isFresh } = readQueryCache(options.key, {
      staleTimeMs,
      gcTimeMs,
    })
    setActiveKey(options.key)
    setData(entry?.kind === "query" ? (entry.data as T) : undefined)
    setUpdatedAt(entry?.kind === "query" ? entry.updatedAt : null)
    setError(null)
    setInflight(enabled && !isFresh)
  }

  useEffect(() => {
    hasDataRef.current = hasData
  }, [hasData])

  useEffect(() => {
    queryRef.current = options.query
  }, [options.query])

  const refresh = useCallback(async () => {
    const targetKey = options.key
    const id = ++requestId.current
    await Promise.resolve()
    if (id !== requestId.current) return replaced()
    const background = hasDataRef.current
    setInflight(true)
    const result = await dedupeInflight(targetKey, () =>
      runServerAction(() => queryRef.current())
    )
    if (id !== requestId.current) return replaced()
    setInflight(false)
    if (result.ok) {
      hasDataRef.current = true
      const entry = writeQueryCache(targetKey, result.data)
      if (background) {
        startTransition(() => {
          setData(result.data)
          setUpdatedAt(entry.updatedAt)
          setError(null)
        })
      } else {
        setData(result.data)
        setUpdatedAt(entry.updatedAt)
        setError(null)
      }
    } else {
      setError(result)
    }
    return result
  }, [options.key])

  useEffect(() => {
    const unsubscribe = subscribeQueryCache(options.key, () => {
      const { entry } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
      if (!entry) {
        setData(undefined)
        setUpdatedAt(null)
        if (enabled) void refresh()
        return
      }
      if (entry.kind === "query") {
        setData(entry.data as T)
        setUpdatedAt(entry.updatedAt)
        if (entry.updatedAt === 0 && enabled) {
          void refresh()
        }
      }
    })
    if (!enabled) return unsubscribe
    const { isFresh } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
    if (!isFresh) {
      void refresh()
    }
    return () => {
      unsubscribe()
      requestId.current += 1
    }
  }, [enabled, gcTimeMs, options.key, refresh, staleTimeMs])

  const loading = enabled && inflight && !hasData
  const refreshing = enabled && inflight && hasData
  return useMemo(
    () => ({ data, error, loading, refreshing, updatedAt, refresh }),
    [data, error, loading, refreshing, updatedAt, refresh]
  )
}

export function useCursorQuery<T>(options: {
  key: string
  enabled?: boolean
  staleTimeMs?: number
  gcTimeMs?: number
  load: (cursor?: string) => Promise<ApiResult<Page<T>>>
}) {
  const enabled = options.enabled ?? true
  const staleTimeMs = options.staleTimeMs ?? DEFAULT_STALE_TIME_MS
  const gcTimeMs = options.gcTimeMs ?? DEFAULT_GC_TIME_MS
  const loadRef = useRef(options.load)
  const requestId = useRef(0)
  const cursorRef = useRef<string | null>(null)
  const hasMoreRef = useRef(false)
  const moreLock = useRef(false)
  const hasLoadedRef = useRef(false)
  const [activeKey, setActiveKey] = useState(options.key)
  const [items, setItems] = useState<T[]>(() => {
    const { entry } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
    return entry?.kind === "cursor" ? (entry.items as T[]) : []
  })
  const [hasMore, setHasMore] = useState(() => {
    const { entry } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
    return entry?.kind === "cursor" ? entry.hasMore : false
  })
  const [hasLoaded, setHasLoaded] = useState(() => {
    const { entry } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
    return entry?.kind === "cursor"
  })
  const [updatedAt, setUpdatedAt] = useState<number | null>(() => {
    const { entry } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
    return entry?.kind === "cursor" ? entry.updatedAt : null
  })
  const [error, setError] = useState<ApiFailure | null>(null)
  const [inflight, setInflight] = useState(() => {
    if (!enabled) return false
    const { isFresh } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
    return !isFresh
  })
  const [loadingMore, setLoadingMore] = useState(false)

  if (activeKey !== options.key) {
    const { entry, isFresh } = readQueryCache(options.key, {
      staleTimeMs,
      gcTimeMs,
    })
    setActiveKey(options.key)
    if (entry?.kind === "cursor") {
      setItems(entry.items as T[])
      setHasMore(entry.hasMore)
      setHasLoaded(true)
      setUpdatedAt(entry.updatedAt)
    } else {
      setItems([])
      setHasMore(false)
      setHasLoaded(false)
      setUpdatedAt(null)
    }
    setError(null)
    setInflight(enabled && !isFresh)
    setLoadingMore(false)
  }

  useEffect(() => {
    hasLoadedRef.current = hasLoaded
    const { entry } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
    if (entry?.kind === "cursor") {
      cursorRef.current = entry.nextCursor
      hasMoreRef.current = entry.hasMore
    }
  }, [gcTimeMs, hasLoaded, options.key, staleTimeMs])

  useEffect(() => {
    loadRef.current = options.load
  }, [options.load])

  const applyPage = useCallback(
    (targetKey: string, page: Page<T>, append: boolean) => {
      cursorRef.current = page.meta.nextCursor
      hasMoreRef.current = page.meta.hasMore
      hasLoadedRef.current = true
      setHasLoaded(true)
      setHasMore(page.meta.hasMore)
      setError(null)
      setItems((current) => {
        const nextItems = append ? [...current, ...page.data] : page.data
        const cached = writeCursorCache(targetKey, {
          items: nextItems,
          nextCursor: page.meta.nextCursor,
          hasMore: page.meta.hasMore,
        })
        setUpdatedAt(cached.updatedAt)
        return nextItems
      })
    },
    []
  )

  const refresh = useCallback(async () => {
    const targetKey = options.key
    const id = ++requestId.current
    await Promise.resolve()
    if (id !== requestId.current) return replaced()
    moreLock.current = false
    cursorRef.current = null
    hasMoreRef.current = false
    const background = hasLoadedRef.current
    setInflight(true)
    setLoadingMore(false)
    const result = await dedupeInflight(targetKey, () =>
      runServerAction(() => loadRef.current(undefined))
    )
    if (id !== requestId.current) return replaced()
    setInflight(false)
    if (result.ok) {
      if (background) {
        startTransition(() => applyPage(targetKey, result.data, false))
      } else {
        applyPage(targetKey, result.data, false)
      }
    } else {
      setError(result)
    }
    return result
  }, [applyPage, options.key])

  const loadMore = useCallback(async () => {
    if (!hasMoreRef.current || !cursorRef.current || moreLock.current) return
    const targetKey = options.key
    const id = requestId.current
    moreLock.current = true
    setLoadingMore(true)
    try {
      const result = await runServerAction(() =>
        loadRef.current(cursorRef.current ?? undefined)
      )
      if (id !== requestId.current) return replaced()
      if (result.ok) applyPage(targetKey, result.data, true)
      else setError(result)
      return result
    } finally {
      if (id === requestId.current) {
        moreLock.current = false
        setLoadingMore(false)
      }
    }
  }, [applyPage, options.key])

  useEffect(() => {
    const unsubscribe = subscribeQueryCache(options.key, () => {
      const { entry } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
      if (!entry) {
        cursorRef.current = null
        hasMoreRef.current = false
        hasLoadedRef.current = false
        setItems([])
        setHasMore(false)
        setHasLoaded(false)
        setUpdatedAt(null)
        if (enabled) void refresh()
        return
      }
      if (entry.kind === "cursor") {
        cursorRef.current = entry.nextCursor
        hasMoreRef.current = entry.hasMore
        hasLoadedRef.current = true
        setItems(entry.items as T[])
        setHasMore(entry.hasMore)
        setHasLoaded(true)
        setUpdatedAt(entry.updatedAt)
        if (entry.updatedAt === 0 && enabled) {
          void refresh()
        }
      }
    })
    if (!enabled) return unsubscribe
    const { isFresh } = readQueryCache(options.key, { staleTimeMs, gcTimeMs })
    if (!isFresh) {
      void refresh()
    }
    return () => {
      unsubscribe()
      requestId.current += 1
    }
  }, [enabled, gcTimeMs, options.key, refresh, staleTimeMs])

  const loading = enabled && inflight && !hasLoaded
  const refreshing = enabled && inflight && hasLoaded
  const isLoadingMore = enabled && loadingMore
  return useMemo(
    () => ({
      items,
      hasMore,
      loadMore,
      refresh,
      loading,
      refreshing,
      loadingMore: isLoadingMore,
      updatedAt,
      error,
    }),
    [
      error,
      hasMore,
      isLoadingMore,
      items,
      loadMore,
      loading,
      refreshing,
      refresh,
      updatedAt,
    ]
  )
}

export function useServerMutation<TInput, TData>(
  action: (input: TInput) => Promise<ApiResult<TData>>
) {
  const actionRef = useRef(action)
  const pendingRef = useRef(false)
  const mountedRef = useRef(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ApiFailure | null>(null)
  const [data, setData] = useState<TData | undefined>(undefined)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    actionRef.current = action
  }, [action])

  const reset = useCallback(() => {
    pendingRef.current = false
    setPending(false)
    setError(null)
    setData(undefined)
  }, [])

  const mutate = useCallback(async (input: TInput) => {
    if (pendingRef.current) return replaced()
    pendingRef.current = true
    setPending(true)
    setError(null)
    try {
      const result = await runServerAction(() => actionRef.current(input))
      if (!mountedRef.current) return result
      if (result.ok) {
        setData(result.data)
        setError(null)
      } else {
        setData(undefined)
        setError(result)
      }
      return result
    } finally {
      pendingRef.current = false
      if (mountedRef.current) setPending(false)
    }
  }, [])

  return useMemo(
    () => ({ mutate, pending, error, data, reset }),
    [data, error, mutate, pending, reset]
  )
}

export function usePendingKeys() {
  const inflightRef = useRef(new Set<string>())
  const mountedRef = useRef(true)
  const [pendingKeys, setPendingKeys] = useState<ReadonlySet<string>>(
    () => new Set()
  )

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const isPending = useCallback(
    (key: string) => pendingKeys.has(key),
    [pendingKeys]
  )

  const run = useCallback(
    async <T,>(
      key: string,
      work: () => Promise<T>
    ): Promise<{ ok: true; value: T } | { ok: false; skipped: true }> => {
      if (inflightRef.current.has(key)) {
        return { ok: false, skipped: true }
      }
      inflightRef.current.add(key)
      if (mountedRef.current) {
        setPendingKeys(new Set(inflightRef.current))
      }
      try {
        const value = await work()
        return { ok: true, value }
      } finally {
        inflightRef.current.delete(key)
        if (mountedRef.current) {
          setPendingKeys(new Set(inflightRef.current))
        }
      }
    },
    []
  )

  return useMemo(
    () => ({
      pendingKeys,
      isPending,
      anyPending: pendingKeys.size > 0,
      run,
    }),
    [isPending, pendingKeys, run]
  )
}

export function useQueryStatus(query: {
  loading: boolean
  refreshing: boolean
  error: ApiFailure | null
  updatedAt?: number | null
  refresh: () => Promise<unknown>
}): QueryStatus {
  const errorMessage = query.error?.message ?? null
  return useMemo(
    () => ({
      loading: query.loading,
      refreshing: query.refreshing,
      error: errorMessage,
      updatedAt: query.updatedAt ?? null,
      retry: query.refresh,
    }),
    [errorMessage, query.loading, query.refresh, query.refreshing, query.updatedAt]
  )
}

export function useCursorQueryStatus(query: {
  loading: boolean
  refreshing: boolean
  error: ApiFailure | null
  updatedAt?: number | null
  refresh: () => Promise<unknown>
  hasMore: boolean
  loadingMore: boolean
  loadMore: () => Promise<unknown>
}): CursorQueryStatus {
  const {
    loading,
    refreshing,
    error,
    updatedAt,
    refresh,
    hasMore,
    loadingMore,
    loadMore: queryLoadMore,
  } = query
  const errorMessage = error?.message ?? null
  const loadMore = useCallback(async () => {
    await queryLoadMore()
  }, [queryLoadMore])
  return useMemo(
    () => ({
      loading,
      refreshing,
      error: errorMessage,
      updatedAt: updatedAt ?? null,
      retry: refresh,
      hasMore,
      loadingMore,
      loadMore,
    }),
    [
      errorMessage,
      hasMore,
      loadMore,
      loading,
      loadingMore,
      refresh,
      refreshing,
      updatedAt,
    ]
  )
}
