"use client"

import * as React from "react"
import { usePathname } from "next/navigation"

import type {
  ActivateStorePlanBody,
  ActivateUserPlanBody,
  AdminPlanAssignmentInput,
  UserApprovalStatus,
} from "@hangbong/contracts"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  runServerAction,
  useAdminBillingSubmissions,
  useAdminKyc,
  useAdminStores,
  useAdminUsers,
  useAuditLogs,
  useCursorQueryStatus,
  usePendingKeys,
  useQueryStatus,
  type CursorQueryStatus,
  type QueryStatus,
} from "@/hooks"
import {
  activateAdminStorePlan,
  activateAdminUserPlan,
  createStoreImpersonation,
  emailSuperAdminForMerchant,
  overrideStoreEntitlement,
  reactivateAdminStore,
  resyncAdminWebhook,
  reviewAdminKyc,
  reviewAdminUserApproval,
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
import { useAppQueryClient } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { createAdminScope } from "@/lib/query/scope"
import {
  hasPlatformPermission,
  type AdminPlanTier,
  type AdminStoreRecord,
  type ImpersonationSession,
  type KhqrTier,
  type KycSubmissionRecord,
  type PlatformAuditLogRecord,
  type PlatformRole,
} from "@/lib/admin-types"

interface AdminContextValue {
  principalId: string
  adminRole: PlatformRole
  adminEmail: string
  stores: AdminStoreRecord[]
  storesStatus: CursorQueryStatus
  kycSubmissions: KycSubmissionRecord[]
  kycStatus: QueryStatus
  auditLogs: PlatformAuditLogRecord[]
  auditLogsStatus: CursorQueryStatus
  pendingApprovalsCount: number
  pendingKycCount: number
  pendingBillingCount: number
  impersonation: ImpersonationSession | null
  pendingKeys: ReadonlySet<string>
  isActionPending: (key: string) => boolean
  reviewUserApproval: (
    userId: string,
    decision: UserApprovalStatus,
    note?: string,
    assignedPlan?: AdminPlanAssignmentInput | null
  ) => Promise<boolean>
  activateUserPlan: (
    userId: string,
    input: ActivateUserPlanBody
  ) => Promise<boolean>
  emailSuperAdmin: (userId: string) => Promise<boolean>
  suspendStore: (storeId: string, reason: string) => Promise<boolean>
  reactivateStore: (storeId: string) => Promise<boolean>
  overrideEntitlement: (
    storeId: string,
    patch: {
      plan: AdminPlanTier
      maxProducts: number
      khqrTier: KhqrTier
      walletEnabled: boolean
    }
  ) => Promise<boolean>
  activateStorePlan: (
    storeId: string,
    input: ActivateStorePlanBody
  ) => Promise<boolean>
  resyncWebhook: (storeId: string) => Promise<boolean>
  syncStoreLogo: (storeId: string) => Promise<boolean>
  reviewKyc: (
    submissionId: string,
    decision: "approved" | "rejected",
    note?: string
  ) => Promise<boolean>
  startImpersonation: (storeId: string, reason: string) => Promise<boolean>
  exitImpersonation: () => void
}

const AdminContext = React.createContext<AdminContextValue | null>(null)

export function AdminProvider({
  principalId = "",
  role: adminRole,
  email: adminEmail,
  children,
}: {
  principalId?: string
  role: PlatformRole
  email: string
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const impersonation = useImpersonationSession()
  const queryClient = useAppQueryClient()
  const adminScope = React.useMemo(
    () =>
      createAdminScope({
        principalId,
        impersonationSessionId: impersonation?.id,
      }),
    [impersonation?.id, principalId]
  )
  const pending = usePendingKeys()
  const runAction = pending.run

  const needsAuditLogs =
    pathname === "/admin" || pathname.startsWith("/admin/audit-logs")

  const storesQuery = useAdminStores({
    enabled: true,
    principalId,
    impersonationSessionId: impersonation?.id,
    limit: 100,
  })
  const auditLogsQuery = useAuditLogs({
    enabled: needsAuditLogs,
    principalId,
    impersonationSessionId: impersonation?.id,
    limit: 100,
  })
  const kycQuery = useAdminKyc({
    enabled: true,
    principalId,
    impersonationSessionId: impersonation?.id,
  })
  const canReadBilling = hasPlatformPermission(adminRole, "billing:read")
  const pendingBillingQuery = useAdminBillingSubmissions({
    enabled: canReadBilling,
    principalId,
    impersonationSessionId: impersonation?.id,
    status: "pending",
    limit: 100,
  })
  const canManageUsers = hasPlatformPermission(adminRole, "users:manage")
  const pendingApprovalsQuery = useAdminUsers({
    enabled: canManageUsers,
    principalId,
    impersonationSessionId: impersonation?.id,
    status: "pending",
    limit: 100,
  })

  const storesStatus = useCursorQueryStatus(storesQuery)
  const auditLogsStatus = useCursorQueryStatus(auditLogsQuery)
  const kycStatus = useQueryStatus(kycQuery)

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
  const pendingApprovalsCount = pendingApprovalsQuery.items.length
  const pendingBillingCount = pendingBillingQuery.items.length

  const storesRef = React.useRef(stores)
  const kycRef = React.useRef(kycSubmissions)
  const auditEnabledRef = React.useRef(needsAuditLogs)
  React.useEffect(() => {
    storesRef.current = stores
    kycRef.current = kycSubmissions
    auditEnabledRef.current = needsAuditLogs
  }, [kycSubmissions, needsAuditLogs, stores])

  const refreshAuditIfActive = React.useCallback(() => {
    if (auditEnabledRef.current && principalId) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.adminAuditLogs(adminScope),
      })
    }
  }, [adminScope, principalId, queryClient])

  const invalidateAdminStores = React.useCallback(() => {
    if (!principalId) return
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.adminScope(adminScope), "stores"],
    })
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.adminScope(adminScope), "platform-revenue"],
    })
  }, [adminScope, principalId, queryClient])

  const invalidateAdminUsers = React.useCallback(() => {
    if (!principalId) return
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.adminScope(adminScope), "users"],
    })
  }, [adminScope, principalId, queryClient])

  const suspendStore = React.useCallback(
    async (storeId: string, reason: string): Promise<boolean> => {
      const res = await runAction(`store:suspend:${storeId}`, async () => {
        const target = storesRef.current.find((s) => s.id === storeId)
        const result = await runServerAction(() =>
          suspendAdminStore(storeId, { reason })
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        invalidateAdminStores()
        refreshAuditIfActive()
        toast.warning({
          heading: `Suspended ${target?.name ?? "store"}`,
          description: "Telegram webhook removed and store access revoked.",
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, refreshAuditIfActive, runAction]
  )

  const reactivateStore = React.useCallback(
    async (storeId: string): Promise<boolean> => {
      const res = await runAction(`store:reactivate:${storeId}`, async () => {
        const target = storesRef.current.find((s) => s.id === storeId)
        const result = await runServerAction(() =>
          reactivateAdminStore(storeId)
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        invalidateAdminStores()
        refreshAuditIfActive()
        toast.success({ heading: `Reactivated ${target?.name ?? "store"}` })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, refreshAuditIfActive, runAction]
  )

  const overrideEntitlement = React.useCallback(
    async (
      storeId: string,
      patch: {
        plan: AdminPlanTier
        maxProducts: number
        khqrTier: KhqrTier
        walletEnabled: boolean
      }
    ): Promise<boolean> => {
      const res = await runAction(
        `store:entitlement:${storeId}`,
        async () => {
          const target = storesRef.current.find((s) => s.id === storeId)
          const result = await runServerAction(() =>
            overrideStoreEntitlement(storeId, patch)
          )
          if (!result.ok) {
            toast.warning({ heading: result.message })
            return false
          }
          invalidateAdminStores()
          refreshAuditIfActive()
          toast.success({
            heading: `Entitlements updated for ${target?.name ?? "store"}`,
          })
          return true
        }
      )
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, refreshAuditIfActive, runAction]
  )

  const activateStorePlan = React.useCallback(
    async (
      storeId: string,
      input: ActivateStorePlanBody
    ): Promise<boolean> => {
      const res = await runAction(`store:plan:${storeId}`, async () => {
        const target = storesRef.current.find((s) => s.id === storeId)
        const result = await runServerAction(() =>
          activateAdminStorePlan(storeId, input)
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        invalidateAdminStores()
        invalidateAdminUsers()
        refreshAuditIfActive()
        toast.success({
          heading: `Plan updated for ${target?.name ?? result.data.name}`,
          description:
            input.planCode === "free"
              ? "Store moved to Free plan."
              : input.durationMode === "no_expiry"
                ? `${input.planCode.toUpperCase()} active with no expiration.`
                : `${input.planCode.toUpperCase()} (${input.billingCycle}) activated.`,
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAdminUsers, refreshAuditIfActive, runAction]
  )

  const resyncWebhook = React.useCallback(
    async (storeId: string): Promise<boolean> => {
      const res = await runAction(`store:webhook:${storeId}`, async () => {
        const target = storesRef.current.find((s) => s.id === storeId)
        const result = await runServerAction(() => resyncAdminWebhook(storeId))
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        invalidateAdminStores()
        refreshAuditIfActive()
        toast.success({
          heading: `Webhook resynced for ${target?.botUsername ?? "bot"}`,
          description: "Webhook secret rotated and bot store logo refreshed.",
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, refreshAuditIfActive, runAction]
  )

  const syncStoreLogo = React.useCallback(
    async (storeId: string): Promise<boolean> => {
      const res = await runAction(`store:logo:${storeId}`, async () => {
        const target = storesRef.current.find((s) => s.id === storeId)
        const result = await runServerAction(() => syncAdminStoreLogo(storeId))
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        invalidateAdminStores()
        refreshAuditIfActive()
        toast.success({
          heading: `Bot logo synced for ${target?.name ?? "store"}`,
          description:
            "Telegram bot image copied to HangBong storage without exposing the bot token.",
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, refreshAuditIfActive, runAction]
  )

  const reviewKyc = React.useCallback(
    async (
      submissionId: string,
      decision: "approved" | "rejected",
      note?: string
    ): Promise<boolean> => {
      const res = await runAction(`kyc:review:${submissionId}`, async () => {
        const target = kycRef.current.find((k) => k.id === submissionId)
        const result = await runServerAction(() =>
          reviewAdminKyc(submissionId, { decision, note })
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        if (principalId) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.adminKyc(adminScope),
          })
        }
        invalidateAdminStores()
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
        return true
      })
      return res.ok ? res.value : false
    },
    [
      adminScope,
      invalidateAdminStores,
      principalId,
      queryClient,
      refreshAuditIfActive,
      runAction,
    ]
  )

  const reviewUserApproval = React.useCallback(
    async (
      userId: string,
      decision: UserApprovalStatus,
      note?: string,
      assignedPlan?: AdminPlanAssignmentInput | null
    ): Promise<boolean> => {
      const res = await runAction(`user:approval:${userId}`, async () => {
        const result = await runServerAction(() =>
          reviewAdminUserApproval(userId, { decision, note, assignedPlan })
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        invalidateAdminUsers()
        invalidateAdminStores()
        refreshAuditIfActive()
        const label = result.data.email ?? result.data.displayName
        if (decision === "approved") {
          toast.success({
            heading: `Authorized ${label}`,
            description: assignedPlan && assignedPlan.planCode !== "free"
              ? `Merchant approved with ${assignedPlan.planCode} launch plan.`
              : "Merchant can now create and launch stores in HangBong.",
          })
        } else if (decision === "rejected") {
          toast.warning({
            heading: `Rejected ${label}`,
            description: note?.trim() || "Merchant notified of decision.",
          })
        } else {
          toast({
            heading: `Marked ${label} pending review`,
            description: note?.trim() || "Store creation paused until re-authorized.",
          })
        }
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAdminUsers, refreshAuditIfActive, runAction]
  )

  const activateUserPlan = React.useCallback(
    async (
      userId: string,
      input: ActivateUserPlanBody
    ): Promise<boolean> => {
      const res = await runAction(`user:plan:${userId}`, async () => {
        const result = await runServerAction(() =>
          activateAdminUserPlan(userId, input)
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        invalidateAdminUsers()
        invalidateAdminStores()
        refreshAuditIfActive()
        const label = result.data.email ?? result.data.displayName
        toast.success({
          heading:
            (result.data.ownedStores?.length ?? 0) > 0
              ? `Plan activated for ${label}`
              : `Launch plan saved for ${label}`,
          description:
            (result.data.ownedStores?.length ?? 0) > 0
              ? `${input.planCode.toUpperCase()} applied to merchant store.`
              : `${input.planCode.toUpperCase()} will activate on their first store.`,
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAdminUsers, refreshAuditIfActive, runAction]
  )

  const emailSuperAdmin = React.useCallback(
    async (userId: string): Promise<boolean> => {
      const res = await runAction(`user:email-super-admin:${userId}`, async () => {
        const result = await runServerAction(() =>
          emailSuperAdminForMerchant(userId)
        )
        if (!result.ok) {
          toast.error({
            heading: "Could not send email",
            description: result.message,
          })
          return false
        }
        refreshAuditIfActive()
        toast.success({
          heading: "Email sent to Super Admin",
          description: `Review summary delivered to ${result.data.recipient}.`,
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [refreshAuditIfActive, runAction]
  )

  const startImpersonation = React.useCallback(
    async (storeId: string, reason: string): Promise<boolean> => {
      const res = await runAction(`store:impersonate:${storeId}`, async () => {
        const target = storesRef.current.find((s) => s.id === storeId)
        const result = await runServerAction(() =>
          createStoreImpersonation(storeId)
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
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
        return true
      })
      return res.ok ? res.value : false
    },
    [adminEmail, refreshAuditIfActive, runAction]
  )

  const exitImpersonation = React.useCallback(() => {
    clearImpersonationSession()
    toast({ heading: "Exited read-only support mode" })
  }, [])

  const value = React.useMemo<AdminContextValue>(
    () => ({
      principalId,
      adminRole,
      adminEmail,
      stores,
      storesStatus,
      kycSubmissions,
      kycStatus,
      auditLogs,
      auditLogsStatus,
      pendingApprovalsCount,
      pendingKycCount,
      pendingBillingCount,
      impersonation,
      pendingKeys: pending.pendingKeys,
      isActionPending: pending.isPending,
      reviewUserApproval,
      activateUserPlan,
      emailSuperAdmin,
      suspendStore,
      reactivateStore,
      overrideEntitlement,
      activateStorePlan,
      resyncWebhook,
      syncStoreLogo,
      reviewKyc,
      startImpersonation,
      exitImpersonation,
    }),
    [
      principalId,
      adminRole,
      adminEmail,
      stores,
      storesStatus,
      kycSubmissions,
      kycStatus,
      auditLogs,
      auditLogsStatus,
      pendingApprovalsCount,
      pendingKycCount,
      pendingBillingCount,
      impersonation,
      pending.pendingKeys,
      pending.isPending,
      reviewUserApproval,
      activateUserPlan,
      emailSuperAdmin,
      suspendStore,
      reactivateStore,
      overrideEntitlement,
      activateStorePlan,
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
