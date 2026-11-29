"use client"

import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import type { ApiResult } from "@/lib/api/result"
import type { Page } from "@/lib/api/schemas"

export type ApiFailure = Extract<ApiResult<never>, { ok: false }>

export type QueryStatus = {
  loading: boolean
  refreshing: boolean
  error: string | null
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
  query: () => Promise<ApiResult<T>>
}) {
  const enabled = options.enabled ?? true
  const queryRef = useRef(options.query)
  const requestId = useRef(0)
  const hasDataRef = useRef(false)
  const [activeKey, setActiveKey] = useState(options.key)
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<ApiFailure | null>(null)
  const [inflight, setInflight] = useState(enabled)

  const hasData = data !== undefined

  if (activeKey !== options.key) {
    setActiveKey(options.key)
    setData(undefined)
    setError(null)
    setInflight(enabled)
  }

  useEffect(() => {
    hasDataRef.current = hasData
  }, [hasData])

  useEffect(() => {
    queryRef.current = options.query
  }, [options.query])

  const refresh = useCallback(async () => {
    const id = ++requestId.current
    await Promise.resolve()
    if (id !== requestId.current) return replaced()
    const background = hasDataRef.current
    setInflight(true)
    const result = await runServerAction(() => queryRef.current())
    if (id !== requestId.current) return replaced()
    setInflight(false)
    if (result.ok) {
      hasDataRef.current = true
      if (background) {
        startTransition(() => {
          setData(result.data)
          setError(null)
        })
      } else {
        setData(result.data)
        setError(null)
      }
    } else {
      setError(result)
    }
    return result
  }, [])

  useEffect(() => {
    if (!enabled) return
    void refresh()
    return () => {
      requestId.current += 1
    }
  }, [enabled, options.key, refresh])

  const loading = enabled && inflight && !hasData
  const refreshing = enabled && inflight && hasData
  return useMemo(
    () => ({ data, error, loading, refreshing, refresh }),
    [data, error, loading, refreshing, refresh]
  )
}

export function useCursorQuery<T>(options: {
  key: string
  enabled?: boolean
  load: (cursor?: string) => Promise<ApiResult<Page<T>>>
}) {
  const enabled = options.enabled ?? true
  const loadRef = useRef(options.load)
  const requestId = useRef(0)
  const cursorRef = useRef<string | null>(null)
  const hasMoreRef = useRef(false)
  const moreLock = useRef(false)
  const hasLoadedRef = useRef(false)
  const [activeKey, setActiveKey] = useState(options.key)
  const [items, setItems] = useState<T[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [error, setError] = useState<ApiFailure | null>(null)
  const [inflight, setInflight] = useState(enabled)
  const [loadingMore, setLoadingMore] = useState(false)

  if (activeKey !== options.key) {
    setActiveKey(options.key)
    setItems([])
    setHasMore(false)
    setHasLoaded(false)
    setError(null)
    setInflight(enabled)
    setLoadingMore(false)
  }

  useEffect(() => {
    hasLoadedRef.current = hasLoaded
  }, [hasLoaded])

  useEffect(() => {
    loadRef.current = options.load
  }, [options.load])

  const applyPage = useCallback((page: Page<T>, append: boolean) => {
    cursorRef.current = page.meta.nextCursor
    hasMoreRef.current = page.meta.hasMore
    hasLoadedRef.current = true
    setHasLoaded(true)
    setHasMore(page.meta.hasMore)
    setItems((current) => (append ? [...current, ...page.data] : page.data))
    setError(null)
  }, [])

  const refresh = useCallback(async () => {
    const id = ++requestId.current
    await Promise.resolve()
    if (id !== requestId.current) return replaced()
    moreLock.current = false
    cursorRef.current = null
    hasMoreRef.current = false
    const background = hasLoadedRef.current
    setInflight(true)
    setLoadingMore(false)
    const result = await runServerAction(() => loadRef.current(undefined))
    if (id !== requestId.current) return replaced()
    setInflight(false)
    if (result.ok) {
      if (background) {
        startTransition(() => applyPage(result.data, false))
      } else {
        applyPage(result.data, false)
      }
    } else {
      setError(result)
    }
    return result
  }, [applyPage])

  const loadMore = useCallback(async () => {
    if (!hasMoreRef.current || !cursorRef.current || moreLock.current) return
    const id = requestId.current
    moreLock.current = true
    setLoadingMore(true)
    try {
      const result = await runServerAction(() =>
        loadRef.current(cursorRef.current ?? undefined)
      )
      if (id !== requestId.current) return replaced()
      if (result.ok) applyPage(result.data, true)
      else setError(result)
      return result
    } finally {
      if (id === requestId.current) {
        moreLock.current = false
        setLoadingMore(false)
      }
    }
  }, [applyPage])

  useEffect(() => {
    if (!enabled) return
    void refresh()
    return () => {
      requestId.current += 1
    }
  }, [enabled, options.key, refresh])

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
      error,
    }),
    [error, hasMore, isLoadingMore, items, loadMore, loading, refreshing, refresh]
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
  refresh: () => Promise<unknown>
}): QueryStatus {
  const errorMessage = query.error?.message ?? null
  return useMemo(
    () => ({
      loading: query.loading,
      refreshing: query.refreshing,
      error: errorMessage,
      retry: query.refresh,
    }),
    [errorMessage, query.loading, query.refresh, query.refreshing]
  )
}

export function useCursorQueryStatus(query: {
  loading: boolean
  refreshing: boolean
  error: ApiFailure | null
  refresh: () => Promise<unknown>
  hasMore: boolean
  loadingMore: boolean
  loadMore: () => Promise<unknown>
}): CursorQueryStatus {
  const {
    loading,
    refreshing,
    error,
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
      retry: refresh,
      hasMore,
      loadingMore,
      loadMore,
    }),
    [errorMessage, hasMore, loadMore, loading, loadingMore, refresh, refreshing]
  )
}
