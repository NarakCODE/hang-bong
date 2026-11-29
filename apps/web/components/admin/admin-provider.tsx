"use client"

import * as React from "react"
import { usePathname } from "next/navigation"

import { toast } from "@workspace/ui/components/ui/toast"
import {
  runServerAction,
  useAdminKyc,
  useAdminStores,
  useAuditLogs,
} from "@/hooks"
import {
  createStoreImpersonation,
  overrideStoreEntitlement,
  reactivateAdminStore,
  resyncAdminWebhook,
  reviewAdminKyc,
  suspendAdminStore,
  syncAdminStoreLogo,
} from "@/lib/api/admin"
import {
  mapApiAuditLogToAdmin,
  mapApiKycToAdmin,
  mapStoreRecordToAdmin,
} from "@/lib/api/mappers"
import {
  clearImpersonationSession,
  setImpersonationSession,
  useImpersonationSession,
} from "@/lib/impersonation-session"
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

const AdminContext = React.createContext<AdminContextValue | null>(null)

export function AdminProvider({
  role: adminRole,
  email: adminEmail,
  children,
}: {
  role: PlatformRole
  email: string
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const impersonation = useImpersonationSession()

  const needsAuditLogs =
    pathname === "/admin" || pathname.startsWith("/admin/audit-logs")

  const storesQuery = useAdminStores({ enabled: true, limit: 100 })
  const auditLogsQuery = useAuditLogs({ enabled: needsAuditLogs, limit: 100 })
  const kycQuery = useAdminKyc({ enabled: true })

  const refreshStores = storesQuery.refresh
  const refreshAuditLogs = auditLogsQuery.refresh
  const refreshKyc = kycQuery.refresh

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

  const storesRef = React.useRef(stores)
  const kycRef = React.useRef(kycSubmissions)
  const auditEnabledRef = React.useRef(needsAuditLogs)
  React.useEffect(() => {
    storesRef.current = stores
    kycRef.current = kycSubmissions
    auditEnabledRef.current = needsAuditLogs
  }, [kycSubmissions, needsAuditLogs, stores])

  const refreshAuditIfActive = React.useCallback(() => {
    if (auditEnabledRef.current) {
      void refreshAuditLogs()
    }
  }, [refreshAuditLogs])

  const suspendStore = React.useCallback(
    (storeId: string, reason: string) => {
      const target = storesRef.current.find((s) => s.id === storeId)
      void runServerAction(() => suspendAdminStore(storeId, { reason })).then(
        (result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void refreshStores()
          refreshAuditIfActive()
          toast.warning({
            heading: `Suspended ${target?.name ?? "store"}`,
            description: "Telegram webhook removed and store access revoked.",
          })
        }
      )
    },
    [refreshAuditIfActive, refreshStores]
  )

  const reactivateStore = React.useCallback(
    (storeId: string) => {
      const target = storesRef.current.find((s) => s.id === storeId)
      void runServerAction(() => reactivateAdminStore(storeId)).then(
        (result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void refreshStores()
          refreshAuditIfActive()
          toast.success({ heading: `Reactivated ${target?.name ?? "store"}` })
        }
      )
    },
    [refreshAuditIfActive, refreshStores]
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
      const target = storesRef.current.find((s) => s.id === storeId)
      void runServerAction(() => overrideStoreEntitlement(storeId, patch)).then(
        (result) => {
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return
          }
          void refreshStores()
          refreshAuditIfActive()
          toast.success({
            heading: `Entitlements updated for ${target?.name ?? "store"}`,
          })
        }
      )
    },
    [refreshAuditIfActive, refreshStores]
  )

  const resyncWebhook = React.useCallback(
    (storeId: string) => {
      const target = storesRef.current.find((s) => s.id === storeId)
      void runServerAction(() => resyncAdminWebhook(storeId)).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void refreshStores()
        refreshAuditIfActive()
        toast.success({
          heading: `Webhook resynced for ${target?.botUsername ?? "bot"}`,
          description: "Webhook secret rotated and bot store logo refreshed.",
        })
      })
    },
    [refreshAuditIfActive, refreshStores]
  )

  const syncStoreLogo = React.useCallback(
    (storeId: string) => {
      const target = storesRef.current.find((s) => s.id === storeId)
      void runServerAction(() => syncAdminStoreLogo(storeId)).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void refreshStores()
        refreshAuditIfActive()
        toast.success({
          heading: `Bot logo synced for ${target?.name ?? "store"}`,
          description:
            "Telegram bot image copied to HangBong storage without exposing the bot token.",
        })
      })
    },
    [refreshAuditIfActive, refreshStores]
  )

  const reviewKyc = React.useCallback(
    (
      submissionId: string,
      decision: "approved" | "rejected",
      note?: string
    ) => {
      const target = kycRef.current.find((k) => k.id === submissionId)
      void runServerAction(() =>
        reviewAdminKyc(submissionId, { decision, note })
      ).then((result) => {
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return
        }
        void refreshKyc()
        void refreshStores()
        refreshAuditIfActive()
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
    [refreshAuditIfActive, refreshKyc, refreshStores]
  )

  const startImpersonation = React.useCallback(
    async (
      storeId: string,
      reason: string
    ): Promise<ImpersonationSession | null> => {
      const target = storesRef.current.find((s) => s.id === storeId)
      const result = await runServerAction(() =>
        createStoreImpersonation(storeId)
      )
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
      setImpersonationSession(session)
      refreshAuditIfActive()
      toast({
        heading: "Read-only support session started",
        description: `Viewing ${session.storeName} for 15 minutes.`,
      })
      return session
    },
    [adminEmail, refreshAuditIfActive]
  )

  const exitImpersonation = React.useCallback(() => {
    clearImpersonationSession()
    toast({ heading: "Exited read-only support mode" })
  }, [])

  const value = React.useMemo<AdminContextValue>(
    () => ({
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

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>
}

export function useAdmin() {
  const ctx = React.useContext(AdminContext)
  if (!ctx) {
    throw new Error("useAdmin must be used within an AdminProvider.")
  }
  return ctx
}
