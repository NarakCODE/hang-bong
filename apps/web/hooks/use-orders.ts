"use client"

import {
  cancelOrder,
  createStaffOrder,
  fulfillOrder,
  getOrder,
  getStoreAnalytics,
  listOrders,
  resendOrderDelivery,
  verifyOrderPayment,
} from "@/lib/api/orders"
import type { OrderStatus } from "@/lib/api/schemas"
import {
  impersonationCall,
  missingId,
  splitCall,
  useCursorQuery,
  useServerMutation,
  useServerQuery,
  type CallFields,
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
  const limit = scope?.limit
  const status = scope?.status
  return useCursorQuery({
    key: `orders:${storeId ?? ""}:${status ?? ""}:${limit ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    load: (cursor) =>
      storeId
        ? listOrders(
            storeId,
            { cursor, limit, status },
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useOrder(
  storeId?: string,
  orderId?: string,
  scope?: ReadScope
) {
  const session = scope?.impersonationSessionId ?? ""
  return useServerQuery({
    key: `order:${storeId ?? ""}:${orderId ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId && orderId),
    query: () =>
      storeId && orderId
        ? getOrder(
            storeId,
            orderId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Order id")),
  })
}

export function useCreateOrder(storeId: string) {
  return useServerMutation((input: Parameters<typeof createStaffOrder>[1]) =>
    createStaffOrder(storeId, input)
  )
}

export function useVerifyPayment(storeId: string) {
  return useServerMutation(
    (
      input: Parameters<typeof verifyOrderPayment>[2] & {
        orderId: string
      }
    ) => verifyOrderPayment(storeId, input.orderId, input)
  )
}

export function useFulfillOrder(storeId: string) {
  return useServerMutation(
    (input: Parameters<typeof fulfillOrder>[2] & { orderId: string }) =>
      fulfillOrder(storeId, input.orderId, input)
  )
}

export function useCancelOrder(storeId: string) {
  return useServerMutation((input: { orderId: string } & CallFields) =>
    cancelOrder(storeId, input.orderId, splitCall(input).call)
  )
}

export function useResendDelivery(storeId: string) {
  return useServerMutation((input: { orderId: string } & CallFields) =>
    resendOrderDelivery(storeId, input.orderId, splitCall(input).call)
  )
}
