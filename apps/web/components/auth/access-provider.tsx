"use client"

import * as React from "react"

import { toast } from "@workspace/ui/components/ui/toast"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import type { SessionUser } from "@/lib/models/session"
import {
  membershipToWorkspace,
  type StoreMembership,
} from "@/lib/models/workspace"

type AccessValue = {
  user: SessionUser
  updateUser: (
    updater: Partial<SessionUser> | ((prev: SessionUser) => SessionUser)
  ) => void
  memberships: StoreMembership[]
  dismissed: Record<string, boolean>
  dismiss: (storeId: string) => void
  removeStore: (storeId: string) => void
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
  const [currentUser, setCurrentUser] = React.useState(user)
  const [activeStoreId, setActiveStoreIdState] = React.useState(initialStoreId)
  const [dismissed, setDismissed] = React.useState<Record<string, boolean>>({})
  const [removedStoreIds, setRemovedStoreIds] = React.useState<
    Record<string, boolean>
  >({})
  const [isSwitchingStore, startTransition] = React.useTransition()
  const lastUserIdRef = React.useRef(user.id)

  const [prevUser, setPrevUser] = React.useState(user)
  if (user !== prevUser) {
    setPrevUser(user)
    setCurrentUser(user)
  }

  const updateUser = React.useCallback(
    (updater: Partial<SessionUser> | ((prev: SessionUser) => SessionUser)) => {
      setCurrentUser((prev) =>
        typeof updater === "function" ? updater(prev) : { ...prev, ...updater }
      )
    },
    []
  )

  const visibleMemberships = React.useMemo(
    () => memberships.filter((store) => !removedStoreIds[store.id]),
    [memberships, removedStoreIds]
  )

  React.useEffect(() => {
    if (lastUserIdRef.current !== user.id) {
      lastUserIdRef.current = user.id
      resetPrivateQueries(getBrowserQueryClient())
    }
  }, [user.id])

  const setActiveStoreId = React.useCallback(
    (id: string) => {
      if (id === activeStoreId) return
      const next = visibleMemberships.find((store) => store.id === id)
      if (!next) return
      document.cookie = `hb_active_store=${encodeURIComponent(id)}; Path=/; Max-Age=31536000; SameSite=Lax`
      startTransition(() => {
        setActiveStoreIdState(id)
      })
      toast.success({ heading: `Switched to ${next.name}` })
    },
    [activeStoreId, visibleMemberships]
  )

  const dismiss = React.useCallback((storeId: string) => {
    setDismissed((prev) => ({ ...prev, [storeId]: true }))
  }, [])

  const removeStore = React.useCallback(
    (storeId: string) => {
      setRemovedStoreIds((prev) => ({ ...prev, [storeId]: true }))
      setActiveStoreIdState((current) => {
        if (current !== storeId) return current
        const next = visibleMemberships.find((store) => store.id !== storeId)
        return next?.id ?? ""
      })
    },
    [visibleMemberships]
  )

  const value = React.useMemo<AccessValue>(
    () => ({
      user: currentUser,
      updateUser,
      memberships: visibleMemberships,
      dismissed,
      dismiss,
      removeStore,
      activeStoreId,
      setActiveStoreId,
      isSwitchingStore,
    }),
    [
      currentUser,
      updateUser,
      visibleMemberships,
      dismissed,
      dismiss,
      removeStore,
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
