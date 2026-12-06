"use client"

import { useQueryClient } from "@tanstack/react-query"

import {
  impersonationCall,
  missingId,
  type ReadScope,
} from "@/hooks/use-server-call"
import {
  listOrderPaymentProofs,
  listStoreQrAccounts,
} from "@/lib/api/manual-qr"
import { useApiQuery, useMerchantQueryScope } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

export function useStoreQrAccounts(
  storeId?: string,
  options?: ReadScope & { activeOnly?: boolean; currency?: "USD" | "KHR" }
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(
    storeId,
    options
  )
  const activeOnly = options?.activeOnly
  const currency = options?.currency
  return useApiQuery({
    queryKey: queryKeys.storeQrAccounts(merchantScope, {
      activeOnly,
      currency,
    }),
    enabled,
    staleTime: QUERY_POLICIES.storeSettings.staleTime,
    gcTime: QUERY_POLICIES.storeSettings.gcTime,
    query: () =>
      storeId
        ? listStoreQrAccounts(
            storeId,
            { activeOnly, currency },
            impersonationCall(options?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useOrderPaymentProofs(
  storeId: string | undefined,
  orderId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, {
    ...scope,
    enabled: Boolean(scope?.enabled ?? true) && Boolean(orderId),
  })
  return useApiQuery({
    queryKey: queryKeys.orderProofs(merchantScope, orderId ?? ""),
    enabled,
    staleTime: QUERY_POLICIES.orders.staleTime,
    gcTime: QUERY_POLICIES.orders.gcTime,
    query: () =>
      storeId && orderId
        ? listOrderPaymentProofs(
            storeId,
            orderId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Order id")),
  })
}

export function useInvalidateManualQrQueries(
  storeId?: string,
  scope?: ReadScope
) {
  const queryClient = useQueryClient()
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.merchantStore(merchantScope), "qr-accounts"],
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.store(merchantScope),
      }),
    ])
  }
}
