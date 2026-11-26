"use client"

import {
  createStoreImpersonation,
  getAdminStore,
  listAdminKyc,
  listAdminStores,
  listAuditLogs,
  overrideStoreEntitlement,
  reactivateAdminStore,
  resyncAdminWebhook,
  reviewAdminKyc,
  suspendAdminStore,
  syncAdminStoreLogo,
} from "@/lib/api/admin"
import {
  impersonationCall,
  missingId,
  splitCall,
  useCursorQuery,
  useServerMutation,
  useServerQuery,
  type CallFields,
  type ReadScope,
} from "@/hooks/use-server-call"

type WithCall<T> = T & CallFields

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

export function useAdminStore(storeId?: string, scope?: ReadScope) {
  const session = scope?.impersonationSessionId ?? ""
  return useServerQuery({
    key: `admin-store:${storeId ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    query: () =>
      storeId
        ? getAdminStore(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useSuspendStore(storeId: string) {
  return useServerMutation(
    (input: WithCall<Parameters<typeof suspendAdminStore>[1]>) => {
      const { body, call } = splitCall(input)
      return suspendAdminStore(storeId, body, call)
    }
  )
}

export function useOverrideEntitlement(storeId: string) {
  return useServerMutation(
    (input: WithCall<Parameters<typeof overrideStoreEntitlement>[1]>) => {
      const { body, call } = splitCall(input)
      return overrideStoreEntitlement(storeId, body, call)
    }
  )
}

export function useCreateImpersonation(storeId: string) {
  return useServerMutation((input: CallFields) =>
    createStoreImpersonation(storeId, input)
  )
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

export function useReactivateStore() {
  return useServerMutation((input: { storeId: string } & CallFields) =>
    reactivateAdminStore(input.storeId, splitCall(input).call)
  )
}

export function useResyncWebhook() {
  return useServerMutation((input: { storeId: string } & CallFields) =>
    resyncAdminWebhook(input.storeId, splitCall(input).call)
  )
}

export function useSyncStoreLogo() {
  return useServerMutation((input: { storeId: string } & CallFields) =>
    syncAdminStoreLogo(input.storeId, splitCall(input).call)
  )
}

export function useReviewKyc() {
  return useServerMutation(
    (
      input: WithCall<Parameters<typeof reviewAdminKyc>[1]> & {
        submissionId: string
      }
    ) => {
      const { body, call } = splitCall(input)
      return reviewAdminKyc(input.submissionId, body, call)
    }
  )
}
