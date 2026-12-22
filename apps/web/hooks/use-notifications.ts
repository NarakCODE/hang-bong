"use client"

import * as React from "react"
import { useInfiniteQuery } from "@tanstack/react-query"

import { clientReads } from "@/lib/api/client-reads"
import { isNextControlError, runQueryCall } from "@/lib/query/api-result"
import { useAppQueryClient } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"
import { deriveNotificationsStateFromPages } from "@/lib/realtime/query-cache-sync"

export function useNotificationsFeed(options: {
  principalId: string
  impersonationSessionId?: string | null
  storeId?: string | null
  /** Lists only unread notifications, however old. */
  unreadOnly?: boolean
  enabled?: boolean
}) {
  const queryClient = useAppQueryClient()
  const principalId = options.principalId.trim()
  const impersonationScope = options.impersonationSessionId?.trim() || null
  const storeId = options.storeId?.trim() || null
  const unreadOnly = options.unreadOnly ?? false
  const enabled = principalId.length > 0 && (options.enabled ?? true)

  const queryKey = React.useMemo(
    () =>
      unreadOnly
        ? queryKeys.notificationsUnread(principalId, impersonationScope)
        : queryKeys.notifications(principalId, impersonationScope, storeId),
    [impersonationScope, principalId, storeId, unreadOnly]
  )

  const result = useInfiniteQuery(
    {
      queryKey,
      initialPageParam: undefined as number | undefined,
      queryFn: ({ pageParam }) =>
        runQueryCall(() =>
          clientReads.listNotifications({
            limit: 20,
            ...(pageParam !== undefined ? { beforeSeq: pageParam } : {}),
            ...(unreadOnly ? { unreadOnly: true } : {}),
          })
        ),
      getNextPageParam: (lastPage) => {
        if (!lastPage.meta.hasMore || !lastPage.meta.nextCursor) {
          return undefined
        }
        const beforeSeq = Number(lastPage.meta.nextCursor)
        return Number.isInteger(beforeSeq) && beforeSeq > 0
          ? beforeSeq
          : undefined
      },
      enabled,
      staleTime: QUERY_POLICIES.notifications.staleTime,
      gcTime: QUERY_POLICIES.notifications.gcTime,
    },
    queryClient
  )

  const state = React.useMemo(
    () => deriveNotificationsStateFromPages(result.data?.pages ?? []),
    [result.data]
  )

  const loadMore = React.useCallback(async () => {
    if (!result.hasNextPage || result.isFetchingNextPage) return
    try {
      await result.fetchNextPage()
    } catch (error) {
      if (isNextControlError(error)) throw error
    }
  }, [result])

  const refresh = React.useCallback(async () => {
    try {
      await result.refetch()
    } catch (error) {
      if (isNextControlError(error)) throw error
    }
  }, [result])

  return React.useMemo(
    () => ({
      queryKey,
      state,
      loading: enabled && result.isPending,
      loadingMore: enabled && result.isFetchingNextPage,
      loadMoreFailed: result.isFetchNextPageError,
      /** Set only when there is nothing to show instead. */
      error: result.isError && !result.data ? result.error.message : null,
      refreshing: result.isFetching && !result.isFetchingNextPage,
      loadMore,
      refresh,
    }),
    [
      enabled,
      loadMore,
      queryKey,
      refresh,
      result.data,
      result.error,
      result.isError,
      result.isFetchNextPageError,
      result.isFetching,
      result.isFetchingNextPage,
      result.isPending,
      state,
    ]
  )
}
