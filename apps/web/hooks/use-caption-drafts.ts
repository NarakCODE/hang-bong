"use client"

import * as React from "react"
import type {
  CaptionDraftListDto,
  CaptionOptions,
  SaveCaptionDraftBody,
  StoreCaptionDraftDto,
} from "@hangbong/contracts"

import {
  impersonationCall,
  missingId,
  splitCall,
  type CallFields,
  type ReadScope,
} from "@/hooks/use-server-call"
import {
  deleteCaptionDraft,
  generateCaptions,
  saveCaptionDraft,
} from "@/lib/api/catalog"
import { clientReads } from "@/lib/api/client-reads"
import {
  useApiMutation,
  useApiQuery,
  useAppQueryClient,
  useMerchantQueryScope,
} from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"

export type DraftProduct = { id: string; name: string; nameKm: string }

export function useCaptionDrafts(
  storeId: string | undefined,
  scope?: ReadScope
) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(
    storeId,
    scope
  )
  return useApiQuery({
    queryKey: queryKeys.captionDrafts(merchantScope),
    enabled,
    // Another person of the shop can write drafts too.
    staleTime: 0,
    query: () =>
      storeId
        ? clientReads.listCaptionDrafts(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useGenerateCaptions(storeId: string) {
  return useApiMutation(
    (input: CallFields & CaptionOptions & { productId: string }) => {
      const { body, call } = splitCall(input)
      const { productId, ...options } = body
      return generateCaptions(storeId, productId, options, call)
    }
  )
}

/**
 * Saves and deletes drafts, and puts the result in the list right away, so
 * saving while someone types doesn't load every draft again.
 */
export function useDraftActions(
  storeId: string,
  impersonationSessionId?: string
) {
  const queryClient = useAppQueryClient()
  const { scope } = useMerchantQueryScope(storeId, { impersonationSessionId })
  const update = React.useCallback(
    (change: (drafts: StoreCaptionDraftDto[]) => StoreCaptionDraftDto[]) => {
      queryClient.setQueryData<CaptionDraftListDto>(
        queryKeys.captionDrafts(scope),
        (list) => list && { ...list, drafts: change(list.drafts) }
      )
    },
    [queryClient, scope]
  )
  const save = useApiMutation(
    async (input: SaveCaptionDraftBody & { product: DraftProduct }) => {
      const { product, ...draft } = input
      const result = await saveCaptionDraft(
        storeId,
        product.id,
        draft,
        impersonationCall(impersonationSessionId)
      )
      if (result.ok) {
        const saved = {
          ...result.data,
          productId: product.id,
          productName: product.name,
          productNameKm: product.nameKm,
        }
        update((drafts) => [
          saved,
          ...drafts.filter((item) => item.productId !== product.id),
        ])
      }
      return result
    }
  )
  const remove = useApiMutation(async (input: { productId: string }) => {
    const result = await deleteCaptionDraft(
      storeId,
      input.productId,
      impersonationCall(impersonationSessionId)
    )
    if (result.ok) {
      update((drafts) =>
        drafts.filter((item) => item.productId !== input.productId)
      )
    }
    return result
  })
  return { save, remove }
}
