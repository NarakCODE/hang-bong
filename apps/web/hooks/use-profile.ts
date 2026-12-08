"use client"

import { useRouter } from "next/navigation"
import type { QueryClient } from "@tanstack/react-query"

import { updateMyProfile, uploadMyAvatar } from "@/lib/api/profile"
import {
  splitCall,
  type CallFields,
} from "@/hooks/use-server-call"
import { useApiMutation } from "@/lib/query/hooks"

type WithCall<T> = T & CallFields

function invalidateTeamQueries(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: (query) =>
      Array.isArray(query.queryKey) &&
      query.queryKey[0] === "merchant" &&
      query.queryKey[4] === "team",
  })
}

export function useUpdateMyProfile() {
  const router = useRouter()
  return useApiMutation(
    (input: WithCall<Parameters<typeof updateMyProfile>[0]>) => {
      const { body, call } = splitCall(input)
      return updateMyProfile(body, call)
    },
    {
      onSuccess: async (_data, _input, queryClient) => {
        await invalidateTeamQueries(queryClient)
        router.refresh()
      },
    }
  )
}

export function useUploadMyAvatar() {
  const router = useRouter()
  return useApiMutation(
    (input: WithCall<Parameters<typeof uploadMyAvatar>[0]>) => {
      const { body, call } = splitCall(input)
      return uploadMyAvatar(body, call)
    },
    {
      onSuccess: async (_data, _input, queryClient) => {
        await invalidateTeamQueries(queryClient)
        router.refresh()
      },
    }
  )
}
