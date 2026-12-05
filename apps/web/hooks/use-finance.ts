"use client"

import {
  getStorePaywayConfig,
  getStoreReconciliation,
  listDeliveryZones,
} from "@/lib/api/finance"
import {
  impersonationCall,
  missingId,
  type ReadScope,
} from "@/hooks/use-server-call"
import { useApiQuery, useMerchantQueryScope } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

export function useStoreReconciliation(
  storeId?: string,
  range: { from?: string; to?: string } = {},
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  const from = range.from
  const to = range.to
  return useApiQuery({
    queryKey: queryKeys.reconciliation(merchantScope, { from, to }),
    enabled,
    staleTime: QUERY_POLICIES.analytics.staleTime,
    gcTime: QUERY_POLICIES.analytics.gcTime,
    query: () =>
      storeId
        ? getStoreReconciliation(
            storeId,
            { from, to },
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useStorePaywayConfig(storeId?: string, scope?: ReadScope) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.paywayConfig(merchantScope),
    enabled,
    staleTime: QUERY_POLICIES.storeSettings.staleTime,
    gcTime: QUERY_POLICIES.storeSettings.gcTime,
    query: () =>
      storeId
        ? getStorePaywayConfig(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useDeliveryZones(storeId?: string, scope?: ReadScope) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.deliveryZones(merchantScope),
    enabled,
    staleTime: QUERY_POLICIES.storeSettings.staleTime,
    gcTime: QUERY_POLICIES.storeSettings.gcTime,
    query: () =>
      storeId
        ? listDeliveryZones(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}
