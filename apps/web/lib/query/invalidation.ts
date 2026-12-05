import type { QueryClient } from "@tanstack/react-query"

import { purgePersistenceScopes } from "@/lib/persistence/scope-lifecycle"
import { queryKeys } from "@/lib/query/keys"

export function resetPrivateQueries(
  queryClient: QueryClient,
  options?: { broadcast?: boolean }
): void {
  void purgePersistenceScopes({
    kind: "revoke_all",
    broadcast: options?.broadcast ?? true,
  })
  void queryClient.cancelQueries({ queryKey: queryKeys.merchantRoot() })
  void queryClient.cancelQueries({ queryKey: queryKeys.adminRoot() })
  void queryClient.cancelQueries({ queryKey: queryKeys.notificationsRoot() })
  queryClient.removeQueries({ queryKey: queryKeys.merchantRoot() })
  queryClient.removeQueries({ queryKey: queryKeys.adminRoot() })
  queryClient.removeQueries({ queryKey: queryKeys.notificationsRoot() })
}

export function resetImpersonationQueries(
  queryClient: QueryClient,
  options?: { broadcast?: boolean }
): void {
  void purgePersistenceScopes({
    kind: "revoke_impersonation",
    broadcast: options?.broadcast ?? true,
  })
  void queryClient.cancelQueries({ queryKey: queryKeys.merchantRoot() })
  void queryClient.cancelQueries({ queryKey: queryKeys.notificationsRoot() })
  queryClient.removeQueries({ queryKey: queryKeys.merchantRoot() })
  queryClient.removeQueries({ queryKey: queryKeys.notificationsRoot() })
}

export function clearAllQueries(
  queryClient: QueryClient,
  options?: { broadcast?: boolean }
): void {
  void purgePersistenceScopes({
    kind: "revoke_all",
    broadcast: options?.broadcast ?? true,
  })
  void queryClient.cancelQueries()
  queryClient.clear()
}
