"use client"

import { useQuery } from "@tanstack/react-query"
import type { UserApprovalStatus } from "@hangbong/contracts"

import { clientReads } from "@/lib/api/client-reads"
import { fetchAdminSystemHealth } from "@/lib/api/system-health"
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

export function useAdminOverview(scope?: ReadScope) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  return useApiQuery({
    queryKey: queryKeys.adminOverview(adminScope),
    enabled,
    staleTime: QUERY_POLICIES.admin.staleTime,
    gcTime: QUERY_POLICIES.admin.gcTime,
    query: () =>
      clientReads.getAdminOverview(
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
}

export function useAdminSystemHealth(scope?: ReadScope) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  return useQuery({
    queryKey: queryKeys.adminSystemHealth(adminScope),
    enabled,
    staleTime: QUERY_POLICIES.admin.staleTime,
    gcTime: QUERY_POLICIES.admin.gcTime,
    retry: 1,
    queryFn: () => fetchAdminSystemHealth(),
  })
}

export function useAdminDeadLetterOutbox(
  scope?: ReadScope & {
    storeId?: string
    limit?: number
    minAttempts?: number
  }
) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  const storeId = scope?.storeId
  const limit = scope?.limit
  const minAttempts = scope?.minAttempts
  return useApiQuery({
    queryKey: queryKeys.adminDeadLetterOutbox(adminScope, {
      storeId,
      limit,
      minAttempts,
    }),
    enabled,
    staleTime: QUERY_POLICIES.admin.staleTime,
    gcTime: QUERY_POLICIES.admin.gcTime,
    keepPreviousScope: adminScope,
    query: () =>
      clientReads.listAdminDeadLetterOutbox(
        { storeId, limit, minAttempts },
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
}

export function useAdminCountryAccess(scope?: ReadScope) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  return useApiQuery({
    queryKey: queryKeys.adminCountryAccess(adminScope),
    enabled,
    staleTime: QUERY_POLICIES.adminConfig.staleTime,
    gcTime: QUERY_POLICIES.adminConfig.gcTime,
    query: () =>
      clientReads.getAdminCountryAccess(
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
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
  scope?: ReadScope & {
    storeId?: string
    actorUserId?: string
    action?: string
    targetType?: string
    from?: string
    to?: string
    q?: string
    limit?: number
  }
) {
  const { scope: adminScope, enabled } = useAdminQueryScope(scope)
  const storeId = scope?.storeId
  const actorUserId = scope?.actorUserId
  const action = scope?.action
  const targetType = scope?.targetType
  const from = scope?.from
  const to = scope?.to
  const q = scope?.q
  const limit = scope?.limit
  return useApiCursorQuery({
    queryKey: queryKeys.adminAuditLogs(adminScope, {
      storeId,
      actorUserId,
      action,
      targetType,
      from,
      to,
      q,
      limit,
    }),
    enabled,
    staleTime: QUERY_POLICIES.admin.staleTime,
    gcTime: QUERY_POLICIES.admin.gcTime,
    keepPreviousScope: adminScope,
    load: (cursor) =>
      clientReads.listAuditLogs(
        {
          cursor,
          limit,
          storeId,
          actorUserId,
          action,
          targetType,
          from,
          to,
          q,
        },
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
    query: () =>
      clientReads.listAdminKyc(
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
}

export function useAdminUsers(
  scope?: ReadScope & {
    q?: string
    status?: UserApprovalStatus
    limit?: number
  }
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
