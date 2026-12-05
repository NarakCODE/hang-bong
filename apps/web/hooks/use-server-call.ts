"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import type { ApiResult } from "@/lib/api/result"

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
  principalId?: string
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
