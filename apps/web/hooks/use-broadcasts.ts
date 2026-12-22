"use client"

import type {
  BroadcastAudienceInput,
  BroadcastStatus,
  CreateBroadcastBody,
  UpdateBroadcastBody,
} from "@hangbong/contracts"

import {
  createStoreBroadcast,
  deleteStoreBroadcast,
  previewStoreBroadcastAudience,
  updateStoreBroadcast,
  uploadBroadcastMedia,
} from "@/lib/api/broadcasts"
import { clientReads } from "@/lib/api/client-reads"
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

export type BroadcastPageQuery = {
  page: number
  limit: number
  q: string
  status?: BroadcastStatus
}

export function useBroadcasts(
  storeId: string | undefined,
  query: BroadcastPageQuery,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  const { page, limit, q, status } = query
  return useApiQuery({
    queryKey: queryKeys.broadcastPage(merchantScope, {
      page,
      limit,
      q,
      ...(status ? { status } : {}),
    }),
    enabled,
    staleTime: QUERY_POLICIES.customers.staleTime,
    gcTime: QUERY_POLICIES.customers.gcTime,
    keepPreviousScope: merchantScope,
    query: () =>
      storeId
        ? clientReads.listBroadcasts(
            storeId,
            { page, limit, q: q || undefined, status },
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useBroadcastDetail(
  storeId: string | undefined,
  broadcastId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.broadcastDetail(merchantScope, broadcastId ?? ""),
    enabled: enabled && Boolean(broadcastId),
    staleTime: 10_000,
    gcTime: QUERY_POLICIES.customers.gcTime,
    query: () =>
      storeId && broadcastId
        ? clientReads.getBroadcast(
            storeId,
            broadcastId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Broadcast id")),
  })
}

export function usePreviewBroadcastAudience(storeId: string | undefined) {
  return useApiMutation((input: WithCall<BroadcastAudienceInput>) => {
    const { body, call } = splitCall(input)
    return storeId
      ? previewStoreBroadcastAudience(storeId, body, call)
      : Promise.resolve(missingId("Store id"))
  })
}

export function useUploadBroadcastMedia(storeId: string | undefined) {
  return useApiMutation(
    (
      input: WithCall<{
        imageBase64: string
        contentType:
          | "image/jpeg"
          | "image/png"
          | "image/webp"
          | "image/gif"
          | "image/avif"
          | "image/heic"
          | "image/heif"
      }>
    ) => {
      const { body, call } = splitCall(input)
      return storeId
        ? uploadBroadcastMedia(storeId, body, call)
        : Promise.resolve(missingId("Store id"))
    }
  )
}

export function useCreateBroadcast(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<CreateBroadcastBody>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? createStoreBroadcast(storeId, body, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (created, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        queryClient.setQueryData(
          queryKeys.broadcastDetail(merchantScope, created.id),
          created
        )
        void queryClient.invalidateQueries({
          queryKey: queryKeys.broadcasts(merchantScope),
        })
      },
    }
  )
}

export function useUpdateBroadcast(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<{ broadcastId: string; body: UpdateBroadcastBody }>) => {
      const { body: payload, call } = splitCall(input)
      return storeId
        ? updateStoreBroadcast(storeId, payload.broadcastId, payload.body, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (updated, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        queryClient.setQueryData(
          queryKeys.broadcastDetail(merchantScope, updated.id),
          updated
        )
        void queryClient.invalidateQueries({
          queryKey: queryKeys.broadcasts(merchantScope),
        })
      },
    }
  )
}

export function useDeleteBroadcast(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  return useApiMutation(
    (input: WithCall<{ broadcastId: string }>) => {
      const { body: payload, call } = splitCall(input)
      return storeId
        ? deleteStoreBroadcast(storeId, payload.broadcastId, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (deleted, _input, queryClient) => {
        if (!merchantScope.storeId || !merchantScope.principalId) return
        queryClient.removeQueries({
          queryKey: queryKeys.broadcastDetail(merchantScope, deleted.id),
        })
        void queryClient.invalidateQueries({
          queryKey: queryKeys.broadcasts(merchantScope),
        })
      },
    }
  )
}
