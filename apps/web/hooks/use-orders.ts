"use client"

import { clientReads } from "@/lib/api/client-reads"
import type { OrderStatus } from "@/lib/api/schemas"
import {
  impersonationCall,
  missingId,
  type ReadScope,
} from "@/hooks/use-server-call"
import {
  useApiCursorQuery,
  useApiQuery,
  useMerchantQueryScope,
} from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

type OrderListScope = ReadScope & {
  status?: OrderStatus
  limit?: number
}

export function useStoreAnalytics(
  storeId?: string,
  range: "today" | "7d" | "30d" = "today",
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.analytics(merchantScope, range),
    enabled,
    staleTime: QUERY_POLICIES.analytics.staleTime,
    gcTime: QUERY_POLICIES.analytics.gcTime,
    keepPreviousScope: merchantScope,
    query: () =>
      storeId
        ? clientReads.getStoreAnalytics(
            storeId,
            range,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useOrders(storeId?: string, scope?: OrderListScope) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  const status = scope?.status
  const limit = scope?.limit
  return useApiCursorQuery({
    queryKey: queryKeys.orderInfinite(merchantScope, { status, limit }),
    enabled,
    staleTime: QUERY_POLICIES.orders.staleTime,
    gcTime: QUERY_POLICIES.orders.gcTime,
    load: (cursor) =>
      storeId
        ? clientReads.listOrders(
            storeId,
            { cursor, limit, status },
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useOrderTransactions(
  storeId?: string,
  orderId?: string,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled: scopeReady } = useMerchantQueryScope(
    storeId,
    scope
  )
  const validOrderId = orderId?.trim() ?? ""
  const enabled = scopeReady && validOrderId.length > 0
  return useApiQuery({
    queryKey: queryKeys.orderTransactions(merchantScope, validOrderId),
    enabled,
    staleTime: QUERY_POLICIES.orders.staleTime,
    gcTime: QUERY_POLICIES.orders.gcTime,
    query: () =>
      storeId && validOrderId
        ? clientReads.listOrderTransactions(
            storeId,
            validOrderId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Order id")),
  })
}
