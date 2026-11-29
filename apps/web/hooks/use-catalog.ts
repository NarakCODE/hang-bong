"use client"

import {
  listCategories,
  listProducts,
  listStockAdjustments,
  uploadProductImage,
} from "@/lib/api/catalog"
import type { ProductStatusFilter } from "@/lib/api/schemas"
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

/** Cache-key prefixes so catalog mutations can invalidate every page of a store. */
export function productsKeyPrefix(storeId: string): string {
  return `products:${storeId}:`
}

export function productPageKeyPrefix(storeId: string): string {
  return `product-page:${storeId}:`
}

export function stockHistoryKeyPrefix(storeId: string): string {
  return `stock-history:${storeId}:`
}

export function useProducts(
  storeId?: string,
  scope?: ReadScope & { limit?: number }
) {
  const session = scope?.impersonationSessionId ?? ""
  const limit = scope?.limit
  return useCursorQuery({
    key: `${productsKeyPrefix(storeId ?? "")}${limit ?? ""}:${session}`,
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

export type ProductPageQuery = {
  page: number
  limit: number
  q: string
  status: ProductStatusFilter
}

export function useProductPage(
  storeId: string | undefined,
  query: ProductPageQuery,
  scope?: ReadScope
) {
  const session = scope?.impersonationSessionId ?? ""
  const { page, limit, q, status } = query
  return useServerQuery({
    key: `${productPageKeyPrefix(storeId ?? "")}${session}:${status}:${page}:${limit}:${q}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    query: () =>
      storeId
        ? listProducts(
            storeId,
            { page, limit, q: q || undefined, status },
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useStockHistory(
  storeId: string | undefined,
  query: { page?: number; limit?: number } = {},
  scope?: ReadScope
) {
  const session = scope?.impersonationSessionId ?? ""
  const page = query.page ?? 1
  const limit = query.limit ?? 10
  return useServerQuery({
    key: `${stockHistoryKeyPrefix(storeId ?? "")}${session}:${page}:${limit}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    query: () =>
      storeId
        ? listStockAdjustments(
            storeId,
            { page, limit },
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
