"use client"

import { updateMyProfile, uploadMyAvatar } from "@/lib/api/profile"
import {
  splitCall,
  useServerMutation,
  type CallFields,
} from "@/hooks/use-server-call"

type WithCall<T> = T & CallFields

export function useUpdateMyProfile() {
  return useServerMutation(
    (input: WithCall<Parameters<typeof updateMyProfile>[0]>) => {
      const { body, call } = splitCall(input)
      return updateMyProfile(body, call)
    }
  )
}

export function useUploadMyAvatar() {
  return useServerMutation(
    (input: WithCall<Parameters<typeof uploadMyAvatar>[0]>) => {
      const { body, call } = splitCall(input)
      return uploadMyAvatar(body, call)
    }
  )
}
