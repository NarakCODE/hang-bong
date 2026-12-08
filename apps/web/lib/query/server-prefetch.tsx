import * as React from "react"
import {
  HydrationBoundary,
  dehydrate,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query"
import type { InboxConversationItem, InboxConversationListMeta } from "@hangbong/contracts"

import { hasPlatformPermission, type PlatformRole } from "@/lib/admin-types"
import type { Page } from "@/lib/api/schemas"
import { serverReads } from "@/lib/api/server-reads"
import {
  loadDashboardBootstrap,
  requireAdminSession,
} from "@/lib/auth/dal"
import { getFinanceDatePresetRange } from "@/lib/finance-helpers"
import { hasStorePermission } from "@/lib/hangbong-types"
import type { SessionUser } from "@/lib/models/session"
import type { StoreMembership } from "@/lib/models/workspace"
import { runQueryCall } from "@/lib/query/api-result"
import { makeServerQueryClient } from "@/lib/query/client"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"
import {
  createAdminScope,
  createMerchantScope,
  type AdminScope,
  type MerchantScope,
} from "@/lib/query/scope"

export const getCachedDashboardBootstrap = React.cache(loadDashboardBootstrap)
export const getCachedAdminSession = React.cache(requireAdminSession)

const nextCursorPageParam = (lastPage: {
  meta: { hasMore: boolean; nextCursor?: string | null }
}) => (lastPage.meta.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined)

export type MerchantPrefetchContext = {
  queryClient: QueryClient
  user: SessionUser
  activeStore: StoreMembership
  scope: MerchantScope
}

export async function prefetchMerchantLayoutQueries(
  ctx: MerchantPrefetchContext
): Promise<void> {
  const { queryClient, user, activeStore, scope } = ctx
  const tasks: Promise<unknown>[] = [
    queryClient.prefetchQuery({
      queryKey: queryKeys.store(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() => serverReads.getStoreRecord(activeStore.id)),
    }),
    queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.notifications(user.id, null, null),
      initialPageParam: undefined as number | undefined,
      staleTime: QUERY_POLICIES.notifications.staleTime,
      queryFn: ({ pageParam }) =>
        runQueryCall(() =>
          serverReads.listNotifications(
            pageParam !== undefined
              ? { beforeSeq: pageParam, limit: 20 }
              : { limit: 20 }
          )
        ),
      getNextPageParam: (lastPage) => {
        if (!lastPage.meta.hasMore || !lastPage.meta.nextCursor) return undefined
        const beforeSeq = Number(lastPage.meta.nextCursor)
        return Number.isInteger(beforeSeq) && beforeSeq > 0
          ? beforeSeq
          : undefined
      },
    }),
  ]

  if (hasStorePermission(activeStore.role, "orders:view")) {
    tasks.push(
      queryClient.prefetchInfiniteQuery({
        queryKey: queryKeys.orderInfinite(scope, { limit: 100 }),
        initialPageParam: undefined as string | undefined,
        staleTime: QUERY_POLICIES.orders.staleTime,
        getNextPageParam: nextCursorPageParam,
        queryFn: ({ pageParam }) =>
          runQueryCall(() =>
            serverReads.listOrders(activeStore.id, {
              cursor: pageParam,
              limit: 100,
            })
          ),
      })
    )
  }

  await Promise.allSettled(tasks)
}

export async function hydrateMerchantRoute(
  children: React.ReactNode,
  prefetch: (ctx: MerchantPrefetchContext) => Promise<void>
) {
  const { session, memberships, requestedStoreId } =
    await getCachedDashboardBootstrap()
  const activeStore =
    memberships.find((store) => store.id === requestedStoreId) ??
    memberships.find((store) => store.status === "active") ??
    memberships[0]

  if (!activeStore) {
    return children
  }

  const queryClient = makeServerQueryClient()
  const scope = createMerchantScope({
    principalId: session.user.id,
    storeId: activeStore.id,
  })
  await prefetch({
    queryClient,
    user: session.user,
    activeStore,
    scope,
  })

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      {children}
    </HydrationBoundary>
  )
}

export async function prefetchOverviewPage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  const tasks: Promise<unknown>[] = []
  if (hasStorePermission(activeStore.role, "analytics:view")) {
    tasks.push(
      queryClient.prefetchQuery({
        queryKey: queryKeys.analytics(scope, "today"),
        staleTime: QUERY_POLICIES.analytics.staleTime,
        queryFn: () =>
          runQueryCall(() =>
            serverReads.getStoreAnalytics(activeStore.id, "today")
          ),
      })
    )
  }
  if (
    hasStorePermission(activeStore.role, "inbox:view") &&
    !activeStore.botConnected
  ) {
    tasks.push(
      queryClient.prefetchQuery({
        queryKey: queryKeys.channels(scope),
        staleTime: QUERY_POLICIES.channels.staleTime,
        queryFn: () =>
          runQueryCall(() => serverReads.listStoreChannels(activeStore.id)),
      })
    )
  }
  if (hasStorePermission(activeStore.role, "catalog:view")) {
    tasks.push(
      queryClient.prefetchInfiniteQuery({
        queryKey: queryKeys.productInfinite(scope, { limit: 100 }),
        initialPageParam: undefined as string | undefined,
        staleTime: QUERY_POLICIES.catalog.staleTime,
        getNextPageParam: nextCursorPageParam,
        queryFn: ({ pageParam }) =>
          runQueryCall(() =>
            serverReads.listProducts(activeStore.id, {
              cursor: pageParam,
              limit: 100,
            })
          ),
      })
    )
  }
  await Promise.allSettled(tasks)
}

export async function prefetchProductsPage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  if (!hasStorePermission(activeStore.role, "catalog:view")) return
  await Promise.allSettled([
    queryClient.prefetchQuery({
      queryKey: queryKeys.productPage(scope, {
        page: 1,
        limit: 10,
        q: "",
        status: "all",
      }),
      staleTime: QUERY_POLICIES.catalog.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          serverReads.listProducts(activeStore.id, {
            page: 1,
            limit: 10,
            status: "all",
          })
        ),
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.categories(scope),
      staleTime: QUERY_POLICIES.categories.staleTime,
      queryFn: () =>
        runQueryCall(() => serverReads.listCategories(activeStore.id)),
    }),
  ])
}

export async function prefetchProductDetailPage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  if (!hasStorePermission(activeStore.role, "catalog:view")) return
  await Promise.allSettled([
    queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.productInfinite(scope, { limit: 100 }),
      initialPageParam: undefined as string | undefined,
      staleTime: QUERY_POLICIES.catalog.staleTime,
      getNextPageParam: nextCursorPageParam,
      queryFn: ({ pageParam }) =>
        runQueryCall(() =>
          serverReads.listProducts(activeStore.id, {
            cursor: pageParam,
            limit: 100,
          })
        ),
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.categories(scope),
      staleTime: QUERY_POLICIES.categories.staleTime,
      queryFn: () =>
        runQueryCall(() => serverReads.listCategories(activeStore.id)),
    }),
  ])
}

export async function prefetchCategoriesPage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  if (!hasStorePermission(activeStore.role, "catalog:view")) return
  await Promise.allSettled([
    queryClient.prefetchQuery({
      queryKey: queryKeys.categories(scope),
      staleTime: QUERY_POLICIES.categories.staleTime,
      queryFn: () =>
        runQueryCall(() => serverReads.listCategories(activeStore.id)),
    }),
    queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.productInfinite(scope, { limit: 100 }),
      initialPageParam: undefined as string | undefined,
      staleTime: QUERY_POLICIES.catalog.staleTime,
      getNextPageParam: nextCursorPageParam,
      queryFn: ({ pageParam }) =>
        runQueryCall(() =>
          serverReads.listProducts(activeStore.id, {
            cursor: pageParam,
            limit: 100,
          })
        ),
    }),
  ])
}

export async function prefetchOrdersPage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  if (!hasStorePermission(activeStore.role, "catalog:view")) return
  await Promise.allSettled([
    queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.productInfinite(scope, { limit: 100 }),
      initialPageParam: undefined as string | undefined,
      staleTime: QUERY_POLICIES.catalog.staleTime,
      getNextPageParam: nextCursorPageParam,
      queryFn: ({ pageParam }) =>
        runQueryCall(() =>
          serverReads.listProducts(activeStore.id, {
            cursor: pageParam,
            limit: 100,
          })
        ),
    }),
  ])
}

export async function prefetchInboxPage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  const canViewInbox = hasStorePermission(activeStore.role, "inbox:view")
  const conversationsKey = queryKeys.conversations(scope, { limit: 30 })

  const tasks: Promise<unknown>[] = [
    queryClient.prefetchQuery({
      queryKey: queryKeys.deliveryZones(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() => serverReads.listDeliveryZones(activeStore.id)),
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.deliverySettings(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          serverReads.getStoreDeliverySettings(activeStore.id)
        ),
    }),
  ]

  if (canViewInbox) {
    tasks.push(
      queryClient.prefetchQuery({
        queryKey: queryKeys.channels(scope),
        staleTime: QUERY_POLICIES.channels.staleTime,
        queryFn: () =>
          runQueryCall(() => serverReads.listStoreChannels(activeStore.id)),
      }),
      queryClient.prefetchInfiniteQuery({
        queryKey: conversationsKey,
        initialPageParam: undefined as string | undefined,
        staleTime: QUERY_POLICIES.conversations.staleTime,
        getNextPageParam: nextCursorPageParam,
        queryFn: ({ pageParam }) =>
          runQueryCall(() =>
            serverReads.listConversations(activeStore.id, {
              cursor: pageParam,
              limit: 30,
            })
          ),
      }),
      queryClient.prefetchQuery({
        queryKey: queryKeys.quickReplies(scope),
        staleTime: QUERY_POLICIES.storeSettings.staleTime,
        queryFn: () =>
          runQueryCall(() => serverReads.listQuickReplies(activeStore.id)),
      }),
      queryClient.prefetchInfiniteQuery({
        queryKey: queryKeys.paymentRequests(scope, { limit: 50 }),
        initialPageParam: undefined as string | undefined,
        staleTime: QUERY_POLICIES.paymentRequests.staleTime,
        getNextPageParam: nextCursorPageParam,
        queryFn: ({ pageParam }) =>
          runQueryCall(() =>
            serverReads.listStorePaymentRequests(activeStore.id, {
              cursor: pageParam,
              limit: 50,
            })
          ),
      })
    )
  }

  await Promise.allSettled(tasks)

  if (!canViewInbox) return
  const convData = queryClient.getQueryData<
    InfiniteData<
      Page<InboxConversationItem, InboxConversationListMeta>,
      string | undefined
    >
  >(conversationsKey)
  const firstConvId = convData?.pages[0]?.data[0]?.id
  if (!firstConvId) return

  await Promise.allSettled([
    queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.messages(scope, firstConvId, { limit: 50 }),
      initialPageParam: undefined as number | undefined,
      staleTime: QUERY_POLICIES.messages.staleTime,
      queryFn: ({ pageParam }) =>
        runQueryCall(() =>
          serverReads.listConversationMessages(activeStore.id, firstConvId, {
            beforeSeq: pageParam,
            limit: 50,
          })
        ),
      getNextPageParam: (lastPage) =>
        lastPage.meta.hasMore && lastPage.meta.nextBeforeSeq
          ? lastPage.meta.nextBeforeSeq
          : undefined,
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.conversationDetail(scope, firstConvId),
      staleTime: QUERY_POLICIES.conversations.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          serverReads.getConversation(activeStore.id, firstConvId)
        ),
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.orderDrafts(scope, firstConvId),
      staleTime: QUERY_POLICIES.orders.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          serverReads.listConversationOrderDrafts(activeStore.id, firstConvId)
        ),
    }),
  ])
}

export async function prefetchFinancePage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  if (!hasStorePermission(activeStore.role, "finance:view")) return
  const range = getFinanceDatePresetRange("30d")
  await Promise.allSettled([
    queryClient.prefetchQuery({
      queryKey: queryKeys.reconciliation(scope, {
        from: range.from,
        to: range.to,
      }),
      staleTime: QUERY_POLICIES.analytics.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          serverReads.getStoreReconciliation(activeStore.id, range)
        ),
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.paywayConfig(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() => serverReads.getStorePaywayConfig(activeStore.id)),
    }),
  ])
}

export async function prefetchTeamPage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  if (!hasStorePermission(activeStore.role, "team:view")) return
  await Promise.allSettled([
    queryClient.prefetchQuery({
      queryKey: queryKeys.members(scope),
      staleTime: QUERY_POLICIES.team.staleTime,
      queryFn: () => runQueryCall(() => serverReads.listMembers(activeStore.id)),
    }),
  ])
}

export async function prefetchBillingPage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  await Promise.allSettled([
    queryClient.prefetchQuery({
      queryKey: queryKeys.storeBilling(scope),
      staleTime: QUERY_POLICIES.orders.staleTime,
      queryFn: () =>
        runQueryCall(() => serverReads.getStoreBillingOverview(activeStore.id)),
    }),
  ])
}

export async function prefetchPaymentsSettingsPage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  if (!hasStorePermission(activeStore.role, "settings:payment")) return
  await Promise.allSettled([
    queryClient.prefetchQuery({
      queryKey: queryKeys.paywayConfig(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() => serverReads.getStorePaywayConfig(activeStore.id)),
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.storeQrAccounts(scope, {
        activeOnly: undefined,
        currency: undefined,
      }),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() => serverReads.listStoreQrAccounts(activeStore.id, {})),
    }),
  ])
}

export async function prefetchDeliverySettingsPage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  if (!hasStorePermission(activeStore.role, "settings:delivery")) return
  await Promise.allSettled([
    queryClient.prefetchQuery({
      queryKey: queryKeys.deliverySettings(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          serverReads.getStoreDeliverySettings(activeStore.id)
        ),
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.deliveryZones(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() => serverReads.listDeliveryZones(activeStore.id)),
    }),
  ])
}

export async function prefetchChannelsSettingsPage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  if (
    !hasStorePermission(activeStore.role, "settings:channels") &&
    !hasStorePermission(activeStore.role, "settings:bot")
  ) {
    return
  }
  await Promise.allSettled([
    queryClient.prefetchQuery({
      queryKey: queryKeys.channels(scope),
      staleTime: QUERY_POLICIES.channels.staleTime,
      queryFn: () =>
        runQueryCall(() => serverReads.listStoreChannels(activeStore.id)),
    }),
  ])
}

export async function prefetchQuickRepliesSettingsPage({
  queryClient,
  activeStore,
  scope,
}: MerchantPrefetchContext): Promise<void> {
  if (
    !hasStorePermission(activeStore.role, "inbox:reply") &&
    !hasStorePermission(activeStore.role, "settings:bot")
  ) {
    return
  }
  await Promise.allSettled([
    queryClient.prefetchQuery({
      queryKey: queryKeys.quickReplies(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() => serverReads.listQuickReplies(activeStore.id)),
    }),
  ])
}

export async function prefetchAdminLayoutQueries(options: {
  queryClient: QueryClient
  principalId: string
  role: PlatformRole
}): Promise<AdminScope> {
  const { queryClient, principalId, role } = options
  const adminScope = createAdminScope({ principalId })
  const tasks: Promise<unknown>[] = [
    queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.notifications(principalId, null, null),
      initialPageParam: undefined as number | undefined,
      staleTime: QUERY_POLICIES.notifications.staleTime,
      queryFn: ({ pageParam }) =>
        runQueryCall(() =>
          serverReads.listNotifications(
            pageParam !== undefined
              ? { beforeSeq: pageParam, limit: 20 }
              : { limit: 20 }
          )
        ),
      getNextPageParam: (lastPage) => {
        if (!lastPage.meta.hasMore || !lastPage.meta.nextCursor) return undefined
        const beforeSeq = Number(lastPage.meta.nextCursor)
        return Number.isInteger(beforeSeq) && beforeSeq > 0
          ? beforeSeq
          : undefined
      },
    }),
    queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.adminStores(adminScope, { limit: 100 }),
      initialPageParam: undefined as string | undefined,
      staleTime: QUERY_POLICIES.admin.staleTime,
      getNextPageParam: nextCursorPageParam,
      queryFn: ({ pageParam }) =>
        runQueryCall(() =>
          serverReads.listAdminStores({ cursor: pageParam, limit: 100 })
        ),
    }),
    queryClient.prefetchQuery({
      queryKey: queryKeys.adminKyc(adminScope),
      staleTime: QUERY_POLICIES.adminKyc.staleTime,
      queryFn: () => runQueryCall(() => serverReads.listAdminKyc()),
    }),
  ]

  if (hasPlatformPermission(role, "billing:read")) {
    tasks.push(
      queryClient.prefetchInfiniteQuery({
        queryKey: queryKeys.adminBillingSubmissions(adminScope, {
          status: "pending",
          limit: 100,
        }),
        initialPageParam: undefined as string | undefined,
        staleTime: QUERY_POLICIES.admin.staleTime,
        getNextPageParam: nextCursorPageParam,
        queryFn: ({ pageParam }) =>
          runQueryCall(() =>
            serverReads.listAdminBillingSubmissions({
              cursor: pageParam,
              status: "pending",
              limit: 100,
            })
          ),
      })
    )
  }

  await Promise.allSettled(tasks)
  return adminScope
}

export async function hydrateAdminOverview(children: React.ReactNode) {
  const session = await getCachedAdminSession()
  const adminScope = createAdminScope({ principalId: session.user.id })
  const queryClient = makeServerQueryClient()
  await Promise.allSettled([
    queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.adminAuditLogs(adminScope, { limit: 100 }),
      initialPageParam: undefined as string | undefined,
      staleTime: QUERY_POLICIES.admin.staleTime,
      getNextPageParam: nextCursorPageParam,
      queryFn: ({ pageParam }) =>
        runQueryCall(() =>
          serverReads.listAuditLogs({ cursor: pageParam, limit: 100 })
        ),
    }),
  ])
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      {children}
    </HydrationBoundary>
  )
}
