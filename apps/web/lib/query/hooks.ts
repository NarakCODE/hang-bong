"use client"

import * as React from "react"
import {
  QueryClientContext,
  useInfiniteQuery,
  useMutation,
  useQuery,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
  type UndefinedInitialDataInfiniteOptions,
  type UndefinedInitialDataOptions,
} from "@tanstack/react-query"

import { useAccess } from "@/components/auth/access-provider"
import type { ApiResult } from "@/lib/api/result"
import type { Page } from "@/lib/api/schemas"
import {
  isNextControlError,
  runQueryCall,
  toApiFailure,
  type AnyApiResult,
} from "@/lib/query/api-result"
import { getBrowserQueryClient } from "@/lib/query/client"
import {
  createAdminScope,
  createMerchantScope,
  keepPreviousWithinScope,
  type AdminScope,
  type MerchantScope,
} from "@/lib/query/scope"

export { keepPreviousWithinScope }

export type ApiFailure = Extract<ApiResult<never>, { ok: false }>

export function useAppQueryClient(): QueryClient {
  const ctxClient = React.useContext(QueryClientContext)
  return ctxClient ?? getBrowserQueryClient()
}

export function useMerchantQueryScope(
  storeId?: string,
  scope?: {
    enabled?: boolean
    impersonationSessionId?: string
    principalId?: string
  }
): { scope: MerchantScope; enabled: boolean } {
  const access = useAccess()
  const principalId = scope?.principalId ?? access?.user.id ?? ""
  const merchantScope = React.useMemo(
    () =>
      createMerchantScope({
        principalId,
        storeId,
        impersonationSessionId: scope?.impersonationSessionId,
      }),
    [principalId, scope?.impersonationSessionId, storeId]
  )
  const enabled =
    (scope?.enabled ?? true) &&
    merchantScope.principalId.length > 0 &&
    merchantScope.storeId.length > 0
  return { scope: merchantScope, enabled }
}

export function useAdminQueryScope(scope?: {
  enabled?: boolean
  impersonationSessionId?: string
  principalId?: string
}): { scope: AdminScope; enabled: boolean } {
  const access = useAccess()
  const principalId = scope?.principalId ?? access?.user.id ?? ""
  const adminScope = React.useMemo(
    () =>
      createAdminScope({
        principalId,
        impersonationSessionId: scope?.impersonationSessionId,
      }),
    [principalId, scope?.impersonationSessionId]
  )
  const enabled = (scope?.enabled ?? true) && adminScope.principalId.length > 0
  return { scope: adminScope, enabled }
}

export function useApiQuery<T>(options: {
  queryKey: QueryKey
  enabled?: boolean
  staleTime?: number
  gcTime?: number
  keepPreviousScope?: MerchantScope | AdminScope
  query: () => Promise<AnyApiResult<T>>
}) {
  const queryClient = useAppQueryClient()
  const enabled = options.enabled ?? true
  const queryRef = React.useRef(options.query)
  React.useEffect(() => {
    queryRef.current = options.query
  }, [options.query])

  const placeholderData = React.useMemo(
    () =>
      options.keepPreviousScope
        ? (keepPreviousWithinScope<T>(
            options.keepPreviousScope
          ) as UndefinedInitialDataOptions<T, Error, T, QueryKey>["placeholderData"])
        : undefined,
    [options.keepPreviousScope]
  )

  const result = useQuery<T, Error, T>(
    {
      queryKey: options.queryKey,
      queryFn: () => runQueryCall(() => queryRef.current()),
      enabled,
      staleTime: options.staleTime,
      gcTime: options.gcTime,
      placeholderData,
    },
    queryClient
  )

  const refresh = React.useCallback(async (): Promise<ApiResult<T>> => {
    try {
      const refetched = await result.refetch()
      if (refetched.data !== undefined && !refetched.isError) {
        return { ok: true, data: refetched.data }
      }
      if (refetched.error) {
        return toApiFailure(refetched.error)
      }
      return {
        ok: false,
        status: 0,
        code: "REQUEST_FAILED",
        message: "Request failed",
      }
    } catch (error) {
      if (isNextControlError(error)) throw error
      return toApiFailure(error)
    }
  }, [result])

  const error = React.useMemo(
    () => (result.error ? toApiFailure(result.error) : null),
    [result.error]
  )

  return React.useMemo(
    () => ({
      data: result.data,
      error,
      loading: enabled && result.isPending,
      refreshing: enabled && result.isFetching && !result.isPending,
      isPlaceholderData: enabled && result.isPlaceholderData,
      updatedAt: result.dataUpdatedAt > 0 ? result.dataUpdatedAt : null,
      refresh,
    }),
    [
      enabled,
      error,
      refresh,
      result.data,
      result.dataUpdatedAt,
      result.isFetching,
      result.isPending,
      result.isPlaceholderData,
    ]
  )
}

export function useApiCursorQuery<T>(options: {
  queryKey: QueryKey
  enabled?: boolean
  staleTime?: number
  gcTime?: number
  keepPreviousScope?: MerchantScope | AdminScope
  load: (cursor?: string) => Promise<ApiResult<Page<T>>>
}) {
  const queryClient = useAppQueryClient()
  const enabled = options.enabled ?? true
  const loadRef = React.useRef(options.load)
  React.useEffect(() => {
    loadRef.current = options.load
  }, [options.load])

  const placeholderData = React.useMemo(
    () =>
      options.keepPreviousScope
        ? (keepPreviousWithinScope<InfiniteData<Page<T>, string | undefined>>(
            options.keepPreviousScope
          ) as UndefinedInitialDataInfiniteOptions<
            Page<T>,
            Error,
            InfiniteData<Page<T>, string | undefined>,
            QueryKey,
            string | undefined
          >["placeholderData"])
        : undefined,
    [options.keepPreviousScope]
  )

  const result = useInfiniteQuery<
    Page<T>,
    Error,
    InfiniteData<Page<T>, string | undefined>,
    QueryKey,
    string | undefined
  >(
    {
      queryKey: options.queryKey,
      initialPageParam: undefined as string | undefined,
      queryFn: ({ pageParam }) => runQueryCall(() => loadRef.current(pageParam)),
      getNextPageParam: (lastPage) =>
        lastPage.meta.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined,
      enabled,
      staleTime: options.staleTime,
      gcTime: options.gcTime,
      placeholderData,
    },
    queryClient
  )

  const items = React.useMemo(
    () => result.data?.pages.flatMap((page) => page.data) ?? [],
    [result.data]
  )

  const loadMore = React.useCallback(async () => {
    if (!result.hasNextPage || result.isFetchingNextPage) return undefined
    try {
      const next = await result.fetchNextPage()
      if (next.error) return toApiFailure(next.error)
      const lastPage = next.data?.pages.at(-1)
      return lastPage ? { ok: true as const, data: lastPage } : undefined
    } catch (error) {
      if (isNextControlError(error)) throw error
      return toApiFailure(error)
    }
  }, [result])

  const refresh = React.useCallback(async () => {
    try {
      const refetched = await result.refetch()
      if (refetched.error) return toApiFailure(refetched.error)
      const firstPage = refetched.data?.pages[0]
      if (firstPage) return { ok: true as const, data: firstPage }
      return {
        ok: false as const,
        status: 0,
        code: "REQUEST_FAILED",
        message: "Request failed",
      }
    } catch (error) {
      if (isNextControlError(error)) throw error
      return toApiFailure(error)
    }
  }, [result])

  const error = React.useMemo(
    () => (result.error ? toApiFailure(result.error) : null),
    [result.error]
  )

  return React.useMemo(
    () => ({
      items,
      hasMore: Boolean(result.hasNextPage),
      loadMore,
      refresh,
      loading: enabled && result.isPending,
      refreshing: enabled && result.isFetching && !result.isPending,
      loadingMore: enabled && result.isFetchingNextPage,
      isPlaceholderData: enabled && result.isPlaceholderData,
      updatedAt: result.dataUpdatedAt > 0 ? result.dataUpdatedAt : null,
      error,
    }),
    [
      enabled,
      error,
      items,
      loadMore,
      refresh,
      result.dataUpdatedAt,
      result.hasNextPage,
      result.isFetching,
      result.isFetchingNextPage,
      result.isPending,
      result.isPlaceholderData,
    ]
  )
}

export function useApiMutation<TInput, TData>(
  action: (input: TInput) => Promise<AnyApiResult<TData>>,
  options?: {
    onSuccess?: (data: TData, input: TInput, queryClient: QueryClient) => void | Promise<void>
  }
) {
  const queryClient = useAppQueryClient()
  const actionRef = React.useRef(action)
  const onSuccessRef = React.useRef(options?.onSuccess)
  const pendingRef = React.useRef(false)

  React.useEffect(() => {
    actionRef.current = action
  }, [action])

  React.useEffect(() => {
    onSuccessRef.current = options?.onSuccess
  }, [options?.onSuccess])

  const mutation = useMutation(
    {
      mutationFn: (input: TInput) => runQueryCall(() => actionRef.current(input)),
      onSuccess: async (data, input) => {
        await onSuccessRef.current?.(data, input, queryClient)
      },
    },
    queryClient
  )

  const mutate = React.useCallback(
    async (input: TInput): Promise<ApiResult<TData>> => {
      if (pendingRef.current) {
        return {
          ok: false,
          status: 0,
          code: "REQUEST_FAILED",
          message: "Request was replaced.",
        }
      }
      pendingRef.current = true
      try {
        const data = await mutation.mutateAsync(input)
        return { ok: true, data }
      } catch (error) {
        if (isNextControlError(error)) throw error
        return toApiFailure(error)
      } finally {
        pendingRef.current = false
      }
    },
    [mutation]
  )

  const error = React.useMemo(
    () => (mutation.error ? toApiFailure(mutation.error) : null),
    [mutation.error]
  )

  return React.useMemo(
    () => ({
      mutate,
      pending: mutation.isPending,
      error,
      data: mutation.data,
      reset: mutation.reset,
    }),
    [error, mutate, mutation.data, mutation.isPending, mutation.reset]
  )
}
