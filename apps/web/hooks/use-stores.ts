"use client"

import {
  connectStoreBot,
  createOwnerTelegramLink,
  createStore,
  deleteStore,
  updatePaymentConfig,
  updateStoreBasics,
} from "@/lib/api/stores"
import { clientReads } from "@/lib/api/client-reads"
import { rawMembershipToStoreMembership } from "@/lib/models/membership"
import type { StoreMembership } from "@/lib/models/workspace"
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

export function useMyStores(principalId?: string, enabled = true) {
  return useApiQuery<StoreMembership[]>({
    queryKey: queryKeys.myStores(principalId || "anonymous"),
    enabled: Boolean(principalId) && enabled,
    staleTime: QUERY_POLICIES.storeSettings.staleTime,
    gcTime: QUERY_POLICIES.storeSettings.gcTime,
    query: async () => {
      const res = await clientReads.listMyStores()
      if (!res.ok) return res
      return { ok: true, data: res.data.map(rawMembershipToStoreMembership) }
    },
  })
}

export function useStore(storeId?: string, scope?: ReadScope) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.store(merchantScope),
    enabled,
    staleTime: QUERY_POLICIES.storeSettings.staleTime,
    gcTime: QUERY_POLICIES.storeSettings.gcTime,
    query: () =>
      storeId
        ? clientReads.getStoreRecord(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useCreateStore() {
  return useApiMutation(
    (input: WithCall<Parameters<typeof createStore>[0]>) => {
      const { body, call } = splitCall(input)
      return createStore(body, call)
    }
  )
}

export function useConnectStoreBot() {
  return useApiMutation(
    (input: { storeId: string; botToken: string } & CallFields) => {
      const { body, call } = splitCall(input)
      return connectStoreBot(
        body.storeId,
        { botToken: body.botToken },
        call
      )
    }
  )
}

export function useCreateOwnerTelegramLink() {
  return useApiMutation((input: string | ({ storeId: string } & CallFields)) => {
    if (typeof input === "string") {
      return createOwnerTelegramLink(input)
    }
    const { body, call } = splitCall(input)
    return createOwnerTelegramLink(body.storeId, call)
  })
}

export function useUpdatePaymentConfig() {
  return useApiMutation(
    (
      input: {
        storeId: string
        config: Parameters<typeof updatePaymentConfig>[1]
      } & CallFields
    ) => {
      const { body, call } = splitCall(input)
      return updatePaymentConfig(body.storeId, body.config, call)
    }
  )
}

export function useUpdateStoreBasics() {
  return useApiMutation(
    (
      input: {
        storeId: string
        patch: Parameters<typeof updateStoreBasics>[1]
      } & CallFields
    ) => {
      const { body, call } = splitCall(input)
      return updateStoreBasics(body.storeId, body.patch, call)
    }
  )
}

export function useDeleteStore() {
  return useApiMutation((input: { storeId: string } & CallFields) => {
    const { body, call } = splitCall(input)
    return deleteStore(body.storeId, call)
  })
}
