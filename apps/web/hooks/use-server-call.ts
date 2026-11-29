"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { ApiResult } from "@/lib/api/result"
import type { Page } from "@/lib/api/schemas"

export type ApiFailure = Extract<ApiResult<never>, { ok: false }>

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
  const [activeKey, setActiveKey] = useState(options.key)
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<ApiFailure | null>(null)
  const [inflight, setInflight] = useState(enabled)

  if (activeKey !== options.key) {
    setActiveKey(options.key)
    setData(undefined)
    setError(null)
    setInflight(enabled)
  }

  useEffect(() => {
    queryRef.current = options.query
  }, [options.query])

  const refresh = useCallback(async () => {
    const id = ++requestId.current
    await Promise.resolve()
    if (id !== requestId.current) return replaced()
    setInflight(true)
    const result = await runServerAction(() => queryRef.current())
    if (id !== requestId.current) return result
    setInflight(false)
    if (result.ok) {
      setData(result.data)
      setError(null)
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

  const loading = enabled && inflight
  return useMemo(
    () => ({ data, error, loading, refresh }),
    [data, error, loading, refresh]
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
  const [activeKey, setActiveKey] = useState(options.key)
  const [items, setItems] = useState<T[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState<ApiFailure | null>(null)
  const [inflight, setInflight] = useState(enabled)
  const [loadingMore, setLoadingMore] = useState(false)

  if (activeKey !== options.key) {
    setActiveKey(options.key)
    setItems([])
    setHasMore(false)
    setError(null)
    setInflight(enabled)
    setLoadingMore(false)
  }

  useEffect(() => {
    loadRef.current = options.load
  }, [options.load])

  const applyPage = useCallback((page: Page<T>, append: boolean) => {
    cursorRef.current = page.meta.nextCursor
    hasMoreRef.current = page.meta.hasMore
    setHasMore(page.meta.hasMore)
    setItems((current) => (append ? [...current, ...page.data] : page.data))
    setError(null)
  }, [])

  const refresh = useCallback(async () => {
    const id = ++requestId.current
    moreLock.current = false
    cursorRef.current = null
    hasMoreRef.current = false
    await Promise.resolve()
    if (id !== requestId.current) return replaced()
    setInflight(true)
    setLoadingMore(false)
    const result = await runServerAction(() => loadRef.current(undefined))
    if (id !== requestId.current) return result
    setInflight(false)
    if (result.ok) applyPage(result.data, false)
    else setError(result)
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
      if (id !== requestId.current) return result
      if (result.ok) applyPage(result.data, true)
      else setError(result)
      return result
    } finally {
      moreLock.current = false
      if (id === requestId.current) setLoadingMore(false)
    }
  }, [applyPage])

  useEffect(() => {
    if (!enabled) return
    void refresh()
    return () => {
      requestId.current += 1
    }
  }, [enabled, options.key, refresh])

  const loading = enabled && inflight
  const isLoadingMore = enabled && loadingMore
  return useMemo(
    () => ({
      items,
      hasMore,
      loadMore,
      refresh,
      loading,
      loadingMore: isLoadingMore,
      error,
    }),
    [error, hasMore, isLoadingMore, items, loadMore, loading, refresh]
  )
}

export function useServerMutation<TInput, TData>(
  action: (input: TInput) => Promise<ApiResult<TData>>
) {
  const actionRef = useRef(action)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ApiFailure | null>(null)
  const [data, setData] = useState<TData | undefined>(undefined)

  useEffect(() => {
    actionRef.current = action
  }, [action])

  const reset = useCallback(() => {
    setPending(false)
    setError(null)
    setData(undefined)
  }, [])

  const mutate = useCallback(async (input: TInput) => {
    setPending(true)
    setError(null)
    const result = await runServerAction(() => actionRef.current(input))
    setPending(false)
    if (result.ok) {
      setData(result.data)
      setError(null)
    } else {
      setData(undefined)
      setError(result)
    }
    return result
  }, [])

  return useMemo(
    () => ({ mutate, pending, error, data, reset }),
    [data, error, mutate, pending, reset]
  )
}
