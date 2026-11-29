"use client"

import { createStore, getStoreRecord } from "@/lib/api/stores"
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
