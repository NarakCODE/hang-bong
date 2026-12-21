"use client"

import type {
  MarkOrdersPrintedBody,
  OrderDocumentsBatchContextBody,
  SendOrderDocumentBody,
  UpdateStorePrintConfigBody,
} from "@hangbong/contracts"

import { clientReads } from "@/lib/api/client-reads"
import {
  getOrdersBatchDocumentContextAction,
  markOrdersPrintedAction,
  sendOrderDocumentAction,
  updateStorePrintSettingsAction,
} from "@/lib/api/orders"
import type { OrderStatus } from "@/lib/api/schemas"
import {
  impersonationCall,
  missingId,
  splitCall,
  type CallFields,
  type ReadScope,
} from "@/hooks/use-server-call"
import {
  useApiCursorQuery,
  useApiMutation,
  useApiQuery,
  useMerchantQueryScope,
} from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

type WithCall<T> = T & CallFields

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

export function useOrderDetail(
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
    queryKey: queryKeys.orderDetail(merchantScope, validOrderId),
    enabled,
    staleTime: QUERY_POLICIES.orders.staleTime,
    gcTime: QUERY_POLICIES.orders.gcTime,
    query: () =>
      storeId && validOrderId
        ? clientReads.getOrder(
            storeId,
            validOrderId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Order id")),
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

export function usePrintSettings(
  storeId?: string,
  scope?: ReadScope,
  options?: { enabled?: boolean }
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.printSettings(merchantScope),
    enabled: enabled && (options?.enabled ?? true),
    staleTime: QUERY_POLICIES.customers.staleTime,
    gcTime: QUERY_POLICIES.customers.gcTime,
    query: () =>
      storeId
        ? clientReads.getPrintSettings(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useUpdatePrintSettings(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<UpdateStorePrintConfigBody>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? updateStorePrintSettingsAction(storeId, body, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (updated, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        queryClient.setQueryData(queryKeys.printSettings(merchantScope), updated)
        void queryClient.invalidateQueries({
          queryKey: queryKeys.growthSettings(merchantScope),
        })
      },
    }
  )
}

export function useOrderDocumentContext(
  storeId?: string,
  orderId?: string,
  scope?: ReadScope & { enabled?: boolean }
) {
  const { scope: merchantScope, enabled: scopeReady } = useMerchantQueryScope(
    storeId,
    scope
  )
  const validOrderId = orderId?.trim() ?? ""
  const enabled =
    scopeReady && validOrderId.length > 0 && (scope?.enabled ?? true)
  return useApiQuery({
    queryKey: queryKeys.orderDocumentContext(merchantScope, validOrderId),
    enabled,
    staleTime: 30_000,
    gcTime: 120_000,
    query: () =>
      storeId && validOrderId
        ? clientReads.getOrderDocumentContext(
            storeId,
            validOrderId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Order id")),
  })
}

export function useMarkOrdersPrinted(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<MarkOrdersPrintedBody>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? markOrdersPrintedAction(storeId, body, {
            ...call,
            impersonationSessionId:
              call.impersonationSessionId ?? scope?.impersonationSessionId,
          })
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (_result, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        void queryClient.invalidateQueries({
          queryKey: queryKeys.orders(merchantScope),
        })
      },
    }
  )
}

export function useBatchOrderDocumentContext(
  storeId: string | undefined,
  scope?: ReadScope
) {
  return useApiMutation((input: WithCall<OrderDocumentsBatchContextBody>) => {
    const { body, call } = splitCall(input)
    return storeId
      ? getOrdersBatchDocumentContextAction(storeId, body, {
          ...call,
          impersonationSessionId:
            call.impersonationSessionId ?? scope?.impersonationSessionId,
        })
      : Promise.resolve(missingId("Store id"))
  })
}

export function useSendOrderDocument(
  storeId: string | undefined,
  scope?: ReadScope
) {
  return useApiMutation(
    (
      input: WithCall<SendOrderDocumentBody & { orderId: string }>
    ) => {
      const { body, call } = splitCall(input)
      const { orderId, ...rest } = body
      return storeId && orderId
        ? sendOrderDocumentAction(storeId, orderId, rest, {
            ...call,
            impersonationSessionId:
              call.impersonationSessionId ?? scope?.impersonationSessionId,
          })
        : Promise.resolve(missingId("Order id"))
    }
  )
}
