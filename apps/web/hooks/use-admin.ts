"use client"

import {
  listAdminKyc,
  listAdminStores,
  listAuditLogs,
} from "@/lib/api/admin"
import {
  impersonationCall,
  useCursorQuery,
  useServerQuery,
  type ReadScope,
} from "@/hooks/use-server-call"

type AdminStoreScope = ReadScope & {
  q?: string
  status?: "draft" | "active" | "suspended"
  limit?: number
}

export function useAdminStores(scope?: AdminStoreScope) {
  const session = scope?.impersonationSessionId ?? ""
  const q = scope?.q ?? ""
  const status = scope?.status ?? ""
  const limit = scope?.limit
  return useCursorQuery({
    key: `admin-stores:${q}:${status}:${limit ?? ""}:${session}`,
    enabled: scope?.enabled ?? true,
    load: (cursor) =>
      listAdminStores(
        { cursor, limit, q: scope?.q, status: scope?.status },
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
}

export function useAuditLogs(
  scope?: ReadScope & { storeId?: string; limit?: number }
) {
  const session = scope?.impersonationSessionId ?? ""
  const storeId = scope?.storeId ?? ""
  const limit = scope?.limit
  return useCursorQuery({
    key: `audit:${storeId}:${limit ?? ""}:${session}`,
    enabled: scope?.enabled ?? true,
    load: (cursor) =>
      listAuditLogs(
        { cursor, limit, storeId: scope?.storeId },
        impersonationCall(scope?.impersonationSessionId)
      ),
  })
}

export function useAdminKyc(scope?: ReadScope) {
  const session = scope?.impersonationSessionId ?? ""
  return useServerQuery({
    key: `admin-kyc:${session}`,
    enabled: scope?.enabled ?? true,
    query: () => listAdminKyc(impersonationCall(scope?.impersonationSessionId)),
  })
}
