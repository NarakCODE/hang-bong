"use client"

import { useQueryClient } from "@tanstack/react-query"
import type {
  CaptionOptions,
  SaveCaptionDraftBody,
} from "@hangbong/contracts"
import {
  generateCaptions as generateCaptionsAction,
  saveCaptionDraft as saveCaptionDraftAction,
  uploadProductImage,
} from "@/lib/api/catalog"
import { clientReads } from "@/lib/api/client-reads"
import type { ProductStatusFilter } from "@/lib/api/schemas"
import {
  impersonationCall,
  missingId,
  splitCall,
  type CallFields,
  type ReadScope,
} from "@/hooks/use-server-call"
import {
  useApiCursorQuery,
  useApiMutation,
  useApiQuery,
  useMerchantQueryScope,
} from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

type WithCall<T> = T & CallFields

export function useCategories(storeId?: string, scope?: ReadScope) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.categories(merchantScope),
    enabled,
    staleTime: QUERY_POLICIES.categories.staleTime,
    gcTime: QUERY_POLICIES.categories.gcTime,
    query: () =>
      storeId
        ? clientReads.listCategories(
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
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  const limit = scope?.limit
  return useApiCursorQuery({
    queryKey: queryKeys.productInfinite(merchantScope, { limit }),
    enabled,
    staleTime: QUERY_POLICIES.catalog.staleTime,
    gcTime: QUERY_POLICIES.catalog.gcTime,
    load: (cursor) =>
      storeId
        ? clientReads.listProducts(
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
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  const { page, limit, q, status } = query
  return useApiQuery({
    queryKey: queryKeys.productPage(merchantScope, { page, limit, q, status }),
    enabled,
    staleTime: QUERY_POLICIES.catalog.staleTime,
    gcTime: QUERY_POLICIES.catalog.gcTime,
    keepPreviousScope: merchantScope,
    query: () =>
      storeId
        ? clientReads.listProducts(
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
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  const page = query.page ?? 1
  const limit = query.limit ?? 10
  return useApiQuery({
    queryKey: queryKeys.stockHistory(merchantScope, { page, limit }),
    enabled,
    staleTime: QUERY_POLICIES.inventory.staleTime,
    gcTime: QUERY_POLICIES.inventory.gcTime,
    keepPreviousScope: merchantScope,
    query: () =>
      storeId
        ? clientReads.listStockAdjustments(
            storeId,
            { page, limit },
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useUploadProductImage(storeId: string) {
  const queryClient = useQueryClient()
  const { scope } = useMerchantQueryScope(storeId)
  return useApiMutation(
    async (input: WithCall<Parameters<typeof uploadProductImage>[1]>) => {
      const { body, call } = splitCall(input)
      const result = await uploadProductImage(storeId, body, call)
      if (result.ok) {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.storeMedia(scope),
        })
      }
      return result
    }
  )
}

export function useUploadStoreImage() {
  return useApiMutation(
    (
      input: WithCall<
        { storeId: string } & Parameters<typeof uploadProductImage>[1]
      >
    ) => {
      const { body, call } = splitCall(input)
      const { storeId, ...payload } = body
      return uploadProductImage(storeId, payload, call)
    }
  )
}

export function useCaptionEditor(
  storeId: string | undefined,
  productId: string,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.productCaption(merchantScope, productId),
    enabled,
    // The page starts from this answer, so it must not be an old one.
    staleTime: 0,
    gcTime: 0,
    query: () =>
      storeId
        ? clientReads.getCaptionEditor(
            storeId,
            productId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useGenerateCaptions(storeId: string, productId: string) {
  return useApiMutation((input: WithCall<CaptionOptions>) => {
    const { body, call } = splitCall(input)
    return generateCaptionsAction(storeId, productId, body, call)
  })
}

export function useSaveCaptionDraft(storeId: string, productId: string) {
  return useApiMutation((input: WithCall<SaveCaptionDraftBody>) => {
    const { body, call } = splitCall(input)
    return saveCaptionDraftAction(storeId, productId, body, call)
  })
}
