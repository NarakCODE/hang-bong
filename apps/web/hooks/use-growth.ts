"use client"

import type {
  ApplyBotFlowTemplateBody,
  CreateStoreWebhookBody,
  UpdateStoreGrowthConfigBody,
  UpdateStoreWebhookBody,
} from "@hangbong/contracts"

import { clientReads } from "@/lib/api/client-reads"
import {
  applyBotFlowTemplateAction,
  createStoreWebhookAction,
  deleteStoreWebhookAction,
  sendTestStoreWebhookAction,
  updateStoreGrowthSettingsAction,
  updateStoreWebhookAction,
} from "@/lib/api/growth"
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

export function useGrowthSettings(
  storeId: string | undefined,
  scope?: ReadScope,
  options?: { enabled?: boolean }
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.growthSettings(merchantScope),
    enabled: enabled && (options?.enabled ?? true),
    staleTime: QUERY_POLICIES.customers.staleTime,
    gcTime: QUERY_POLICIES.customers.gcTime,
    query: () =>
      storeId
        ? clientReads.getGrowthSettings(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useUpdateGrowthSettings(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<UpdateStoreGrowthConfigBody>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? updateStoreGrowthSettingsAction(storeId, body, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (updated, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        queryClient.setQueryData(queryKeys.growthSettings(merchantScope), updated)
        void queryClient.invalidateQueries({
          queryKey: queryKeys.printSettings(merchantScope),
        })
      },
    }
  )
}

export function useApplyBotFlowTemplate(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<ApplyBotFlowTemplateBody>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? applyBotFlowTemplateAction(storeId, body, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (updated, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        queryClient.setQueryData(queryKeys.growthSettings(merchantScope), updated)
        void queryClient.invalidateQueries({
          queryKey: queryKeys.merchantStore(merchantScope),
        })
      },
    }
  )
}

export function useCustomerAcquisition(
  storeId: string | undefined,
  scope?: ReadScope,
  options?: { enabled?: boolean }
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.customerAcquisition(merchantScope),
    enabled: enabled && (options?.enabled ?? true),
    staleTime: QUERY_POLICIES.customers.staleTime,
    gcTime: QUERY_POLICIES.customers.gcTime,
    query: () =>
      storeId
        ? clientReads.getCustomerAcquisition(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export const CHANNEL_POSTS_PAGE_SIZE = 10

export function useChannelPosts(
  storeId: string | undefined,
  page: number,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.channelPosts(merchantScope, page),
    enabled,
    keepPreviousScope: merchantScope,
    staleTime: QUERY_POLICIES.orders.staleTime,
    gcTime: QUERY_POLICIES.orders.gcTime,
    query: () =>
      storeId
        ? clientReads.listChannelPosts(
            storeId,
            { page, limit: CHANNEL_POSTS_PAGE_SIZE },
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useStoreWebhooks(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.storeWebhooks(merchantScope),
    enabled,
    staleTime: 15_000,
    gcTime: QUERY_POLICIES.customers.gcTime,
    query: () =>
      storeId
        ? clientReads.listStoreWebhooks(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useWebhookDeliveries(
  storeId: string | undefined,
  webhookId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.webhookDeliveries(merchantScope, webhookId ?? ""),
    enabled: enabled && Boolean(webhookId),
    staleTime: 5_000,
    gcTime: QUERY_POLICIES.customers.gcTime,
    query: () =>
      storeId && webhookId
        ? clientReads.listWebhookDeliveries(
            storeId,
            webhookId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Webhook id")),
  })
}

export function useCreateStoreWebhook(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<CreateStoreWebhookBody>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? createStoreWebhookAction(storeId, body, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (_created, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        void queryClient.invalidateQueries({
          queryKey: queryKeys.storeWebhooks(merchantScope),
        })
      },
    }
  )
}

export function useUpdateStoreWebhook(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<{ webhookId: string; patch: UpdateStoreWebhookBody }>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? updateStoreWebhookAction(storeId, body.webhookId, body.patch, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (_updated, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        void queryClient.invalidateQueries({
          queryKey: queryKeys.storeWebhooks(merchantScope),
        })
      },
    }
  )
}

export function useDeleteStoreWebhook(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<{ webhookId: string }>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? deleteStoreWebhookAction(storeId, body.webhookId, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (_deleted, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        void queryClient.invalidateQueries({
          queryKey: queryKeys.storeWebhooks(merchantScope),
        })
      },
    }
  )
}

export function useSendTestWebhook(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<{ webhookId: string }>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? sendTestStoreWebhookAction(storeId, body.webhookId, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (_res, input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        void queryClient.invalidateQueries({
          queryKey: queryKeys.storeWebhooks(merchantScope),
        })
        void queryClient.invalidateQueries({
          queryKey: queryKeys.webhookDeliveries(merchantScope, input.webhookId),
        })
      },
    }
  )
}
