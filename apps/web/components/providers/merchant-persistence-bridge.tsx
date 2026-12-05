"use client"

import * as React from "react"

import { isPersistableCatalogKey } from "@/lib/persistence/allowlist"
import {
  clearPendingPersistenceWrites,
  restoreMerchantCatalogScope,
  schedulePersistMerchantCatalogScope,
  subscribeScopeRevocation,
} from "@/lib/persistence/scope-lifecycle"
import { useAppQueryClient } from "@/lib/query/hooks"
import {
  resetImpersonationQueries,
  resetPrivateQueries,
} from "@/lib/query/invalidation"
import { isMerchantScopeReady, type MerchantScope } from "@/lib/query/scope"

export function MerchantPersistenceBridge({
  scope,
}: {
  scope: MerchantScope
}) {
  const queryClient = useAppQueryClient()

  React.useEffect(() => {
    return subscribeScopeRevocation((kind) => {
      if (kind === "revoke_impersonation") {
        resetImpersonationQueries(queryClient, { broadcast: false })
        return
      }
      resetPrivateQueries(queryClient, { broadcast: false })
    })
  }, [queryClient])

  React.useEffect(() => {
    if (!isMerchantScopeReady(scope)) return

    let active = true
    void restoreMerchantCatalogScope(queryClient, scope)

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (!active) return
      if (event.type !== "updated" && event.type !== "removed") return
      if (!isPersistableCatalogKey(event.query.queryKey, scope)) return
      if (event.type === "updated" && event.query.state.status !== "success") {
        return
      }
      schedulePersistMerchantCatalogScope(queryClient, scope)
    })

    return () => {
      active = false
      unsubscribe()
      clearPendingPersistenceWrites()
    }
  }, [
    queryClient,
    scope,
    scope.impersonationScope,
    scope.principalId,
    scope.storeId,
  ])

  return null
}
