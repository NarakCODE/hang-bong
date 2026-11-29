"use client"

import * as React from "react"

import { toast } from "@workspace/ui/components/ui/toast"
import { clearQueryCache } from "@/hooks/query-cache"
import type { SessionUser } from "@/lib/models/session"
import {
  membershipToWorkspace,
  type StoreMembership,
} from "@/lib/models/workspace"

type AccessValue = {
  user: SessionUser
  memberships: StoreMembership[]
  dismissed: Record<string, boolean>
  dismiss: (storeId: string) => void
  activeStoreId: string
  setActiveStoreId: (id: string) => void
  isSwitchingStore: boolean
}

const AccessContext = React.createContext<AccessValue | null>(null)

export function AccessProvider({
  user,
  memberships,
  initialStoreId,
  children,
}: {
  user: SessionUser
  memberships: StoreMembership[]
  initialStoreId: string
  children: React.ReactNode
}) {
  const [activeStoreId, setActiveStoreIdState] = React.useState(initialStoreId)
  const [dismissed, setDismissed] = React.useState<Record<string, boolean>>({})
  const [isSwitchingStore, startTransition] = React.useTransition()
  const lastUserIdRef = React.useRef(user.id)

  React.useEffect(() => {
    if (lastUserIdRef.current !== user.id) {
      lastUserIdRef.current = user.id
      clearQueryCache()
    }
  }, [user.id])

  const setActiveStoreId = React.useCallback(
    (id: string) => {
      if (id === activeStoreId) return
      const next = memberships.find((store) => store.id === id)
      if (!next) return
      document.cookie = `hb_active_store=${encodeURIComponent(id)}; Path=/; Max-Age=31536000; SameSite=Lax`
      startTransition(() => {
        setActiveStoreIdState(id)
      })
      toast.success({ heading: `Switched to ${next.name}` })
    },
    [activeStoreId, memberships]
  )

  const dismiss = React.useCallback((storeId: string) => {
    setDismissed((prev) => ({ ...prev, [storeId]: true }))
  }, [])

  const value = React.useMemo<AccessValue>(
    () => ({
      user,
      memberships,
      dismissed,
      dismiss,
      activeStoreId,
      setActiveStoreId,
      isSwitchingStore,
    }),
    [
      user,
      memberships,
      dismissed,
      dismiss,
      activeStoreId,
      setActiveStoreId,
      isSwitchingStore,
    ]
  )

  return (
    <AccessContext.Provider value={value}>{children}</AccessContext.Provider>
  )
}

export function useAccess() {
  return React.useContext(AccessContext)
}

export function useMerchantWorkspace() {
  const access = useAccess()
  return React.useMemo(() => {
    if (!access || access.memberships.length === 0) return null
    const active =
      access.memberships.find((store) => store.id === access.activeStoreId) ??
      access.memberships[0]!
    return {
      user: access.user,
      active,
      role: active.role,
      workspaces: access.memberships.map((store) =>
        membershipToWorkspace(store, Boolean(access.dismissed[store.id]))
      ),
      setActiveStoreId: access.setActiveStoreId,
      isSwitchingStore: access.isSwitchingStore,
      dismiss: access.dismiss,
    }
  }, [access])
}
