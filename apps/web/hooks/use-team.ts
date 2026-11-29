"use client"

import { listMembers } from "@/lib/api/team"
import {
  impersonationCall,
  missingId,
  useServerQuery,
  type ReadScope,
} from "@/hooks/use-server-call"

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
