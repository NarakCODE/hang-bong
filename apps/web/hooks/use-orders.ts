"use client"

import { getStoreAnalytics, listOrders } from "@/lib/api/orders"
import type { OrderStatus } from "@/lib/api/schemas"
import {
  impersonationCall,
  missingId,
  useCursorQuery,
  useServerQuery,
  type ReadScope,
} from "@/hooks/use-server-call"

type OrderListScope = ReadScope & {
  status?: OrderStatus
  limit?: number
}

export function useStoreAnalytics(
  storeId?: string,
  range: "today" | "7d" | "30d" = "today",
  scope?: ReadScope
) {
  const session = scope?.impersonationSessionId ?? ""
  return useServerQuery({
    key: `analytics:${storeId ?? ""}:${range}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    query: () =>
      storeId
        ? getStoreAnalytics(
            storeId,
            range,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useOrders(storeId?: string, scope?: OrderListScope) {
  const session = scope?.impersonationSessionId ?? ""
  const status = scope?.status ?? ""
  const limit = scope?.limit
  return useCursorQuery({
    key: `orders:${storeId ?? ""}:${status}:${limit ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    load: (cursor) =>
      storeId
        ? listOrders(
            storeId,
            { cursor, limit, status: scope?.status },
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}
