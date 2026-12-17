"use client"

import * as React from "react"
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import type {
  StoreMediaAssetDto,
  StoreMediaFilter,
  StoreMediaListResponse,
  StoreMediaQuotaDto,
} from "@hangbong/contracts"

import { deleteStoreMedia, uploadStoreMedia } from "@/lib/api/media"
import { listStoreMediaClient } from "@/lib/api/media-client"
import {
  impersonationCall,
  missingId,
  splitCall,
  type CallFields,
  type ReadScope,
} from "@/hooks/use-server-call"
import {
  useApiMutation,
  useMerchantQueryScope,
} from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

type WithCall<T> = T & CallFields

export function useStoreMedia(
  storeId: string | undefined,
  options?: ReadScope & {
    q?: string
    filter?: StoreMediaFilter
    limit?: number
    enabled?: boolean
  }
) {
  const { scope: merchantScope, enabled: scopeEnabled } =
    useMerchantQueryScope(storeId, options)
  const q = options?.q?.trim() || undefined
  const filter: StoreMediaFilter = options?.filter ?? "all"
  const limit = options?.limit ?? 24
  const enabled = Boolean(scopeEnabled && (options?.enabled ?? true))

  const query = useInfiniteQuery<StoreMediaListResponse, Error>({
    queryKey: queryKeys.storeMediaInfinite(merchantScope, {
      q,
      filter,
      limit,
    }),
    enabled,
    staleTime: QUERY_POLICIES.catalog.staleTime,
    gcTime: QUERY_POLICIES.catalog.gcTime,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      if (!storeId) {
        const err = missingId("Store id")
        throw new Error(err.message)
      }
      const result = await listStoreMediaClient(
        storeId,
        {
          q,
          filter,
          limit,
          cursor: typeof pageParam === "string" ? pageParam : undefined,
        },
        impersonationCall(options?.impersonationSessionId)
      )
      if (!result.ok) {
        throw new Error(result.message)
      }
      return result.data
    },
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined,
  })

  const items = React.useMemo<StoreMediaAssetDto[]>(() => {
    const pages = query.data?.pages ?? []
    const seen = new Set<string>()
    const list: StoreMediaAssetDto[] = []
    for (const page of pages) {
      for (const item of page.data) {
        if (seen.has(item.id)) continue
        seen.add(item.id)
        list.push(item)
      }
    }
    return list
  }, [query.data?.pages])

  const quota: StoreMediaQuotaDto | null =
    query.data?.pages.at(-1)?.quota ?? query.data?.pages[0]?.quota ?? null

  return {
    items,
    quota,
    loading: query.isLoading,
    refreshing: query.isFetching && !query.isLoading && !query.isFetchingNextPage,
    loadingMore: query.isFetchingNextPage,
    hasMore: Boolean(query.hasNextPage),
    error: query.error?.message ?? null,
    loadMore: async () => {
      if (query.hasNextPage && !query.isFetchingNextPage) {
        await query.fetchNextPage()
      }
    },
    refetch: async () => {
      await query.refetch()
    },
  }
}

export function useUploadStoreMedia(storeId: string) {
  const queryClient = useQueryClient()
  const { scope } = useMerchantQueryScope(storeId)
  return useApiMutation(
    async (
      input: WithCall<Parameters<typeof uploadStoreMedia>[1]>
    ) => {
      const { body, call } = splitCall(input)
      const result = await uploadStoreMedia(storeId, body, call)
      if (result.ok) {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.storeMedia(scope),
        })
      }
      return result
    }
  )
}

export function useDeleteStoreMedia(storeId: string) {
  const queryClient = useQueryClient()
  const { scope } = useMerchantQueryScope(storeId)
  return useApiMutation(
    async (input: WithCall<{ assetId: string }>) => {
      const { body, call } = splitCall(input)
      const result = await deleteStoreMedia(storeId, body.assetId, call)
      if (result.ok) {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.storeMedia(scope),
        })
      }
      return result
    }
  )
}
