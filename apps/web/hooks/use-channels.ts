"use client"

import { clientReads } from "@/lib/api/client-reads"
import { missingId, type ReadScope } from "@/hooks/use-server-call"
import { useApiQuery, useMerchantQueryScope } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"
import { createOpaqueTokenKey } from "@/lib/query/scope"

export function useStoreChannels(storeId?: string, scope?: ReadScope) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.channels(merchantScope),
    enabled,
    staleTime: QUERY_POLICIES.channels.staleTime,
    gcTime: QUERY_POLICIES.channels.gcTime,
    query: () =>
      storeId
        ? clientReads.listStoreChannels(storeId, scope?.impersonationSessionId)
        : Promise.resolve(missingId("Store id")),
  })
}

export function useMessengerSelectablePages(
  storeId: string | undefined,
  selectionToken: string | null | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled: scopeReady } = useMerchantQueryScope(
    storeId,
    scope
  )
  const token = selectionToken?.trim() ?? ""
  const enabled = scopeReady && token.length > 0
  return useApiQuery({
    queryKey: queryKeys.messengerPages(
      merchantScope,
      token ? createOpaqueTokenKey(token) : "none"
    ),
    enabled,
    staleTime: 0,
    gcTime: 0,
    query: () =>
      storeId && token
        ? clientReads.listMessengerSelectablePages(
            storeId,
            token,
            scope?.impersonationSessionId
          )
        : Promise.resolve(missingId("Selection token")),
  })
}

export function useInstagramSelectableAccounts(
  storeId: string | undefined,
  selectionToken: string | null | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled: scopeReady } = useMerchantQueryScope(
    storeId,
    scope
  )
  const token = selectionToken?.trim() ?? ""
  const enabled = scopeReady && token.length > 0
  return useApiQuery({
    queryKey: queryKeys.instagramAccounts(
      merchantScope,
      token ? createOpaqueTokenKey(token) : "none"
    ),
    enabled,
    staleTime: 0,
    gcTime: 0,
    query: () =>
      storeId && token
        ? clientReads.listInstagramSelectableAccounts(
            storeId,
            token,
            scope?.impersonationSessionId
          )
        : Promise.resolve(missingId("Selection token")),
  })
}
