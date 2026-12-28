"use client"

import type {
  CreatePlannedPostBody,
  PostedPostListQuery,
  RecordPostedBody,
  UpdatePlannedPostBody,
} from "@hangbong/contracts"

import {
  impersonationCall,
  missingId,
  splitCall,
  type CallFields,
  type ReadScope,
} from "@/hooks/use-server-call"
import { clientReads } from "@/lib/api/client-reads"
import {
  createPlannedPost,
  deletePlannedPost,
  markPlannedPostPosted,
  recordPostedPost,
  updatePlannedPost,
} from "@/lib/api/content-calendar"
import {
  useApiMutation,
  useApiQuery,
  useAppQueryClient,
  useMerchantQueryScope,
} from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

type WithCall<T> = T & CallFields

export function useContentCalendar(
  storeId: string | undefined,
  range: { from: string; to: string },
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(
    storeId,
    scope
  )
  return useApiQuery({
    queryKey: queryKeys.contentCalendarRange(merchantScope, range),
    enabled,
    staleTime: QUERY_POLICIES.orders.staleTime,
    gcTime: QUERY_POLICIES.orders.gcTime,
    query: () =>
      storeId
        ? clientReads.getContentCalendar(
            storeId,
            range,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function usePlannedPost(
  storeId: string | undefined,
  postId: string | null,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(
    storeId,
    scope
  )
  return useApiQuery({
    queryKey: queryKeys.plannedPost(merchantScope, postId ?? ""),
    enabled: enabled && postId !== null,
    // The editor starts from this answer, so it must not be an old one.
    staleTime: 0,
    gcTime: 0,
    query: () =>
      storeId && postId
        ? clientReads.getPlannedPost(
            storeId,
            postId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Post id")),
  })
}

/** One page of the posts that are up, with what each one brought in. */
export function usePostedPosts(
  storeId: string | undefined,
  query: PostedPostListQuery,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(
    storeId,
    scope
  )
  return useApiQuery({
    queryKey: queryKeys.postedPosts(merchantScope, query),
    enabled,
    keepPreviousScope: merchantScope,
    staleTime: QUERY_POLICIES.orders.staleTime,
    gcTime: QUERY_POLICIES.orders.gcTime,
    query: () =>
      storeId
        ? clientReads.listPostedPosts(
            storeId,
            query,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

/** Loads the calendar, the posted list and what needs the seller again. */
export function useRefreshCalendar(
  storeId: string,
  impersonationSessionId?: string
) {
  const queryClient = useAppQueryClient()
  const { scope } = useMerchantQueryScope(storeId, { impersonationSessionId })
  return () =>
    void queryClient.invalidateQueries({
      queryKey: queryKeys.contentCalendar(scope),
    })
}

export function useSavePlannedPost(
  storeId: string,
  impersonationSessionId?: string
) {
  const refresh = useRefreshCalendar(storeId, impersonationSessionId)
  return useApiMutation(
    async (
      input: WithCall<
        UpdatePlannedPostBody &
          Pick<CreatePlannedPostBody, "productId"> & { postId?: string }
      >
    ) => {
      const { body, call } = splitCall(input)
      const { postId, productId, ...values } = body
      const result = postId
        ? await updatePlannedPost(storeId, postId, values, call)
        : await createPlannedPost(storeId, { ...values, productId }, call)
      refresh()
      return result
    }
  )
}

export function useRecordPostedPost(
  storeId: string,
  impersonationSessionId?: string
) {
  const refresh = useRefreshCalendar(storeId, impersonationSessionId)
  return useApiMutation(async (input: WithCall<RecordPostedBody>) => {
    const { body, call } = splitCall(input)
    const result = await recordPostedPost(storeId, body, call)
    refresh()
    return result
  })
}

export function useMarkPlannedPostPosted(
  storeId: string,
  impersonationSessionId?: string
) {
  const refresh = useRefreshCalendar(storeId, impersonationSessionId)
  return useApiMutation(async (input: WithCall<{ postId: string }>) => {
    const { body, call } = splitCall(input)
    const result = await markPlannedPostPosted(storeId, body.postId, call)
    refresh()
    return result
  })
}

export function useDeletePlannedPost(
  storeId: string,
  impersonationSessionId?: string
) {
  const refresh = useRefreshCalendar(storeId, impersonationSessionId)
  return useApiMutation(async (input: WithCall<{ postId: string }>) => {
    const { body, call } = splitCall(input)
    const result = await deletePlannedPost(storeId, body.postId, call)
    refresh()
    return result
  })
}
