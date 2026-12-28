"use client"

import * as React from "react"
import type {
  CreateLiveCaptureBody,
  CreateLiveSessionBody,
  LiveCapturesListQuery,
  LiveSessionDetailDto,
  LiveSessionDto,
  ReplyLiveCaptureBody,
} from "@hangbong/contracts"

import {
  useNotifications,
  type NotificationsConnectionState,
} from "@/components/notifications/notifications-provider"
import {
  impersonationCall,
  missingId,
  splitCall,
  type CallFields,
  type ReadScope,
} from "@/hooks/use-server-call"
import { clientReads } from "@/lib/api/client-reads"
import {
  captureLiveCommentAction,
  createLiveSessionAction,
  dismissLiveCaptureAction,
  endLiveSessionAction,
  replyLiveCaptureAction,
} from "@/lib/api/live"
import {
  applyLiveCaptureToDetail,
  applyLiveSessionUpdate,
} from "@/lib/live-selling"
import {
  useApiMutation,
  useApiQuery,
  useAppQueryClient,
  useMerchantQueryScope,
} from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

type WithCall<T> = T & CallFields

export function useLiveSessions(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(
    storeId,
    scope
  )
  return useApiQuery({
    queryKey: queryKeys.liveSessions(merchantScope),
    enabled,
    staleTime: QUERY_POLICIES.orders.staleTime,
    gcTime: QUERY_POLICIES.orders.gcTime,
    query: () =>
      storeId
        ? clientReads.listLiveSessions(
            storeId,
            { limit: 20 },
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useLiveSessionDetail(
  storeId: string | undefined,
  sessionId: string | null,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(
    storeId,
    scope
  )
  return useApiQuery({
    queryKey: queryKeys.liveSessionDetail(merchantScope, sessionId ?? ""),
    enabled: enabled && Boolean(sessionId),
    staleTime: 10_000,
    gcTime: QUERY_POLICIES.orders.gcTime,
    query: () =>
      storeId && sessionId
        ? clientReads.getLiveSessionDetail(
            storeId,
            sessionId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Session id")),
  })
}

export function useLiveComments(
  storeId: string | undefined,
  query: Partial<LiveCapturesListQuery> = {},
  scope?: ReadScope,
  options?: { enabled?: boolean }
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(
    storeId,
    scope
  )
  return useApiQuery({
    queryKey: [
      ...queryKeys.liveSelling(merchantScope),
      "comments",
      query.liveSessionId ?? "all",
      query.status ?? "all",
      query.limit ?? 50,
    ] as const,
    enabled: enabled && (options?.enabled ?? true),
    staleTime: 10_000,
    gcTime: QUERY_POLICIES.orders.gcTime,
    query: () =>
      storeId
        ? clientReads.listLiveComments(
            storeId,
            query,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useLiveSellingMutations(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope } = useMerchantQueryScope(storeId, scope)
  const queryClient = useAppQueryClient()

  const invalidateLive = React.useCallback(() => {
    if (!merchantScope.storeId || !merchantScope.principalId) return
    void queryClient.invalidateQueries({
      queryKey: queryKeys.liveSelling(merchantScope),
    })
  }, [merchantScope, queryClient])

  const createSession = useApiMutation(
    (input: WithCall<CreateLiveSessionBody>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? createLiveSessionAction(storeId, body, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (created) => {
        if (merchantScope.storeId && merchantScope.principalId) {
          queryClient.setQueryData<LiveSessionDto[]>(
            queryKeys.liveSessions(merchantScope),
            (existing) => applyLiveSessionUpdate(existing ?? [], created)
          )
        }
        invalidateLive()
      },
    }
  )

  const endSession = useApiMutation(
    (input: WithCall<{ sessionId: string }>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? endLiveSessionAction(storeId, body.sessionId, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: (ended) => {
        if (merchantScope.storeId && merchantScope.principalId) {
          queryClient.setQueryData<LiveSessionDto[]>(
            queryKeys.liveSessions(merchantScope),
            (existing) => applyLiveSessionUpdate(existing ?? [], ended)
          )
        }
        invalidateLive()
      },
    }
  )

  const captureComment = useApiMutation(
    (input: WithCall<{ sessionId: string } & CreateLiveCaptureBody>) => {
      const { body, call } = splitCall(input)
      const { sessionId, ...payload } = body
      return storeId
        ? captureLiveCommentAction(storeId, sessionId, payload, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: () => {
        invalidateLive()
      },
    }
  )

  const dismissCapture = useApiMutation(
    (input: WithCall<{ captureId: string }>) => {
      const { body, call } = splitCall(input)
      return storeId
        ? dismissLiveCaptureAction(storeId, body.captureId, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: () => {
        invalidateLive()
      },
    }
  )

  const replyCapture = useApiMutation(
    (input: WithCall<{ captureId: string } & ReplyLiveCaptureBody>) => {
      const { body, call } = splitCall(input)
      const { captureId, ...payload } = body
      return storeId
        ? replyLiveCaptureAction(storeId, captureId, payload, call)
        : Promise.resolve(missingId("Store id"))
    },
    {
      onSuccess: () => {
        invalidateLive()
      },
    }
  )

  return {
    createSession,
    endSession,
    captureComment,
    dismissCapture,
    replyCapture,
    invalidateLive,
  }
}

/**
 * Subscribes to realtime SSE `live.comment.captured` and `live.session.updated`
 * frames and falls back to clean query invalidation on SSE reconnect.
 */
export function useLiveSellingRealtime({
  storeId,
  sessionId,
  impersonationSessionId,
  enabled = true,
}: {
  storeId: string | undefined
  sessionId: string | null
  impersonationSessionId?: string
  enabled?: boolean
}): { connectionState: NotificationsConnectionState } {
  const { connectionState, subscribeInbox, subscribeReconnect } =
    useNotifications()
  const queryClient = useAppQueryClient()
  const { scope: merchantScope } = useMerchantQueryScope(storeId, {
    impersonationSessionId,
  })

  React.useEffect(() => {
    if (!enabled || !storeId) return
    return subscribeInbox(storeId, impersonationSessionId, (frame) => {
      if (frame.storeId !== storeId) return
      if (frame.type === "live.session.updated") {
        queryClient.setQueryData<LiveSessionDto[]>(
          queryKeys.liveSessions(merchantScope),
          (existing) => applyLiveSessionUpdate(existing ?? [], frame.session)
        )
        if (sessionId && frame.session.id === sessionId) {
          queryClient.setQueryData<LiveSessionDetailDto>(
            queryKeys.liveSessionDetail(merchantScope, sessionId),
            (existing) =>
              existing ? { ...existing, session: frame.session } : existing
          )
        }
        return
      }
      if (frame.type === "live.comment.captured") {
        if (sessionId && frame.liveSessionId === sessionId) {
          queryClient.setQueryData<LiveSessionDetailDto>(
            queryKeys.liveSessionDetail(merchantScope, sessionId),
            (existing) =>
              existing
                ? applyLiveCaptureToDetail(existing, frame.capture, frame.cart)
                : existing
          )
        }
        // Refetch to keep variant reserved/available counts and session stats exact.
        void queryClient.invalidateQueries({
          queryKey: queryKeys.liveSelling(merchantScope),
        })
      }
    })
  }, [
    enabled,
    impersonationSessionId,
    merchantScope,
    queryClient,
    sessionId,
    storeId,
    subscribeInbox,
  ])

  React.useEffect(() => {
    if (!enabled || !storeId) return
    return subscribeReconnect((info) => {
      if (!info.storeId || info.storeId === storeId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.liveSelling(merchantScope),
        })
      }
    })
  }, [enabled, merchantScope, queryClient, storeId, subscribeReconnect])

  return { connectionState }
}
