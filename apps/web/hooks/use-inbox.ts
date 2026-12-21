"use client"

import * as React from "react"
import { useInfiniteQuery } from "@tanstack/react-query"
import type {
  ChannelProvider,
  ConversationStatus,
  InboxConversationItem,
  InboxConversationListMeta,
  InboxMessage,
  InboxMessageListMeta,
} from "@hangbong/contracts"

import { clientReads } from "@/lib/api/client-reads"
import { missingId, type ReadScope } from "@/hooks/use-server-call"
import { mergeConversationMessages, sortConversationsDesc } from "@/lib/inbox-state"
import { isNextControlError, runQueryCall, toApiFailure } from "@/lib/query/api-result"
import {
  keepPreviousWithinScope,
  useApiQuery,
  useAppQueryClient,
  useMerchantQueryScope,
} from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

export const INBOX_CONVERSATIONS_LIMIT = 30
export const INBOX_MESSAGES_LIMIT = 50

export type InboxConversationsScope = ReadScope & {
  status?: ConversationStatus
  archived?: boolean
  provider?: ChannelProvider
  connectionId?: string
  search?: string
  limit?: number
}

export function useInboxConversations(
  storeId?: string,
  scope?: InboxConversationsScope
) {
  const queryClient = useAppQueryClient()
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  const status = scope?.status
  const archived = scope?.archived
  const provider = scope?.provider
  const connectionId = scope?.connectionId
  const search = scope?.search?.trim() || undefined
  const limit = scope?.limit ?? INBOX_CONVERSATIONS_LIMIT

  const result = useInfiniteQuery(
    {
      queryKey: queryKeys.conversations(merchantScope, {
        status,
        archived,
        provider,
        connectionId,
        search,
        limit,
      }),
      initialPageParam: undefined as string | undefined,
      queryFn: ({ pageParam }) =>
        runQueryCall(() =>
          storeId
            ? clientReads.listConversations(
                storeId,
                {
                  status,
                  archived,
                  provider,
                  connectionId,
                  search,
                  cursor: pageParam,
                  limit,
                },
                scope?.impersonationSessionId
              )
            : Promise.resolve(missingId("Store id"))
        ),
      getNextPageParam: (lastPage) =>
        lastPage.meta.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined,
      enabled,
      staleTime: QUERY_POLICIES.conversations.staleTime,
      gcTime: QUERY_POLICIES.conversations.gcTime,
      placeholderData: keepPreviousWithinScope(merchantScope),
    },
    queryClient
  )

  const items = React.useMemo<InboxConversationItem[]>(() => {
    const pages = result.data?.pages ?? []
    if (pages.length === 0) return []
    const byId = new Map<string, InboxConversationItem>()
    for (const page of pages) {
      for (const item of page.data) {
        byId.set(item.id, item)
      }
    }
    return sortConversationsDesc(Array.from(byId.values()))
  }, [result.data])

  const meta = React.useMemo<InboxConversationListMeta>(() => {
    const pages = result.data?.pages ?? []
    const first = pages[0]?.meta
    const last = pages.at(-1)?.meta
    return {
      hasMore: Boolean(last?.hasMore),
      nextCursor: last?.nextCursor ?? null,
      unreadTotal: first?.unreadTotal ?? 0,
    }
  }, [result.data])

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
      meta,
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
      meta,
      refresh,
      result.hasNextPage,
      result.isFetching,
      result.isFetchingNextPage,
      result.isPending,
    ]
  )
}

export function useInboxConversationDetail(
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
    queryKey: queryKeys.conversationDetail(merchantScope, convId),
    enabled,
    staleTime: QUERY_POLICIES.conversations.staleTime,
    gcTime: QUERY_POLICIES.conversations.gcTime,
    query: () =>
      storeId && convId
        ? clientReads.getConversation(storeId, convId, scope?.impersonationSessionId)
        : Promise.resolve(missingId("Conversation id")),
  })
}

export function useInboxMessages(
  storeId?: string,
  conversationId?: string | null,
  scope?: ReadScope & { limit?: number }
) {
  const queryClient = useAppQueryClient()
  const { scope: merchantScope, enabled: scopeReady } = useMerchantQueryScope(
    storeId,
    scope
  )
  const convId = conversationId?.trim() ?? ""
  const limit = scope?.limit ?? INBOX_MESSAGES_LIMIT
  const enabled = scopeReady && convId.length > 0

  const result = useInfiniteQuery(
    {
      queryKey: queryKeys.messages(merchantScope, convId, { limit }),
      initialPageParam: undefined as number | undefined,
      queryFn: ({ pageParam }) =>
        runQueryCall(() =>
          storeId && convId
            ? clientReads.listConversationMessages(
                storeId,
                convId,
                { beforeSeq: pageParam, limit },
                scope?.impersonationSessionId
              )
            : Promise.resolve(missingId("Conversation id"))
        ),
      getNextPageParam: (lastPage) =>
        lastPage.meta.hasMore && lastPage.meta.nextBeforeSeq
          ? lastPage.meta.nextBeforeSeq
          : undefined,
      enabled,
      staleTime: QUERY_POLICIES.messages.staleTime,
      gcTime: QUERY_POLICIES.messages.gcTime,
    },
    queryClient
  )

  const messages = React.useMemo<InboxMessage[]>(() => {
    const pages = result.data?.pages ?? []
    if (pages.length === 0) return []
    return mergeConversationMessages(
      [],
      pages.flatMap((page) => page.data)
    )
  }, [result.data])

  const meta = React.useMemo<InboxMessageListMeta>(() => {
    const last = result.data?.pages.at(-1)?.meta
    return {
      hasMore: Boolean(last?.hasMore),
      nextBeforeSeq: last?.nextBeforeSeq ?? null,
      latestSeq: last?.latestSeq ?? 0,
      truncated: Boolean(last?.truncated),
    }
  }, [result.data])

  const loadOlder = React.useCallback(async () => {
    if (!result.hasNextPage || result.isFetchingNextPage) return undefined
    try {
      return await result.fetchNextPage()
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
      messages,
      hasMoreOlder: Boolean(result.hasNextPage),
      meta,
      loading: enabled && result.isPending,
      refreshing: enabled && result.isFetching && !result.isPending,
      loadingOlder: enabled && result.isFetchingNextPage,
      error,
      loadOlder,
      refetch: result.refetch,
    }),
    [
      enabled,
      error,
      loadOlder,
      messages,
      meta,
      result.hasNextPage,
      result.isFetching,
      result.isFetchingNextPage,
      result.isPending,
      result.refetch,
    ]
  )
}

export function useQuickReplies(storeId?: string, scope?: ReadScope) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.quickReplies(merchantScope),
    enabled,
    staleTime: QUERY_POLICIES.storeSettings.staleTime,
    gcTime: QUERY_POLICIES.storeSettings.gcTime,
    query: () =>
      storeId
        ? clientReads.listQuickReplies(storeId, scope?.impersonationSessionId)
        : Promise.resolve(missingId("Store id")),
  })
}

export function useEntryKit(storeId?: string, scope?: ReadScope) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.entryKit(merchantScope),
    enabled,
    staleTime: QUERY_POLICIES.storeSettings.staleTime,
    gcTime: QUERY_POLICIES.storeSettings.gcTime,
    query: () =>
      storeId
        ? clientReads.getEntryKit(storeId, scope?.impersonationSessionId)
        : Promise.resolve(missingId("Store id")),
  })
}
