import type { InfiniteData, QueryClient } from "@tanstack/react-query"
import type {
  ChannelConnectionDto,
  InboxConversation,
  InboxConversationItem,
  InboxConversationListMeta,
  InboxMessage,
  InboxMessageListMeta,
  NotificationItem,
  NotificationListMeta,
  OrderDraft,
  PaymentRequest,
  PaymentRequestListMeta,
} from "@hangbong/contracts"

import type { InboxWsFrame } from "@/components/notifications/notifications-provider"
import type { StoreChannelsOverview } from "@/lib/api/channels"
import type {
  CategoryRecord,
  OrderRecord,
  ProductListMeta,
  ProductRecord,
} from "@/lib/api/schemas"
import type { Page } from "@/lib/api/schemas"
import {
  applyPaymentVerifiedFrame,
  recomputeCurrencyTotals,
  upsertPaymentRequest,
} from "@/lib/chat-commerce-state"
import {
  applyChannelConnectionUpdated,
  applyInboxConversationUpdated,
  applyInboxMessageCreated,
  applyInboxMessageStatusChanged,
  applyInboxMessageUpdated,
  applyInboxUnreadCount,
  applyOptimisticMessageToConversation,
  getClientMessageId,
  isOptimisticMessage,
  mergeConversationMessages,
  removeOptimisticMessage,
  sortConversationsDesc,
} from "@/lib/inbox-state"
import {
  EMPTY_NOTIFICATIONS_STATE,
  appendNotificationsPage,
  applyInitialSnapshot,
  type NotificationsState,
} from "@/lib/notifications-state"
import { queryKeys } from "@/lib/query/keys"
import type { MerchantScope } from "@/lib/query/scope"

type ConversationsInfinite = InfiniteData<
  Page<InboxConversationItem, InboxConversationListMeta>,
  string | undefined
>
type MessagesInfinite = InfiniteData<
  Page<InboxMessage, InboxMessageListMeta>,
  number | undefined
>
type PaymentRequestsInfinite = InfiniteData<
  Page<PaymentRequest, PaymentRequestListMeta>,
  string | undefined
>
export type NotificationsInfinite = InfiniteData<
  Page<NotificationItem, NotificationListMeta>,
  number | undefined
>

export function deriveNotificationsStateFromPages(
  pages: readonly Page<NotificationItem, NotificationListMeta>[]
): NotificationsState {
  if (pages.length === 0) return EMPTY_NOTIFICATIONS_STATE
  let acc = applyInitialSnapshot(pages[0]!.data, pages[0]!.meta)
  for (let i = 1; i < pages.length; i += 1) {
    acc = appendNotificationsPage(acc, pages[i]!.data, pages[i]!.meta)
  }
  return acc
}

export function updateNotificationsCache(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  updater: (prev: NotificationsState) => NotificationsState,
  options?: { onlyIfLoaded?: boolean }
): void {
  queryClient.setQueryData<NotificationsInfinite>(queryKey, (existing) => {
    if (options?.onlyIfLoaded && !existing) return undefined
    const prev = deriveNotificationsStateFromPages(existing?.pages ?? [])
    const next = updater(prev)
    return {
      pages: [
        {
          data: next.items,
          meta: {
            unreadCount: next.unreadCount,
            latestSeq: next.lastSeenSeq,
            hasMore: next.hasMore,
            nextCursor: next.nextCursor,
          },
        },
      ],
      pageParams: [undefined],
    }
  })
}

export function readNotificationsCache(
  queryClient: QueryClient,
  queryKey: readonly unknown[]
): NotificationsState {
  return deriveNotificationsStateFromPages(
    queryClient.getQueryData<NotificationsInfinite>(queryKey)?.pages ?? []
  )
}

function collectConversationMessages(
  queryClient: QueryClient,
  scope: MerchantScope,
  conversationId: string
): InboxMessage[] {
  const entries = queryClient.getQueriesData<MessagesInfinite>({
    queryKey: queryKeys.messagesRoot(scope, conversationId),
  })
  const combined: InboxMessage[] = []
  for (const [, data] of entries) {
    if (!data) continue
    for (const page of data.pages) {
      combined.push(...page.data)
    }
  }
  return combined
}

function patchMessagesInCache(
  queryClient: QueryClient,
  scope: MerchantScope,
  conversationId: string,
  updater: (data: MessagesInfinite) => MessagesInfinite
): void {
  queryClient.setQueriesData<MessagesInfinite>(
    { queryKey: queryKeys.messagesRoot(scope, conversationId) },
    (existing) => (existing ? updater(existing) : existing)
  )
}

function patchConversationsInCache(
  queryClient: QueryClient,
  scope: MerchantScope,
  updater: (
    data: ConversationsInfinite,
    queryKey: readonly unknown[]
  ) => ConversationsInfinite
): void {
  const matches = queryClient.getQueriesData<ConversationsInfinite>({
    queryKey: queryKeys.conversationsRoot(scope),
  })
  for (const [key, data] of matches) {
    if (!data) continue
    queryClient.setQueryData<ConversationsInfinite>(key, updater(data, key))
  }
}

function getArchivedFilterForKey(queryKey: readonly unknown[]): boolean {
  const filters = queryKey.at(-1)
  if (!filters || typeof filters !== "object") return false
  return (filters as Record<string, unknown>).archived === true
}

function matchesArchivedFilter(
  conversation: { archivedAt?: string | null },
  queryKey: readonly unknown[]
): boolean {
  return Boolean(conversation.archivedAt) === getArchivedFilterForKey(queryKey)
}

function applyConversationUpdateToCache(
  data: ConversationsInfinite,
  queryKey: readonly unknown[],
  conversation: InboxConversation & { unreadCount?: number }
): ConversationsInfinite {
  const matchesArchive = matchesArchivedFilter(conversation, queryKey)
  if (!matchesArchive) {
    return {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        data: page.data.filter((item) => item.id !== conversation.id),
      })),
    }
  }
  const existsInAnyPage = data.pages.some((page) =>
    page.data.some((item) => item.id === conversation.id)
  )
  return {
    ...data,
    pages: data.pages.map((page, index) => {
      if (existsInAnyPage) {
        const hasHere = page.data.some((item) => item.id === conversation.id)
        if (!hasHere) return page
        return {
          ...page,
          data: applyInboxConversationUpdated(page.data, conversation),
        }
      }
      if (index === 0) {
        return {
          ...page,
          data: applyInboxConversationUpdated(page.data, conversation),
        }
      }
      return page
    }),
  }
}

function isUnfilteredConversationsKey(queryKey: readonly unknown[]): boolean {
  const filters = queryKey.at(-1)
  if (!filters || typeof filters !== "object") return false
  const record = filters as Record<string, unknown>
  return (
    record.status === undefined &&
    record.archived !== true &&
    record.provider === undefined &&
    record.connectionId === undefined &&
    record.search === undefined
  )
}

export function applyOptimisticInboxMessage(options: {
  queryClient: QueryClient
  scope: MerchantScope
  conversationId: string
  message: InboxMessage
}): void {
  const { queryClient, scope, conversationId, message } = options
  patchMessagesInCache(queryClient, scope, conversationId, (data) => {
    const first = data.pages[0]
    if (!first) return data
    return {
      ...data,
      pages: [
        {
          ...first,
          data: mergeConversationMessages(first.data, [message]),
        },
        ...data.pages.slice(1),
      ],
    }
  })

  patchConversationsInCache(queryClient, scope, (data) => ({
    ...data,
    pages: data.pages.map((page, index) =>
      index === 0
        ? {
            ...page,
            data: applyOptimisticMessageToConversation(
              page.data,
              conversationId,
              message
            ),
          }
        : page
    ),
  }))
}

export function rollbackOptimisticInboxMessage(options: {
  queryClient: QueryClient
  scope: MerchantScope
  conversationId: string
  clientMessageId: string
}): void {
  const { queryClient, scope, conversationId, clientMessageId } = options
  patchMessagesInCache(queryClient, scope, conversationId, (data) => ({
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      data: removeOptimisticMessage(page.data, clientMessageId),
    })),
  }))
}

export function syncConversationMessageInCache(options: {
  queryClient: QueryClient
  scope: MerchantScope
  message: InboxMessage | null
  conversation: (InboxConversation & { unreadCount?: number }) | null
}): void {
  const { queryClient, scope, message, conversation } = options
  if (conversation) {
    patchConversationsInCache(queryClient, scope, (data, key) =>
      applyConversationUpdateToCache(data, key, conversation)
    )
  }
  if (message) {
    patchMessagesInCache(queryClient, scope, message.conversationId, (data) => {
      const first = data.pages[0]
      if (!first) return data
      return {
        ...data,
        pages: [
          {
            ...first,
            data: mergeConversationMessages(first.data, [message]),
          },
          ...data.pages.slice(1),
        ],
      }
    })
  }
}

export function markInboxConversationReadOptimistic(options: {
  queryClient: QueryClient
  scope: MerchantScope
  conversationId: string
  lastReadSeq?: number
}): void {
  const { queryClient, scope, conversationId, lastReadSeq } = options
  patchConversationsInCache(queryClient, scope, (data) => {
    let removedUnread = 0
    const nextPages = data.pages.map((page) => ({
      ...page,
      data: page.data.map((conv) => {
        if (conv.id !== conversationId) return conv
        removedUnread = conv.unreadCount
        if (conv.unreadCount === 0 && lastReadSeq === undefined) return conv
        return {
          ...conv,
          unreadCount: 0,
          ...(lastReadSeq !== undefined
            ? { lastReadSeq: Math.max(conv.lastReadSeq ?? 0, lastReadSeq) }
            : {}),
        }
      }),
    }))
    if (removedUnread <= 0) return { ...data, pages: nextPages }
    return {
      ...data,
      pages: nextPages.map((page, index) =>
        index === 0
          ? {
              ...page,
              meta: {
                ...page.meta,
                unreadTotal: Math.max(0, page.meta.unreadTotal - removedUnread),
              },
            }
          : page
      ),
    }
  })
}

export function applyInboxConversationReadResult(options: {
  queryClient: QueryClient
  scope: MerchantScope
  conversationId: string
  lastReadSeq: number
  unreadTotal: number
}): void {
  const { queryClient, scope, conversationId, lastReadSeq, unreadTotal } =
    options
  patchConversationsInCache(queryClient, scope, (data) => ({
    ...data,
    pages: data.pages.map((page, index) => ({
      ...page,
      ...(index === 0
        ? { meta: { ...page.meta, unreadTotal } }
        : {}),
      data: page.data.map((conv) =>
        conv.id === conversationId
          ? { ...conv, unreadCount: 0, lastReadSeq }
          : conv
      ),
    })),
  }))
}

export function upsertPaymentRequestInCache(options: {
  queryClient: QueryClient
  scope: MerchantScope
  paymentRequest: PaymentRequest
}): void {
  const { queryClient, scope, paymentRequest } = options
  queryClient.setQueriesData<PaymentRequestsInfinite>(
    { queryKey: queryKeys.paymentRequestsRoot(scope) },
    (existing) => {
      if (!existing || existing.pages.length === 0) return existing
      const first = existing.pages[0]!
      const allExisting = existing.pages.flatMap((page) => page.data)
      const mergedAll = upsertPaymentRequest(allExisting, paymentRequest)
      const nextTotals = recomputeCurrencyTotals(mergedAll)
      const firstUpdated = upsertPaymentRequest(first.data, paymentRequest)
      return {
        ...existing,
        pages: [
          {
            ...first,
            data: firstUpdated,
            meta: {
              ...first.meta,
              totalsByCurrency: nextTotals,
            },
          },
          ...existing.pages.slice(1).map((page) => ({
            ...page,
            data: page.data.filter((item) => item.id !== paymentRequest.id),
          })),
        ],
      }
    }
  )
}

export function upsertOrderDraftInCache(options: {
  queryClient: QueryClient
  scope: MerchantScope
  draft: OrderDraft
}): void {
  const { queryClient, scope, draft } = options
  queryClient.setQueryData<OrderDraft[]>(
    queryKeys.orderDrafts(scope, draft.conversationId),
    (existing) => {
      const current = existing ?? []
      return [draft, ...current.filter((item) => item.id !== draft.id)]
    }
  )
}

export function updateOrderDraftInCache(options: {
  queryClient: QueryClient
  scope: MerchantScope
  draft: OrderDraft
}): void {
  const { queryClient, scope, draft } = options
  queryClient.setQueryData<OrderDraft[]>(
    queryKeys.orderDrafts(scope, draft.conversationId),
    (existing) =>
      existing
        ? existing.map((item) => (item.id === draft.id ? draft : item))
        : existing
  )
}

export function applyInboxConversationsBackfill(options: {
  queryClient: QueryClient
  scope: MerchantScope
  items: InboxConversationItem[]
  meta: InboxConversationListMeta
}): void {
  const { queryClient, scope, items, meta } = options
  const incomingById = new Map(items.map((item) => [item.id, item]))
  patchConversationsInCache(queryClient, scope, (data, key) => {
    const unfiltered = isUnfilteredConversationsKey(key)
    const first = data.pages[0]
    if (!first) return data
    const nextPages = data.pages.map((page, index) => {
      if (index === 0) {
        if (unfiltered) {
          const byId = new Map<string, InboxConversationItem>()
          for (const item of page.data) byId.set(item.id, item)
          for (const item of items) byId.set(item.id, item)
          return {
            ...page,
            data: sortConversationsDesc(Array.from(byId.values())),
            meta: { ...page.meta, unreadTotal: meta.unreadTotal },
          }
        }
        return {
          ...page,
          data: sortConversationsDesc(
            page.data.map((item) => incomingById.get(item.id) ?? item)
          ),
          meta: { ...page.meta, unreadTotal: meta.unreadTotal },
        }
      }
      return {
        ...page,
        data: page.data.map((item) => incomingById.get(item.id) ?? item),
      }
    })
    return { ...data, pages: nextPages }
  })
}

export function applyInboxMessagesBackfill(options: {
  queryClient: QueryClient
  scope: MerchantScope
  conversationId: string
  messages: InboxMessage[]
  meta: InboxMessageListMeta
}): void {
  const { queryClient, scope, conversationId, messages, meta } = options
  if (messages.length === 0 && !meta.truncated) return
  patchMessagesInCache(queryClient, scope, conversationId, (data) => {
    if (meta.truncated) {
      return {
        pages: [{ data: mergeConversationMessages([], messages), meta }],
        pageParams: [undefined],
      }
    }
    const first = data.pages[0]
    if (!first) return data
    return {
      ...data,
      pages: [
        {
          ...first,
          data: mergeConversationMessages(first.data, messages),
        },
        ...data.pages.slice(1),
      ],
    }
  })
}

export function applyPaymentRequestsBackfill(options: {
  queryClient: QueryClient
  scope: MerchantScope
  items: PaymentRequest[]
  meta: PaymentRequestListMeta
}): void {
  const { queryClient, scope, items, meta } = options
  queryClient.setQueriesData<PaymentRequestsInfinite>(
    { queryKey: queryKeys.paymentRequestsRoot(scope) },
    (existing) => {
      if (!existing || existing.pages.length === 0) return existing
      const first = existing.pages[0]!
      let mergedFirst = [...first.data]
      for (const item of items) {
        mergedFirst = upsertPaymentRequest(mergedFirst, item)
      }
      const incomingIds = new Set(items.map((item) => item.id))
      return {
        ...existing,
        pages: [
          {
            ...first,
            data: mergedFirst,
            meta,
          },
          ...existing.pages.slice(1).map((page) => ({
            ...page,
            data: page.data.filter((item) => !incomingIds.has(item.id)),
          })),
        ],
      }
    }
  )
}

export type InboxFrameSyncResult = {
  shouldMarkReadSeq?: number
  paymentVerified?: PaymentRequest
  paymentNeedsReview?: PaymentRequest
}

export function applyInboxFrameToQueryCache(options: {
  queryClient: QueryClient
  scope: MerchantScope
  frame: InboxWsFrame
  activeConversationId: string | null
}): InboxFrameSyncResult {
  const { queryClient, scope, frame, activeConversationId } = options
  if (frame.storeId && frame.storeId !== scope.storeId) {
    return {}
  }

  if (frame.type === "inbox.connected") {
    patchConversationsInCache(queryClient, scope, (data) => ({
      ...data,
      pages: data.pages.map((page, index) =>
        index === 0
          ? { ...page, meta: { ...page.meta, unreadTotal: frame.unreadTotal } }
          : page
      ),
    }))
    return {}
  }

  if (frame.type === "inbox.unread_count") {
    patchConversationsInCache(queryClient, scope, (data) => ({
      ...data,
      pages: data.pages.map((page, index) => ({
        ...page,
        ...(index === 0
          ? { meta: { ...page.meta, unreadTotal: frame.unreadTotal } }
          : {}),
        data: applyInboxUnreadCount(page.data, frame),
      })),
    }))
    return {}
  }

  if (frame.type === "inbox.message.created") {
    const existingForConv = collectConversationMessages(
      queryClient,
      scope,
      frame.conversationId
    )
    const incomingClientId = getClientMessageId(frame.message)
    const alreadySeen = existingForConv.some(
      (msg) =>
        msg.id === frame.message.id ||
        (incomingClientId !== null &&
          isOptimisticMessage(msg) &&
          getClientMessageId(msg) === incomingClientId)
    )

    let needsListRefresh = false
    patchConversationsInCache(queryClient, scope, (data, key) => {
      const allConvs = data.pages.flatMap((page) => page.data)
      const known = allConvs.some((c) => c.id === frame.conversationId)
      if (!known && isUnfilteredConversationsKey(key)) {
        needsListRefresh = true
      }
      const unreadIncrement =
        !alreadySeen &&
        frame.message.direction === "inbound" &&
        frame.conversationId !== activeConversationId
          ? 1
          : 0
      const updatedAll = applyInboxMessageCreated(
        allConvs,
        { [frame.conversationId]: existingForConv },
        activeConversationId,
        frame
      ).conversations
      const byId = new Map(updatedAll.map((item) => [item.id, item]))
      return {
        ...data,
        pages: data.pages.map((page, index) => {
          const updatedPageData = sortConversationsDesc(
            page.data
              .map((item) => byId.get(item.id) ?? item)
              .filter((item) => matchesArchivedFilter(item, key))
          )
          if (index === 0) {
            return {
              ...page,
              data: updatedPageData,
              meta: {
                ...page.meta,
                unreadTotal: page.meta.unreadTotal + unreadIncrement,
              },
            }
          }
          return { ...page, data: updatedPageData }
        }),
      }
    })

    if (needsListRefresh) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.conversationsRoot(scope),
      })
    }

    patchMessagesInCache(queryClient, scope, frame.conversationId, (data) => {
      const first = data.pages[0]
      if (!first) return data
      return {
        ...data,
        pages: [
          {
            ...first,
            data: mergeConversationMessages(first.data, [frame.message]),
          },
          ...data.pages.slice(1),
        ],
      }
    })

    if (
      frame.message.direction === "inbound" &&
      frame.conversationId === activeConversationId
    ) {
      return { shouldMarkReadSeq: frame.message.seq }
    }
    return {}
  }

  if (frame.type === "inbox.message.status_changed") {
    patchMessagesInCache(queryClient, scope, frame.conversationId, (data) => ({
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        data: applyInboxMessageStatusChanged(page.data, frame),
      })),
    }))
    return {}
  }

  if (frame.type === "inbox.message.updated") {
    patchMessagesInCache(queryClient, scope, frame.conversationId, (data) => ({
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        data: applyInboxMessageUpdated(page.data, frame),
      })),
    }))
    return {}
  }

  if (frame.type === "inbox.conversation.updated") {
    patchConversationsInCache(queryClient, scope, (data, key) =>
      applyConversationUpdateToCache(data, key, frame.conversation)
    )
    return {}
  }

  if (frame.type === "channel.connection.updated") {
    queryClient.setQueryData<StoreChannelsOverview>(
      queryKeys.channels(scope),
      (existing) =>
        existing
          ? {
              ...existing,
              connections: applyChannelConnectionUpdated(
                existing.connections,
                frame.connection
              ),
            }
          : existing
    )
    patchConversationsInCache(queryClient, scope, (data) => ({
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        data: page.data.map((conv) =>
          conv.connectionId === frame.connection.id
            ? { ...conv, connectionStatus: frame.connection.status }
            : conv
        ),
      })),
    }))
    return {}
  }

  if (frame.type === "payment.verified") {
    queryClient.setQueriesData<PaymentRequestsInfinite>(
      { queryKey: queryKeys.paymentRequestsRoot(scope) },
      (existing) => {
        if (!existing || existing.pages.length === 0) return existing
        const first = existing.pages[0]!
        const allExisting = existing.pages.flatMap((page) => page.data)
        const nextAll = applyPaymentVerifiedFrame(allExisting, frame)
        const nextFirst = upsertPaymentRequest(first.data, frame.paymentRequest)
        return {
          ...existing,
          pages: [
            {
              ...first,
              data: nextFirst,
              meta: {
                ...first.meta,
                totalsByCurrency: nextAll.totalsByCurrency,
              },
            },
            ...existing.pages.slice(1).map((page) => ({
              ...page,
              data: page.data.filter(
                (item) => item.id !== frame.paymentRequest.id
              ),
            })),
          ],
        }
      }
    )
    return { paymentVerified: frame.paymentRequest }
  }

  if (frame.type === "inbox.payment_request.updated") {
    upsertPaymentRequestInCache({
      queryClient,
      scope,
      paymentRequest: frame.paymentRequest,
    })
    return frame.paymentRequest.status === "review_required"
      ? { paymentNeedsReview: frame.paymentRequest }
      : {}
  }

  if (frame.type === "inbox.access_revoked") {
    void queryClient.cancelQueries({ queryKey: queryKeys.inbox(scope) })
    queryClient.removeQueries({ queryKey: queryKeys.inbox(scope) })
    return {}
  }

  return {}
}

export function applyChannelConnectionUpdatedInCache(
  queryClient: QueryClient,
  scope: MerchantScope,
  connection: ChannelConnectionDto
): void {
  queryClient.setQueryData<StoreChannelsOverview>(
    queryKeys.channels(scope),
    (existing) =>
      existing
        ? {
            ...existing,
            connections: applyChannelConnectionUpdated(
              existing.connections,
              connection
            ),
          }
        : existing
  )
}

type OrdersInfinite = InfiniteData<Page<OrderRecord>, string | undefined>
type ProductsInfinite = InfiniteData<
  Page<ProductRecord, ProductListMeta>,
  string | undefined
>

function sortByCreatedDesc<T extends { createdAt: string; id: string }>(
  items: readonly T[]
): T[] {
  return [...items].sort((a, b) => {
    const diff = Date.parse(b.createdAt) - Date.parse(a.createdAt)
    if (diff !== 0) return diff
    return b.id.localeCompare(a.id)
  })
}

export function mergeOrdersDeltaInCache(options: {
  queryClient: QueryClient
  scope: MerchantScope
  items: readonly OrderRecord[]
  deletedIds?: readonly string[]
}): void {
  const { queryClient, scope, items, deletedIds = [] } = options
  if (items.length === 0 && deletedIds.length === 0) return
  const byId = new Map(items.map((item) => [item.id, item]))
  const deletedSet = new Set(deletedIds)
  let needsFilteredInvalidate = false

  const matches = queryClient.getQueriesData<OrdersInfinite>({
    queryKey: queryKeys.orders(scope),
  })
  for (const [key, data] of matches) {
    if (!data || data.pages.length === 0 || key[5] !== "infinite") continue
    const filters = (key[6] ?? {}) as { status?: string }
    const hasStatusFilter = typeof filters.status === "string" && filters.status.length > 0
    if (hasStatusFilter) {
      needsFilteredInvalidate = true
    }

    const updatedPages = data.pages.map((page, index) => {
      if (index === 0 && !hasStatusFilter) {
        const merged = new Map(
          page.data
            .filter((row) => !deletedSet.has(row.id))
            .map((row) => [row.id, row])
        )
        for (const item of items) merged.set(item.id, item)
        return {
          ...page,
          data: sortByCreatedDesc(Array.from(merged.values())),
        }
      }
      return {
        ...page,
        data: page.data
          .filter((row) => !deletedSet.has(row.id))
          .map((row) => byId.get(row.id) ?? row),
      }
    })
    queryClient.setQueryData<OrdersInfinite>(key, { ...data, pages: updatedPages })
  }

  for (const order of items) {
    queryClient.setQueryData<OrderRecord>(
      queryKeys.orderDetail(scope, order.id),
      (existing) => (existing ? order : existing)
    )
  }
  for (const deletedId of deletedIds) {
    queryClient.removeQueries({
      queryKey: queryKeys.orderDetail(scope, deletedId),
      exact: true,
    })
  }

  if (needsFilteredInvalidate) {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.orders(scope),
      predicate: (query) => {
        const filters = query.queryKey[6] as { status?: string } | undefined
        return Boolean(filters?.status)
      },
    })
  }
}

export function mergeProductsDeltaInCache(options: {
  queryClient: QueryClient
  scope: MerchantScope
  items: readonly ProductRecord[]
  deletedIds?: readonly string[]
}): void {
  const { queryClient, scope, items, deletedIds = [] } = options
  if (items.length === 0 && deletedIds.length === 0) return
  const byId = new Map(items.map((item) => [item.id, item]))
  const deletedSet = new Set(deletedIds)
  const matches = queryClient.getQueriesData<unknown>({
    queryKey: queryKeys.products(scope),
  })

  for (const [key, rawData] of matches) {
    if (!rawData) continue
    const kind = key[5]
    if (kind === "infinite") {
      const data = rawData as ProductsInfinite
      if (!Array.isArray(data.pages) || data.pages.length === 0) continue
      const nextPages = data.pages.map((page, index) => {
        if (index === 0) {
          const merged = new Map(
            page.data
              .filter((row) => !deletedSet.has(row.id))
              .map((row) => [row.id, row])
          )
          for (const item of items) merged.set(item.id, item)
          return {
            ...page,
            data: sortByCreatedDesc(Array.from(merged.values())),
          }
        }
        return {
          ...page,
          data: page.data
            .filter((row) => !deletedSet.has(row.id))
            .map((row) => byId.get(row.id) ?? row),
        }
      })
      queryClient.setQueryData<ProductsInfinite>(key, { ...data, pages: nextPages })
      continue
    }
    if (kind === "page") {
      const data = rawData as Page<ProductRecord, ProductListMeta>
      const nextRows = data.data
        .filter((row) => !deletedSet.has(row.id))
        .map((row) => byId.get(row.id) ?? row)
      queryClient.setQueryData<Page<ProductRecord, ProductListMeta>>(key, {
        ...data,
        data: nextRows,
      })
    }
  }

  for (const product of items) {
    queryClient.setQueryData<ProductRecord>(
      queryKeys.productDetail(scope, product.id),
      (existing) => (existing ? product : existing)
    )
  }
  for (const deletedId of deletedIds) {
    queryClient.removeQueries({
      queryKey: queryKeys.productDetail(scope, deletedId),
      exact: true,
    })
  }
}

export function mergeCategoriesDeltaInCache(options: {
  queryClient: QueryClient
  scope: MerchantScope
  items: readonly CategoryRecord[]
  deletedIds?: readonly string[]
}): void {
  const { queryClient, scope, items, deletedIds = [] } = options
  if (items.length === 0 && deletedIds.length === 0) return
  const deletedSet = new Set(deletedIds)
  queryClient.setQueryData<CategoryRecord[]>(
    queryKeys.categories(scope),
    (existing) => {
      if (!existing) return existing
      const merged = new Map(
        existing
          .filter((row) => !deletedSet.has(row.id))
          .map((row) => [row.id, row])
      )
      for (const item of items) merged.set(item.id, item)
      return Array.from(merged.values()).sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder
        return a.name.localeCompare(b.name)
      })
    }
  )
}
