"use client"

import * as React from "react"
import { useQuery } from "@tanstack/react-query"

import {
  cancelStorefrontOrder,
  checkStorefrontOrderPayment,
  createStorefrontOrder,
  getStorefrontWallet,
  loadPublicStorefront,
  staticTopupStorefrontWallet,
  uploadStorefrontOrderSlip,
  type PublicStorefrontData,
  type StorefrontPaymentMethod,
  type WalletSummary,
} from "@/lib/api/storefront"
import { runQueryCall, toApiFailure } from "@/lib/query/api-result"
import { useApiMutation, useAppQueryClient } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"
import { createOpaqueTokenKey } from "@/lib/query/scope"

export function useStorefrontCatalog(initialData: PublicStorefrontData) {
  const queryClient = useAppQueryClient()
  const slug = initialData.store.slug
  const queryKey = React.useMemo(() => queryKeys.storefront({ slug }), [slug])

  const query = useQuery(
    {
      queryKey,
      queryFn: () => runQueryCall(() => loadPublicStorefront(slug)),
      initialData,
      enabled: false,
      staleTime: QUERY_POLICIES.storefront.staleTime,
      gcTime: QUERY_POLICIES.storefront.gcTime,
    },
    queryClient
  )

  return {
    data: query.data ?? initialData,
    queryKey,
    refresh: () => query.refetch(),
  }
}

export function useStorefrontWallet(
  slug: string,
  initData: string,
  options?: { enabled?: boolean }
) {
  const queryClient = useAppQueryClient()
  const trimmedInitData = initData.trim()
  const enabled =
    (options?.enabled ?? true) &&
    slug.trim().length > 0 &&
    trimmedInitData.length > 0
  const customerKey = React.useMemo(
    () =>
      trimmedInitData
        ? createOpaqueTokenKey(trimmedInitData)
        : "anonymous",
    [trimmedInitData]
  )
  const queryKey = React.useMemo(
    () => queryKeys.storefrontWallet({ slug }, customerKey),
    [customerKey, slug]
  )

  const query = useQuery(
    {
      queryKey,
      queryFn: () =>
        runQueryCall(() => getStorefrontWallet(slug, trimmedInitData)),
      enabled,
      staleTime: 30_000,
      gcTime: 5 * 60_000,
    },
    queryClient
  )

  const setWallet = React.useCallback(
    (wallet: WalletSummary) => {
      queryClient.setQueryData<WalletSummary>(queryKey, wallet)
    },
    [queryClient, queryKey]
  )

  const error = React.useMemo(
    () => (query.error ? toApiFailure(query.error).message : null),
    [query.error]
  )

  return React.useMemo(
    () => ({
      wallet: query.data ?? null,
      loading: enabled && query.isPending,
      error,
      setWallet,
      refetch: query.refetch,
    }),
    [enabled, error, query.data, query.isPending, query.refetch, setWallet]
  )
}

export function useStaticTopupStorefrontWallet() {
  return useApiMutation(
    (input: { slug: string; initData: string; amountMinor: number }) =>
      staticTopupStorefrontWallet(input.slug, input.initData, input.amountMinor)
  )
}

export function useCreateStorefrontOrder() {
  return useApiMutation(
    (input: {
      slug: string
      initData: string
      payload: Parameters<typeof createStorefrontOrder>[2]
    }) => createStorefrontOrder(input.slug, input.initData, input.payload)
  )
}

export function useCheckStorefrontOrderPayment() {
  return useApiMutation(
    (input: { slug: string; initData: string; orderId: string }) =>
      checkStorefrontOrderPayment(input.slug, input.initData, input.orderId)
  )
}

export function useCancelStorefrontOrder() {
  return useApiMutation(
    (input: { slug: string; initData: string; orderId: string }) =>
      cancelStorefrontOrder(input.slug, input.initData, input.orderId)
  )
}

export function useUploadStorefrontOrderSlip() {
  return useApiMutation(
    (input: {
      slug: string
      initData: string
      orderId: string
      payload: Parameters<typeof uploadStorefrontOrderSlip>[3]
    }) =>
      uploadStorefrontOrderSlip(
        input.slug,
        input.initData,
        input.orderId,
        input.payload
      )
  )
}
