"use client"

import * as React from "react"
import { usePathname } from "next/navigation"

import type {
  ActivateStorePlanBody,
  ActivateUserPlanBody,
  AdminOverviewDto,
  AdminPlanAssignmentInput,
  AdminTriggerSubscriptionReminderResponse,
  SubscriptionAlertChannel,
  SubscriptionAlertDeliveryDto,
  SubscriptionAlertMilestone,
  UserApprovalStatus,
} from "@hangbong/contracts"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  runServerAction,
  useAdminBillingSubmissions,
  useAdminKyc,
  useAdminOverview,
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
  removeAdminStoreCover,
  resyncAdminWebhook,
  reviewAdminKyc,
  reviewAdminUserApproval,
  revokeAdminUserSessions,
  revokeStoreImpersonation,
  suspendAdminStore,
  syncAdminStoreLogo,
  triggerAdminStoreSubscriptionReminder,
  uploadAdminStoreCover,
} from "@/lib/api/admin"
import { clientReads } from "@/lib/api/client-reads"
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
  overview: AdminOverviewDto | null
  overviewStatus: QueryStatus
  stores: AdminStoreRecord[]
  storesStatus: CursorQueryStatus
  kycSubmissions: KycSubmissionRecord[]
  kycStatus: QueryStatus
  auditLogs: PlatformAuditLogRecord[]
  auditLogsStatus: CursorQueryStatus
  pendingApprovalsCount: number
  pendingKycCount: number
  pendingBillingCount: number
  deadLetterCount: number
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
  revokeUserSessions: (userId: string) => Promise<boolean>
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
  fetchStoreSubscriptionAlerts: (
    storeId: string,
    limit?: number
  ) => Promise<SubscriptionAlertDeliveryDto[]>
  sendStoreSubscriptionReminder: (
    storeId: string,
    input?: {
      milestone?: SubscriptionAlertMilestone
      channels?: SubscriptionAlertChannel[]
      note?: string
    }
  ) => Promise<AdminTriggerSubscriptionReminderResponse>
  resyncWebhook: (storeId: string) => Promise<boolean>
  syncStoreLogo: (storeId: string) => Promise<boolean>
  uploadStoreCover: (
    storeId: string,
    input: {
      imageBase64: string
      contentType:
        | "image/jpeg"
        | "image/png"
        | "image/webp"
        | "image/gif"
        | "image/avif"
    }
  ) => Promise<boolean>
  removeStoreCover: (storeId: string) => Promise<boolean>
  reviewKyc: (
    submissionId: string,
    decision: "approved" | "rejected",
    note?: string
  ) => Promise<boolean>
  startImpersonation: (storeId: string, reason: string) => Promise<boolean>
  renewImpersonation: () => Promise<boolean>
  exitImpersonation: () => Promise<void>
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

  const needsAuditLogs = pathname === "/admin"

  const overviewQuery = useAdminOverview({
    enabled: true,
    principalId,
    impersonationSessionId: impersonation?.id,
  })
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
    limit: 20,
  })
  const kycQuery = useAdminKyc({
    enabled: true,
    principalId,
    impersonationSessionId: impersonation?.id,
  })
  const canReadBilling = hasPlatformPermission(adminRole, "billing:read")
  const pendingBillingQuery = useAdminBillingSubmissions({
    enabled: canReadBilling && !overviewQuery.data,
    principalId,
    impersonationSessionId: impersonation?.id,
    status: "pending",
    limit: 100,
  })
  const canManageUsers = hasPlatformPermission(adminRole, "users:manage")
  const pendingApprovalsQuery = useAdminUsers({
    enabled: canManageUsers && !overviewQuery.data,
    principalId,
    impersonationSessionId: impersonation?.id,
    status: "pending",
    limit: 100,
  })

  const overview = overviewQuery.data ?? null
  const overviewStatus = useQueryStatus(overviewQuery)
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
    () =>
      overview?.queues.pendingKyc ??
      kycSubmissions.filter((item) => item.status === "pending").length,
    [kycSubmissions, overview?.queues.pendingKyc]
  )
  const pendingApprovalsCount =
    overview?.queues.pendingUsers ?? pendingApprovalsQuery.items.length
  const pendingBillingCount =
    overview?.queues.pendingBillingSlips ?? pendingBillingQuery.items.length
  const deadLetterCount = overview?.queues.deadLetterOutbox ?? 0

  const storesRef = React.useRef(stores)
  const kycRef = React.useRef(kycSubmissions)
  const impersonationRef = React.useRef(impersonation)
  React.useEffect(() => {
    storesRef.current = stores
    kycRef.current = kycSubmissions
    impersonationRef.current = impersonation
  }, [impersonation, kycSubmissions, stores])

  const invalidateAdminOverview = React.useCallback(() => {
    if (!principalId) return
    void queryClient.invalidateQueries({
      queryKey: queryKeys.adminOverview(adminScope),
    })
  }, [adminScope, principalId, queryClient])

  const invalidateAuditLogs = React.useCallback(() => {
    if (!principalId) return
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.adminScope(adminScope), "audit-logs"],
    })
  }, [adminScope, principalId, queryClient])

  const invalidateAdminStores = React.useCallback(() => {
    if (!principalId) return
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.adminScope(adminScope), "stores"],
    })
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.adminScope(adminScope), "platform-revenue"],
    })
    invalidateAdminOverview()
  }, [adminScope, invalidateAdminOverview, principalId, queryClient])

  const invalidateAdminUsers = React.useCallback(() => {
    if (!principalId) return
    void queryClient.invalidateQueries({
      queryKey: [...queryKeys.adminScope(adminScope), "users"],
    })
    invalidateAdminOverview()
  }, [adminScope, invalidateAdminOverview, principalId, queryClient])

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
        invalidateAuditLogs()
        toast.warning({
          heading: `Suspended ${target?.name ?? "store"}`,
          description: "Telegram webhook removed and store access revoked.",
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAuditLogs, runAction]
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
        invalidateAuditLogs()
        toast.success({ heading: `Reactivated ${target?.name ?? "store"}` })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAuditLogs, runAction]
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
          invalidateAuditLogs()
          toast.success({
            heading: `Entitlements updated for ${target?.name ?? "store"}`,
          })
          return true
        }
      )
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAuditLogs, runAction]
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
        invalidateAuditLogs()
        toast.success({
          heading: `Plan updated for ${target?.name ?? result.data.name}`,
          description:
            input.planCode === "free"
              ? "Store moved to Free plan."
              : input.subscriptionStatus === "trialing"
                ? `${input.planCode} trial activated.`
                : input.durationMode === "no_expiry"
                  ? `${input.planCode} active with no expiration.`
                  : `${input.planCode} (${input.billingCycle}) activated.`,
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAdminUsers, invalidateAuditLogs, runAction]
  )

  const fetchStoreSubscriptionAlerts = React.useCallback(
    async (
      storeId: string,
      limit = 30
    ): Promise<SubscriptionAlertDeliveryDto[]> => {
      const result = await clientReads.listAdminStoreSubscriptionAlerts(
        storeId,
        { limit },
        impersonationRef.current?.id
          ? { impersonationSessionId: impersonationRef.current.id }
          : undefined
      )
      if (!result.ok) {
        throw new Error(result.message)
      }
      return result.data
    },
    []
  )

  const sendStoreSubscriptionReminder = React.useCallback(
    async (
      storeId: string,
      input?: {
        milestone?: SubscriptionAlertMilestone
        channels?: SubscriptionAlertChannel[]
        note?: string
      }
    ): Promise<AdminTriggerSubscriptionReminderResponse> => {
      let response: AdminTriggerSubscriptionReminderResponse | null = null
      let failureMessage: string | null = null
      const res = await runAction(`store:reminder:${storeId}`, async () => {
        const result = await runServerAction(() =>
          triggerAdminStoreSubscriptionReminder(storeId, input)
        )
        if (!result.ok) {
          failureMessage = result.message
          return false
        }
        response = result.data
        if (principalId) {
          void queryClient.invalidateQueries({
            queryKey: [
              ...queryKeys.adminScope(adminScope),
              "stores",
              storeId,
              "subscription-alerts",
            ],
          })
        }
        invalidateAdminStores()
        invalidateAuditLogs()
        return true
      })
      if (!res.ok) {
        throw new Error("A reminder request is already in progress.")
      }
      if (!response) {
        throw new Error(failureMessage ?? "Could not send reminder.")
      }
      return response
    },
    [
      adminScope,
      invalidateAdminStores,
      invalidateAuditLogs,
      principalId,
      queryClient,
      runAction,
    ]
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
        invalidateAuditLogs()
        toast.success({
          heading: `Webhook resynced for ${target?.botUsername ?? "bot"}`,
          description: "Webhook secret rotated and bot store logo refreshed.",
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAuditLogs, runAction]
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
        invalidateAuditLogs()
        toast.success({
          heading: `Bot logo synced for ${target?.name ?? "store"}`,
          description:
            "Telegram bot image copied to HangBong storage without exposing the bot token.",
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAuditLogs, runAction]
  )

  const uploadStoreCover = React.useCallback(
    async (
      storeId: string,
      input: {
        imageBase64: string
        contentType:
          | "image/jpeg"
          | "image/png"
          | "image/webp"
          | "image/gif"
          | "image/avif"
      }
    ): Promise<boolean> => {
      const res = await runAction(`store:cover:${storeId}`, async () => {
        const target = storesRef.current.find((s) => s.id === storeId)
        const result = await runServerAction(() =>
          uploadAdminStoreCover(storeId, input)
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        invalidateAdminStores()
        invalidateAuditLogs()
        toast.success({
          heading: `Storefront cover updated for ${target?.name ?? "store"}`,
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAuditLogs, runAction]
  )

  const removeStoreCover = React.useCallback(
    async (storeId: string): Promise<boolean> => {
      const res = await runAction(`store:cover:${storeId}`, async () => {
        const target = storesRef.current.find((s) => s.id === storeId)
        const result = await runServerAction(() => removeAdminStoreCover(storeId))
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        invalidateAdminStores()
        invalidateAuditLogs()
        toast.success({
          heading: `Storefront cover removed for ${target?.name ?? "store"}`,
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAuditLogs, runAction]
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
        invalidateAuditLogs()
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
      invalidateAuditLogs,
      principalId,
      queryClient,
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
        invalidateAuditLogs()
        const label = result.data.email ?? result.data.displayName
        if (decision === "approved") {
          toast.success({
            heading: `Authorized ${label}`,
            description:
              assignedPlan && assignedPlan.planCode !== "free"
                ? assignedPlan.subscriptionStatus === "trialing"
                  ? `Merchant approved with ${assignedPlan.planCode} trial launch plan.`
                  : `Merchant approved with ${assignedPlan.planCode} launch plan.`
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
            description:
              note?.trim() || "Store creation paused until re-authorized.",
          })
        }
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAdminUsers, invalidateAuditLogs, runAction]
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
        invalidateAuditLogs()
        const label = result.data.email ?? result.data.displayName
        const planModeSuffix =
          input.planCode !== "free" && input.subscriptionStatus === "trialing"
            ? " trial"
            : ""
        toast.success({
          heading:
            (result.data.ownedStores?.length ?? 0) > 0
              ? `Plan activated for ${label}`
              : `Launch plan saved for ${label}`,
          description:
            (result.data.ownedStores?.length ?? 0) > 0
              ? `${input.planCode}${planModeSuffix} applied to merchant store.`
              : `${input.planCode}${planModeSuffix} will activate on their first store.`,
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminStores, invalidateAdminUsers, invalidateAuditLogs, runAction]
  )

  const revokeUserSessions = React.useCallback(
    async (userId: string): Promise<boolean> => {
      const res = await runAction(`user:revoke-sessions:${userId}`, async () => {
        const result = await runServerAction(() =>
          revokeAdminUserSessions(userId)
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        invalidateAdminUsers()
        invalidateAuditLogs()
        toast.success({
          heading: "Active sessions revoked",
          description: "The user must sign in again on all devices.",
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [invalidateAdminUsers, invalidateAuditLogs, runAction]
  )

  const emailSuperAdmin = React.useCallback(
    async (userId: string): Promise<boolean> => {
      const res = await runAction(
        `user:email-super-admin:${userId}`,
        async () => {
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
          invalidateAuditLogs()
          toast.success({
            heading: "Email sent to Super Admin",
            description: `Review summary delivered to ${result.data.recipient}.`,
          })
          return true
        }
      )
      return res.ok ? res.value : false
    },
    [invalidateAuditLogs, runAction]
  )

  const startImpersonation = React.useCallback(
    async (storeId: string, reason: string): Promise<boolean> => {
      const res = await runAction(`store:impersonate:${storeId}`, async () => {
        const target = storesRef.current.find((s) => s.id === storeId)
        const trimmedReason = reason.trim()
        const result = await runServerAction(() =>
          createStoreImpersonation(storeId, {
            reason: trimmedReason || undefined,
          })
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
          reason: trimmedReason,
          startedBy: adminEmail,
          expiresAtMs: Number.isNaN(parsedExpiry)
            ? Date.now() + 15 * 60 * 1000
            : parsedExpiry,
        }
        setImpersonationSession(session)
        invalidateAuditLogs()
        toast({
          heading: "Read-only support session started",
          description: `Viewing ${session.storeName} for 15 minutes.`,
        })
        return true
      })
      return res.ok ? res.value : false
    },
    [adminEmail, invalidateAuditLogs, runAction]
  )

  const renewImpersonation = React.useCallback(async (): Promise<boolean> => {
    const current = impersonationRef.current
    if (!current) return false
    const res = await runAction(
      `store:impersonate:renew:${current.storeId}`,
      async () => {
        const trimmedReason = current.reason.trim()
        const result = await runServerAction(() =>
          createStoreImpersonation(current.storeId, {
            reason: trimmedReason || undefined,
          })
        )
        if (!result.ok) {
          toast.warning({ heading: result.message })
          return false
        }
        const parsedExpiry = Date.parse(result.data.expiresAt)
        setImpersonationSession({
          ...current,
          id: result.data.id,
          expiresAtMs: Number.isNaN(parsedExpiry)
            ? Date.now() + 15 * 60 * 1000
            : parsedExpiry,
        })
        invalidateAuditLogs()
        toast.success({
          heading: "Support session renewed",
          description: `Extended read-only access for ${current.storeName} by 15 minutes.`,
        })
        return true
      }
    )
    return res.ok ? res.value : false
  }, [invalidateAuditLogs, runAction])

  const exitImpersonation = React.useCallback(async () => {
    const current = impersonationRef.current
    if (current?.id) {
      await runServerAction(() => revokeStoreImpersonation(current.id))
    }
    clearImpersonationSession()
    invalidateAuditLogs()
    toast({ heading: "Exited read-only support mode" })
  }, [invalidateAuditLogs])

  const value = React.useMemo<AdminContextValue>(
    () => ({
      principalId,
      adminRole,
      adminEmail,
      overview,
      overviewStatus,
      stores,
      storesStatus,
      kycSubmissions,
      kycStatus,
      auditLogs,
      auditLogsStatus,
      pendingApprovalsCount,
      pendingKycCount,
      pendingBillingCount,
      deadLetterCount,
      impersonation,
      pendingKeys: pending.pendingKeys,
      isActionPending: pending.isPending,
      reviewUserApproval,
      activateUserPlan,
      revokeUserSessions,
      emailSuperAdmin,
      suspendStore,
      reactivateStore,
      overrideEntitlement,
      activateStorePlan,
      fetchStoreSubscriptionAlerts,
      sendStoreSubscriptionReminder,
      resyncWebhook,
      syncStoreLogo,
      uploadStoreCover,
      removeStoreCover,
      reviewKyc,
      startImpersonation,
      renewImpersonation,
      exitImpersonation,
    }),
    [
      principalId,
      adminRole,
      adminEmail,
      overview,
      overviewStatus,
      stores,
      storesStatus,
      kycSubmissions,
      kycStatus,
      auditLogs,
      auditLogsStatus,
      pendingApprovalsCount,
      pendingKycCount,
      pendingBillingCount,
      deadLetterCount,
      impersonation,
      pending.pendingKeys,
      pending.isPending,
      reviewUserApproval,
      activateUserPlan,
      revokeUserSessions,
      emailSuperAdmin,
      suspendStore,
      reactivateStore,
      overrideEntitlement,
      activateStorePlan,
      fetchStoreSubscriptionAlerts,
      sendStoreSubscriptionReminder,
      resyncWebhook,
      syncStoreLogo,
      uploadStoreCover,
      removeStoreCover,
      reviewKyc,
      startImpersonation,
      renewImpersonation,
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
