"use client"

import {
  acceptInvitation,
  createInvitation,
  listInvitations,
  listMembers,
  updateMember,
} from "@/lib/api/team"
import {
  impersonationCall,
  missingId,
  splitCall,
  useServerMutation,
  useServerQuery,
  type CallFields,
  type ReadScope,
} from "@/hooks/use-server-call"

type WithCall<T> = T & CallFields

export function useMembers(storeId?: string, scope?: ReadScope) {
  const session = scope?.impersonationSessionId ?? ""
  return useServerQuery({
    key: `members:${storeId ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    query: () =>
      storeId
        ? listMembers(storeId, impersonationCall(scope?.impersonationSessionId))
        : Promise.resolve(missingId("Store id")),
  })
}

export function useUpdateMember(storeId: string) {
  return useServerMutation(
    (
      input: WithCall<Parameters<typeof updateMember>[2]> & {
        memberId: string
      }
    ) => {
      const { body, call } = splitCall(input)
      return updateMember(storeId, input.memberId, body, call)
    }
  )
}

export function useInvitations(storeId?: string, scope?: ReadScope) {
  const session = scope?.impersonationSessionId ?? ""
  return useServerQuery({
    key: `invitations:${storeId ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    query: () =>
      storeId
        ? listInvitations(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useCreateInvitation(storeId: string) {
  return useServerMutation(
    (input: WithCall<Parameters<typeof createInvitation>[1]>) => {
      const { body, call } = splitCall(input)
      return createInvitation(storeId, body, call)
    }
  )
}

export function useAcceptInvitation() {
  return useServerMutation((input: { token: string } & CallFields) => {
    const { body, call } = splitCall(input)
    return acceptInvitation(body.token, call)
  })
}
