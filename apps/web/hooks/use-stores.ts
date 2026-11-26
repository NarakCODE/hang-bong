"use client"

import {
  connectStoreBot,
  createOwnerTelegramLink,
  createStore,
  disconnectStoreBot,
  getStoreRecord,
  listMyStores,
  reconnectStoreBot,
  updateBotUi,
  updatePaymentConfig,
  updateStoreBasics,
  updateStorefront,
} from "@/lib/api/stores"
import {
  impersonationCall,
  missingId,
  splitCall,
  useServerMutation,
  useServerQuery,
  type CallFields,
  type ReadScope,
} from "@/hooks/use-server-call"

type WithCall<T> = T & CallFields

export function useMyStores(scope?: ReadScope) {
  const session = scope?.impersonationSessionId ?? ""
  return useServerQuery({
    key: `stores:mine:${session}`,
    enabled: scope?.enabled ?? true,
    query: () => listMyStores(impersonationCall(scope?.impersonationSessionId)),
  })
}

export function useStore(storeId?: string, scope?: ReadScope) {
  const session = scope?.impersonationSessionId ?? ""
  return useServerQuery({
    key: `store:${storeId ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    query: () =>
      storeId
        ? getStoreRecord(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useCreateStore() {
  return useServerMutation(
    (input: WithCall<Parameters<typeof createStore>[0]>) => {
      const { body, call } = splitCall(input)
      return createStore(body, call)
    }
  )
}

export function useConnectBot(storeId: string) {
  return useServerMutation(
    (input: WithCall<Parameters<typeof connectStoreBot>[1]>) => {
      const { body, call } = splitCall(input)
      return connectStoreBot(storeId, body, call)
    }
  )
}

export function useOwnerLink(storeId: string) {
  return useServerMutation((input: CallFields) =>
    createOwnerTelegramLink(storeId, input)
  )
}

export function useUpdateBotUi(storeId: string) {
  return useServerMutation(
    (input: WithCall<Parameters<typeof updateBotUi>[1]>) => {
      const { body, call } = splitCall(input)
      return updateBotUi(storeId, body, call)
    }
  )
}

export function useUpdateStorefront(storeId: string) {
  return useServerMutation(
    (input: WithCall<Parameters<typeof updateStorefront>[1]>) => {
      const { body, call } = splitCall(input)
      return updateStorefront(storeId, body, call)
    }
  )
}

export function useUpdatePayment(storeId: string) {
  return useServerMutation(
    (input: WithCall<Parameters<typeof updatePaymentConfig>[1]>) => {
      const { body, call } = splitCall(input)
      return updatePaymentConfig(storeId, body, call)
    }
  )
}

export function useUpdateStoreBasics(storeId: string) {
  return useServerMutation(
    (input: WithCall<Parameters<typeof updateStoreBasics>[1]>) => {
      const { body, call } = splitCall(input)
      return updateStoreBasics(storeId, body, call)
    }
  )
}

export function useDisconnectBot(storeId: string) {
  return useServerMutation((input: CallFields) =>
    disconnectStoreBot(storeId, input)
  )
}

export function useReconnectBot(storeId: string) {
  return useServerMutation((input: CallFields) =>
    reconnectStoreBot(storeId, input)
  )
}
