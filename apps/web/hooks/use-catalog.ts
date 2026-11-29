"use client"

import {
  listCategories,
  listProducts,
  listStockAdjustments,
  uploadProductImage,
} from "@/lib/api/catalog"
import {
  impersonationCall,
  missingId,
  splitCall,
  useCursorQuery,
  useServerMutation,
  useServerQuery,
  type CallFields,
  type ReadScope,
} from "@/hooks/use-server-call"

type WithCall<T> = T & CallFields

export function useCategories(storeId?: string, scope?: ReadScope) {
  const session = scope?.impersonationSessionId ?? ""
  return useServerQuery({
    key: `categories:${storeId ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    query: () =>
      storeId
        ? listCategories(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useProducts(
  storeId?: string,
  scope?: ReadScope & { limit?: number }
) {
  const session = scope?.impersonationSessionId ?? ""
  const limit = scope?.limit
  return useCursorQuery({
    key: `products:${storeId ?? ""}:${limit ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    load: (cursor) =>
      storeId
        ? listProducts(
            storeId,
            { cursor, limit },
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useStockHistory(
  storeId?: string,
  scope?: ReadScope & { limit?: number }
) {
  const session = scope?.impersonationSessionId ?? ""
  const limit = scope?.limit
  return useServerQuery({
    key: `stock-history:${storeId ?? ""}:${limit ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    query: () =>
      storeId
        ? listStockAdjustments(
            storeId,
            limit,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useUploadProductImage(storeId: string) {
  return useServerMutation(
    (input: WithCall<Parameters<typeof uploadProductImage>[1]>) => {
      const { body, call } = splitCall(input)
      return uploadProductImage(storeId, body, call)
    }
  )
}
