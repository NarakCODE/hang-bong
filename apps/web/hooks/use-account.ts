"use client"

import { confirmMfa, setupMfa } from "@/lib/api/account"
import { useServerMutation } from "@/hooks/use-server-call"

export function useMfaSetup() {
  return useServerMutation(setupMfa)
}

export function useMfaConfirm() {
  return useServerMutation(confirmMfa)
}
