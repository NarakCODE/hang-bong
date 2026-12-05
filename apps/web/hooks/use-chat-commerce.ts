"use client"

import * as React from "react"
import { useInfiniteQuery } from "@tanstack/react-query"
import type {
  PaymentRequest,
  PaymentRequestCurrencyTotals,
} from "@hangbong/contracts"

import {
  listConversationOrderDrafts,
  listStorePaymentRequests,
} from "@/lib/api/chat-commerce"
import { missingId, type ReadScope } from "@/hooks/use-server-call"
import { upsertPaymentRequest } from "@/lib/chat-commerce-state"
import { isNextControlError, runQueryCall, toApiFailure } from "@/lib/query/api-result"
import {
  useApiQuery,
  useAppQueryClient,
  useMerchantQueryScope,
} from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

export const PAYMENT_REQUESTS_LIMIT = 50

const EMPTY_CURRENCY_TOTALS: PaymentRequestCurrencyTotals = {
  USD: { verifiedMinor: 0, pendingMinor: 0, count: 0 },
  KHR: { verifiedMinor: 0, pendingMinor: 0, count: 0 },
}

export function useConversationOrderDrafts(
  storeId?: string,
  conversationId?: string | null,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled: scopeReady } = useMerchantQueryScope(
    storeId,
    scope
  )
  const convId = conversationId?.trim() ?? ""
  const enabled = scopeReady && convId.length > 0
  return useApiQuery({
    queryKey: queryKeys.orderDrafts(merchantScope, convId),
    enabled,
    staleTime: QUERY_POLICIES.orders.staleTime,
    gcTime: QUERY_POLICIES.orders.gcTime,
    query: () =>
      storeId && convId
        ? listConversationOrderDrafts(
            storeId,
            convId,
            scope?.impersonationSessionId
          )
        : Promise.resolve(missingId("Conversation id")),
  })
}

export function useStorePaymentRequests(
  storeId?: string,
  scope?: ReadScope & { limit?: number }
) {
  const queryClient = useAppQueryClient()
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  const limit = scope?.limit ?? PAYMENT_REQUESTS_LIMIT

  const result = useInfiniteQuery(
    {
      queryKey: queryKeys.paymentRequests(merchantScope, { limit }),
      initialPageParam: undefined as string | undefined,
      queryFn: ({ pageParam }) =>
        runQueryCall(() =>
          storeId
            ? listStorePaymentRequests(
                storeId,
                { cursor: pageParam, limit },
                scope?.impersonationSessionId
              )
            : Promise.resolve(missingId("Store id"))
        ),
      getNextPageParam: (lastPage) =>
        lastPage.meta.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined,
      enabled,
      staleTime: QUERY_POLICIES.paymentRequests.staleTime,
      gcTime: QUERY_POLICIES.paymentRequests.gcTime,
    },
    queryClient
  )

  const items = React.useMemo<PaymentRequest[]>(() => {
    const pages = result.data?.pages ?? []
    let next: PaymentRequest[] = []
    for (const page of pages) {
      for (const item of page.data) {
        next = upsertPaymentRequest(next, item)
      }
    }
    return next
  }, [result.data])

  const totalsByCurrency = React.useMemo<PaymentRequestCurrencyTotals>(
    () => result.data?.pages[0]?.meta.totalsByCurrency ?? EMPTY_CURRENCY_TOTALS,
    [result.data]
  )

  const loadMore = React.useCallback(async () => {
    if (!result.hasNextPage || result.isFetchingNextPage) return undefined
    try {
      return await result.fetchNextPage()
    } catch (error) {
      if (isNextControlError(error)) throw error
      return undefined
    }
  }, [result])

  const refresh = React.useCallback(async () => {
    try {
      return await result.refetch()
    } catch (error) {
      if (isNextControlError(error)) throw error
      return undefined
    }
  }, [result])

  const error = React.useMemo(
    () => (result.error ? toApiFailure(result.error) : null),
    [result.error]
  )

  return React.useMemo(
    () => ({
      items,
      totalsByCurrency,
      hasMore: Boolean(result.hasNextPage),
      loading: enabled && result.isPending,
      refreshing: enabled && result.isFetching && !result.isPending,
      loadingMore: enabled && result.isFetchingNextPage,
      error,
      loadMore,
      refresh,
    }),
    [
      enabled,
      error,
      items,
      loadMore,
      refresh,
      result.hasNextPage,
      result.isFetching,
      result.isFetchingNextPage,
      result.isPending,
      totalsByCurrency,
    ]
  )
}
