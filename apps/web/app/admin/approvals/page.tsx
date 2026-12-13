"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import Link from "next/link"
import type {
  ActivateUserPlanBody,
  AdminPlanAssignmentInput,
  AdminPlanDurationMode,
  SubscriptionBillingCycle,
  SubscriptionPlanDto,
  UserApprovalStatus,
} from "@hangbong/contracts"
import { MailIcon } from "lucide-react"
import { HugeiconsIcon } from "@hugeicons/react"
import { RepeatIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { List, ListItem } from "@workspace/ui/components/ui/list"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { Spinner } from "@workspace/ui/components/ui/spinner"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { Tooltip } from "@workspace/ui/components/ui/tooltip"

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

function initialsFor(user: Pick<AdminUserApiRecord, "displayName" | "email">): string {
  const source = user.displayName.trim() || user.email?.trim() || "M"
  return source.slice(0, 2).toUpperCase()
}

function ApprovalsQueueSkeleton() {
  return (
    <SkeletonGroup
      label="Loading merchant approval queue"
      className="grid items-start gap-6 lg:grid-cols-12"
    >
      <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary p-2 lg:col-span-5">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="flex flex-col gap-1.5 px-3 py-3">
            <SkeletonText variant="text-body-small-medium" width="150px" />
            <SkeletonText variant="text-body-mini-regular" width="210px" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-5 rounded-xl border border-border-gray bg-bg-primary p-6 lg:col-span-7">
        <div className="flex items-center gap-3">
          <Skeleton width="44px" height="44px" className="shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <SkeletonText variant="text-body-regular-medium" width="180px" />
            <SkeletonText variant="text-body-mini-regular" width="220px" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton height="36px" className="rounded-md" />
          <Skeleton height="36px" className="rounded-md" />
          <Skeleton height="36px" className="rounded-md" />
          <Skeleton height="36px" className="rounded-md" />
        </div>
      </div>
    </SkeletonGroup>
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
  onActivatePlan: (userId: string, input: ActivateUserPlanBody) => Promise<boolean>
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
    : user.assignedPlan?.planCode ?? "free"
  const initialCycle: SubscriptionBillingCycle = targetStore
    ? (targetStore.subscription?.billingCycle ?? "monthly")
    : (user.assignedPlan?.billingCycle ?? "monthly")
  const initialMode: AdminPlanDurationMode = targetStore
    ? targetStore.plan !== "free" &&
      targetStore.subscription &&
      !targetStore.subscription.currentPeriodEnd
      ? "no_expiry"
      : "cycle"
    : (user.assignedPlan?.durationMode ?? "cycle")
  const initialDays = user.assignedPlan?.durationDays
    ? String(user.assignedPlan.durationDays)
    : "30"

  const [planCode, setPlanCode] = React.useState<AdminPlanTier>(initialPlan)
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
    const parsedDays = Math.max(
      1,
      Math.min(3650, Number.parseInt(durationDays, 10) || 30)
    )
    const ok = await onActivatePlan(user.id, {
      storeId: targetStore?.id,
      planCode,
      billingCycle,
      durationMode,
      durationDays: durationMode === "custom_days" ? parsedDays : undefined,
      extendCurrentPeriod:
        Boolean(targetStore) && planCode !== "free" && durationMode !== "no_expiry"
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
      targetStore.subscription.status === "active" &&
      targetStore.subscription.planCode === planCode &&
      targetStore.subscription.currentPeriodEnd
  )

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3.5 border-t border-border-gray pt-4"
    >
      <div className="flex flex-col gap-0.5">
        <h3 className="text-body-regular-medium text-text-primary">
          {hasOwnedStores ? "Activate or comp store plan" : "Launch plan for first store"}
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
                    setPlanCode(nextStore.plan)
                    setBillingCycle(
                      nextStore.subscription?.billingCycle ?? "monthly"
                    )
                    setDurationMode(
                      nextStore.plan !== "free" &&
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
          if (next === "free") setExtendCurrentPeriod(false)
        }}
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
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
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
    billingCycle: SubscriptionBillingCycle
    durationMode: AdminPlanDurationMode
    durationDays: string
  }>({
    userId: null,
    planCode: "free",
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
  const activeUser =
    users.find((u) => u.id === selectedId) ?? users[0] ?? null
  const activeUserId = activeUser?.id ?? null

  const reviewNote =
    noteState.userId === activeUserId ? noteState.note : ""
  const noteError =
    noteState.userId === activeUserId ? noteState.error : null

  const setReviewNote = (value: string) => {
    setNoteState({ userId: activeUserId, note: value, error: null })
  }

  const approvalPlanForActive =
    approvalPlanState.userId === activeUserId
      ? approvalPlanState
      : {
          userId: activeUserId,
          planCode: (activeUser?.assignedPlan?.planCode ?? "free") as AdminPlanTier,
          billingCycle: (activeUser?.assignedPlan?.billingCycle ??
            "monthly") as SubscriptionBillingCycle,
          durationMode: (activeUser?.assignedPlan?.durationMode ??
            "cycle") as AdminPlanDurationMode,
          durationDays: activeUser?.assignedPlan?.durationDays
            ? String(activeUser.assignedPlan.durationDays)
            : "30",
        }

  const activePending = activeUser
    ? isActionPending(`user:approval:${activeUser.id}`)
    : false
  const activePlanPending = activeUser
    ? isActionPending(`user:plan:${activeUser.id}`)
    : false
  const activeEmailPending = activeUser
    ? isActionPending(`user:email-super-admin:${activeUser.id}`)
    : false
  const activeDecision = activeUser
    ? pendingDecisionById[activeUser.id]
    : undefined

  const isSelfAccount = Boolean(activeUser && activeUser.id === principalId)
  const isStaffAccount = Boolean(
    activeUser && activeUser.platformRole !== "user"
  )

  const handleDecision = async (
    target: AdminUserApiRecord,
    decision: UserApprovalStatus
  ) => {
    const trimmed = reviewNote.trim()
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
      const parsedDays = Math.max(
        1,
        Math.min(
          3650,
          Number.parseInt(approvalPlanForActive.durationDays, 10) || 30
        )
      )
      const assignedPlan: AdminPlanAssignmentInput | null | undefined =
        decision !== "approved"
          ? undefined
          : approvalPlanForActive.planCode === "free"
            ? target.assignedPlan
              ? null
              : undefined
            : {
                planCode: approvalPlanForActive.planCode,
                billingCycle: approvalPlanForActive.billingCycle,
                durationMode: approvalPlanForActive.durationMode,
                durationDays:
                  approvalPlanForActive.durationMode === "custom_days"
                    ? parsedDays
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

  return (
    <div className="flex flex-1 flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-title-mini-medium text-text-primary">
          Merchant approvals
        </h1>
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
          loading={{ isLoading: usersQuery.refreshing && !usersQuery.isPlaceholderData }}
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
          size="small"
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
        <ApprovalsQueueSkeleton />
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
            "grid items-start gap-6 transition-opacity duration-150 ease-out motion-reduce:transition-none lg:grid-cols-12",
            usersQuery.isPlaceholderData && "opacity-60"
          )}
        >
          <div className="flex flex-col gap-3 lg:col-span-5">
            <div className="rounded-xl border border-border-gray bg-bg-primary p-1.5">
              <List.Root
                keyboardNavigation
                className="bg-transparent shadow-none"
              >
                <List.Body className="p-0">
                  <List.Items
                    key={filter}
                    className="divide-y divide-border-gray"
                  >
                    {users.map((user) => {
                      const isSelected = activeUser?.id === user.id
                      const badge = APPROVAL_BADGE[user.approvalStatus]
                      const rowEmailPending = isActionPending(
                        `user:email-super-admin:${user.id}`
                      )
                      return (
                        <ListItem.Root
                          key={user.id}
                          data-selected={isSelected || undefined}
                          className={cn(
                            "rounded-lg transition-none",
                            isSelected && "bg-blue-muted-fill"
                          )}
                        >
                          <ListItem.PrimaryAction
                            onClick={() => setSelectedId(user.id)}
                            className="px-3 py-2.5"
                          >
                            <ListItem.Content
                              title={
                                <span
                                  className={
                                    isSelected
                                      ? "text-blue-emphasis"
                                      : "text-text-primary"
                                  }
                                >
                                  {user.displayName}
                                </span>
                              }
                              description={
                                user.email ??
                                `${user.storeCount} ${user.storeCount === 1 ? "store" : "stores"}`
                              }
                              status={
                                <Badge
                                  title={badge.label}
                                  type={badge.type}
                                  size="micro"
                                />
                              }
                              trailing={
                                <span className="inline-flex items-center gap-1.5 text-body-mini-regular text-text-tertiary tabular-nums">
                                  {isActionPending(`user:approval:${user.id}`) ? (
                                    <Spinner
                                      aria-label={`Updating ${user.displayName}`}
                                      className="size-3 text-text-tertiary"
                                    />
                                  ) : null}
                                  <span>{formatDate(user.createdAt)}</span>
                                </span>
                              }
                            />
                          </ListItem.PrimaryAction>
                          <ListItem.Actions align="center">
                            <Tooltip content="Email Super Admin">
                              <Button
                                type="button"
                                mode="ghost"
                                size="icon-sm"
                                disabled={rowEmailPending}
                                loading={{ isLoading: rowEmailPending }}
                                aria-label={`Email Super Admin about ${user.displayName}`}
                                onClick={(event) => {
                                  event.stopPropagation()
                                  void emailSuperAdmin(user.id)
                                }}
                              >
                                <MailIcon
                                  aria-hidden="true"
                                  strokeWidth={1.75}
                                  className="size-3.5 shrink-0"
                                />
                              </Button>
                            </Tooltip>
                          </ListItem.Actions>
                        </ListItem.Root>
                      )
                    })}
                  </List.Items>
                </List.Body>
              </List.Root>
            </div>

            {usersQuery.hasMore ? (
              <Button
                type="button"
                mode="secondary"
                size="small"
                loading={{ isLoading: usersQuery.loadingMore }}
                onClick={() => void usersQuery.loadMore()}
              >
                Load more
              </Button>
            ) : null}
          </div>

          {activeUser ? (
            <section
              key={activeUser.id}
              aria-label="Merchant account details"
              className="flex min-w-0 flex-col gap-6 rounded-xl border border-border-gray bg-bg-primary p-5 starting:opacity-0 starting:blur-[2px] transition-[opacity,filter] duration-200 ease-out motion-reduce:transition-none md:p-6 lg:col-span-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-bg-secondary text-body-small-medium text-text-secondary"
                  >
                    {initialsFor(activeUser)}
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="wrap-anywhere text-body-regular-medium text-text-primary">
                        {activeUser.displayName}
                      </h2>
                      <Badge
                        title={APPROVAL_BADGE[activeUser.approvalStatus].label}
                        type={APPROVAL_BADGE[activeUser.approvalStatus].type}
                        size="small"
                      />
                      {activeUser.platformRole !== "user" ? (
                        <Badge
                          title={
                            PLATFORM_ROLE_META[activeUser.platformRole].label
                          }
                          type="purple"
                          size="micro"
                        />
                      ) : null}
                    </div>
                    <span className="wrap-anywhere text-body-mini-regular text-text-secondary">
                      {activeUser.email ?? "No email address on file"}
                    </span>
                  </div>
                </div>
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  disabled={activeEmailPending}
                  loading={{ isLoading: activeEmailPending }}
                  iconStart={
                    <MailIcon
                      aria-hidden="true"
                      strokeWidth={1.75}
                      className="size-3.5 shrink-0"
                    />
                  }
                  onClick={() => void emailSuperAdmin(activeUser.id)}
                >
                  Email Super Admin
                </Button>
              </div>

              <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-body-small-regular sm:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-body-mini-regular text-text-tertiary">
                    Registered
                  </dt>
                  <dd className="text-text-primary tabular-nums">
                    {formatDate(activeUser.createdAt)}
                  </dd>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-body-mini-regular text-text-tertiary">
                    Owned stores
                  </dt>
                  <dd className="text-text-primary tabular-nums">
                    {activeUser.storeCount}
                  </dd>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-body-mini-regular text-text-tertiary">
                    Signup country
                  </dt>
                  <dd className="font-mono text-text-primary">
                    {activeUser.signupCountryCode ?? "Unknown"}
                  </dd>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-body-mini-regular text-text-tertiary">
                    Last reviewed
                  </dt>
                  <dd className="wrap-anywhere text-text-primary tabular-nums">
                    {activeUser.reviewedAt
                      ? `${formatDate(activeUser.reviewedAt)}${
                          activeUser.reviewedByEmail
                            ? ` · ${activeUser.reviewedByEmail}`
                            : ""
                        }`
                      : "Awaiting first review"}
                  </dd>
                </div>
              </dl>

              {activeUser.reviewNote ? (
                <div
                  className={cn(
                    "rounded-lg px-3.5 py-2.5 text-body-mini-regular",
                    activeUser.approvalStatus === "rejected"
                      ? "bg-red-muted-fill text-red-emphasis"
                      : activeUser.approvalStatus === "pending"
                        ? "bg-amber-muted-fill text-amber-emphasis"
                        : "bg-bg-secondary text-text-secondary"
                  )}
                >
                  Note: {activeUser.reviewNote}
                </div>
              ) : null}

              {(activeUser.ownedStores?.length ?? 0) > 0 ? (
                <div className="flex flex-col gap-2 rounded-lg bg-bg-secondary px-3.5 py-3">
                  <span className="text-body-mini-medium text-text-secondary">
                    Owned stores
                  </span>
                  <div className="divide-y divide-border-gray">
                    {(activeUser.ownedStores ?? []).map((store) => (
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
                              type={store.plan === "pro" ? "purple" : "default"}
                              size="micro"
                            />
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
              ) : activeUser.assignedPlan ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-bg-secondary px-3.5 py-2.5 text-body-mini-regular">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-text-secondary">
                      Launch plan:
                    </span>
                    <span className="text-body-mini-medium text-text-primary tabular-nums">
                      {formatAssignedPlanSummary(activeUser.assignedPlan)}
                    </span>
                  </div>
                  <span className="text-text-tertiary tabular-nums">
                    {activeUser.assignedPlan.appliedAt
                      ? `Applied ${formatDate(activeUser.assignedPlan.appliedAt)}`
                      : "Activates on first store creation"}
                  </span>
                </div>
              ) : null}

              {isSelfAccount ? (
                <div className="rounded-lg bg-bg-secondary px-3.5 py-2.5 text-body-mini-regular text-text-secondary">
                  You cannot change the approval status of your own account.
                </div>
              ) : (
                <div className="flex flex-col gap-4 pt-1">
                  {isStaffAccount ? (
                    <div className="rounded-lg bg-bg-secondary px-3.5 py-2.5 text-body-mini-regular text-text-secondary">
                      Platform staff accounts can be authorized here, but cannot be
                      marked pending or rejected.
                    </div>
                  ) : null}

                  {activeUser.approvalStatus !== "approved" &&
                  !isStaffAccount &&
                  (activeUser.ownedStores?.length ?? 0) === 0 ? (
                    <div className="flex flex-col gap-3 border-t border-border-gray pt-4">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-body-regular-medium text-text-primary">
                          Launch plan on approval
                        </span>
                        <span className="text-body-mini-regular text-text-secondary">
                          Optionally assign a plan that activates automatically
                          when this merchant creates their first store.
                        </span>
                      </div>
                      <PlanScheduleFields
                        planCode={approvalPlanForActive.planCode}
                        onPlanChange={(next) =>
                          setApprovalPlanState({
                            ...approvalPlanForActive,
                            userId: activeUser.id,
                            planCode: next,
                          })
                        }
                        billingCycle={approvalPlanForActive.billingCycle}
                        onBillingCycleChange={(next) =>
                          setApprovalPlanState({
                            ...approvalPlanForActive,
                            userId: activeUser.id,
                            billingCycle: next,
                          })
                        }
                        durationMode={approvalPlanForActive.durationMode}
                        onDurationModeChange={(next) =>
                          setApprovalPlanState({
                            ...approvalPlanForActive,
                            userId: activeUser.id,
                            durationMode: next,
                          })
                        }
                        durationDays={approvalPlanForActive.durationDays}
                        onDurationDaysChange={(next) =>
                          setApprovalPlanState({
                            ...approvalPlanForActive,
                            userId: activeUser.id,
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

                  <div className="flex flex-wrap items-center justify-end gap-3">
                    {activeUser.approvalStatus !== "rejected" &&
                    !isStaffAccount ? (
                      <Button
                        type="button"
                        mode="destructive"
                        size="regular"
                        disabled={activePending && activeDecision !== "rejected"}
                        loading={{
                          isLoading:
                            activePending && activeDecision === "rejected",
                        }}
                        onClick={() =>
                          void handleDecision(activeUser, "rejected")
                        }
                      >
                        Reject
                      </Button>
                    ) : null}

                    {activeUser.approvalStatus !== "pending" &&
                    !isStaffAccount ? (
                      <Button
                        type="button"
                        mode="secondary"
                        size="regular"
                        disabled={activePending && activeDecision !== "pending"}
                        loading={{
                          isLoading:
                            activePending && activeDecision === "pending",
                        }}
                        onClick={() =>
                          void handleDecision(activeUser, "pending")
                        }
                      >
                        Mark pending
                      </Button>
                    ) : null}

                    {activeUser.approvalStatus !== "approved" ? (
                      <Button
                        type="button"
                        mode="primary"
                        size="regular"
                        disabled={activePending && activeDecision !== "approved"}
                        loading={{
                          isLoading:
                            activePending && activeDecision === "approved",
                        }}
                        iconStart={
                          <HugeiconsIcon
                            icon={Tick02Icon}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        }
                        onClick={() =>
                          void handleDecision(activeUser, "approved")
                        }
                      >
                        Authorize merchant
                      </Button>
                    ) : null}
                  </div>

                  {!isStaffAccount &&
                  (activeUser.approvalStatus === "approved" ||
                    (activeUser.ownedStores?.length ?? 0) > 0) ? (
                    <UserPlanSection
                      key={`${activeUser.id}:${activeUser.updatedAt}:${activeUser.assignedPlan?.planCode ?? ""}:${(
                        activeUser.ownedStores ?? []
                      )
                        .map(
                          (s) => `${s.id}:${s.plan}:${s.subscription?.updatedAt ?? ""}`
                        )
                        .join(",")}`}
                      user={activeUser}
                      plans={plansQuery.data ?? []}
                      savingPlan={activePlanPending}
                      onActivatePlan={activateUserPlan}
                    />
                  ) : null}
                </div>
              )}
            </section>
          ) : null}
        </div>
      )}
    </div>
  )
}

export default function AdminApprovalsPage() {
  return (
    <React.Suspense fallback={<ApprovalsQueueSkeleton />}>
      <AdminApprovalsContent />
    </React.Suspense>
  )
}
