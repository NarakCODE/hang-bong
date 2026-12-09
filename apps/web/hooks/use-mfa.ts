"use client"

import { useRouter } from "next/navigation"

import { confirmMfaSetup, setupMfa } from "@/lib/api/mfa"
import { useApiMutation } from "@/lib/query/hooks"

export function useSetupMfa() {
  return useApiMutation((input: { password?: string }) => setupMfa(input))
}

export function useConfirmMfa() {
  const router = useRouter()
  return useApiMutation(
    (input: { code: string }) => confirmMfaSetup(input),
    {
      onSuccess: () => {
        router.refresh()
      },
    }
  )
}
