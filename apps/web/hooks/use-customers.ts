"use client"

import type {
  CreateCustomerLabelBody,
  CustomerLabelDto,
  CustomerListQuery,
  CustomerStatusFilter,
  CustomerSummaryDto,
  UpdateCustomerBody,
  UpdateCustomerLabelBody,
} from "@hangbong/contracts"

import { clientReads } from "@/lib/api/client-reads"
import { sortLabels } from "@/lib/customer-labels"
import {
  createCustomerLabel,
  deleteCustomerLabel,
  updateCustomerLabel,
  updateStoreCustomer,
} from "@/lib/api/customers"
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
  labelId?: string
}

export function useCustomers(
  storeId: string | undefined,
  query: CustomerPageQuery,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(
    storeId,
    scope
  )
  const { page, limit, q, status, provider, labelId } = query
  return useApiQuery({
    queryKey: queryKeys.customerPage(merchantScope, {
      page,
      limit,
      q,
      status,
      ...(provider ? { provider } : {}),
      ...(labelId ? { labelId } : {}),
    }),
    enabled,
    staleTime: QUERY_POLICIES.customers.staleTime,
    gcTime: QUERY_POLICIES.customers.gcTime,
    keepPreviousScope: merchantScope,
    query: () =>
      storeId
        ? clientReads.listCustomers(
            storeId,
            { page, limit, q: q || undefined, status, provider, labelId },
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
  const { scope: merchantScope, enabled } = useMerchantQueryScope(
    storeId,
    scope
  )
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
        // Rows show the change at once instead of flashing back until refetch.
        queryClient.setQueriesData<{ data: CustomerSummaryDto[] }>(
          { queryKey: [...queryKeys.customers(merchantScope), "page"] },
          (current) =>
            current && {
              ...current,
              data: current.data.map((customer) =>
                customer.id === updated.id
                  ? { ...customer, ...updated }
                  : customer
              ),
            }
        )
        void queryClient.invalidateQueries({
          queryKey: queryKeys.customers(merchantScope),
        })
      },
    }
  )
}

export function useCustomerLabels(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(
    storeId,
    scope
  )
  return useApiQuery({
    queryKey: queryKeys.customerLabels(merchantScope),
    enabled,
    staleTime: QUERY_POLICIES.customers.staleTime,
    gcTime: QUERY_POLICIES.customers.gcTime,
    query: () =>
      storeId
        ? clientReads.listCustomerLabels(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useCreateCustomerLabel(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<CreateCustomerLabelBody>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? createCustomerLabel(storeId, body, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (created, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        queryClient.setQueryData<CustomerLabelDto[]>(
          queryKeys.customerLabels(merchantScope),
          (current) => (current ? sortLabels([...current, created]) : current)
        )
        void queryClient.invalidateQueries({
          queryKey: queryKeys.customers(merchantScope),
        })
      },
    }
  )
}

export function useUpdateCustomerLabel(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<{ labelId: string; patch: UpdateCustomerLabelBody }>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? updateCustomerLabel(storeId, body.labelId, body.patch, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (updated, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        queryClient.setQueryData<CustomerLabelDto[]>(
          queryKeys.customerLabels(merchantScope),
          (current) =>
            current
              ? sortLabels(
                  current.map((label) =>
                    label.id === updated.id ? updated : label
                  )
                )
              : current
        )
        void queryClient.invalidateQueries({
          queryKey: queryKeys.customers(merchantScope),
        })
      },
    }
  )
}

export function useDeleteCustomerLabel(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<{ labelId: string }>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? deleteCustomerLabel(storeId, body.labelId, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (deleted, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        queryClient.setQueryData<CustomerLabelDto[]>(
          queryKeys.customerLabels(merchantScope),
          (current) => current?.filter((label) => label.id !== deleted.id)
        )
        void queryClient.invalidateQueries({
          queryKey: queryKeys.customers(merchantScope),
        })
      },
    }
  )
}
