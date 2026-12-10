"use client"

import { useQueryClient } from "@tanstack/react-query"
import type { SubscriptionSubmissionStatus } from "@hangbong/contracts"

import {
  impersonationCall,
  missingId,
  type ReadScope,
} from "@/hooks/use-server-call"
import { clientReads } from "@/lib/api/client-reads"
import {
  useAdminQueryScope,
  useApiCursorQuery,
  useApiQuery,
  useMerchantQueryScope,
} from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

export function useStoreBilling(storeId?: string, scope?: ReadScope) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.storeBilling(merchantScope),
    enabled,
    staleTime: QUERY_POLICIES.orders.staleTime,
    gcTime: QUERY_POLICIES.orders.gcTime,
    query: () =>
      storeId
        ? clientReads.getStoreBillingOverview(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useInvalidateStoreBilling(
  storeId?: string,
  scope?: ReadScope
) {
  const queryClient = useQueryClient()
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.storeBilling(merchantScope),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.store(merchantScope),
      }),
    ])
  }
}

export function useAdminPlatformQrs(scope?: ReadScope) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  return useApiQuery({
    queryKey: queryKeys.adminPlatformQrs(adminScope),
    enabled,
    staleTime: QUERY_POLICIES.adminConfig.staleTime,
    gcTime: QUERY_POLICIES.adminConfig.gcTime,
    query: () =>
      clientReads.listAdminPlatformQrAccounts(
        undefined,
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
}

export function useAdminSubscriptionPlans(scope?: ReadScope) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  return useApiQuery({
    queryKey: queryKeys.adminPlans(adminScope),
    enabled,
    staleTime: QUERY_POLICIES.adminConfig.staleTime,
    gcTime: QUERY_POLICIES.adminConfig.gcTime,
    query: () =>
      clientReads.listAdminSubscriptionPlans(
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
}

export function useAdminBillingSubmissions(
  scope?: ReadScope & {
    status?: SubscriptionSubmissionStatus
    storeId?: string
    limit?: number
  }
) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  const status = scope?.status
  const storeId = scope?.storeId
  const limit = scope?.limit
  return useApiCursorQuery({
    queryKey: queryKeys.adminBillingSubmissions(adminScope, {
      status,
      storeId,
      limit,
    }),
    enabled,
    staleTime: QUERY_POLICIES.admin.staleTime,
    gcTime: QUERY_POLICIES.admin.gcTime,
    keepPreviousScope: adminScope,
    load: (cursor) =>
      clientReads.listAdminBillingSubmissions(
        { cursor, limit, status, storeId },
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
}

export function useAdminPlatformRevenue(
  scope?: ReadScope & { from?: string; to?: string }
) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  const from = scope?.from
  const to = scope?.to
  return useApiQuery({
    queryKey: queryKeys.adminPlatformRevenue(adminScope, { from, to }),
    enabled,
    staleTime: QUERY_POLICIES.admin.staleTime,
    gcTime: QUERY_POLICIES.admin.gcTime,
    keepPreviousScope: adminScope,
    query: () =>
      clientReads.getAdminPlatformRevenue(
        { from, to },
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
}
