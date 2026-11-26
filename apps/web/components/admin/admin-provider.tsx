"use client"

import * as React from "react"

import { toast } from "@workspace/ui/components/ui/toast"
import {
  useAdminKyc,
  useAdminStores,
  useAuditLogs,
  useReactivateStore,
  useResyncWebhook,
  useReviewKyc,
  useServerMutation,
  useSyncStoreLogo,
} from "@/hooks"
import {
  createStoreImpersonation,
  overrideStoreEntitlement,
  suspendAdminStore,
} from "@/lib/api/admin"
import {
  mapApiAuditLogToAdmin,
  mapApiKycToAdmin,
  mapStoreRecordToAdmin,
} from "@/lib/api/mappers"
import type {
  AdminPlanTier,
  AdminStoreRecord,
  ImpersonationSession,
  KhqrTier,
  KycSubmissionRecord,
  PlatformAuditLogRecord,
  PlatformRole,
} from "@/lib/admin-types"

interface AdminContextValue {
  adminRole: PlatformRole
  setAdminRole: (role: PlatformRole) => void
  adminEmail: string
  stores: AdminStoreRecord[]
  kycSubmissions: KycSubmissionRecord[]
  auditLogs: PlatformAuditLogRecord[]
  pendingKycCount: number
  impersonation: ImpersonationSession | null
  suspendStore: (storeId: string, reason: string) => void
  reactivateStore: (storeId: string) => void
  overrideEntitlement: (
    storeId: string,
    patch: {
      plan: AdminPlanTier
      maxProducts: number
      khqrTier: KhqrTier
      walletEnabled: boolean
    }
  ) => void
  resyncWebhook: (storeId: string) => void
  syncStoreLogo: (storeId: string) => void
  reviewKyc: (
    submissionId: string,
    decision: "approved" | "rejected",
    note?: string
  ) => void
  startImpersonation: (
    storeId: string,
    reason: string
  ) => Promise<ImpersonationSession | null>
  exitImpersonation: () => void
}

type LockedAdminIdentity = {
  role: PlatformRole
  email: string
}

const AdminContext = React.createContext<AdminContextValue | null>(null)

const AdminLockSetterContext = React.createContext<
  React.Dispatch<React.SetStateAction<LockedAdminIdentity | null>> | null
>(null)

const AdminLockedValueContext =
  React.createContext<LockedAdminIdentity | null>(null)

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const [lockedIdentity, setLockedIdentity] =
    React.useState<LockedAdminIdentity | null>(null)
  const [impersonation, setImpersonation] =
    React.useState<ImpersonationSession | null>(null)

  const enabled = Boolean(lockedIdentity)
  const adminRole: PlatformRole = lockedIdentity?.role ?? "platform_support"
  const adminEmail = lockedIdentity?.email ?? ""

  const storesQuery = useAdminStores({ enabled, limit: 100 })
  const auditLogsQuery = useAuditLogs({ enabled, limit: 100 })
  const kycQuery = useAdminKyc({ enabled })

  const suspendMutation = useServerMutation(
    (input: { storeId: string; reason: string }) =>
      suspendAdminStore(input.storeId, { reason: input.reason })
  )
  const reactivateMutation = useReactivateStore()
  const resyncWebhookMutation = useResyncWebhook()
  const syncStoreLogoMutation = useSyncStoreLogo()
  const reviewKycMutation = useReviewKyc()
  const entitlementMutation = useServerMutation(
    (input: {
      storeId: string
      plan: AdminPlanTier
      maxProducts: number
      khqrTier: KhqrTier
      walletEnabled: boolean
    }) =>
      overrideStoreEntitlement(input.storeId, {
        plan: input.plan,
        maxProducts: input.maxProducts,
        khqrTier: input.khqrTier,
        walletEnabled: input.walletEnabled,
      })
  )
  const impersonationMutation = useServerMutation((storeId: string) =>
    createStoreImpersonation(storeId)
  )

  const stores = React.useMemo(
    () => storesQuery.items.map(mapStoreRecordToAdmin),
    [storesQuery.items]
  )

  const storeNameMap = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const store of stores) {
      map.set(store.id, store.name)
    }
    return map
  }, [stores])

  const auditLogs = React.useMemo(
    () =>
      auditLogsQuery.items.map((entry) =>
        mapApiAuditLogToAdmin(entry, storeNameMap, adminRole)
      ),
    [adminRole, auditLogsQuery.items, storeNameMap]
  )

  const kycSubmissions = React.useMemo(
    () => (kycQuery.data ?? []).map(mapApiKycToAdmin),
    [kycQuery.data]
  )

  const pendingKycCount = React.useMemo(
    () => kycSubmissions.filter((item) => item.status === "pending").length,
    [kycSubmissions]
  )

  const suspendStore = React.useCallback(
    (storeId: string, reason: string) => {
      const target = stores.find((s) => s.id === storeId)
      void suspendMutation.mutate({ storeId, reason }).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void storesQuery.refresh()
        void auditLogsQuery.refresh()
        toast.warning({
          heading: `Suspended ${target?.name ?? "store"}`,
          description: "Telegram webhook removed and store access revoked.",
        })
      })
    },
    [auditLogsQuery, stores, storesQuery, suspendMutation]
  )

  const reactivateStore = React.useCallback(
    (storeId: string) => {
      const target = stores.find((s) => s.id === storeId)
      void reactivateMutation.mutate({ storeId }).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void storesQuery.refresh()
        void auditLogsQuery.refresh()
        toast.success({ heading: `Reactivated ${target?.name ?? "store"}` })
      })
    },
    [auditLogsQuery, reactivateMutation, stores, storesQuery]
  )

  const overrideEntitlement = React.useCallback(
    (
      storeId: string,
      patch: {
        plan: AdminPlanTier
        maxProducts: number
        khqrTier: KhqrTier
        walletEnabled: boolean
      }
    ) => {
      const target = stores.find((s) => s.id === storeId)
      void entitlementMutation
        .mutate({ storeId, ...patch })
        .then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void storesQuery.refresh()
          void auditLogsQuery.refresh()
          toast.success({
            heading: `Entitlements updated for ${target?.name ?? "store"}`,
          })
        })
    },
    [auditLogsQuery, entitlementMutation, stores, storesQuery]
  )

  const resyncWebhook = React.useCallback(
    (storeId: string) => {
      const target = stores.find((s) => s.id === storeId)
      void resyncWebhookMutation.mutate({ storeId }).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void storesQuery.refresh()
        void auditLogsQuery.refresh()
        toast.success({
          heading: `Webhook resynced for ${target?.botUsername ?? "bot"}`,
          description: "Webhook secret rotated and bot store logo refreshed.",
        })
      })
    },
    [auditLogsQuery, resyncWebhookMutation, stores, storesQuery]
  )

  const syncStoreLogo = React.useCallback(
    (storeId: string) => {
      const target = stores.find((s) => s.id === storeId)
      void syncStoreLogoMutation.mutate({ storeId }).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void storesQuery.refresh()
        void auditLogsQuery.refresh()
        toast.success({
          heading: `Bot logo synced for ${target?.name ?? "store"}`,
          description:
            "Telegram bot image copied to HangBong storage without exposing the bot token.",
        })
      })
    },
    [auditLogsQuery, stores, storesQuery, syncStoreLogoMutation]
  )

  const reviewKyc = React.useCallback(
    (
      submissionId: string,
      decision: "approved" | "rejected",
      note?: string
    ) => {
      const target = kycSubmissions.find((k) => k.id === submissionId)
      void reviewKycMutation
        .mutate({ submissionId, decision, note })
        .then((result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void kycQuery.refresh()
          void storesQuery.refresh()
          void auditLogsQuery.refresh()
          if (decision === "approved") {
            toast.success({
              heading: `KYC approved for ${target?.storeName ?? "store"}`,
              description: "Dynamic Tier-2 KHQR unlocked and owner notified.",
            })
          } else {
            toast.warning({
              heading: `KYC rejected for ${target?.storeName ?? "store"}`,
              description: note || "Merchant notified to resubmit documents.",
            })
          }
        })
    },
    [
      auditLogsQuery,
      kycQuery,
      kycSubmissions,
      reviewKycMutation,
      storesQuery,
    ]
  )

  const startImpersonation = React.useCallback(
    async (
      storeId: string,
      reason: string
    ): Promise<ImpersonationSession | null> => {
      const target = stores.find((s) => s.id === storeId)
      const result = await impersonationMutation.mutate(storeId)
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return null
      }
      const parsedExpiry = Date.parse(result.data.expiresAt)
      const session: ImpersonationSession = {
        id: result.data.id,
        storeId: result.data.storeId,
        storeName: target?.name ?? result.data.storeId,
        storeLogoUrl: target?.logoUrl ?? null,
        reason,
        startedBy: adminEmail,
        expiresAtMs: Number.isNaN(parsedExpiry)
          ? Date.now() + 15 * 60 * 1000
          : parsedExpiry,
      }
      setImpersonation(session)
      void auditLogsQuery.refresh()
      toast({
        heading: "Read-only support session started",
        description: `Viewing ${session.storeName} for 15 minutes.`,
      })
      return session
    },
    [adminEmail, auditLogsQuery, impersonationMutation, stores]
  )

  const exitImpersonation = React.useCallback(() => {
    setImpersonation(null)
    toast({ heading: "Exited read-only support mode" })
  }, [])

  const value = React.useMemo<AdminContextValue>(
    () => ({
      adminRole,
      setAdminRole: () => undefined,
      adminEmail,
      stores,
      kycSubmissions,
      auditLogs,
      pendingKycCount,
      impersonation,
      suspendStore,
      reactivateStore,
      overrideEntitlement,
      resyncWebhook,
      syncStoreLogo,
      reviewKyc,
      startImpersonation,
      exitImpersonation,
    }),
    [
      adminRole,
      adminEmail,
      stores,
      kycSubmissions,
      auditLogs,
      pendingKycCount,
      impersonation,
      suspendStore,
      reactivateStore,
      overrideEntitlement,
      resyncWebhook,
      syncStoreLogo,
      reviewKyc,
      startImpersonation,
      exitImpersonation,
    ]
  )

  return (
    <AdminLockSetterContext.Provider value={setLockedIdentity}>
      <AdminLockedValueContext.Provider value={lockedIdentity}>
        <AdminContext.Provider value={value}>{children}</AdminContext.Provider>
      </AdminLockedValueContext.Provider>
    </AdminLockSetterContext.Provider>
  )
}

export function AdminIdentityLock({
  role,
  email,
  children,
}: {
  role: PlatformRole
  email: string
  children: React.ReactNode
}) {
  const setLockedIdentity = React.useContext(AdminLockSetterContext)
  React.useEffect(() => {
    if (!setLockedIdentity) return
    setLockedIdentity({ role, email })
    return () => {
      setLockedIdentity(null)
    }
  }, [setLockedIdentity, role, email])
  return children
}

export function useAdmin() {
  const ctx = React.useContext(AdminContext)
  const locked = React.useContext(AdminLockedValueContext)
  if (!ctx) {
    throw new Error("useAdmin must be used within an AdminProvider.")
  }
  return {
    ...ctx,
    roleLocked: Boolean(locked),
  }
}
