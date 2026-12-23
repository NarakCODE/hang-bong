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
import {
  RiAlertLine,
  RiCheckLine,
  RiInformationLine,
  RiMoreLine,
  RiRefreshLine,
} from "@remixicon/react"

import {
  Drawer,
  DrawerBody,
  DrawerFooter,
  DrawerHeader,
} from "@workspace/ui/components/base/drawer/drawer"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSeparator,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { cx } from "@workspace/ui/utils/cx"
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
import { PersonAvatar } from "@/components/ui/person-avatar"
import { chipColor, type ChipTone } from "@/lib/chip-color"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

type ApprovalFilter = UserApprovalStatus | "all"

const SEARCH_DEBOUNCE_MS = 250

const APPROVAL_BADGE: Record<
  UserApprovalStatus,
  { label: string; type: ChipTone }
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

function summarizePlanForRow(user: AdminUserApiRecord): {
  label: string
  badgeType: ChipTone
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
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading merchant approval queue"
    >
      <div className="divide-y divide-separator-border rounded-3xl border border-border-button-default bg-background-full sm:hidden">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="flex flex-col gap-2.5 px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <Skeleton
                  className="shrink-0 rounded-full"
                  style={{ width: "32px", height: "32px" }}
                />
                <div className="flex min-w-0 flex-col gap-1">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "132px" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "168px" }}
                  />
                </div>
              </div>
              <Skeleton
                className="rounded-full"
                style={{ width: "64px", height: "22px" }}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "110px" }}
              />
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "76px" }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="hidden overflow-x-auto rounded-3xl border border-border-button-default bg-background-full sm:block">
        <Table className="w-full min-w-184 table-fixed">
          <TableHeader>
            <TableColumn isRowHeader className="w-64">
              Merchant
            </TableColumn>
            <TableColumn className="hidden w-24 md:table-cell">
              Country
            </TableColumn>
            <TableColumn className="hidden w-48 lg:table-cell">
              Stores &amp; plan
            </TableColumn>
            <TableColumn className="w-36 text-end">Registered</TableColumn>
            <TableColumn className="w-28 text-end">Status</TableColumn>
            <TableColumn className="w-12 text-end">
              <span className="sr-only">Actions</span>
            </TableColumn>
          </TableHeader>
          <TableBody>
            {Array.from({ length: 5 }).map((_, index) => (
              <TableRow key={index} id={index}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Skeleton
                      className="shrink-0 rounded-full"
                      style={{ width: "32px", height: "32px" }}
                    />
                    <div className="flex min-w-0 flex-col gap-1">
                      <Skeleton
                        shape="text"
                        className="h-3.5"
                        style={{ width: "136px" }}
                      />
                      <Skeleton
                        shape="text"
                        className="h-3.5"
                        style={{ width: "176px" }}
                      />
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "32px" }}
                  />
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  <div className="flex flex-col gap-1">
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "84px" }}
                    />
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "104px" }}
                    />
                  </div>
                </TableCell>
                <TableCell className="text-end">
                  <div className="flex justify-end">
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "80px" }}
                    />
                  </div>
                </TableCell>
                <TableCell className="text-end">
                  <div className="flex justify-end">
                    <Skeleton
                      className="rounded-full"
                      style={{ width: "68px", height: "22px" }}
                    />
                  </div>
                </TableCell>
                <TableCell></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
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
    <ActionMenu
      aria-label={`Actions for ${user.displayName}`}
      trigger={
        <IconButton
          icon={RiMoreLine}
          type="button"
          disabled={rowBusy}
          aria-label={`Actions for ${user.displayName}`}
          onClick={(event) => event.stopPropagation()}
          className="relative z-10 text-text-secondary hover:text-text-primary"
        />
      }
    >
      <ActionMenuItem
        icon={RiInformationLine}
        onAction={() => onOpenDrawer(user.id)}
      >
        Review details
      </ActionMenuItem>
      {canQuickApprove ? (
        <ActionMenuItem
          icon={RiCheckLine}
          onAction={() => onQuickApprove(user)}
        >
          Authorize merchant
        </ActionMenuItem>
      ) : null}
      <ActionMenuItem onAction={() => onEmailSuperAdmin(user.id)}>
        Email Super Admin
      </ActionMenuItem>
      {!isSelfAccount ? (
        <>
          <ActionMenuSeparator />
          <ActionMenuItem
            icon={RiAlertLine}
            variant="danger"
            onAction={() => onRevokeSessions(user)}
          >
            Revoke sessions
          </ActionMenuItem>
        </>
      ) : null}
    </ActionMenu>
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
      className="flex flex-col gap-3.5 border-t border-border-button-default pt-5"
    >
      <div className="flex flex-col gap-0.5">
        <h3 className="text-headline-medium text-text-primary">
          {hasOwnedStores
            ? "Activate or comp store plan"
            : "Launch plan for first store"}
        </h3>
        <p className="text-body-2-regular text-text-secondary">
          {hasOwnedStores
            ? "Immediately updates store entitlements and subscription billing period."
            : "Pre-assign a plan that activates automatically when this client creates their first store."}
        </p>
      </div>

      {hasOwnedStores && ownedStores.length > 1 && targetStore ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-body-medium text-text-primary">
            Target store
          </span>
          <Select
            aria-label={`${targetStore.name} — target store`}
            className="w-full"
            selectedKey={targetStore.id}
            onSelectionChange={(key) => {
              const nextId = String(key)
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
              <SelectItem id={item.id} key={item.id}>
                {item.name} (/{item.slug})
              </SelectItem>
            ))}
          </Select>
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
        <LoadingButton
          variant="secondary"
          size="small"
          leadingIcon={RiCheckLine}
          isLoading={savingPlan}
          type="submit"
        >
          {hasOwnedStores ? "Activate plan" : "Save launch plan"}
        </LoadingButton>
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

  const reviewNote = noteState.userId === drawerUserKey ? noteState.note : ""
  const noteError = noteState.userId === drawerUserKey ? noteState.error : null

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
                          ) ||
                            (effectiveApprovalStatus === "trialing" ? 14 : 30)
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-title-1-medium text-text-primary">
            Merchant approvals
          </h1>
          {!usersQuery.loading ? (
            <span className="text-body-2-regular text-text-tertiary tabular-nums">
              {users.length} {users.length === 1 ? "account" : "accounts"}
            </span>
          ) : null}
        </div>
        <LoadingButton
          variant="secondary"
          size="small"
          leadingIcon={RiRefreshLine}
          isLoading={usersQuery.refreshing && !usersQuery.isPlaceholderData}
          type="button"
          onClick={() => void usersQuery.refresh()}
        >
          Refresh
        </LoadingButton>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full sm:max-w-sm">
          <SearchField
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Search name or email"
            aria-label="Search merchant accounts"
          />
        </div>
        <SegmentedControl
          aria-label="Filter merchants by approval status"
          selectedKeys={[filter]}
          onSelectionChange={(keys) => {
            const [next] = keys
            if (next != null)
              ((next) => setFilter(next as ApprovalFilter))(String(next))
          }}
        >
          <SegmentedControlItem id="pending">Pending</SegmentedControlItem>
          <SegmentedControlItem id="approved">Approved</SegmentedControlItem>
          <SegmentedControlItem id="rejected">Rejected</SegmentedControlItem>
          <SegmentedControlItem id="all">All</SegmentedControlItem>
        </SegmentedControl>
      </div>

      {usersQuery.loading ? (
        <ApprovalsTableSkeleton />
      ) : usersQuery.error && users.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-transparent bg-status-rose-background px-4 py-3">
          <span className="text-body-regular text-text-error-primary">
            {usersQuery.error.message}
          </span>
          <LoadingButton
            variant="secondary"
            size="small"
            leadingIcon={RiRefreshLine}
            isLoading={usersQuery.refreshing}
            type="button"
            onClick={() => void usersQuery.refresh()}
          >
            Retry
          </LoadingButton>
        </div>
      ) : users.length === 0 ? (
        <EmptyState
          figure="no-files"
          size="page"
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
          className={cx(
            "flex flex-col gap-3 transition-opacity duration-150 ease-out motion-reduce:transition-none",
            usersQuery.isPlaceholderData && "opacity-60"
          )}
        >
          <div className="divide-y divide-separator-border rounded-3xl border border-border-button-default bg-background-full sm:hidden">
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
                  className={cx(
                    "relative flex flex-col gap-2.5 px-4 py-3.5 transition-none",
                    isSelected
                      ? "bg-background-tertiary-default"
                      : "hover:bg-background-secondary-default"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <PersonAvatar
                        name={user.displayName || user.email || "Merchant"}
                        alt=""
                        size="md"
                      />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDrawer(user.id)}
                            className="block max-w-full cursor-pointer truncate rounded-sm text-start text-body-medium text-text-primary after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                          >
                            {user.displayName}
                          </button>
                          {user.platformRole !== "user" ? (
                            <Chip variant="caption" color="purple">
                              {PLATFORM_ROLE_META[user.platformRole].label}
                            </Chip>
                          ) : null}
                        </div>
                        <span className="block truncate text-body-2-regular text-text-tertiary">
                          {user.email ?? "No email on file"}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {rowBusy ? (
                        <Spinner
                          size="sm"
                          aria-label={`Updating ${user.displayName}`}
                        />
                      ) : null}
                      <Chip variant="caption" color={chipColor(badge.type)}>
                        {badge.label}
                      </Chip>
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
                  <div className="flex flex-wrap items-center justify-between gap-2 text-body-2-regular text-text-secondary">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-text-tertiary">
                        {user.signupCountryCode ?? "—"}
                      </span>
                      <Chip
                        variant="caption"
                        color={chipColor(planSummary.badgeType)}
                      >
                        {planSummary.label}
                      </Chip>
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
            className="hidden overflow-x-auto rounded-3xl border border-border-button-default bg-background-full focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none sm:block"
          >
            <Table
              aria-label="Merchant approvals table"
              className="w-full min-w-184 table-fixed"
            >
              <TableHeader>
                <TableColumn isRowHeader className="w-64">
                  Merchant
                </TableColumn>
                <TableColumn className="hidden w-24 md:table-cell">
                  Country
                </TableColumn>
                <TableColumn className="hidden w-48 lg:table-cell">
                  Stores &amp; plan
                </TableColumn>
                <TableColumn className="w-36 text-end">Registered</TableColumn>
                <TableColumn className="w-28 text-end">Status</TableColumn>
                <TableColumn className="w-12 text-end">
                  <span className="sr-only">Actions</span>
                </TableColumn>
              </TableHeader>
              <TableBody>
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
                    <TableRow
                      key={user.id}
                      id={user.id}
                      onAction={() => openDrawer(user.id)}
                      data-selected={isSelected || undefined}
                      className="cursor-pointer hover:bg-background-secondary-default"
                    >
                      <TableCell>
                        <div className="flex min-w-0 items-center gap-3">
                          <PersonAvatar
                            name={user.displayName || user.email || "Merchant"}
                            alt=""
                            size="md"
                          />
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openDrawer(user.id)}
                                className="block max-w-full cursor-pointer truncate rounded-sm text-start text-body-medium text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                              >
                                {user.displayName}
                              </button>
                              {user.platformRole !== "user" ? (
                                <Chip variant="caption" color="purple">
                                  {PLATFORM_ROLE_META[user.platformRole].label}
                                </Chip>
                              ) : null}
                            </div>
                            <span className="block truncate text-body-2-regular text-text-tertiary">
                              {user.email ?? "No email address on file"}
                            </span>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="hidden md:table-cell">
                        {user.signupCountryCode ?? "—"}
                      </TableCell>

                      <TableCell className="hidden lg:table-cell">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            <Chip
                              variant="caption"
                              color={chipColor(planSummary.badgeType)}
                            >
                              {planSummary.label}
                            </Chip>
                            <span className="truncate text-body-2-regular text-text-secondary tabular-nums">
                              {planSummary.detail}
                            </span>
                          </div>
                          {user.reviewNote ? (
                            <span className="block truncate text-caption-1-regular text-text-tertiary">
                              {user.reviewNote}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>

                      <TableCell className="text-end">
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="text-body-regular text-text-primary tabular-nums">
                            {formatDate(user.createdAt)}
                          </span>
                          {user.reviewedAt ? (
                            <span className="text-caption-1-regular text-text-tertiary tabular-nums">
                              Reviewed {formatDate(user.reviewedAt)}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>

                      <TableCell className="text-end">
                        <div className="inline-flex items-center justify-end gap-2">
                          {rowBusy ? (
                            <Spinner
                              size="sm"
                              aria-label={`Updating ${user.displayName}`}
                            />
                          ) : null}
                          <Chip variant="caption" color={chipColor(badge.type)}>
                            {badge.label}
                          </Chip>
                        </div>
                      </TableCell>

                      <TableCell className="text-end">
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
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          {usersQuery.error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-transparent bg-status-rose-background px-3.5 py-2.5">
              <span className="text-body-2-regular text-text-error-primary">
                {usersQuery.error.message}
              </span>
              <LoadingButton
                variant="secondary"
                size="xs"
                leadingIcon={RiRefreshLine}
                isLoading={usersQuery.refreshing}
                type="button"
                onClick={() => void usersQuery.refresh()}
              >
                Retry
              </LoadingButton>
            </div>
          ) : null}

          {usersQuery.hasMore ? (
            <div className="flex justify-center">
              <LoadingButton
                variant="secondary"
                size="small"
                leadingIcon={RiRefreshLine}
                isLoading={usersQuery.loadingMore}
                type="button"
                onClick={() => void usersQuery.loadMore()}
              >
                Load more accounts
              </LoadingButton>
            </div>
          ) : null}
        </div>
      )}

      <Drawer
        size="lg"
        isOpen={drawerOpen}
        onOpenChange={(open) => {
          if (!open) setDrawerUserId(null)
        }}
      >
        {drawerUser ? (
          <>
            <DrawerHeader
              title={
                <span className="flex min-w-0 items-center gap-3">
                  <PersonAvatar name={drawerUser.displayName} size="lg" />
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <span className="text-headline-medium leading-relaxed wrap-anywhere">
                      {drawerUser.displayName}
                    </span>
                    <Chip
                      variant="caption"
                      color={chipColor(
                        APPROVAL_BADGE[drawerUser.approvalStatus].type
                      )}
                    >
                      {APPROVAL_BADGE[drawerUser.approvalStatus].label}
                    </Chip>
                    {drawerUser.platformRole !== "user" ? (
                      <Chip variant="caption" color="purple">
                        {PLATFORM_ROLE_META[drawerUser.platformRole].label}
                      </Chip>
                    ) : null}
                  </span>
                </span>
              }
              description={drawerUser.email ?? "No email address on file"}
            />
            <DrawerBody className="flex flex-1 flex-col gap-5">
              <div className="flex flex-wrap items-center gap-2">
                <LoadingButton
                  variant="secondary"
                  size="small"
                  isLoading={drawerEmailPending}
                  type="button"
                  onClick={() => void emailSuperAdmin(drawerUser.id)}
                >
                  Email Super Admin
                </LoadingButton>
                {!isDrawerSelfAccount ? (
                  <Button
                    variant="secondary"
                    size="small"
                    type="button"
                    disabled={drawerRevokePending}
                    onClick={() => openRevokeDialog(drawerUser)}
                    className="text-text-error-primary hover:bg-status-rose-background"
                  >
                    Revoke sessions
                  </Button>
                ) : null}
              </div>

              <dl className="grid grid-cols-1 gap-x-4 gap-y-3 border-t border-border-button-default pt-5 text-body-regular sm:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-body-2-regular text-text-tertiary">
                    Registered
                  </dt>
                  <dd className="text-text-primary tabular-nums">
                    {formatDate(drawerUser.createdAt)}
                  </dd>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-body-2-regular text-text-tertiary">
                    Owned stores
                  </dt>
                  <dd className="text-text-primary tabular-nums">
                    {drawerUser.storeCount}
                  </dd>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-body-2-regular text-text-tertiary">
                    Signup country
                  </dt>
                  <dd className="font-mono text-text-primary">
                    {drawerUser.signupCountryCode ?? "Unknown"}
                  </dd>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-body-2-regular text-text-tertiary">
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
                  className={cx(
                    "rounded-lg px-3.5 py-2.5 text-body-2-regular",
                    drawerUser.approvalStatus === "rejected"
                      ? "bg-status-rose-background text-text-error-primary"
                      : drawerUser.approvalStatus === "pending"
                        ? "bg-status-yellow-background text-status-yellow-text"
                        : "bg-background-secondary-default text-text-secondary"
                  )}
                >
                  Note: {drawerUser.reviewNote}
                </div>
              ) : null}

              {(drawerUser.ownedStores?.length ?? 0) > 0 ? (
                <div className="flex flex-col gap-2 rounded-lg bg-background-secondary-default px-3.5 py-3">
                  <span className="text-body-2-medium text-text-secondary">
                    Owned stores
                  </span>
                  <div className="divide-y divide-separator-border">
                    {(drawerUser.ownedStores ?? []).map((store) => (
                      <div
                        key={store.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                      >
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/admin/stores?store=${encodeURIComponent(store.id)}`}
                              className="text-body-medium text-text-primary hover:underline"
                            >
                              {store.name}
                            </Link>
                            <Chip
                              variant="caption"
                              color={store.plan === "pro" ? "purple" : "soft"}
                            >
                              {store.plan}
                            </Chip>
                            {store.subscription?.status === "trialing" ? (
                              <Chip variant="caption" color="blue">
                                Trial
                              </Chip>
                            ) : store.subscription?.status === "past_due" ? (
                              <Chip variant="caption" color="yellow">
                                Past due
                              </Chip>
                            ) : null}
                          </div>
                          <span className="font-mono text-body-2-regular text-text-tertiary">
                            /{store.slug}
                          </span>
                        </div>
                        <span className="text-body-2-regular text-text-secondary tabular-nums">
                          {formatSubscriptionSummary(store.subscription)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : drawerUser.assignedPlan ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-background-secondary-default px-3.5 py-2.5 text-body-2-regular">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-text-secondary">Launch plan:</span>
                    <span className="text-body-2-medium text-text-primary tabular-nums">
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
                <div className="rounded-lg bg-background-secondary-default px-3.5 py-2.5 text-body-2-regular text-text-secondary">
                  You cannot change the approval status of your own account.
                </div>
              ) : (
                <div className="flex flex-col gap-4 border-t border-border-button-default pt-5">
                  {isDrawerStaffAccount ? (
                    <div className="rounded-lg bg-background-secondary-default px-3.5 py-2.5 text-body-2-regular text-text-secondary">
                      Platform staff accounts can be authorized here, but cannot
                      be marked pending or rejected.
                    </div>
                  ) : null}

                  {drawerUser.approvalStatus !== "approved" &&
                  !isDrawerStaffAccount &&
                  (drawerUser.ownedStores?.length ?? 0) === 0 ? (
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-headline-medium text-text-primary">
                          Launch plan on approval
                        </span>
                        <span className="text-body-2-regular text-text-secondary">
                          Optionally assign a plan that activates automatically
                          when this merchant creates their first store.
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
                    hint={noteError ?? undefined}
                    onChange={(value) => setReviewNote(value)}
                    isInvalid={Boolean(noteError)}
                    validationBehavior="aria"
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
            </DrawerBody>
            <DrawerFooter className="flex-wrap">
              {!isDrawerSelfAccount &&
              drawerUser.approvalStatus !== "rejected" &&
              !isDrawerStaffAccount ? (
                <LoadingButton
                  variant="danger"
                  size="small"
                  isLoading={drawerPending && drawerDecision === "rejected"}
                  type="button"
                  disabled={drawerPending && drawerDecision !== "rejected"}
                  onClick={() => void handleDecision(drawerUser, "rejected")}
                >
                  Reject
                </LoadingButton>
              ) : null}

              {!isDrawerSelfAccount &&
              drawerUser.approvalStatus !== "pending" &&
              !isDrawerStaffAccount ? (
                <LoadingButton
                  variant="secondary"
                  size="small"
                  isLoading={drawerPending && drawerDecision === "pending"}
                  type="button"
                  disabled={drawerPending && drawerDecision !== "pending"}
                  onClick={() => void handleDecision(drawerUser, "pending")}
                >
                  Mark pending
                </LoadingButton>
              ) : null}

              {!isDrawerSelfAccount &&
              drawerUser.approvalStatus !== "approved" ? (
                <LoadingButton
                  size="small"
                  leadingIcon={RiCheckLine}
                  isLoading={drawerPending && drawerDecision === "approved"}
                  type="button"
                  disabled={drawerPending && drawerDecision !== "approved"}
                  onClick={() => void handleDecision(drawerUser, "approved")}
                >
                  Authorize merchant
                </LoadingButton>
              ) : null}

              {isDrawerSelfAccount ||
              (isDrawerStaffAccount &&
                drawerUser.approvalStatus === "approved") ? (
                <Button
                  variant="secondary"
                  size="small"
                  type="button"
                  onClick={() => setDrawerUserId(null)}
                >
                  Close
                </Button>
              ) : null}
            </DrawerFooter>
          </>
        ) : null}
      </Drawer>

      <ConfirmModal
        variant="danger"
        isOpen={revokeConfirmOpen}
        onOpenChange={(open) => {
          if (!revokeTargetPending) setRevokeConfirmOpen(open)
        }}
        title={`Revoke active sessions for ${revokeTarget?.displayName ?? "user"}?`}
        description="Immediately invalidates all active sign-in tokens across web and mobile devices and writes an immutable audit log."
        confirmLabel="Revoke sessions"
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
