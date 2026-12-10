"use client"

import type {
  CustomerListQuery,
  CustomerStatusFilter,
  UpdateCustomerBody,
} from "@hangbong/contracts"

import { clientReads } from "@/lib/api/client-reads"
import { updateStoreCustomer } from "@/lib/api/customers"
import {
  impersonationCall,
  missingId,
  splitCall,
  type CallFields,
  type ReadScope,
} from "@/hooks/use-server-call"
import {
  useApiMutation,
  useApiQuery,
  useMerchantQueryScope,
} from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

type WithCall<T> = T & CallFields

export type CustomerPageQuery = {
  page: number
  limit: number
  q: string
  status: CustomerStatusFilter
  provider?: CustomerListQuery["provider"]
}

export function useCustomers(
  storeId: string | undefined,
  query: CustomerPageQuery,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  const { page, limit, q, status, provider } = query
  return useApiQuery({
    queryKey: queryKeys.customerPage(merchantScope, {
      page,
      limit,
      q,
      status,
      ...(provider ? { provider } : {}),
    }),
    enabled,
    staleTime: QUERY_POLICIES.customers.staleTime,
    gcTime: QUERY_POLICIES.customers.gcTime,
    keepPreviousScope: merchantScope,
    query: () =>
      storeId
        ? clientReads.listCustomers(
            storeId,
            { page, limit, q: q || undefined, status, provider },
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useCustomerDetail(
  storeId: string | undefined,
  customerId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.customerDetail(merchantScope, customerId ?? ""),
    enabled: enabled && Boolean(customerId),
    staleTime: QUERY_POLICIES.customers.staleTime,
    gcTime: QUERY_POLICIES.customers.gcTime,
    query: () =>
      storeId && customerId
        ? clientReads.getCustomer(
            storeId,
            customerId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Customer id")),
  })
}

export function useUpdateCustomer(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<{ customerId: string; patch: UpdateCustomerBody }>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? updateStoreCustomer(storeId, body.customerId, body.patch, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (updated, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        queryClient.setQueryData(
          queryKeys.customerDetail(merchantScope, updated.id),
          updated
        )
        void queryClient.invalidateQueries({
          queryKey: queryKeys.customers(merchantScope),
        })
      },
    }
  )
}
