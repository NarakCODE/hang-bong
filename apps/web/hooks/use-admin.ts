"use client"

import type { UserApprovalStatus } from "@hangbong/contracts"

import { clientReads } from "@/lib/api/client-reads"
import { impersonationCall, type ReadScope } from "@/hooks/use-server-call"
import {
  useAdminQueryScope,
  useApiCursorQuery,
  useApiQuery,
} from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { QUERY_POLICIES } from "@/lib/query/policies"

type AdminStoreScope = ReadScope & {
  q?: string
  status?: "draft" | "active" | "suspended"
  limit?: number
}

export function useAdminStores(scope?: AdminStoreScope) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  const q = scope?.q
  const status = scope?.status
  const limit = scope?.limit
  return useApiCursorQuery({
    queryKey: queryKeys.adminStores(adminScope, { q, status, limit }),
    enabled,
    staleTime: QUERY_POLICIES.admin.staleTime,
    gcTime: QUERY_POLICIES.admin.gcTime,
    keepPreviousScope: adminScope,
    load: (cursor) =>
      clientReads.listAdminStores(
        { cursor, limit, q, status },
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
}

export function useAuditLogs(
  scope?: ReadScope & { storeId?: string; limit?: number }
) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  const storeId = scope?.storeId
  const limit = scope?.limit
  return useApiCursorQuery({
    queryKey: queryKeys.adminAuditLogs(adminScope, { storeId, limit }),
    enabled,
    staleTime: QUERY_POLICIES.admin.staleTime,
    gcTime: QUERY_POLICIES.admin.gcTime,
    keepPreviousScope: adminScope,
    load: (cursor) =>
      clientReads.listAuditLogs(
        { cursor, limit, storeId },
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
}

export function useAdminKyc(scope?: ReadScope) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  return useApiQuery({
    queryKey: queryKeys.adminKyc(adminScope),
    enabled,
    staleTime: QUERY_POLICIES.adminKyc.staleTime,
    gcTime: QUERY_POLICIES.adminKyc.gcTime,
    query: () => clientReads.listAdminKyc(impersonationCall(scope?.impersonationSessionId)),
  })
}

export function useAdminUsers(
  scope?: ReadScope & { q?: string; status?: UserApprovalStatus; limit?: number }
) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  const q = scope?.q
  const status = scope?.status
  const limit = scope?.limit
  return useApiCursorQuery({
    queryKey: queryKeys.adminUsers(adminScope, { q, status, limit }),
    enabled,
    staleTime: QUERY_POLICIES.admin.staleTime,
    gcTime: QUERY_POLICIES.admin.gcTime,
    keepPreviousScope: adminScope,
    load: (cursor) =>
      clientReads.listAdminUsers(
        { cursor, limit, q, status },
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
}
