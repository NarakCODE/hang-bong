"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import Link from "next/link"
import type {
  ActivateUserPlanBody,
  AdminPlanActivationStatus,
  AdminPlanAssignmentInput,
  AdminPlanDurationMode,
  SubscriptionBillingCycle,
  SubscriptionPlanDto,
  UserApprovalStatus,
} from "@hangbong/contracts"
import { EllipsisIcon, MailIcon } from "lucide-react"
import { HugeiconsIcon } from "@hugeicons/react"
import { RepeatIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/ui/sheet"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { Spinner } from "@workspace/ui/components/ui/spinner"
import { Textarea } from "@workspace/ui/components/ui/textarea"

import { useAdmin } from "@/components/admin/admin-provider"
import {
  formatAssignedPlanSummary,
  formatSubscriptionSummary,
  PlanScheduleFields,
} from "@/components/admin/plan-schedule-fields"
import { useAdminSubscriptionPlans, useAdminUsers } from "@/hooks"
import {
  hasPlatformPermission,
  PLATFORM_ROLE_META,
  type AdminPlanTier,
} from "@/lib/admin-types"
import type { AdminUserApiRecord } from "@/lib/api/schemas"
import { cn } from "@/lib/utils"

type ApprovalFilter = UserApprovalStatus | "all"

const SEARCH_DEBOUNCE_MS = 250

const APPROVAL_BADGE: Record<
  UserApprovalStatus,
  { label: string; type: BadgeType }
> = {
  pending: { label: "Pending", type: "amber" },
  approved: { label: "Approved", type: "green" },
  rejected: { label: "Rejected", type: "red" },
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

function initialsFor(
  user: Pick<AdminUserApiRecord, "displayName" | "email">
): string {
  const source = user.displayName.trim() || user.email?.trim() || "M"
  return source.slice(0, 2).toUpperCase()
}

function summarizePlanForRow(user: AdminUserApiRecord): {
  label: string
  badgeType: BadgeType
  detail: string
} {
  const ownedStores = user.ownedStores ?? []
  const storeCount = user.storeCount || ownedStores.length
  const storeLabel =
    storeCount === 0
      ? "No stores yet"
      : `${storeCount} ${storeCount === 1 ? "store" : "stores"}`

  if (ownedStores.length > 0) {
    const leadStore =
      ownedStores.find((s) => s.plan !== "free") ?? ownedStores[0]!
    return {
      label: leadStore.plan,
      badgeType: leadStore.plan === "pro" ? "purple" : "default",
      detail: storeLabel,
    }
  }

  if (user.assignedPlan) {
    return {
      label: user.assignedPlan.planCode,
      badgeType: user.assignedPlan.planCode === "pro" ? "purple" : "blue",
      detail: user.assignedPlan.appliedAt ? storeLabel : "Launch plan",
    }
  }

  return {
    label: "free",
    badgeType: "default",
    detail: storeLabel,
  }
}

function ApprovalsTableSkeleton() {
  return (
    <SkeletonGroup label="Loading merchant approval queue">
      <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary sm:hidden">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="flex flex-col gap-2.5 px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <Skeleton width="32px" height="32px" className="shrink-0 rounded-full" />
                <div className="flex min-w-0 flex-col gap-1">
                  <SkeletonText variant="text-body-small-medium" width="132px" />
                  <SkeletonText variant="text-body-mini-regular" width="168px" />
                </div>
              </div>
              <Skeleton width="64px" height="22px" className="rounded-full" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <SkeletonText variant="text-body-mini-regular" width="110px" />
              <SkeletonText variant="text-body-mini-regular" width="76px" />
            </div>
          </div>
        ))}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
        <table className="w-full min-w-184 table-fixed border-collapse text-start">
          <thead>
            <tr className="border-b border-border-gray text-body-mini-medium text-text-secondary">
              <th className="w-64 px-4 py-3 font-medium">Merchant</th>
              <th className="hidden w-24 px-4 py-3 font-medium md:table-cell">
                Country
              </th>
              <th className="hidden w-48 px-4 py-3 font-medium lg:table-cell">
                Stores &amp; plan
              </th>
              <th className="w-36 px-4 py-3 text-end font-medium">Registered</th>
              <th className="w-28 px-4 py-3 text-end font-medium">Status</th>
              <th className="w-12 px-2 py-3 text-end font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-gray">
            {Array.from({ length: 5 }).map((_, index) => (
              <tr key={index}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Skeleton
                      width="32px"
                      height="32px"
                      className="shrink-0 rounded-full"
                    />
                    <div className="flex min-w-0 flex-col gap-1">
                      <SkeletonText
                        variant="text-body-small-medium"
                        width="136px"
                      />
                      <SkeletonText
                        variant="text-body-mini-regular"
                        width="176px"
                      />
                    </div>
                  </div>
                </td>
                <td className="hidden px-4 py-3 md:table-cell">
                  <SkeletonText variant="text-body-mini-regular" width="32px" />
                </td>
                <td className="hidden px-4 py-3 lg:table-cell">
                  <div className="flex flex-col gap-1">
                    <SkeletonText
                      variant="text-body-mini-regular"
                      width="84px"
                    />
                    <SkeletonText
                      variant="text-body-micro-regular"
                      width="104px"
                    />
                  </div>
                </td>
                <td className="px-4 py-3 text-end">
                  <div className="flex justify-end">
                    <SkeletonText
                      variant="text-body-mini-regular"
                      width="80px"
                    />
                  </div>
                </td>
                <td className="px-4 py-3 text-end">
                  <div className="flex justify-end">
                    <Skeleton
                      width="68px"
                      height="22px"
                      className="rounded-full"
                    />
                  </div>
                </td>
                <td className="px-2 py-3" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SkeletonGroup>
  )
}

function MerchantRowActionsMenu({
  user,
  isSelfAccount,
  rowBusy,
  onOpenDrawer,
  onQuickApprove,
  onEmailSuperAdmin,
  onRevokeSessions,
}: {
  user: AdminUserApiRecord
  isSelfAccount: boolean
  rowBusy: boolean
  onOpenDrawer: (userId: string) => void
  onQuickApprove: (user: AdminUserApiRecord) => void
  onEmailSuperAdmin: (userId: string) => void
  onRevokeSessions: (user: AdminUserApiRecord) => void
}) {
  const canQuickApprove = !isSelfAccount && user.approvalStatus !== "approved"

  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <Button
          type="button"
          mode="ghost"
          size="icon-sm"
          disabled={rowBusy}
          aria-label={`Actions for ${user.displayName}`}
          className="relative z-10 text-text-secondary hover:text-text-primary"
          onClick={(event) => event.stopPropagation()}
        >
          <EllipsisIcon aria-hidden="true" className="size-4" />
        </Button>
      </Dropdown.Trigger>
      <Dropdown.Content align="end" className="w-52">
        <Dropdown.Item
          start="info"
          onSelect={() => onOpenDrawer(user.id)}
        >
          Review details
        </Dropdown.Item>
        {canQuickApprove ? (
          <Dropdown.Item
            start="check"
            onSelect={() => onQuickApprove(user)}
          >
            Authorize merchant
          </Dropdown.Item>
        ) : null}
        <Dropdown.Item
          start={
            <MailIcon
              aria-hidden="true"
              strokeWidth={1.75}
              className="size-4"
            />
          }
          onSelect={() => onEmailSuperAdmin(user.id)}
        >
          Email Super Admin
        </Dropdown.Item>
        {!isSelfAccount ? (
          <>
            <Dropdown.Separator />
            <Dropdown.Item
              destructive
              start="warning"
              onSelect={() => onRevokeSessions(user)}
            >
              Revoke sessions
            </Dropdown.Item>
          </>
        ) : null}
      </Dropdown.Content>
    </Dropdown.Root>
  )
}

function UserPlanSection({
  user,
  plans,
  savingPlan,
  onActivatePlan,
}: {
  user: AdminUserApiRecord
  plans: readonly SubscriptionPlanDto[]
  savingPlan: boolean
  onActivatePlan: (
    userId: string,
    input: ActivateUserPlanBody
  ) => Promise<boolean>
}) {
  const ownedStores = user.ownedStores ?? []
  const hasOwnedStores = ownedStores.length > 0
  const [selectedStoreId, setSelectedStoreId] = React.useState(
    ownedStores[0]?.id ?? ""
  )
  const targetStore =
    ownedStores.find((s) => s.id === selectedStoreId) ?? ownedStores[0] ?? null

  const initialPlan: AdminPlanTier = targetStore
    ? targetStore.plan
    : (user.assignedPlan?.planCode ?? "free")
  const initialSubscriptionStatus: AdminPlanActivationStatus = targetStore
    ? targetStore.subscription?.status === "trialing"
      ? "trialing"
      : "active"
    : (user.assignedPlan?.subscriptionStatus ?? "active")
  const initialCycle: SubscriptionBillingCycle = targetStore
    ? (targetStore.subscription?.billingCycle ?? "monthly")
    : (user.assignedPlan?.billingCycle ?? "monthly")
  const rawInitialMode: AdminPlanDurationMode = targetStore
    ? targetStore.plan !== "free" &&
      targetStore.subscription &&
      !targetStore.subscription.currentPeriodEnd
      ? "no_expiry"
      : "cycle"
    : (user.assignedPlan?.durationMode ?? "cycle")
  const initialMode: AdminPlanDurationMode =
    initialSubscriptionStatus === "trialing" && rawInitialMode === "no_expiry"
      ? "custom_days"
      : rawInitialMode
  const initialDays = user.assignedPlan?.durationDays
    ? String(user.assignedPlan.durationDays)
    : initialSubscriptionStatus === "trialing"
      ? "14"
      : "30"

  const [planCode, setPlanCode] = React.useState<AdminPlanTier>(initialPlan)
  const [subscriptionStatus, setSubscriptionStatus] =
    React.useState<AdminPlanActivationStatus>(initialSubscriptionStatus)
  const [billingCycle, setBillingCycle] =
    React.useState<SubscriptionBillingCycle>(initialCycle)
  const [durationMode, setDurationMode] =
    React.useState<AdminPlanDurationMode>(initialMode)
  const [durationDays, setDurationDays] = React.useState(initialDays)
  const [extendCurrentPeriod, setExtendCurrentPeriod] = React.useState(false)
  const [note, setNote] = React.useState("")

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (savingPlan) return
    const effectiveStatus: AdminPlanActivationStatus =
      planCode === "free" ? "active" : subscriptionStatus
    const effectiveMode: AdminPlanDurationMode =
      effectiveStatus === "trialing" && durationMode === "no_expiry"
        ? "custom_days"
        : durationMode
    const parsedDays = Math.max(
      1,
      Math.min(
        3650,
        Number.parseInt(durationDays, 10) ||
          (effectiveStatus === "trialing" ? 14 : 30)
      )
    )
    const ok = await onActivatePlan(user.id, {
      storeId: targetStore?.id,
      planCode,
      billingCycle,
      durationMode: effectiveMode,
      durationDays: effectiveMode === "custom_days" ? parsedDays : undefined,
      subscriptionStatus: effectiveStatus,
      extendCurrentPeriod:
        Boolean(targetStore) &&
        planCode !== "free" &&
        effectiveMode !== "no_expiry"
          ? extendCurrentPeriod
          : false,
      note: note.trim() || undefined,
    })
    if (ok) {
      setNote("")
    }
  }

  const canExtendTarget = Boolean(
    targetStore?.subscription &&
      (targetStore.subscription.status === "active" ||
        targetStore.subscription.status === "trialing") &&
      targetStore.subscription.planCode === planCode &&
      targetStore.subscription.currentPeriodEnd
  )

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3.5 border-t border-border-gray pt-5"
    >
      <div className="flex flex-col gap-0.5">
        <h3 className="text-body-regular-medium text-text-primary">
          {hasOwnedStores
            ? "Activate or comp store plan"
            : "Launch plan for first store"}
        </h3>
        <p className="text-body-mini-regular text-text-secondary">
          {hasOwnedStores
            ? "Immediately updates store entitlements and subscription billing period."
            : "Pre-assign a plan that activates automatically when this client creates their first store."}
        </p>
      </div>

      {hasOwnedStores && ownedStores.length > 1 && targetStore ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-body-small-medium text-text-primary">
            Target store
          </span>
          <Dropdown.Root>
            <Dropdown.Trigger
              fullSizeAndButtonWithChevronToTheRight
              aria-label={`${targetStore.name} — target store`}
              className="w-full"
            >
              {targetStore.name} (/{targetStore.slug})
            </Dropdown.Trigger>
            <Dropdown.Content fullWidth align="start">
              <Dropdown.RadioGroup
                value={targetStore.id}
                onValueChange={(nextId) => {
                  setSelectedStoreId(nextId)
                  const nextStore = ownedStores.find((s) => s.id === nextId)
                  if (nextStore) {
                    const nextStatus: AdminPlanActivationStatus =
                      nextStore.subscription?.status === "trialing"
                        ? "trialing"
                        : "active"
                    setPlanCode(nextStore.plan)
                    setSubscriptionStatus(nextStatus)
                    setBillingCycle(
                      nextStore.subscription?.billingCycle ?? "monthly"
                    )
                    setDurationMode(
                      nextStore.plan !== "free" &&
                        nextStatus !== "trialing" &&
                        nextStore.subscription &&
                        !nextStore.subscription.currentPeriodEnd
                        ? "no_expiry"
                        : "cycle"
                    )
                    setExtendCurrentPeriod(false)
                  }
                }}
              >
                {ownedStores.map((item) => (
                  <Dropdown.RadioItem key={item.id} value={item.id}>
                    {item.name} (/{item.slug})
                  </Dropdown.RadioItem>
                ))}
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>
        </div>
      ) : null}

      <PlanScheduleFields
        planCode={planCode}
        onPlanChange={(next) => {
          setPlanCode(next)
          if (next === "free") {
            setSubscriptionStatus("active")
            setExtendCurrentPeriod(false)
          }
        }}
        subscriptionStatus={subscriptionStatus}
        onSubscriptionStatusChange={setSubscriptionStatus}
        billingCycle={billingCycle}
        onBillingCycleChange={setBillingCycle}
        durationMode={durationMode}
        onDurationModeChange={setDurationMode}
        durationDays={durationDays}
        onDurationDaysChange={setDurationDays}
        plans={plans}
        allowFreeLabel={hasOwnedStores ? "Free" : "Free (default)"}
        canExtendCurrentPeriod={canExtendTarget}
        extendCurrentPeriod={extendCurrentPeriod}
        onExtendCurrentPeriodChange={setExtendCurrentPeriod}
        currentPeriodEnd={targetStore?.subscription?.currentPeriodEnd}
        note={note}
        onNoteChange={setNote}
        ariaLabelPrefix="Merchant plan"
      />

      <div className="flex justify-end">
        <Button
          type="submit"
          mode="secondary"
          size="small"
          iconStart={
            <HugeiconsIcon
              icon={Tick02Icon}
              strokeWidth={2}
              aria-hidden="true"
            />
          }
          loading={{ isLoading: savingPlan }}
        >
          {hasOwnedStores ? "Activate plan" : "Save launch plan"}
        </Button>
      </div>
    </form>
  )
}

function AdminApprovalsContent() {
  const searchParams = useSearchParams()
  const initialQuery = searchParams.get("q") ?? ""
  const {
    principalId,
    adminRole,
    impersonation,
    reviewUserApproval,
    activateUserPlan,
    revokeUserSessions,
    emailSuperAdmin,
    isActionPending,
  } = useAdmin()
  const canManageUsers = hasPlatformPermission(adminRole, "users:manage")

  const plansQuery = useAdminSubscriptionPlans({
    enabled: canManageUsers,
    principalId,
    impersonationSessionId: impersonation?.id,
  })

  const [filter, setFilter] = React.useState<ApprovalFilter>(() =>
    initialQuery ? "all" : "pending"
  )
  const [searchInput, setSearchInput] = React.useState(initialQuery)
  const [debouncedQuery, setDebouncedQuery] = React.useState(
    initialQuery.trim()
  )
  const [drawerUserId, setDrawerUserId] = React.useState<string | null>(null)
  const [retainedUser, setRetainedUser] =
    React.useState<AdminUserApiRecord | null>(null)
  const [revokeTarget, setRevokeTarget] =
    React.useState<AdminUserApiRecord | null>(null)
  const [revokeConfirmOpen, setRevokeConfirmOpen] = React.useState(false)
  const [noteState, setNoteState] = React.useState<{
    userId: string | null
    note: string
    error: string | null
  }>({ userId: null, note: "", error: null })
  const [pendingDecisionById, setPendingDecisionById] = React.useState<
    Record<string, UserApprovalStatus>
  >({})
  const [approvalPlanState, setApprovalPlanState] = React.useState<{
    userId: string | null
    planCode: AdminPlanTier
    subscriptionStatus: AdminPlanActivationStatus
    billingCycle: SubscriptionBillingCycle
    durationMode: AdminPlanDurationMode
    durationDays: string
  }>({
    userId: null,
    planCode: "free",
    subscriptionStatus: "active",
    billingCycle: "monthly",
    durationMode: "cycle",
    durationDays: "30",
  })

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim())
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const usersQuery = useAdminUsers({
    enabled: canManageUsers,
    principalId,
    impersonationSessionId: impersonation?.id,
    q: debouncedQuery || undefined,
    status: filter === "all" ? undefined : filter,
    limit: 50,
  })

  const users = usersQuery.items
  const liveDrawerUser = drawerUserId
    ? (users.find((u) => u.id === drawerUserId) ?? null)
    : null

  if (liveDrawerUser && liveDrawerUser !== retainedUser) {
    setRetainedUser(liveDrawerUser)
  }

  const drawerOpen = Boolean(liveDrawerUser)
  const drawerUser = liveDrawerUser ?? retainedUser
  const drawerUserKey = drawerUser?.id ?? null

  const reviewNote =
    noteState.userId === drawerUserKey ? noteState.note : ""
  const noteError =
    noteState.userId === drawerUserKey ? noteState.error : null

  const setReviewNote = (value: string) => {
    setNoteState({ userId: drawerUserKey, note: value, error: null })
  }

  const approvalPlanForDrawer =
    approvalPlanState.userId === drawerUserKey
      ? approvalPlanState
      : {
          userId: drawerUserKey,
          planCode: (drawerUser?.assignedPlan?.planCode ??
            "free") as AdminPlanTier,
          subscriptionStatus: (drawerUser?.assignedPlan?.subscriptionStatus ??
            "active") as AdminPlanActivationStatus,
          billingCycle: (drawerUser?.assignedPlan?.billingCycle ??
            "monthly") as SubscriptionBillingCycle,
          durationMode: (drawerUser?.assignedPlan?.durationMode ??
            "cycle") as AdminPlanDurationMode,
          durationDays: drawerUser?.assignedPlan?.durationDays
            ? String(drawerUser.assignedPlan.durationDays)
            : "30",
        }

  const updateApprovalPlan = (
    user: AdminUserApiRecord,
    patch: Partial<{
      planCode: AdminPlanTier
      subscriptionStatus: AdminPlanActivationStatus
      billingCycle: SubscriptionBillingCycle
      durationMode: AdminPlanDurationMode
      durationDays: string
    }>
  ) => {
    setApprovalPlanState((prev) => {
      const base =
        prev.userId === user.id
          ? prev
          : {
              userId: user.id,
              planCode: (user.assignedPlan?.planCode ??
                "free") as AdminPlanTier,
              subscriptionStatus: (user.assignedPlan?.subscriptionStatus ??
                "active") as AdminPlanActivationStatus,
              billingCycle: (user.assignedPlan?.billingCycle ??
                "monthly") as SubscriptionBillingCycle,
              durationMode: (user.assignedPlan?.durationMode ??
                "cycle") as AdminPlanDurationMode,
              durationDays: user.assignedPlan?.durationDays
                ? String(user.assignedPlan.durationDays)
                : "30",
            }
      return { ...base, ...patch, userId: user.id }
    })
  }

  const drawerPending = drawerUser
    ? isActionPending(`user:approval:${drawerUser.id}`)
    : false
  const drawerPlanPending = drawerUser
    ? isActionPending(`user:plan:${drawerUser.id}`)
    : false
  const drawerEmailPending = drawerUser
    ? isActionPending(`user:email-super-admin:${drawerUser.id}`)
    : false
  const drawerRevokePending = drawerUser
    ? isActionPending(`user:revoke-sessions:${drawerUser.id}`)
    : false
  const revokeTargetPending = revokeTarget
    ? isActionPending(`user:revoke-sessions:${revokeTarget.id}`)
    : false
  const drawerDecision = drawerUser
    ? pendingDecisionById[drawerUser.id]
    : undefined

  const isDrawerSelfAccount = Boolean(
    drawerUser && drawerUser.id === principalId
  )
  const isDrawerStaffAccount = Boolean(
    drawerUser && drawerUser.platformRole !== "user"
  )

  const openDrawer = (userId: string) => {
    const found = users.find((u) => u.id === userId)
    if (found) setRetainedUser(found)
    setDrawerUserId(userId)
  }

  const handleDecision = async (
    target: AdminUserApiRecord,
    decision: UserApprovalStatus,
    options?: { quick?: boolean }
  ) => {
    const trimmed = options?.quick ? "" : reviewNote.trim()
    if ((decision === "rejected" || decision === "pending") && !trimmed) {
      setNoteState({
        userId: target.id,
        note: reviewNote,
        error:
          decision === "rejected"
            ? "Add a short reason before rejecting this account."
            : "Add a short reason before marking this account pending.",
      })
      return
    }

    setPendingDecisionById((prev) => ({ ...prev, [target.id]: decision }))
    try {
      const effectiveApprovalStatus: AdminPlanActivationStatus =
        approvalPlanForDrawer.planCode === "free"
          ? "active"
          : approvalPlanForDrawer.subscriptionStatus
      const effectiveApprovalMode: AdminPlanDurationMode =
        effectiveApprovalStatus === "trialing" &&
        approvalPlanForDrawer.durationMode === "no_expiry"
          ? "custom_days"
          : approvalPlanForDrawer.durationMode
      const assignedPlan: AdminPlanAssignmentInput | null | undefined =
        options?.quick || decision !== "approved"
          ? undefined
          : approvalPlanForDrawer.planCode === "free"
            ? target.assignedPlan
              ? null
              : undefined
            : {
                planCode: approvalPlanForDrawer.planCode,
                billingCycle: approvalPlanForDrawer.billingCycle,
                durationMode: effectiveApprovalMode,
                subscriptionStatus: effectiveApprovalStatus,
                durationDays:
                  effectiveApprovalMode === "custom_days"
                    ? Math.max(
                        1,
                        Math.min(
                          3650,
                          Number.parseInt(
                            approvalPlanForDrawer.durationDays,
                            10
                          ) || (effectiveApprovalStatus === "trialing" ? 14 : 30)
                        )
                      )
                    : undefined,
              }
      const ok = await reviewUserApproval(
        target.id,
        decision,
        trimmed || undefined,
        assignedPlan
      )
      if (ok) {
        setNoteState({ userId: target.id, note: "", error: null })
      }
    } finally {
      setPendingDecisionById((prev) => {
        const next = { ...prev }
        delete next[target.id]
        return next
      })
    }
  }

  const openRevokeDialog = (target: AdminUserApiRecord) => {
    setRevokeTarget(target)
    setRevokeConfirmOpen(true)
  }

  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-title-mini-medium text-text-primary">
            Merchant approvals
          </h1>
          {!usersQuery.loading ? (
            <span className="text-body-mini-regular text-text-tertiary tabular-nums">
              {users.length} {users.length === 1 ? "account" : "accounts"}
            </span>
          ) : null}
        </div>
        <Button
          type="button"
          mode="ghost"
          size="small"
          iconStart={
            <HugeiconsIcon
              icon={RepeatIcon}
              strokeWidth={2}
              aria-hidden="true"
            />
          }
          loading={{
            isLoading: usersQuery.refreshing && !usersQuery.isPlaceholderData,
          }}
          onClick={() => void usersQuery.refresh()}
        >
          Refresh
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full sm:max-w-sm">
          <SearchField
            value={searchInput}
            onValueChange={setSearchInput}
            placeholder="Search name or email"
            aria-label="Search merchant accounts"
          />
        </div>
        <SegmentedToggleGroup.Root
          value={filter}
          onValueChange={(next) => setFilter(next as ApprovalFilter)}
          aria-label="Filter merchants by approval status"
        >
          <SegmentedToggleGroup.Item value="pending">
            Pending
          </SegmentedToggleGroup.Item>
          <SegmentedToggleGroup.Item value="approved">
            Approved
          </SegmentedToggleGroup.Item>
          <SegmentedToggleGroup.Item value="rejected">
            Rejected
          </SegmentedToggleGroup.Item>
          <SegmentedToggleGroup.Item value="all">All</SegmentedToggleGroup.Item>
        </SegmentedToggleGroup.Root>
      </div>

      {usersQuery.loading ? (
        <ApprovalsTableSkeleton />
      ) : usersQuery.error && users.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-border bg-red-muted-fill px-4 py-3">
          <span className="text-body-small-regular text-red-emphasis">
            {usersQuery.error.message}
          </span>
          <Button
            type="button"
            mode="secondary"
            secondarySurface="page"
            size="small"
            iconStart="refresh"
            loading={{ isLoading: usersQuery.refreshing }}
            onClick={() => void usersQuery.refresh()}
          >
            Retry
          </Button>
        </div>
      ) : users.length === 0 ? (
        <EmptyState
          size="page"
          icon="user-plus"
          title={
            filter === "pending"
              ? "No pending registrations"
              : "No accounts match this filter"
          }
          description="First-time merchants awaiting super admin authorization appear here before creating stores."
        />
      ) : (
        <div
          aria-busy={usersQuery.isPlaceholderData}
          className={cn(
            "flex flex-col gap-3 transition-opacity duration-150 ease-out motion-reduce:transition-none",
            usersQuery.isPlaceholderData && "opacity-60"
          )}
        >
          <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary sm:hidden">
            {users.map((user) => {
              const badge = APPROVAL_BADGE[user.approvalStatus]
              const planSummary = summarizePlanForRow(user)
              const isSelected = drawerOpen && drawerUser?.id === user.id
              const rowBusy =
                isActionPending(`user:approval:${user.id}`) ||
                isActionPending(`user:plan:${user.id}`) ||
                isActionPending(`user:email-super-admin:${user.id}`) ||
                isActionPending(`user:revoke-sessions:${user.id}`)
              return (
                <div
                  key={user.id}
                  className={cn(
                    "relative flex flex-col gap-2.5 px-4 py-3.5 transition-none",
                    isSelected
                      ? "bg-brand-tint-hover"
                      : "hover:bg-brand-tint-subtle"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        aria-hidden="true"
                        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-bg-secondary text-body-mini-medium text-text-secondary"
                      >
                        {initialsFor(user)}
                      </div>
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDrawer(user.id)}
                            className="block max-w-full cursor-pointer truncate rounded-sm text-start text-body-small-medium text-text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none after:absolute after:inset-0"
                          >
                            {user.displayName}
                          </button>
                          {user.platformRole !== "user" ? (
                            <Badge
                              title={PLATFORM_ROLE_META[user.platformRole].label}
                              type="purple"
                              size="micro"
                            />
                          ) : null}
                        </div>
                        <span className="block truncate text-body-mini-regular text-text-tertiary">
                          {user.email ?? "No email on file"}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {rowBusy ? (
                        <Spinner
                          aria-label={`Updating ${user.displayName}`}
                          className="size-3.5 text-text-tertiary"
                        />
                      ) : null}
                      <Badge
                        title={badge.label}
                        type={badge.type}
                        size="small"
                      />
                      <MerchantRowActionsMenu
                        user={user}
                        isSelfAccount={user.id === principalId}
                        rowBusy={rowBusy}
                        onOpenDrawer={openDrawer}
                        onQuickApprove={(target) =>
                          void handleDecision(target, "approved", {
                            quick: true,
                          })
                        }
                        onEmailSuperAdmin={(userId) =>
                          void emailSuperAdmin(userId)
                        }
                        onRevokeSessions={openRevokeDialog}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-body-mini-regular text-text-secondary">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-text-tertiary">
                        {user.signupCountryCode ?? "—"}
                      </span>
                      <Badge
                        title={planSummary.label}
                        type={planSummary.badgeType}
                        size="micro"
                      />
                      <span className="truncate text-text-secondary tabular-nums">
                        {planSummary.detail}
                      </span>
                    </div>
                    <span className="shrink-0 text-text-tertiary tabular-nums">
                      {formatDate(user.createdAt)}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Merchant approvals table"
            className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:block"
          >
            <table className="w-full min-w-184 table-fixed border-collapse text-start">
              <thead>
                <tr className="border-b border-border-gray text-body-mini-medium text-text-secondary">
                  <th className="w-64 px-4 py-3 font-medium">Merchant</th>
                  <th className="hidden w-24 px-4 py-3 font-medium md:table-cell">
                    Country
                  </th>
                  <th className="hidden w-48 px-4 py-3 font-medium lg:table-cell">
                    Stores &amp; plan
                  </th>
                  <th className="w-36 px-4 py-3 text-end font-medium">
                    Registered
                  </th>
                  <th className="w-28 px-4 py-3 text-end font-medium">
                    Status
                  </th>
                  <th className="w-12 px-2 py-3 text-end font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody
                key={`${filter}:${debouncedQuery}`}
                className="divide-y divide-border-gray"
              >
                {users.map((user) => {
                  const badge = APPROVAL_BADGE[user.approvalStatus]
                  const planSummary = summarizePlanForRow(user)
                  const isSelected = drawerOpen && drawerUser?.id === user.id
                  const rowBusy =
                    isActionPending(`user:approval:${user.id}`) ||
                    isActionPending(`user:plan:${user.id}`) ||
                    isActionPending(`user:email-super-admin:${user.id}`) ||
                    isActionPending(`user:revoke-sessions:${user.id}`)

                  return (
                    <tr
                      key={user.id}
                      data-selected={isSelected || undefined}
                      className={cn(
                        "relative transition-none",
                        isSelected
                          ? "bg-brand-tint-hover"
                          : "hover:bg-brand-tint-subtle"
                      )}
                    >
                      <td className="px-4 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div
                            aria-hidden="true"
                            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-bg-secondary text-body-mini-medium text-text-secondary"
                          >
                            {initialsFor(user)}
                          </div>
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openDrawer(user.id)}
                                className="block max-w-full cursor-pointer truncate rounded-sm text-start text-body-small-medium text-text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none after:absolute after:inset-0"
                              >
                                {user.displayName}
                              </button>
                              {user.platformRole !== "user" ? (
                                <Badge
                                  title={
                                    PLATFORM_ROLE_META[user.platformRole].label
                                  }
                                  type="purple"
                                  size="micro"
                                />
                              ) : null}
                            </div>
                            <span className="block truncate text-body-mini-regular text-text-tertiary">
                              {user.email ?? "No email address on file"}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="hidden px-4 py-3 font-mono text-body-mini-regular text-text-secondary md:table-cell">
                        {user.signupCountryCode ?? "—"}
                      </td>

                      <td className="hidden px-4 py-3 lg:table-cell">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            <Badge
                              title={planSummary.label}
                              type={planSummary.badgeType}
                              size="micro"
                            />
                            <span className="truncate text-body-mini-regular text-text-secondary tabular-nums">
                              {planSummary.detail}
                            </span>
                          </div>
                          {user.reviewNote ? (
                            <span className="block truncate text-body-micro-regular text-text-tertiary">
                              {user.reviewNote}
                            </span>
                          ) : null}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-end">
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="text-body-small-regular text-text-primary tabular-nums">
                            {formatDate(user.createdAt)}
                          </span>
                          {user.reviewedAt ? (
                            <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                              Reviewed {formatDate(user.reviewedAt)}
                            </span>
                          ) : null}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex items-center justify-end gap-2">
                          {rowBusy ? (
                            <Spinner
                              aria-label={`Updating ${user.displayName}`}
                              className="size-3.5 text-text-tertiary"
                            />
                          ) : null}
                          <Badge
                            title={badge.label}
                            type={badge.type}
                            size="small"
                          />
                        </div>
                      </td>

                      <td className="px-2 py-3 text-end">
                        <MerchantRowActionsMenu
                          user={user}
                          isSelfAccount={user.id === principalId}
                          rowBusy={rowBusy}
                          onOpenDrawer={openDrawer}
                          onQuickApprove={(target) =>
                            void handleDecision(target, "approved", {
                              quick: true,
                            })
                          }
                          onEmailSuperAdmin={(userId) =>
                            void emailSuperAdmin(userId)
                          }
                          onRevokeSessions={openRevokeDialog}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {usersQuery.error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-border bg-red-muted-fill px-3.5 py-2.5">
              <span className="text-body-mini-regular text-red-emphasis">
                {usersQuery.error.message}
              </span>
              <Button
                type="button"
                mode="secondary"
                secondarySurface="page"
                size="micro"
                iconStart="refresh"
                loading={{ isLoading: usersQuery.refreshing }}
                onClick={() => void usersQuery.refresh()}
              >
                Retry
              </Button>
            </div>
          ) : null}

          {usersQuery.hasMore ? (
            <div className="flex justify-center">
              <Button
                type="button"
                mode="secondary"
                size="small"
                iconStart="refresh"
                loading={{ isLoading: usersQuery.loadingMore }}
                onClick={() => void usersQuery.loadMore()}
              >
                Load more accounts
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <Sheet
        open={drawerOpen}
        onOpenChange={(open) => {
          if (!open) setDrawerUserId(null)
        }}
      >
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-hidden border-border-gray bg-bg-primary p-0 text-text-primary shadow-high duration-200 ease-out data-closed:duration-150 motion-reduce:transition-none sm:max-w-lg"
        >
          {drawerUser ? (
            <>
              <SheetHeader className="shrink-0 border-b border-border-gray px-6 py-4">
                <div className="flex items-start gap-3 pe-8">
                  <div
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-bg-secondary text-body-small-medium text-text-secondary"
                  >
                    {initialsFor(drawerUser)}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <SheetTitle className="wrap-anywhere text-title-mini-medium text-text-primary">
                        {drawerUser.displayName}
                      </SheetTitle>
                      <Badge
                        title={APPROVAL_BADGE[drawerUser.approvalStatus].label}
                        type={APPROVAL_BADGE[drawerUser.approvalStatus].type}
                        size="small"
                      />
                      {drawerUser.platformRole !== "user" ? (
                        <Badge
                          title={
                            PLATFORM_ROLE_META[drawerUser.platformRole].label
                          }
                          type="purple"
                          size="micro"
                        />
                      ) : null}
                    </div>
                    <SheetDescription className="wrap-anywhere text-body-mini-regular text-text-secondary">
                      {drawerUser.email ?? "No email address on file"}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    loading={{ isLoading: drawerEmailPending }}
                    iconStart={
                      <MailIcon
                        aria-hidden="true"
                        strokeWidth={1.75}
                        className="size-3.5 shrink-0"
                      />
                    }
                    onClick={() => void emailSuperAdmin(drawerUser.id)}
                  >
                    Email Super Admin
                  </Button>
                  {!isDrawerSelfAccount ? (
                    <Button
                      type="button"
                      mode="ghost"
                      size="small"
                      disabled={drawerRevokePending}
                      onClick={() => openRevokeDialog(drawerUser)}
                      className="text-red-emphasis hover:bg-red-muted-fill"
                    >
                      Revoke sessions
                    </Button>
                  ) : null}
                </div>

                <dl className="grid grid-cols-1 gap-x-4 gap-y-3 border-t border-border-gray pt-5 text-body-small-regular sm:grid-cols-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Registered
                    </dt>
                    <dd className="text-text-primary tabular-nums">
                      {formatDate(drawerUser.createdAt)}
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Owned stores
                    </dt>
                    <dd className="text-text-primary tabular-nums">
                      {drawerUser.storeCount}
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Signup country
                    </dt>
                    <dd className="font-mono text-text-primary">
                      {drawerUser.signupCountryCode ?? "Unknown"}
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Last reviewed
                    </dt>
                    <dd className="wrap-anywhere text-text-primary tabular-nums">
                      {drawerUser.reviewedAt
                        ? `${formatDate(drawerUser.reviewedAt)}${
                            drawerUser.reviewedByEmail
                              ? ` · ${drawerUser.reviewedByEmail}`
                              : ""
                          }`
                        : "Awaiting first review"}
                    </dd>
                  </div>
                </dl>

                {drawerUser.reviewNote ? (
                  <div
                    className={cn(
                      "rounded-lg px-3.5 py-2.5 text-body-mini-regular",
                      drawerUser.approvalStatus === "rejected"
                        ? "bg-red-muted-fill text-red-emphasis"
                        : drawerUser.approvalStatus === "pending"
                          ? "bg-amber-muted-fill text-amber-emphasis"
                          : "bg-bg-secondary text-text-secondary"
                    )}
                  >
                    Note: {drawerUser.reviewNote}
                  </div>
                ) : null}

                {(drawerUser.ownedStores?.length ?? 0) > 0 ? (
                  <div className="flex flex-col gap-2 rounded-lg bg-bg-secondary px-3.5 py-3">
                    <span className="text-body-mini-medium text-text-secondary">
                      Owned stores
                    </span>
                    <div className="divide-y divide-border-gray">
                      {(drawerUser.ownedStores ?? []).map((store) => (
                        <div
                          key={store.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                        >
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={`/admin/stores?store=${encodeURIComponent(store.id)}`}
                                className="text-body-small-medium text-text-primary hover:underline"
                              >
                                {store.name}
                              </Link>
                              <Badge
                                title={store.plan}
                                type={
                                  store.plan === "pro" ? "purple" : "default"
                                }
                                size="micro"
                              />
                              {store.subscription?.status === "trialing" ? (
                                <Badge
                                  title="Trial"
                                  type="blue"
                                  size="micro"
                                />
                              ) : store.subscription?.status === "past_due" ? (
                                <Badge
                                  title="Past due"
                                  type="amber"
                                  size="micro"
                                />
                              ) : null}
                            </div>
                            <span className="font-mono text-body-mini-regular text-text-tertiary">
                              /{store.slug}
                            </span>
                          </div>
                          <span className="text-body-mini-regular text-text-secondary tabular-nums">
                            {formatSubscriptionSummary(store.subscription)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : drawerUser.assignedPlan ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-bg-secondary px-3.5 py-2.5 text-body-mini-regular">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-text-secondary">Launch plan:</span>
                      <span className="text-body-mini-medium text-text-primary tabular-nums">
                        {formatAssignedPlanSummary(drawerUser.assignedPlan)}
                      </span>
                    </div>
                    <span className="text-text-tertiary tabular-nums">
                      {drawerUser.assignedPlan.appliedAt
                        ? `Applied ${formatDate(drawerUser.assignedPlan.appliedAt)}`
                        : "Activates on first store creation"}
                    </span>
                  </div>
                ) : null}

                {isDrawerSelfAccount ? (
                  <div className="rounded-lg bg-bg-secondary px-3.5 py-2.5 text-body-mini-regular text-text-secondary">
                    You cannot change the approval status of your own account.
                  </div>
                ) : (
                  <div className="flex flex-col gap-4 border-t border-border-gray pt-5">
                    {isDrawerStaffAccount ? (
                      <div className="rounded-lg bg-bg-secondary px-3.5 py-2.5 text-body-mini-regular text-text-secondary">
                        Platform staff accounts can be authorized here, but
                        cannot be marked pending or rejected.
                      </div>
                    ) : null}

                    {drawerUser.approvalStatus !== "approved" &&
                    !isDrawerStaffAccount &&
                    (drawerUser.ownedStores?.length ?? 0) === 0 ? (
                      <div className="flex flex-col gap-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-body-regular-medium text-text-primary">
                            Launch plan on approval
                          </span>
                          <span className="text-body-mini-regular text-text-secondary">
                            Optionally assign a plan that activates
                            automatically when this merchant creates their first
                            store.
                          </span>
                        </div>
                        <PlanScheduleFields
                          planCode={approvalPlanForDrawer.planCode}
                          onPlanChange={(next) =>
                            updateApprovalPlan(drawerUser, {
                              planCode: next,
                              ...(next === "free"
                                ? { subscriptionStatus: "active" }
                                : {}),
                            })
                          }
                          subscriptionStatus={
                            approvalPlanForDrawer.subscriptionStatus
                          }
                          onSubscriptionStatusChange={(next) =>
                            updateApprovalPlan(drawerUser, {
                              subscriptionStatus: next,
                            })
                          }
                          billingCycle={approvalPlanForDrawer.billingCycle}
                          onBillingCycleChange={(next) =>
                            updateApprovalPlan(drawerUser, {
                              billingCycle: next,
                            })
                          }
                          durationMode={approvalPlanForDrawer.durationMode}
                          onDurationModeChange={(next) =>
                            updateApprovalPlan(drawerUser, {
                              durationMode: next,
                            })
                          }
                          durationDays={approvalPlanForDrawer.durationDays}
                          onDurationDaysChange={(next) =>
                            updateApprovalPlan(drawerUser, {
                              durationDays: next,
                            })
                          }
                          plans={plansQuery.data ?? []}
                          allowFreeLabel="Free (default)"
                          ariaLabelPrefix="Launch plan"
                        />
                      </div>
                    ) : null}

                    <Textarea
                      label="Review note"
                      placeholder="Optional note when authorizing; required when rejecting or marking pending"
                      rows={2}
                      value={reviewNote}
                      onChange={(event) => setReviewNote(event.target.value)}
                      error={Boolean(noteError)}
                      errorMessage={noteError ?? undefined}
                    />

                    {!isDrawerStaffAccount &&
                    (drawerUser.approvalStatus === "approved" ||
                      (drawerUser.ownedStores?.length ?? 0) > 0) ? (
                      <UserPlanSection
                        key={`${drawerUser.id}:${drawerUser.updatedAt}:${drawerUser.assignedPlan?.planCode ?? ""}:${drawerUser.assignedPlan?.subscriptionStatus ?? ""}:${(
                          drawerUser.ownedStores ?? []
                        )
                          .map(
                            (s) =>
                              `${s.id}:${s.plan}:${s.subscription?.status ?? ""}:${s.subscription?.updatedAt ?? ""}`
                          )
                          .join(",")}`}
                        user={drawerUser}
                        plans={plansQuery.data ?? []}
                        savingPlan={drawerPlanPending}
                        onActivatePlan={activateUserPlan}
                      />
                    ) : null}
                  </div>
                )}
              </div>

              <SheetFooter className="shrink-0 flex-row flex-wrap items-center justify-end gap-2.5 border-t border-border-gray bg-bg-primary px-6 py-4">
                {!isDrawerSelfAccount &&
                drawerUser.approvalStatus !== "rejected" &&
                !isDrawerStaffAccount ? (
                  <Button
                    type="button"
                    mode="destructive"
                    size="regular"
                    disabled={drawerPending && drawerDecision !== "rejected"}
                    loading={{
                      isLoading: drawerPending && drawerDecision === "rejected",
                    }}
                    onClick={() => void handleDecision(drawerUser, "rejected")}
                  >
                    Reject
                  </Button>
                ) : null}

                {!isDrawerSelfAccount &&
                drawerUser.approvalStatus !== "pending" &&
                !isDrawerStaffAccount ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="regular"
                    disabled={drawerPending && drawerDecision !== "pending"}
                    loading={{
                      isLoading: drawerPending && drawerDecision === "pending",
                    }}
                    onClick={() => void handleDecision(drawerUser, "pending")}
                  >
                    Mark pending
                  </Button>
                ) : null}

                {!isDrawerSelfAccount &&
                drawerUser.approvalStatus !== "approved" ? (
                  <Button
                    type="button"
                    mode="primary"
                    size="regular"
                    disabled={drawerPending && drawerDecision !== "approved"}
                    loading={{
                      isLoading: drawerPending && drawerDecision === "approved",
                    }}
                    iconStart={
                      <HugeiconsIcon
                        icon={Tick02Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    }
                    onClick={() => void handleDecision(drawerUser, "approved")}
                  >
                    Authorize merchant
                  </Button>
                ) : null}

                {isDrawerSelfAccount ||
                (isDrawerStaffAccount &&
                  drawerUser.approvalStatus === "approved") ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="regular"
                    onClick={() => setDrawerUserId(null)}
                  >
                    Close
                  </Button>
                ) : null}
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={revokeConfirmOpen}
        onOpenChange={(open) => {
          if (!revokeTargetPending) setRevokeConfirmOpen(open)
        }}
        overlayZIndex="drawer"
        variant="destructive"
        title={`Revoke active sessions for ${revokeTarget?.displayName ?? "user"}?`}
        description="Immediately invalidates all active sign-in tokens across web and mobile devices and writes an immutable audit log."
        confirmText="Revoke sessions"
        isLoading={revokeTargetPending}
        onConfirm={async () => {
          if (!revokeTarget) return
          const ok = await revokeUserSessions(revokeTarget.id)
          if (ok) setRevokeConfirmOpen(false)
        }}
      />
    </div>
  )
}

export default function AdminApprovalsPage() {
  return (
    <React.Suspense fallback={<ApprovalsTableSkeleton />}>
      <AdminApprovalsContent />
    </React.Suspense>
  )
}
