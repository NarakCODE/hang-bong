"use client"

import { listMembers } from "@/lib/api/team"
import {
  impersonationCall,
  missingId,
  type ReadScope,
} from "@/hooks/use-server-call"
import { useApiQuery, useMerchantQueryScope } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

export function useMembers(storeId?: string, scope?: ReadScope) {
  const { scope: merchantScope, enabled } = useMerchantQueryScope(storeId, scope)
  return useApiQuery({
    queryKey: queryKeys.members(merchantScope),
    enabled,
    staleTime: QUERY_POLICIES.team.staleTime,
    gcTime: QUERY_POLICIES.team.gcTime,
    query: () =>
      storeId
        ? listMembers(storeId, impersonationCall(scope?.impersonationSessionId))
        : Promise.resolve(missingId("Store id")),
  })
}
