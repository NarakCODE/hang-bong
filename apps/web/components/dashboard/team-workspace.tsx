"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { UserPlusIcon } from "lucide-react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Card } from "@workspace/ui/components/ui/card"
import { Checkbox } from "@workspace/ui/components/ui/checkbox"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  DashboardListSkeleton,
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  formatMoney,
  getUserAvatarUrl,
  hasStorePermission,
  STORE_ROLE_META,
  type StorePermission,
  type StoreRole,
} from "@/lib/hangbong-types"
import type {
  ActivityCategory,
  CustomStoreRoleRecord,
} from "@/lib/static-mvp-helpers"
import { useStaticMvp } from "@/lib/static-mvp-store"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";

type TeamTab = "members" | "roles" | "shifts" | "activity"
type ActivityFilter = "all" | ActivityCategory

const ROLE_BADGE_TYPES: Record<StoreRole, BadgeType> = {
  owner: "blue",
  manager: "purple",
  cashier: "green",
  fulfillment: "amber",
  catalog_editor: "gray",
}

const ACTIVITY_CATEGORY_OPTIONS: ReadonlyArray<{
  value: ActivityFilter
  label: string
}> = [
  { value: "all", label: "All categories" },
  { value: "orders", label: "Orders" },
  { value: "inventory", label: "Inventory" },
  { value: "team", label: "Team" },
  { value: "shifts", label: "Shifts" },
  { value: "stores", label: "Stores" },
  { value: "promotions", label: "Promotions" },
  { value: "customers", label: "Customers" },
  { value: "billing", label: "Billing" },
]

const ACTIVITY_BADGE_TYPES: Record<ActivityCategory, BadgeType> = {
  orders: "blue",
  inventory: "cyan",
  team: "purple",
  shifts: "amber",
  stores: "gray",
  promotions: "green",
  customers: "default",
  billing: "blue",
}

const PERMISSION_LABELS: Record<StorePermission, string> = {
  "analytics:view": "View profit & analytics reports",
  "orders:view": "View assigned orders",
  "orders:view_all": "View all store orders",
  "orders:verify_payment": "Approve or reject payment slips",
  "payment:verify": "Verify ABA PayWay & KHQR status",
  "orders:fulfill": "Pack, ship, and complete orders",
  "orders:cancel": "Cancel orders",
  "inbox:view": "View Telegram shared inbox",
  "inbox:reply": "Reply to customers in inbox",
  "catalog:view": "View products & inventory",
  "catalog:edit": "Create & edit products and categories",
  "inventory:adjust": "Adjust stock & record transfers",
  "builder:edit": "Edit Telegram storefront & chat shop",
  "team:view": "View team members & shifts",
  "team:invite_all": "Invite managers and all staff roles",
  "team:invite_below_manager": "Invite cashiers, fulfillment, and editors",
  "settings:bot": "Configure Telegram bot token & webhook",
  "settings:channels": "Manage messaging channel connections",
  "settings:delivery": "Configure delivery providers, rates & pickup",
  "settings:payment": "Configure Bakong KHQR & PayWay",
  "settings:billing": "Manage subscription & invoices",
  "orders:override_delivery_fee": "Override delivery fees & free shipping",
  "finance:view": "View settlement & finance reports",
  "finance:refund": "Issue order refunds",
  "finance:export": "Export CSV & Excel reconciliation",
}

const ALL_STORE_PERMISSIONS = Object.keys(
  PERMISSION_LABELS
) as StorePermission[]

const PERMISSION_GROUPS: ReadonlyArray<{
  id: string
  title: string
  permissions: readonly StorePermission[]
}> = [
  {
    id: "orders",
    title: "Orders",
    permissions: [
      "orders:view",
      "orders:view_all",
      "orders:verify_payment",
      "payment:verify",
      "orders:fulfill",
      "orders:cancel",
      "orders:override_delivery_fee",
    ],
  },
  {
    id: "inbox",
    title: "Inbox",
    permissions: ["inbox:view", "inbox:reply"],
  },
  {
    id: "catalog",
    title: "Catalog & inventory",
    permissions: [
      "catalog:view",
      "catalog:edit",
      "inventory:adjust",
      "builder:edit",
    ],
  },
  {
    id: "finance",
    title: "Finance",
    permissions: [
      "analytics:view",
      "finance:view",
      "finance:refund",
      "finance:export",
    ],
  },
  {
    id: "team_settings",
    title: "Team & settings",
    permissions: [
      "team:view",
      "team:invite_all",
      "team:invite_below_manager",
      "settings:bot",
      "settings:channels",
      "settings:delivery",
      "settings:payment",
      "settings:billing",
    ],
  },
]

function formatDateTime(iso: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function slugifyRole(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
}

export function TeamWorkspace({ embedded = false }: { embedded?: boolean }) {
  const searchParams = useSearchParams()
  const {
    role,
    locale,
    currency,
    staff,
    membersStatus,
    toggleStaffAlerts,
    inviteStaff,
    isActionPending,
  } = useHangBong()
  const {
    customRoles,
    staffCustomRoleMap,
    shifts,
    activityLogs,
    activePlanDef,
    upsertCustomRole,
    deleteCustomRole,
    assignStaffCustomRole,
    openCashierShift,
    closeCashierShift,
  } = useStaticMvp()

  const canViewTeam = hasStorePermission(role, "team:view")
  const canInviteAll = hasStorePermission(role, "team:invite_all")
  const canInviteBelowManager = hasStorePermission(
    role,
    "team:invite_below_manager"
  )

  const invitableRoles: StoreRole[] = canInviteAll
    ? ["manager", "cashier", "fulfillment", "catalog_editor"]
    : ["cashier", "fulfillment", "catalog_editor"]

  const [activeTab, setActiveTab] = React.useState<TeamTab>("members")

  // Existing invite staff state
  const [inviteOpen, setInviteOpen] = React.useState(
    () => searchParams.get("invite") === "1" && canInviteBelowManager
  )
  const [inviteName, setInviteName] = React.useState("")
  const [inviteEmail, setInviteEmail] = React.useState("")
  const [inviteRole, setInviteRole] = React.useState<StoreRole>("cashier")
  const [inviting, setInviting] = React.useState(false)
  const invitingRef = React.useRef(false)

  // Custom role dialog state
  const [roleDialogOpen, setRoleDialogOpen] = React.useState(false)
  const [editingRoleId, setEditingRoleId] = React.useState<string | null>(null)
  const [roleName, setRoleName] = React.useState("")
  const [roleDescription, setRoleDescription] = React.useState("")
  const [selectedPermissions, setSelectedPermissions] = React.useState<
    StorePermission[]
  >(["orders:view", "inbox:view"])
  const [roleToDelete, setRoleToDelete] =
    React.useState<CustomStoreRoleRecord | null>(null)
  const [deleteRoleOpen, setDeleteRoleOpen] = React.useState(false)

  // Cashier shifts state
  const openShift = React.useMemo(
    () => shifts.find((s) => s.status === "open") ?? null,
    [shifts]
  )
  const closedShifts = React.useMemo(
    () => shifts.filter((s) => s.status === "closed"),
    [shifts]
  )
  const [openShiftDialog, setOpenShiftDialog] = React.useState(false)
  const [openingFloatUsd, setOpeningFloatUsd] = React.useState("100.00")
  const [openingShiftNote, setOpeningShiftNote] = React.useState("")

  const [closeShiftDialog, setCloseShiftDialog] = React.useState(false)
  const [countedCashUsd, setCountedCashUsd] = React.useState("")
  const [closeoutNote, setCloseoutNote] = React.useState("")

  // Activity log filter
  const [activityCategory, setActivityCategory] =
    React.useState<ActivityFilter>("all")

  const selectableCustomRoles = React.useMemo(
    () => customRoles.filter((item) => !item.isSystem),
    [customRoles]
  )

  const filteredActivityLogs = React.useMemo(
    () =>
      activityCategory === "all"
        ? activityLogs
        : activityLogs.filter((entry) => entry.category === activityCategory),
    [activityLogs, activityCategory]
  )

  const handleInviteSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (invitingRef.current || !inviteEmail.trim() || !inviteName.trim()) return
    invitingRef.current = true
    setInviting(true)
    try {
      const ok = await inviteStaff({
        name: inviteName.trim(),
        email: inviteEmail.trim(),
        role: inviteRole,
      })
      if (!ok) return
      setInviteName("")
      setInviteEmail("")
      setInviteRole("cashier")
      setInviteOpen(false)
    } finally {
      invitingRef.current = false
      setInviting(false)
    }
  }

  const openCreateRoleDialog = () => {
    setEditingRoleId(null)
    setRoleName("")
    setRoleDescription("")
    setSelectedPermissions(["orders:view", "inbox:view", "catalog:view"])
    setRoleDialogOpen(true)
  }

  const openEditRoleDialog = (item: CustomStoreRoleRecord) => {
    setEditingRoleId(item.id)
    setRoleName(item.name)
    setRoleDescription(item.description)
    setSelectedPermissions([...item.permissions])
    setRoleDialogOpen(true)
  }

  const togglePermission = (permission: StorePermission) => {
    setSelectedPermissions((prev) =>
      prev.includes(permission)
        ? prev.filter((item) => item !== permission)
        : [...prev, permission]
    )
  }

  const handleSaveCustomRole = (event: React.FormEvent) => {
    event.preventDefault()
    const cleanName = roleName.trim()
    if (!cleanName || selectedPermissions.length === 0) return
    upsertCustomRole({
      id: editingRoleId ?? undefined,
      name: cleanName,
      slug: slugifyRole(cleanName) || "custom_role",
      description: roleDescription.trim(),
      permissions: selectedPermissions,
    })
    toast.success({
      heading: editingRoleId ? "Custom role updated" : "Custom role created",
      description: `${cleanName} (${selectedPermissions.length} permissions)`,
    })
    setRoleDialogOpen(false)
  }

  const handleOpenShiftSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    const parsed = Number.parseFloat(openingFloatUsd)
    if (!Number.isFinite(parsed) || parsed < 0) return
    const openingMinor = Math.round(parsed * 100)
    openCashierShift(openingMinor, openingShiftNote.trim())
    toast.success({
      heading: "Cashier shift opened",
      description: `Opening float ${formatMoney(openingMinor, currency)}`,
    })
    setOpeningShiftNote("")
    setOpenShiftDialog(false)
  }

  const openCloseShiftModal = () => {
    if (!openShift) return
    setCountedCashUsd((openShift.expectedCashMinor / 100).toFixed(2))
    setCloseoutNote("")
    setCloseShiftDialog(true)
  }

  const parsedCountedMinor = React.useMemo(() => {
    const val = Number.parseFloat(countedCashUsd)
    if (!Number.isFinite(val) || val < 0) return null
    return Math.round(val * 100)
  }, [countedCashUsd])

  const liveVarianceMinor =
    openShift && parsedCountedMinor !== null
      ? parsedCountedMinor - openShift.expectedCashMinor
      : null

  const handleCloseShiftSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!openShift || parsedCountedMinor === null) return
    closeCashierShift(openShift.id, parsedCountedMinor, closeoutNote.trim())
    toast.success({
      heading: "Shift closed & reconciled",
      description: `Counted ${formatMoney(parsedCountedMinor, currency)}`,
    })
    setCloseShiftDialog(false)
  }

  if (!canViewTeam) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon="lock"
          title="Team management is restricted"
          description="Only owner and manager roles can view staff members and manage invitations."
          action={
            <Button mode="primary" href="/dashboard/orders">
              Back to orders
            </Button>
          }
        />
      </div>
    )
  }

  const activeCategoryLabel =
    ACTIVITY_CATEGORY_OPTIONS.find((item) => item.value === activityCategory)
      ?.label ?? "All categories"

  return (
    <>
      <div
        className={cn(
          "flex flex-1 flex-col gap-5",
          !embedded && "mx-auto w-full max-w-6xl p-4 md:p-6"
        )}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            {!embedded ? (
              <h1
                className={cn(
                  "text-title-mini-medium text-text-primary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {locale === "km"
                  ? "ក្រុមការងារ និងសិទ្ធិប្រើប្រាស់"
                  : "Team & RBAC permissions"}
              </h1>
            ) : null}
            <Badge
              title={`${staff.length} / ${activePlanDef.maxStaffPerStore} seats`}
              type={
                staff.length >= activePlanDef.maxStaffPerStore ? "amber" : "gray"
              }
              size="small"
              className="tabular-nums"
            />
          </div>

          {activeTab === "members" && canInviteBelowManager ? (
            <Button
              mode="primary"
              size="small"
              iconStart={<UserPlusIcon aria-hidden="true" />}
              onClick={() => setInviteOpen(true)}
            >
              Invite staff
            </Button>
          ) : activeTab === "roles" ? (
            <Button
              mode="primary"
              size="small"
              iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
              onClick={openCreateRoleDialog}
            >
              New custom role
            </Button>
          ) : activeTab === "shifts" ? (
            openShift ? (
              <Button
                mode="primary"
                size="small"
                onClick={openCloseShiftModal}
              >
                Close shift & reconcile
              </Button>
            ) : (
              <Button
                mode="primary"
                size="small"
                iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                onClick={() => setOpenShiftDialog(true)}
              >
                Open shift
              </Button>
            )
          ) : null}
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(next) => setActiveTab(next as TeamTab)}
          className="flex flex-col gap-4"
        >
          <Tabs.List className="w-full border-b border-border-gray">
            <Tabs.Trigger value="members">
              <span>Members</span>
              <span className="ml-1.5 min-w-[2ch] text-body-mini-regular text-text-tertiary tabular-nums">
                {staff.length}
              </span>
            </Tabs.Trigger>
            <Tabs.Trigger value="roles">
              <span>Custom roles</span>
              <span className="ml-1.5 min-w-[2ch] text-body-mini-regular text-text-tertiary tabular-nums">
                {customRoles.length}
              </span>
            </Tabs.Trigger>
            <Tabs.Trigger value="shifts">
              <span>Cashier shifts</span>
              <span className="ml-1.5 min-w-[2ch] text-body-mini-regular text-text-tertiary tabular-nums">
                {shifts.length}
              </span>
            </Tabs.Trigger>
            <Tabs.Trigger value="activity">
              <span>Activity log</span>
              <span className="ml-1.5 min-w-[2ch] text-body-mini-regular text-text-tertiary tabular-nums">
                {activityLogs.length}
              </span>
            </Tabs.Trigger>
          </Tabs.List>

          {/* 1. Members tab (existing live staff table preserved + custom role assignment) */}
          <Tabs.Content value="members" className="flex flex-col gap-4">
            {membersStatus.loading ? (
              <DashboardListSkeleton label="Loading team members" rows={4} />
            ) : membersStatus.error && staff.length === 0 ? (
              <DashboardQueryError
                title="Could not load team members"
                message={membersStatus.error}
                onRetry={() => void membersStatus.retry()}
                retrying={membersStatus.refreshing}
              />
            ) : (
              <>
                {/* Mobile stacked list (< sm) */}
                <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden">
                  {staff.map((member) => {
                    const assignedCustomId =
                      staffCustomRoleMap[member.id] ?? null
                    const assignedCustomRole = selectableCustomRoles.find(
                      (r) => r.id === assignedCustomId
                    )
                    return (
                      <div key={member.id} className="flex flex-col gap-3 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Avatar
                              src={getUserAvatarUrl(
                                member.email || member.id || member.name
                              )}
                              fallbackText={member.name}
                              imageAlt={member.name}
                              size={36}
                              textSize="small"
                              className="rounded-full"
                            />
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-body-small-medium text-text-primary">
                                {member.name}
                              </span>
                              <span className="truncate text-body-mini-regular text-text-tertiary">
                                {member.email}
                              </span>
                            </div>
                          </div>
                          <Badge
                            title={STORE_ROLE_META[member.role].label}
                            type={ROLE_BADGE_TYPES[member.role]}
                            size="small"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <span className="text-body-mini-regular text-text-secondary">
                            Custom role
                          </span>
                          <Dropdown.Root>
                            <Dropdown.Trigger
                              buttonWithChevron
                              size="micro"
                              className="min-w-36 justify-between"
                              aria-label={`Assign custom role for ${member.name}`}
                            >
                              {assignedCustomRole?.name ?? "Default permissions"}
                            </Dropdown.Trigger>
                            <Dropdown.Content align="end" size={200}>
                              <Dropdown.RadioGroup
                                value={assignedCustomId ?? "none"}
                                onValueChange={(next) => {
                                  const nextId = next === "none" ? null : next
                                  assignStaffCustomRole(member.id, nextId)
                                  toast.success({
                                    heading: "Custom role updated",
                                    description: member.name,
                                  })
                                }}
                              >
                                <Dropdown.RadioItem value="none">
                                  Default permissions
                                </Dropdown.RadioItem>
                                {selectableCustomRoles.map((customRole) => (
                                  <Dropdown.RadioItem
                                    key={customRole.id}
                                    value={customRole.id}
                                  >
                                    {customRole.name}
                                  </Dropdown.RadioItem>
                                ))}
                              </Dropdown.RadioGroup>
                            </Dropdown.Content>
                          </Dropdown.Root>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-2">
                            <Badge
                              title={
                                member.telegramLinked ? "Linked" : "Not linked"
                              }
                              type={member.telegramLinked ? "green" : "gray"}
                              size="small"
                            />
                            {member.telegramHandle ? (
                              <span className="truncate text-body-mini-regular text-text-tertiary">
                                {member.telegramHandle}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="text-body-mini-regular text-text-secondary">
                              Alerts
                            </span>
                            <Switch
                              checked={member.receiveOrderAlerts}
                              disabled={!member.telegramLinked}
                              isLoading={isActionPending(`staff:${member.id}`)}
                              aria-label={`Toggle order alerts for ${member.name}`}
                              onCheckedChange={() =>
                                void toggleStaffAlerts(member.id)
                              }
                            />
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Desktop table (>= sm) */}
                <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                      <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                        <th className="w-[30%] px-4 py-2.5 font-medium">
                          Staff member
                        </th>
                        <th className="w-[14%] px-4 py-2.5 font-medium">
                          Role
                        </th>
                        <th className="w-[22%] px-4 py-2.5 font-medium">
                          Custom role override
                        </th>
                        <th className="w-[18%] px-4 py-2.5 font-medium">
                          Telegram alerts
                        </th>
                        <th className="w-[16%] px-4 py-2.5 text-right font-medium">
                          Order alerts
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-gray">
                      {staff.map((member) => {
                        const assignedCustomId =
                          staffCustomRoleMap[member.id] ?? null
                        const assignedCustomRole = selectableCustomRoles.find(
                          (r) => r.id === assignedCustomId
                        )
                        return (
                          <tr
                            key={member.id}
                            className="transition-none hover:bg-control-hover/40"
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <Avatar
                                  src={getUserAvatarUrl(
                                    member.email || member.id || member.name
                                  )}
                                  fallbackText={member.name}
                                  imageAlt={member.name}
                                  size={36}
                                  textSize="small"
                                  className="rounded-full"
                                />
                                <div className="flex min-w-0 flex-col gap-0.5">
                                  <span className="truncate text-body-small-medium text-text-primary">
                                    {member.name}
                                  </span>
                                  <span className="truncate text-body-mini-regular text-text-tertiary">
                                    {member.email}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <Badge
                                title={STORE_ROLE_META[member.role].label}
                                type={ROLE_BADGE_TYPES[member.role]}
                                size="small"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <Dropdown.Root>
                                <Dropdown.Trigger
                                  buttonWithChevron
                                  size="micro"
                                  className="w-full max-w-44 justify-between"
                                  aria-label={`Assign custom role for ${member.name}`}
                                >
                                  {assignedCustomRole?.name ??
                                    "Default permissions"}
                                </Dropdown.Trigger>
                                <Dropdown.Content align="start" size={210}>
                                  <Dropdown.RadioGroup
                                    value={assignedCustomId ?? "none"}
                                    onValueChange={(next) => {
                                      const nextId =
                                        next === "none" ? null : next
                                      assignStaffCustomRole(member.id, nextId)
                                      toast.success({
                                        heading: "Custom role updated",
                                        description: member.name,
                                      })
                                    }}
                                  >
                                    <Dropdown.RadioItem value="none">
                                      Default permissions
                                    </Dropdown.RadioItem>
                                    {selectableCustomRoles.map((customRole) => (
                                      <Dropdown.RadioItem
                                        key={customRole.id}
                                        value={customRole.id}
                                      >
                                        {customRole.name}
                                      </Dropdown.RadioItem>
                                    ))}
                                  </Dropdown.RadioGroup>
                                </Dropdown.Content>
                              </Dropdown.Root>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-col gap-0.5">
                                <Badge
                                  title={
                                    member.telegramLinked
                                      ? "Linked"
                                      : "Not linked"
                                  }
                                  type={
                                    member.telegramLinked ? "green" : "gray"
                                  }
                                  size="small"
                                />
                                {member.telegramHandle ? (
                                  <span className="truncate text-body-mini-regular text-text-tertiary">
                                    {member.telegramHandle}
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex justify-end">
                                <Switch
                                  checked={member.receiveOrderAlerts}
                                  disabled={!member.telegramLinked}
                                  isLoading={isActionPending(
                                    `staff:${member.id}`
                                  )}
                                  aria-label={`Toggle order alerts for ${member.name}`}
                                  onCheckedChange={() =>
                                    void toggleStaffAlerts(member.id)
                                  }
                                />
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Tabs.Content>

          {/* 2. Custom roles tab */}
          <Tabs.Content value="roles" className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {customRoles.map((item) => (
                <Card
                  key={item.id}
                  className="shadow-none border border-border-gray flex flex-col justify-between gap-3 p-4"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <h2 className="truncate text-body-regular-medium text-text-primary">
                            {item.name}
                          </h2>
                          <Badge
                            title={item.isSystem ? "System" : "Custom"}
                            type={item.isSystem ? "gray" : "purple"}
                            size="micro"
                          />
                        </div>
                        <span className="font-mono text-body-mini-regular text-text-tertiary">
                          {item.slug}
                        </span>
                      </div>
                      <span className="shrink-0 text-body-mini-medium text-text-secondary tabular-nums">
                        {item.permissions.length} / {ALL_STORE_PERMISSIONS.length}
                      </span>
                    </div>

                    <p className="text-body-small-regular text-text-secondary">
                      {item.description || "Custom store permission profile"}
                    </p>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {item.permissions.slice(0, 6).map((perm) => (
                        <Badge
                          key={perm}
                          title={perm}
                          type="default"
                          size="micro"
                          fontWeight="regular"
                        />
                      ))}
                      {item.permissions.length > 6 ? (
                        <Badge
                          title={`+${item.permissions.length - 6} more`}
                          type="gray"
                          size="micro"
                        />
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border-gray pt-3">
                    <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                      Updated {formatDateTime(item.updatedAt)}
                    </span>
                    {item.isSystem ? (
                      <span className="text-body-mini-regular text-text-tertiary">
                        Protected role
                      </span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Button
                          mode="secondary"
                          size="micro"
                          onClick={() => openEditRoleDialog(item)}
                        >
                          Edit
                        </Button>
                        <Button
                          mode="ghost"
                          size="micro"
                          className="text-red-emphasis"
                          onClick={() => {
                            setRoleToDelete(item)
                            setDeleteRoleOpen(true)
                          }}
                        >
                          Delete
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          </Tabs.Content>

          {/* 3. Cashier shifts tab */}
          <Tabs.Content value="shifts" className="flex flex-col gap-4">
            {openShift ? (
              <Card className="shadow-none border border-border-gray flex flex-col gap-4 p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <h2 className="text-body-regular-medium text-text-primary">
                        Active shift — {openShift.cashierName}
                      </h2>
                      <Badge title="Open" type="green" size="small" />
                    </div>
                    <span className="text-body-mini-regular text-text-secondary tabular-nums">
                      Opened {formatDateTime(openShift.openedAt)}
                      {openShift.note ? ` · ${openShift.note}` : ""}
                    </span>
                  </div>
                  <div className="flex flex-col items-start sm:items-end">
                    <span className="text-body-mini-regular text-text-secondary">
                      Expected drawer cash
                    </span>
                    <span className="text-title-small-medium text-text-primary tabular-nums">
                      {formatMoney(openShift.expectedCashMinor, currency)}
                    </span>
                  </div>
                </div>

                <Separator />

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-mini-regular text-text-secondary">
                      Opening float
                    </span>
                    <span className="text-body-regular-medium text-text-primary tabular-nums">
                      {formatMoney(openShift.openingCashMinor, currency)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-mini-regular text-text-secondary">
                      POS cash sales
                    </span>
                    <span className="text-body-regular-medium text-text-primary tabular-nums">
                      {formatMoney(openShift.cashSalesMinor, currency)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-mini-regular text-text-secondary">
                      ABA PayWay sales
                    </span>
                    <span className="text-body-regular-medium text-blue-emphasis tabular-nums">
                      {formatMoney(openShift.paywayTotalMinor, currency)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-mini-regular text-text-secondary">
                      COD collected
                    </span>
                    <span className="text-body-regular-medium text-text-primary tabular-nums">
                      {formatMoney(openShift.codCollectedMinor, currency)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-mini-regular text-text-secondary">
                      Cash refunds
                    </span>
                    <span
                      className={cn(
                        "text-body-regular-medium tabular-nums",
                        openShift.refundTotalMinor > 0
                          ? "text-red-emphasis"
                          : "text-text-tertiary"
                      )}
                    >
                      {formatMoney(openShift.refundTotalMinor, currency)}
                    </span>
                  </div>
                </div>
              </Card>
            ) : (
              <Card className="shadow-none border border-border-gray p-6">
                <EmptyState
                  size="section"
                  icon="clock"
                  title="No active cashier shift"
                  description="Open a shift with your starting cash drawer float to track POS cash, ABA PayWay, COD collections, and closeout variance."
                  action={
                    <Button
                      mode="secondary"
                      size="small"
                      iconStart="plus"
                      onClick={() => setOpenShiftDialog(true)}
                    >
                      Open shift
                    </Button>
                  }
                />
              </Card>
            )}

            <div className="flex flex-col gap-2.5">
              <h3 className="text-body-regular-medium text-text-primary">
                Closed shift history
              </h3>

              {closedShifts.length === 0 ? (
                <Card className="shadow-none border border-border-gray p-5">
                  <EmptyState
                    size="inline"
                    icon="clipboard"
                    title="No closed shifts recorded"
                    description="Completed cash drawer reconciliations appear here."
                  />
                </Card>
              ) : (
                <>
                  <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden">
                    {closedShifts.map((shift) => {
                      const variance = shift.cashVarianceMinor ?? 0
                      return (
                        <div key={shift.id} className="flex flex-col gap-2 p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-body-small-medium text-text-primary">
                              {shift.cashierName}
                            </span>
                            <Badge
                              title={
                                variance === 0
                                  ? "Balanced"
                                  : `${variance > 0 ? "+" : "-"}${formatMoney(Math.abs(variance), currency)}`
                              }
                              type={
                                variance === 0
                                  ? "green"
                                  : variance > 0
                                    ? "blue"
                                    : "red"
                              }
                              size="small"
                              className="tabular-nums"
                            />
                          </div>
                          <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                            {formatDateTime(shift.openedAt)} to{" "}
                            {formatDateTime(shift.closedAt)}
                          </span>
                          <div className="flex items-center justify-between text-body-mini-regular text-text-secondary tabular-nums">
                            <span>
                              Expected {formatMoney(shift.expectedCashMinor, currency)}
                            </span>
                            <span>
                              Counted{" "}
                              {formatMoney(shift.countedCashMinor ?? 0, currency)}
                            </span>
                          </div>
                          {shift.note ? (
                            <span className="text-body-mini-regular text-text-tertiary">
                              {shift.note}
                            </span>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>

                  <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
                    <table className="w-full table-fixed border-collapse text-left">
                      <thead>
                        <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                          <th className="w-[18%] px-4 py-2.5 font-medium">
                            Cashier
                          </th>
                          <th className="w-[22%] px-4 py-2.5 font-medium">
                            Shift window
                          </th>
                          <th className="w-[13%] px-4 py-2.5 text-right font-medium">
                            PayWay
                          </th>
                          <th className="w-[13%] px-4 py-2.5 text-right font-medium">
                            Expected cash
                          </th>
                          <th className="w-[13%] px-4 py-2.5 text-right font-medium">
                            Counted cash
                          </th>
                          <th className="w-[11%] px-4 py-2.5 text-right font-medium">
                            Variance
                          </th>
                          <th className="w-[10%] px-4 py-2.5 font-medium">
                            Note
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-gray">
                        {closedShifts.map((shift) => {
                          const variance = shift.cashVarianceMinor ?? 0
                          return (
                            <tr
                              key={shift.id}
                              className="transition-none hover:bg-control-hover/40"
                            >
                              <td className="px-4 py-3">
                                <span className="block truncate text-body-small-medium text-text-primary">
                                  {shift.cashierName}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-body-mini-regular text-text-secondary tabular-nums">
                                <div className="flex flex-col">
                                  <span className="truncate">
                                    {formatDateTime(shift.openedAt)}
                                  </span>
                                  <span className="truncate text-text-tertiary">
                                    to {formatDateTime(shift.closedAt)}
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right text-body-small-regular whitespace-nowrap text-text-secondary tabular-nums">
                                {formatMoney(shift.paywayTotalMinor, currency)}
                              </td>
                              <td className="px-4 py-3 text-right text-body-small-regular whitespace-nowrap text-text-primary tabular-nums">
                                {formatMoney(shift.expectedCashMinor, currency)}
                              </td>
                              <td className="px-4 py-3 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                                {formatMoney(
                                  shift.countedCashMinor ?? 0,
                                  currency
                                )}
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <Badge
                                  title={
                                    variance === 0
                                      ? formatMoney(0, currency)
                                      : `${variance > 0 ? "+" : "-"}${formatMoney(Math.abs(variance), currency)}`
                                  }
                                  type={
                                    variance === 0
                                      ? "green"
                                      : variance > 0
                                        ? "blue"
                                        : "red"
                                  }
                                  size="small"
                                  className="tabular-nums"
                                />
                              </td>
                              <td className="px-4 py-3">
                                <span className="block truncate text-body-mini-regular text-text-tertiary">
                                  {shift.note || "—"}
                                </span>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </Tabs.Content>

          {/* 4. Activity log tab */}
          <Tabs.Content value="activity" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-body-small-regular text-text-secondary tabular-nums">
                Showing {filteredActivityLogs.length} audit{" "}
                {filteredActivityLogs.length === 1 ? "entry" : "entries"}
              </span>

              <Dropdown.Root>
                <Dropdown.Trigger
                  buttonWithChevron
                  size="small"
                  aria-label="Filter activity category"
                  className="min-w-40 justify-between"
                >
                  {activeCategoryLabel}
                </Dropdown.Trigger>
                <Dropdown.Content align="end" size={200}>
                  <Dropdown.RadioGroup
                    value={activityCategory}
                    onValueChange={(next) =>
                      setActivityCategory(next as ActivityFilter)
                    }
                  >
                    {ACTIVITY_CATEGORY_OPTIONS.map((option) => (
                      <Dropdown.RadioItem
                        key={option.value}
                        value={option.value}
                      >
                        {option.label}
                      </Dropdown.RadioItem>
                    ))}
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>
            </div>

            {filteredActivityLogs.length === 0 ? (
              <Card className="shadow-none border border-border-gray p-6">
                <EmptyState
                  size="section"
                  icon="timeline"
                  title="No matching activity logs"
                  description="Actions across orders, inventory, roles, shifts, stores, and billing appear here automatically."
                />
              </Card>
            ) : (
              <>
                <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden">
                  {filteredActivityLogs.map((entry) => (
                    <div key={entry.id} className="flex flex-col gap-1.5 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          title={
                            ACTIVITY_CATEGORY_OPTIONS.find(
                              (opt) => opt.value === entry.category
                            )?.label ?? entry.category
                          }
                          type={ACTIVITY_BADGE_TYPES[entry.category]}
                          size="micro"
                        />
                        <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                          {formatDateTime(entry.createdAt)}
                        </span>
                      </div>
                      <span className="text-body-small-medium text-text-primary">
                        {entry.action} — {entry.targetLabel}
                      </span>
                      <span className="text-body-mini-regular text-text-secondary">
                        {entry.actorName} · {entry.detail}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                      <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                        <th className="w-[16%] px-4 py-2.5 font-medium">
                          Time
                        </th>
                        <th className="w-[13%] px-4 py-2.5 font-medium">
                          Category
                        </th>
                        <th className="w-[17%] px-4 py-2.5 font-medium">
                          Actor
                        </th>
                        <th className="w-[24%] px-4 py-2.5 font-medium">
                          Action
                        </th>
                        <th className="w-[30%] px-4 py-2.5 font-medium">
                          Target & detail
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-gray">
                      {filteredActivityLogs.map((entry) => (
                        <tr
                          key={entry.id}
                          className="transition-none hover:bg-control-hover/40"
                        >
                          <td className="px-4 py-3 text-body-mini-regular whitespace-nowrap text-text-tertiary tabular-nums">
                            {formatDateTime(entry.createdAt)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge
                              title={
                                ACTIVITY_CATEGORY_OPTIONS.find(
                                  (opt) => opt.value === entry.category
                                )?.label ?? entry.category
                              }
                              type={ACTIVITY_BADGE_TYPES[entry.category]}
                              size="small"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <span className="block truncate text-body-small-medium text-text-primary">
                              {entry.actorName}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="block truncate text-body-small-regular text-text-primary">
                              {entry.action}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-body-small-medium text-text-primary">
                                {entry.targetLabel}
                              </span>
                              <span className="truncate text-body-mini-regular text-text-tertiary">
                                {entry.detail}
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Tabs.Content>
        </Tabs>
      </div>

      {/* Existing Invite Staff Dialog (preserved intact) */}
      <Dialog
        open={inviteOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && invitingRef.current) return
          setInviteOpen(nextOpen)
        }}
      >
        <DialogContent
          variant="structured"
          size="lg"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Invite staff member</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Choose a role with only the permissions this staff member needs.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <form
              id="invite-staff-form"
              onSubmit={(event) => void handleInviteSubmit(event)}
              className="flex flex-col gap-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Full name"
                  placeholder="e.g. Ratanak Pich"
                  value={inviteName}
                  onChange={(event) => setInviteName(event.target.value)}
                  required
                />
                <Input
                  label="Email address"
                  type="email"
                  placeholder="ratanak@roastco.kh"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                  required
                />
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Role permissions
                </span>
                <div className="grid gap-2 sm:grid-cols-2">
                  {invitableRoles.map((candidateRole) => {
                    const selected = inviteRole === candidateRole
                    const meta = STORE_ROLE_META[candidateRole]
                    return (
                      <button
                        key={candidateRole}
                        type="button"
                        onClick={() => setInviteRole(candidateRole)}
                        className={cn(
                          "flex flex-col items-start gap-1 rounded-lg p-3 text-left transition-none",
                          selected
                            ? "bg-blue-muted-fill ring-1 ring-inset ring-blue-border"
                            : "bg-bg-secondary hover:bg-control-hover"
                        )}
                      >
                        <span
                          className={cn(
                            "text-body-small-medium",
                            selected
                              ? "text-blue-emphasis"
                              : "text-text-primary"
                          )}
                        >
                          {meta.label}
                        </span>
                        <span className="text-body-mini-regular text-text-secondary leading-relaxed">
                          {meta.summary}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              disabled={inviting}
              onClick={() => setInviteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              mode="primary"
              type="submit"
              form="invite-staff-form"
              iconStart="user-plus"
              disabled={!inviteEmail.trim() || !inviteName.trim()}
              loading={{ isLoading: inviting }}
            >
              Send invitation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Custom Role Dialog */}
      <Dialog open={roleDialogOpen} onOpenChange={setRoleDialogOpen}>
        <DialogContent
          variant="structured"
          size="lg"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>
                {editingRoleId ? "Edit custom role" : "Create custom role"}
              </DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Select granular store permissions across orders, inbox, catalog,
              finance, and settings ({selectedPermissions.length} of{" "}
              {ALL_STORE_PERMISSIONS.length} selected).
            </DialogDescription>
          </DialogHeader>
          <DialogBody scrollShadow>
            <form
              id="custom-role-form"
              onSubmit={handleSaveCustomRole}
              className="flex flex-col gap-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Role name"
                  placeholder="e.g. Weekend cashier lead"
                  value={roleName}
                  onChange={(event) => setRoleName(event.target.value)}
                  required
                />
                <Input
                  label="Role slug"
                  value={slugifyRole(roleName) || "custom_role"}
                  readOnly
                />
              </div>
              <Textarea
                label="Description"
                size="small"
                placeholder="Summarize what this role is allowed to handle"
                value={roleDescription}
                onChange={(event) => setRoleDescription(event.target.value)}
              />

              <Separator />

              <div className="flex flex-col gap-4">
                {PERMISSION_GROUPS.map((group) => {
                  const selectedInGroup = group.permissions.filter((p) =>
                    selectedPermissions.includes(p)
                  ).length
                  const allChecked =
                    selectedInGroup === group.permissions.length
                  return (
                    <div key={group.id} className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-body-small-medium text-text-primary">
                          {group.title}{" "}
                          <span className="font-normal text-text-tertiary tabular-nums">
                            ({selectedInGroup}/{group.permissions.length})
                          </span>
                        </span>
                        <Button
                          type="button"
                          mode="ghost"
                          size="micro"
                          onClick={() => {
                            if (allChecked) {
                              setSelectedPermissions((prev) =>
                                prev.filter(
                                  (p) => !group.permissions.includes(p)
                                )
                              )
                            } else {
                              setSelectedPermissions((prev) =>
                                Array.from(
                                  new Set([...prev, ...group.permissions])
                                )
                              )
                            }
                          }}
                        >
                          {allChecked ? "Clear group" : "Select all"}
                        </Button>
                      </div>
                      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                        {group.permissions.map((perm) => (
                          <Checkbox
                            key={perm}
                            checked={selectedPermissions.includes(perm)}
                            onCheckedChange={() => togglePermission(perm)}
                            className="w-full"
                          >
                            <span className="flex flex-col">
                              <span className="text-body-small-regular text-text-primary">
                                {PERMISSION_LABELS[perm]}
                              </span>
                              <span className="font-mono text-body-micro-regular text-text-tertiary">
                                {perm}
                              </span>
                            </span>
                          </Checkbox>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setRoleDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              mode="primary"
              type="submit"
              form="custom-role-form"
              disabled={!roleName.trim() || selectedPermissions.length === 0}
            >
              {editingRoleId ? "Save role changes" : "Create role"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Custom Role ConfirmDialog */}
      <ConfirmDialog
        open={deleteRoleOpen}
        onOpenChange={setDeleteRoleOpen}
        variant="destructive"
        title={`Delete "${roleToDelete?.name ?? "custom role"}"?`}
        description="Staff members assigned to this custom role will revert to their base store role permissions."
        confirmText="Delete role"
        onConfirm={() => {
          if (!roleToDelete) return
          deleteCustomRole(roleToDelete.id)
          toast.success({
            heading: "Custom role deleted",
            description: roleToDelete.name,
          })
          setDeleteRoleOpen(false)
        }}
      />

      {/* Open Shift Dialog */}
      <Dialog open={openShiftDialog} onOpenChange={setOpenShiftDialog}>
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Open cashier shift</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Enter the starting cash drawer float before ringing POS sales.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <form
              id="open-shift-form"
              onSubmit={handleOpenShiftSubmit}
              className="flex flex-col gap-4"
            >
              <Input
                label="Opening drawer float (USD)"
                type="number"
                step="0.01"
                min={0}
                value={openingFloatUsd}
                onChange={(event) => setOpeningFloatUsd(event.target.value)}
                required
              />
              <Textarea
                label="Shift note"
                size="small"
                placeholder="e.g. Morning register drawer #1"
                value={openingShiftNote}
                onChange={(event) => setOpeningShiftNote(event.target.value)}
              />
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setOpenShiftDialog(false)}
            >
              Cancel
            </Button>
            <Button mode="primary" type="submit" form="open-shift-form">
              Open shift
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Close Shift & Reconcile Dialog */}
      <Dialog open={closeShiftDialog} onOpenChange={setCloseShiftDialog}>
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Close shift & reconcile</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Count physical cash in the drawer and compare against expected
              shift totals for {openShift?.cashierName ?? "cashier"}.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <form
              id="close-shift-form"
              onSubmit={handleCloseShiftSubmit}
              className="flex flex-col gap-4"
            >
              <div className="flex items-baseline justify-between rounded-lg bg-bg-secondary px-3 py-2.5">
                <span className="text-body-small-regular text-text-secondary">
                  Expected drawer cash
                </span>
                <span className="text-title-mini-medium text-text-primary tabular-nums">
                  {formatMoney(openShift?.expectedCashMinor ?? 0, currency)}
                </span>
              </div>

              <Input
                label="Counted drawer cash (USD)"
                type="number"
                step="0.01"
                min={0}
                value={countedCashUsd}
                onChange={(event) => setCountedCashUsd(event.target.value)}
                required
              />

              {liveVarianceMinor !== null ? (
                <div
                  className={cn(
                    "flex items-center justify-between rounded-lg px-3 py-2.5 text-body-small-medium tabular-nums",
                    liveVarianceMinor === 0
                      ? "bg-bg-secondary text-text-primary"
                      : liveVarianceMinor > 0
                        ? "bg-green-muted-fill text-green-emphasis"
                        : "bg-red-muted-fill text-red-emphasis"
                  )}
                >
                  <span>
                    {liveVarianceMinor === 0
                      ? "Balanced drawer (no variance)"
                      : liveVarianceMinor > 0
                        ? "Cash overage"
                        : "Cash shortage"}
                  </span>
                  <span>
                    {liveVarianceMinor === 0
                      ? formatMoney(0, currency)
                      : `${liveVarianceMinor > 0 ? "+" : "-"}${formatMoney(Math.abs(liveVarianceMinor), currency)}`}
                  </span>
                </div>
              ) : null}

              <Textarea
                label="Closeout note"
                size="small"
                placeholder="Explain any cash variance or drawer handover note"
                value={closeoutNote}
                onChange={(event) => setCloseoutNote(event.target.value)}
              />
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setCloseShiftDialog(false)}
            >
              Cancel
            </Button>
            <Button
              mode="primary"
              type="submit"
              form="close-shift-form"
              disabled={parsedCountedMinor === null}
            >
              Confirm closeout
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function TeamWorkspaceWithSuspense({
  embedded = false,
}: {
  embedded?: boolean
}) {
  return (
    <React.Suspense
      fallback={
        <DashboardRouteSkeleton
          label="Loading team members"
          showToolbar={false}
        />
      }
    >
      <TeamWorkspace embedded={embedded} />
    </React.Suspense>
  )
}
