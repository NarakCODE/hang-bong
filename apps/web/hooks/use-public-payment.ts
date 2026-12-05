"use client"

import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import type { PaywayOption } from "@hangbong/contracts"

import {
  checkPublicPaymentRequest,
  initiatePublicPaywayCheckout,
  type PublicPaymentStatusRecord,
} from "@/lib/api/pay-public"
import { useApiMutation, useAppQueryClient } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"
import { createOpaqueTokenKey } from "@/lib/query/scope"

export function usePublicPaymentState(initialPayment: PublicPaymentStatusRecord) {
  const queryClient = useAppQueryClient()
  const queryKey = React.useMemo(
    () =>
      queryKeys.publicPayment({
        opaqueId: createOpaqueTokenKey(initialPayment.publicToken),
      }),
    [initialPayment.publicToken]
  )

  const query = useQuery(
    {
      queryKey,
      queryFn: async () => initialPayment,
      initialData: initialPayment,
      enabled: false,
      staleTime: QUERY_POLICIES.publicPayment.staleTime,
      gcTime: QUERY_POLICIES.publicPayment.gcTime,
    },
    queryClient
  )

  const patchPayment = React.useCallback(
    (
      updater: (prev: PublicPaymentStatusRecord) => PublicPaymentStatusRecord
    ) => {
      queryClient.setQueryData<PublicPaymentStatusRecord>(queryKey, (existing) =>
        updater(existing ?? initialPayment)
      )
    },
    [initialPayment, queryClient, queryKey]
  )

  return {
    payment: query.data ?? initialPayment,
    queryKey,
    patchPayment,
  }
}

export function useCheckPublicPayment() {
  return useApiMutation((publicToken: string) =>
    checkPublicPaymentRequest(publicToken)
  )
}

export function useInitiatePublicPaywayCheckout() {
  return useApiMutation(
    (input: { publicToken: string; option: PaywayOption }) =>
      initiatePublicPaywayCheckout(input.publicToken, input.option)
  )
}
