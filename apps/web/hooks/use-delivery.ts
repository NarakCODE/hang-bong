"use client"

import { useQueryClient } from "@tanstack/react-query"

import {
  impersonationCall,
  missingId,
  type ReadScope,
} from "@/hooks/use-server-call"
import { clientReads } from "@/lib/api/client-reads"
import { useApiQuery, useMerchantQueryScope } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

export function useDeliverySettings(storeId?: string, scope?: ReadScope) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.deliverySettings(merchantScope),
    enabled,
    staleTime: QUERY_POLICIES.storeSettings.staleTime,
    gcTime: QUERY_POLICIES.storeSettings.gcTime,
    query: () =>
      storeId
        ? clientReads.getStoreDeliverySettings(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useInvalidateDeliveryQueries(
  storeId?: string,
  scope?: ReadScope
) {
  const queryClient = useQueryClient()
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.deliverySettings(merchantScope),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.deliveryZones(merchantScope),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.store(merchantScope),
      }),
    ])
  }
}
