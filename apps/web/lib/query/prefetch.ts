import type { QueryClient } from "@tanstack/react-query"

import { hasPlatformPermission, type PlatformRole } from "@/lib/admin-types"
import { clientReads } from "@/lib/api/client-reads"
import { getFinanceDatePresetRange } from "@/lib/finance-helpers"
import { hasStorePermission, type StoreRole } from "@/lib/hangbong-types"
import { rawMembershipToStoreMembership } from "@/lib/models/membership"
import { runQueryCall } from "@/lib/query/api-result"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"
import {
  isAdminScopeReady,
  isMerchantScopeReady,
  type AdminScope,
  type MerchantScope,
} from "@/lib/query/scope"

const nextCursorPageParam = (lastPage: {
  meta: { hasMore: boolean; nextCursor?: string | null }
}) =>
  lastPage.meta.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined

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
    const query = href.split("?")[1] ?? ""
    const params = new URLSearchParams(query)
    if (params.get("tab") === "finance") {
      if (can("finance:view")) {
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
            runQueryCall(() =>
              clientReads.getStorePaywayConfig(scope.storeId, call)
            ),
        })
      }
      return
    }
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

  if (route === "/dashboard/live" && (can("orders:view") || can("catalog:edit"))) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.liveSessions(scope),
      staleTime: QUERY_POLICIES.orders.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.listLiveSessions(scope.storeId, { limit: 20 }, call)
        ),
    })
    return
  }

  if (route === "/dashboard/orders" && can("orders:view")) {
    void queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.orderInfinite(scope, { limit: 100 }),
      initialPageParam: undefined as string | undefined,
      staleTime: QUERY_POLICIES.orders.staleTime,
      getNextPageParam: nextCursorPageParam,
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

  if (route === "/dashboard/customers" && can("customers:view")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.customerPage(scope, {
        page: 1,
        limit: 20,
        q: "",
        status: "active",
      }),
      staleTime: QUERY_POLICIES.customers.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.listCustomers(
            scope.storeId,
            { page: 1, limit: 20, status: "active" },
            call
          )
        ),
    })
    void queryClient.prefetchQuery({
      queryKey: queryKeys.customerLabels(scope),
      staleTime: QUERY_POLICIES.customers.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.listCustomerLabels(scope.storeId, call)),
    })
    return
  }

  if (route === "/dashboard/broadcasts" && can("broadcasts:view")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.broadcastPage(scope, {
        page: 1,
        limit: 20,
        q: "",
      }),
      staleTime: QUERY_POLICIES.customers.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.listBroadcasts(
            scope.storeId,
            { page: 1, limit: 20 },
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
      getNextPageParam: nextCursorPageParam,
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

  if (route === "/dashboard/team" && can("team:view")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.members(scope),
      staleTime: QUERY_POLICIES.team.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.listMembers(scope.storeId, call)),
    })
    void queryClient.prefetchQuery({
      queryKey: queryKeys.invitations(scope),
      staleTime: QUERY_POLICIES.team.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.listInvitations(scope.storeId, call)),
    })
    return
  }

  if (route === "/dashboard/stores") {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.myStores(scope.principalId),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: async () => {
        const raw = await runQueryCall(() => clientReads.listMyStores(call))
        return raw.map(rawMembershipToStoreMembership)
      },
    })
    return
  }

  if (route === "/settings/billing") {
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

  if (route === "/dashboard/automation") {
    if (can("builder:edit")) {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.growthSettings(scope),
        staleTime: QUERY_POLICIES.customers.staleTime,
        queryFn: () =>
          runQueryCall(() => clientReads.getGrowthSettings(scope.storeId, call)),
      })
    }
    if (can("inbox:view") || can("inbox:reply") || can("settings:bot")) {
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
    return
  }

  if (route === "/dashboard/auto-replies" && can("builder:edit")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.growthSettings(scope),
      staleTime: QUERY_POLICIES.customers.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.getGrowthSettings(scope.storeId, call)),
    })
    return
  }

  if (route === "/settings/developer" && can("webhooks:manage")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.storeWebhooks(scope),
      staleTime: QUERY_POLICIES.customers.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.listStoreWebhooks(scope.storeId, call)),
    })
    return
  }

  if (route === "/dashboard/customers/labels" && can("customers:view")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.customerLabels(scope),
      staleTime: QUERY_POLICIES.customers.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.listCustomerLabels(scope.storeId, call)),
    })
    return
  }

  if (route === "/dashboard/marketing") {
    if (can("catalog:view")) {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.captionDrafts(scope),
        staleTime: QUERY_POLICIES.catalog.staleTime,
        queryFn: () =>
          runQueryCall(() => clientReads.listCaptionDrafts(scope.storeId, call)),
      })
    }
    if (can("broadcasts:view")) {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.broadcastPage(scope, {
          page: 1,
          limit: 20,
          q: "",
        }),
        staleTime: QUERY_POLICIES.customers.staleTime,
        queryFn: () =>
          runQueryCall(() =>
            clientReads.listBroadcasts(
              scope.storeId,
              { page: 1, limit: 20 },
              call
            )
          ),
      })
    }
    return
  }

  if (route === "/dashboard/posts" && can("catalog:view")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.captionDrafts(scope),
      staleTime: QUERY_POLICIES.catalog.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.listCaptionDrafts(scope.storeId, call)),
    })
    return
  }

  if (route === "/settings/printing" && can("settings:delivery")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.printSettings(scope),
      staleTime: QUERY_POLICIES.storeSettings.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.getPrintSettings(scope.storeId, call)),
    })
    return
  }

  if (
    route === "/dashboard/quick-replies" &&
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

export function prefetchAdminRoute(options: {
  href: string
  queryClient: QueryClient
  scope: AdminScope
  role: PlatformRole
}): void {
  const { href, queryClient, scope, role } = options
  if (!isAdminScopeReady(scope)) return

  const call = scope.impersonationScope
    ? { impersonationSessionId: scope.impersonationScope }
    : undefined
  const can = (permission: Parameters<typeof hasPlatformPermission>[1]) =>
    hasPlatformPermission(role, permission)
  const route = href.split("?")[0] ?? href

  if (route === "/admin" || route === "/admin/stores") {
    if (can("stores:read")) {
      void queryClient.prefetchInfiniteQuery({
        queryKey: queryKeys.adminStores(scope, { limit: 100 }),
        initialPageParam: undefined as string | undefined,
        staleTime: QUERY_POLICIES.admin.staleTime,
        getNextPageParam: nextCursorPageParam,
        queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
          runQueryCall(() =>
            clientReads.listAdminStores({ cursor: pageParam, limit: 100 }, call)
          ),
      })
    }
    if (route === "/admin") {
      if (can("stores:read")) {
        void queryClient.prefetchQuery({
          queryKey: queryKeys.adminOverview(scope),
          staleTime: QUERY_POLICIES.admin.staleTime,
          queryFn: () => runQueryCall(() => clientReads.getAdminOverview(call)),
        })
        void queryClient.prefetchQuery({
          queryKey: queryKeys.adminKyc(scope),
          staleTime: QUERY_POLICIES.adminKyc.staleTime,
          queryFn: () => runQueryCall(() => clientReads.listAdminKyc(call)),
        })
      }
      if (can("audit:read")) {
        void queryClient.prefetchInfiniteQuery({
          queryKey: queryKeys.adminAuditLogs(scope, { limit: 100 }),
          initialPageParam: undefined as string | undefined,
          staleTime: QUERY_POLICIES.admin.staleTime,
          getNextPageParam: nextCursorPageParam,
          queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
            runQueryCall(() =>
              clientReads.listAuditLogs({ cursor: pageParam, limit: 100 }, call)
            ),
        })
      }
      if (can("users:manage")) {
        void queryClient.prefetchInfiniteQuery({
          queryKey: queryKeys.adminUsers(scope, { status: "pending", limit: 100 }),
          initialPageParam: undefined as string | undefined,
          staleTime: QUERY_POLICIES.admin.staleTime,
          getNextPageParam: nextCursorPageParam,
          queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
            runQueryCall(() =>
              clientReads.listAdminUsers(
                { cursor: pageParam, status: "pending", limit: 100 },
                call
              )
            ),
        })
      }
    }
    return
  }

  if (route === "/admin/approvals" && can("users:manage")) {
    void queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.adminUsers(scope, { status: "pending", limit: 50 }),
      initialPageParam: undefined as string | undefined,
      staleTime: QUERY_POLICIES.admin.staleTime,
      getNextPageParam: nextCursorPageParam,
      queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
        runQueryCall(() =>
          clientReads.listAdminUsers(
            { cursor: pageParam, status: "pending", limit: 50 },
            call
          )
        ),
    })
    return
  }

  if (route === "/admin/kyc" && can("stores:read")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.adminKyc(scope),
      staleTime: QUERY_POLICIES.adminKyc.staleTime,
      queryFn: () => runQueryCall(() => clientReads.listAdminKyc(call)),
    })
    return
  }

  if (route === "/admin/billing" && can("billing:read")) {
    void queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.adminBillingSubmissions(scope, {
        status: "pending",
        limit: 50,
      }),
      initialPageParam: undefined as string | undefined,
      staleTime: QUERY_POLICIES.admin.staleTime,
      getNextPageParam: nextCursorPageParam,
      queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
        runQueryCall(() =>
          clientReads.listAdminBillingSubmissions(
            { cursor: pageParam, status: "pending", limit: 50 },
            call
          )
        ),
    })
    void queryClient.prefetchQuery({
      queryKey: queryKeys.adminPlatformQrs(scope),
      staleTime: QUERY_POLICIES.adminConfig.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.listAdminPlatformQrAccounts(undefined, call)
        ),
    })
    void queryClient.prefetchQuery({
      queryKey: queryKeys.adminPlans(scope),
      staleTime: QUERY_POLICIES.adminConfig.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.listAdminSubscriptionPlans(call)),
    })
    return
  }

  if (route === "/admin/system" && can("stores:read")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.adminDeadLetterOutbox(scope, { limit: 50 }),
      staleTime: QUERY_POLICIES.admin.staleTime,
      queryFn: () =>
        runQueryCall(() =>
          clientReads.listAdminDeadLetterOutbox({ limit: 50 }, call)
        ),
    })
    return
  }

  if (route === "/admin/country-access" && can("audit:read")) {
    void queryClient.prefetchQuery({
      queryKey: queryKeys.adminCountryAccess(scope),
      staleTime: QUERY_POLICIES.adminConfig.staleTime,
      queryFn: () =>
        runQueryCall(() => clientReads.getAdminCountryAccess(call)),
    })
    return
  }

  if (route === "/admin/audit-logs" && can("audit:read")) {
    void queryClient.prefetchInfiniteQuery({
      queryKey: queryKeys.adminAuditLogs(scope, { limit: 100 }),
      initialPageParam: undefined as string | undefined,
      staleTime: QUERY_POLICIES.admin.staleTime,
      getNextPageParam: nextCursorPageParam,
      queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
        runQueryCall(() =>
          clientReads.listAuditLogs({ cursor: pageParam, limit: 100 }, call)
        ),
    })
  }
}
