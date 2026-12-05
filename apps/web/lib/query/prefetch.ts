import type { QueryClient } from "@tanstack/react-query"

import { listCategories, listProducts } from "@/lib/api/catalog"
import { listConversations } from "@/lib/api/inbox"
import { getStoreAnalytics, listOrders } from "@/lib/api/orders"
import { listMembers } from "@/lib/api/team"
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
          listProducts(
            scope.storeId,
            { page: 1, limit: 10, status: "all" },
            call
          )
        ),
    })
    void queryClient.prefetchQuery({
      queryKey: queryKeys.categories(scope),
      staleTime: QUERY_POLICIES.categories.staleTime,
      queryFn: () => runQueryCall(() => listCategories(scope.storeId, call)),
    })
    return
  }

  if (route === "/dashboard/categories" && can("catalog:view")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.categories(scope),
      staleTime: QUERY_POLICIES.categories.staleTime,
      queryFn: () => runQueryCall(() => listCategories(scope.storeId, call)),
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
          listOrders(scope.storeId, { cursor: pageParam, limit: 100 }, call)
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
          listConversations(
            scope.storeId,
            { cursor: pageParam, limit: 30 },
            scope.impersonationScope ?? undefined
          )
        ),
    })
    return
  }

  if (route === "/dashboard/analytics" && can("analytics:view")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.analytics(scope, "today"),
      staleTime: QUERY_POLICIES.analytics.staleTime,
      queryFn: () =>
        runQueryCall(() => getStoreAnalytics(scope.storeId, "today", call)),
    })
    return
  }

  if (route === "/dashboard/team" && can("team:view")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.members(scope),
      staleTime: QUERY_POLICIES.team.staleTime,
      queryFn: () => runQueryCall(() => listMembers(scope.storeId, call)),
    })
  }
}
