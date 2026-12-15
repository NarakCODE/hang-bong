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
  upsertStore: (
    store: StoreMembership,
    options?: { activate?: boolean; notify?: boolean }
  ) => void
  replaceMemberships: (next: StoreMembership[]) => void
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
  const [localOverrides, setLocalOverrides] = React.useState<
    Record<string, StoreMembership>
  >({})
  const [addedStores, setAddedStores] = React.useState<StoreMembership[]>([])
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

  const [prevMemberships, setPrevMemberships] = React.useState(memberships)
  if (memberships !== prevMemberships) {
    setPrevMemberships(memberships)
    setLocalOverrides({})
    setAddedStores([])
    setRemovedStoreIds({})
  }

  const updateUser = React.useCallback(
    (updater: Partial<SessionUser> | ((prev: SessionUser) => SessionUser)) => {
      setCurrentUser((prev) =>
        typeof updater === "function" ? updater(prev) : { ...prev, ...updater }
      )
    },
    []
  )

  const visibleMemberships = React.useMemo(() => {
    const baseIds = new Set(memberships.map((store) => store.id))
    const mergedBase = memberships
      .filter((store) => !removedStoreIds[store.id])
      .map((store) => localOverrides[store.id] ?? store)
    const extra = addedStores.filter(
      (store) => !baseIds.has(store.id) && !removedStoreIds[store.id]
    )
    return [...mergedBase, ...extra]
  }, [addedStores, localOverrides, memberships, removedStoreIds])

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

  const upsertStore = React.useCallback(
    (
      store: StoreMembership,
      options?: { activate?: boolean; notify?: boolean }
    ) => {
      setRemovedStoreIds((prev) => {
        if (!(store.id in prev)) return prev
        const next = { ...prev }
        delete next[store.id]
        return next
      })
      const existsInBase = memberships.some((item) => item.id === store.id)
      if (existsInBase) {
        setLocalOverrides((prev) => ({ ...prev, [store.id]: store }))
      } else {
        setAddedStores((prev) => {
          const exists = prev.some((item) => item.id === store.id)
          if (exists) {
            return prev.map((item) => (item.id === store.id ? store : item))
          }
          return [...prev, store]
        })
      }
      if (options?.activate) {
        document.cookie = `hb_active_store=${encodeURIComponent(store.id)}; Path=/; Max-Age=31536000; SameSite=Lax`
        startTransition(() => {
          setActiveStoreIdState(store.id)
        })
        if (options.notify) {
          toast.success({ heading: `Switched to ${store.name}` })
        }
      }
    },
    [memberships]
  )

  const replaceMemberships = React.useCallback(
    (next: StoreMembership[]) => {
      const nextById = new Map(next.map((item) => [item.id, item]))
      const baseIds = new Set(memberships.map((item) => item.id))
      const overrides: Record<string, StoreMembership> = {}
      const removed: Record<string, boolean> = {}
      for (const base of memberships) {
        const updated = nextById.get(base.id)
        if (updated) {
          overrides[base.id] = updated
        } else {
          removed[base.id] = true
        }
      }
      const added = next.filter((item) => !baseIds.has(item.id))
      setLocalOverrides(overrides)
      setRemovedStoreIds(removed)
      setAddedStores(added)
      setActiveStoreIdState((current) => {
        if (nextById.has(current)) return current
        return next[0]?.id ?? ""
      })
    },
    [memberships]
  )

  const removeStore = React.useCallback(
    (storeId: string) => {
      setRemovedStoreIds((prev) => ({ ...prev, [storeId]: true }))
      setAddedStores((prev) => prev.filter((store) => store.id !== storeId))
      setLocalOverrides((prev) => {
        if (!(storeId in prev)) return prev
        const next = { ...prev }
        delete next[storeId]
        return next
      })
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
      upsertStore,
      replaceMemberships,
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
      upsertStore,
      replaceMemberships,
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
