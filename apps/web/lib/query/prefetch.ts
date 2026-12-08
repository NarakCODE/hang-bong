import type { QueryClient } from "@tanstack/react-query"

import { clientReads } from "@/lib/api/client-reads"
import { getFinanceDatePresetRange } from "@/lib/finance-helpers"
import { hasStorePermission, type StoreRole } from "@/lib/hangbong-types"
import { runQueryCall } from "@/lib/query/api-result"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"
import { isMerchantScopeReady, type MerchantScope } from "@/lib/query/scope"

export function prefetchDashboardRoute(options: {
  href: string
  queryClient: QueryClient
  scope: MerchantScope
  role: StoreRole
  hasImpersonation?: boolean
}): void {
  const { href, queryClient, scope, role, hasImpersonation } = options
  if (!isMerchantScopeReady(scope)) return

  const call = scope.impersonationScope
    ? { impersonationSessionId: scope.impersonationScope }
    : undefined
  const can = (permission: Parameters<typeof hasStorePermission>[1]) =>
    Boolean(hasImpersonation) || hasStorePermission(role, permission)
  const route = href.split("?")[0] ?? href

  if (route === "/dashboard") {
    if (can("analytics:view")) {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.analytics(scope, "today"),
        staleTime: QUERY_POLICIES.analytics.staleTime,
        queryFn: () =>
          runQueryCall(() =>
            clientReads.getStoreAnalytics(scope.storeId, "today", call)
          ),
      })
    }
    if (can("inbox:view")) {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.channels(scope),
        staleTime: QUERY_POLICIES.channels.staleTime,
        queryFn: () =>
          runQueryCall(() =>
            clientReads.listStoreChannels(
              scope.storeId,
              scope.impersonationScope ?? undefined
            )
          ),
      })
    }
    return
  }

  if (route === "/dashboard/products" && can("catalog:view")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.productPage(scope, {
        page: 1,
        limit: 10,
        q: "",
        status: "all",
      }),
      staleTime: QUERY_POLICIES.catalog.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.listProducts(
            scope.storeId,
            { page: 1, limit: 10, status: "all" },
            call
          )
        ),
    })
    void queryClient.prefetchQuery({
      queryKey: queryKeys.categories(scope),
      staleTime: QUERY_POLICIES.categories.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.listCategories(scope.storeId, call)),
    })
    return
  }

  if (route === "/dashboard/categories" && can("catalog:view")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.categories(scope),
      staleTime: QUERY_POLICIES.categories.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.listCategories(scope.storeId, call)),
    })
    return
  }

  const nextPageParam = (lastPage: {
    meta: { hasMore: boolean; nextCursor?: string | null }
  }) =>
    lastPage.meta.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined

  if (route === "/dashboard/orders" && can("orders:view")) {
    void queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.orderInfinite(scope, { limit: 100 }),
      initialPageParam: undefined as string | undefined,
      staleTime: QUERY_POLICIES.orders.staleTime,
      getNextPageParam: nextPageParam,
      queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
        runQueryCall(() =>
          clientReads.listOrders(
            scope.storeId,
            { cursor: pageParam, limit: 100 },
            call
          )
        ),
    })
    return
  }

  if (route === "/dashboard/inbox" && can("inbox:view")) {
    void queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.conversations(scope, { limit: 30 }),
      initialPageParam: undefined as string | undefined,
      staleTime: QUERY_POLICIES.conversations.staleTime,
      getNextPageParam: nextPageParam,
      queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
        runQueryCall(() =>
          clientReads.listConversations(
            scope.storeId,
            { cursor: pageParam, limit: 30 },
            scope.impersonationScope ?? undefined
          )
        ),
    })
    void queryClient.prefetchQuery({
      queryKey: queryKeys.channels(scope),
      staleTime: QUERY_POLICIES.channels.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.listStoreChannels(
            scope.storeId,
            scope.impersonationScope ?? undefined
          )
        ),
    })
    return
  }

  if (route === "/dashboard/finance" && can("finance:view")) {
    const range = getFinanceDatePresetRange("30d")
    void queryClient.prefetchQuery({
      queryKey: queryKeys.reconciliation(scope, {
        from: range.from,
        to: range.to,
      }),
      staleTime: QUERY_POLICIES.analytics.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.getStoreReconciliation(scope.storeId, range, call)
        ),
    })
    void queryClient.prefetchQuery({
      queryKey: queryKeys.paywayConfig(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.getStorePaywayConfig(scope.storeId, call)),
    })
    return
  }

  if (
    (route === "/dashboard/team" || route === "/settings/team") &&
    can("team:view")
  ) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.members(scope),
      staleTime: QUERY_POLICIES.team.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.listMembers(scope.storeId, call)),
    })
    return
  }

  if (route === "/dashboard/billing" || route === "/settings/billing") {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.storeBilling(scope),
      staleTime: QUERY_POLICIES.orders.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.getStoreBillingOverview(scope.storeId, call)
        ),
    })
    return
  }

  if (route === "/settings/payments" && can("settings:payment")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.paywayConfig(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.getStorePaywayConfig(scope.storeId, call)),
    })
    void queryClient.prefetchQuery({
      queryKey: queryKeys.storeQrAccounts(scope, {
        activeOnly: undefined,
        currency: undefined,
      }),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.listStoreQrAccounts(scope.storeId, {}, call)
        ),
    })
    return
  }

  if (route === "/settings/delivery" && can("settings:delivery")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.deliverySettings(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.getStoreDeliverySettings(scope.storeId, call)
        ),
    })
    void queryClient.prefetchQuery({
      queryKey: queryKeys.deliveryZones(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.listDeliveryZones(scope.storeId, call)),
    })
    return
  }

  if (
    route === "/settings/channels" &&
    (can("settings:channels") || can("settings:bot"))
  ) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.channels(scope),
      staleTime: QUERY_POLICIES.channels.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.listStoreChannels(
            scope.storeId,
            scope.impersonationScope ?? undefined
          )
        ),
    })
    return
  }

  if (
    route === "/settings/quick-replies" &&
    (can("inbox:reply") || can("settings:bot"))
  ) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.quickReplies(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.listQuickReplies(
            scope.storeId,
            scope.impersonationScope ?? undefined
          )
        ),
    })
  }
}
