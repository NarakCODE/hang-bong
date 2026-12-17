"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { UserPlusIcon } from "lucide-react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Card } from "@workspace/ui/components/ui/card"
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
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import {
  RadioGroup,
  RadioGroupItem,
} from "@workspace/ui/components/ui/radio-group"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import {
  DashboardListSkeleton,
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  RolePermissionsMatrix,
  type PermissionGroupDef,
} from "@/components/dashboard/role-permissions-matrix"
import {
  hasStorePermission,
  resolveUserAvatarUrl,
  STORE_ROLE_META,
  type StaffMember,
  type StorePermission,
  type StoreRole,
} from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

type TeamTab = "members" | "roles"

const BUILTIN_ROLE_COUNT = 5

function getMemberInitials(name: string, email: string): string {
  const source = name.trim() || email.trim() || "M"
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length <= 1) return source.slice(0, 2).toUpperCase()
  return `${parts[0]?.slice(0, 1) ?? ""}${parts[parts.length - 1]?.slice(0, 1) ?? ""}`.toUpperCase()
}

function MemberIdentity({
  member,
  compact = false,
}: {
  member: StaffMember
  compact?: boolean
}) {
  const avatarSrc = resolveUserAvatarUrl(
    member.avatarUrl,
    member.email || member.id || member.name
  )
  const initials = getMemberInitials(member.name, member.email)
  return (
    <div
      className={cn(
        "flex min-w-0 items-center",
        compact ? "gap-2.5" : "gap-3"
      )}
    >
      <Avatar
        src={avatarSrc}
        fallbackText={member.name || member.email}
        imageAlt={member.name || member.email}
        fallback={
          <span
            aria-hidden="true"
            className="text-body-mini-medium text-text-primary"
          >
            {initials}
          </span>
        }
        size={36}
        textSize="small"
        className="shrink-0 rounded-full"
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
  )
}

const ROLE_BADGE_TYPES: Record<StoreRole, BadgeType> = {
  owner: "blue",
  manager: "purple",
  cashier: "green",
  fulfillment: "amber",
  catalog_editor: "gray",
}

const PERMISSION_LABELS: Record<StorePermission, string> = {
  "analytics:view": "View profit & analytics reports",
  "orders:view": "View assigned orders",
  "orders:view_all": "View all store orders",
  "orders:verify_payment": "Approve or reject payment slips",
  "payment:verify": "Verify KHQR & transfer slip status",
  "orders:fulfill": "Pack, ship, and complete orders",
  "orders:cancel": "Cancel orders",
  "inbox:view": "View Telegram shared inbox",
  "inbox:reply": "Reply to customers in inbox",
  "catalog:view": "View products & inventory",
  "catalog:edit": "Create & edit products and categories",
  "media:delete": "Delete unused photos from store media library",
  "inventory:adjust": "Adjust stock & record transfers",
  "builder:edit": "Edit Telegram storefront & chat shop",
  "team:view": "View team members & permissions",
  "team:invite_all": "Invite managers and all staff roles",
  "team:invite_below_manager": "Invite cashiers, fulfillment, and editors",
  "settings:bot": "Configure Telegram bot token & webhook",
  "settings:channels": "Manage messaging channel connections",
  "settings:delivery": "Configure delivery providers, rates & pickup",
  "settings:payment": "Configure Bakong KHQR & bank QR",
  "settings:billing": "Manage subscription & invoices",
  "orders:override_delivery_fee": "Override delivery fees & free shipping",
  "finance:view": "View settlement & finance reports",
  "finance:refund": "Issue order refunds",
  "finance:export": "Export CSV & Excel reconciliation",
  "customers:view": "View customer directory & profiles",
  "customers:edit": "Edit customer notes, labels, contacts & archive",
  "broadcasts:view": "View Telegram broadcast campaigns",
  "broadcasts:send": "Create & send Telegram broadcasts",
  "webhooks:manage": "Configure outbound webhooks & automations",
}

const PERMISSION_GROUPS: ReadonlyArray<PermissionGroupDef> = [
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
    id: "customers",
    title: "Customers & broadcasts",
    permissions: [
      "customers:view",
      "customers:edit",
      "broadcasts:view",
      "broadcasts:send",
    ],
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
      "webhooks:manage",
    ],
  },
]

export function TeamWorkspace({ embedded = false }: { embedded?: boolean }) {
  const searchParams = useSearchParams()
  const {
    activeStore,
    role,
    locale,
    staff,
    membersStatus,
    toggleStaffAlerts,
    inviteStaff,
    isActionPending,
  } = useHangBong()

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
  const [inviteOpen, setInviteOpen] = React.useState(
    () => searchParams.get("invite") === "1" && canInviteBelowManager
  )
  const [inviteName, setInviteName] = React.useState("")
  const [inviteEmail, setInviteEmail] = React.useState("")
  const [inviteRole, setInviteRole] = React.useState<StoreRole>("cashier")
  const [inviteErrors, setInviteErrors] = React.useState<{
    name?: string
    email?: string
  }>({})
  const [inviting, setInviting] = React.useState(false)
  const invitingRef = React.useRef(false)
  const inviteNameInputRef = React.useRef<HTMLInputElement | null>(null)
  const inviteEmailInputRef = React.useRef<HTMLInputElement | null>(null)

  const handleInviteSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (invitingRef.current) return
    const nextErrors: { name?: string; email?: string } = {}
    if (!inviteName.trim()) {
      nextErrors.name = "Enter the staff member's full name."
    }
    if (!inviteEmail.trim()) {
      nextErrors.email = "Enter an email address."
    }
    if (nextErrors.name || nextErrors.email) {
      setInviteErrors(nextErrors)
      if (nextErrors.name) inviteNameInputRef.current?.focus()
      else inviteEmailInputRef.current?.focus()
      return
    }
    setInviteErrors({})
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
              title={
                new Intl.PluralRules("en-US").select(staff.length) === "one"
                  ? `${staff.length} member`
                  : `${staff.length} members`
              }
              type="gray"
              size="small"
              className="tabular-nums"
            />
          </div>

          {canInviteBelowManager ? (
            <Button
              mode="primary"
              iconStart={<UserPlusIcon className="size-4" aria-hidden="true" />}
              onClick={() => setInviteOpen(true)}
            >
              Invite staff
            </Button>
          ) : null}
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(next) => setActiveTab(next as TeamTab)}
          className="flex flex-col gap-4"
        >
          <Tabs.List className="w-full overflow-x-auto overflow-y-hidden border-b border-border-gray [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <Tabs.Trigger value="members" className="shrink-0">
              <span>Members</span>
              <span className="ml-1.5 min-w-[2ch] text-body-mini-regular text-text-tertiary tabular-nums">
                {staff.length}
              </span>
            </Tabs.Trigger>
            <Tabs.Trigger value="roles" className="shrink-0">
              <span>Roles & permissions</span>
              <span className="ml-1.5 min-w-[2ch] text-body-mini-regular text-text-tertiary tabular-nums">
                {BUILTIN_ROLE_COUNT}
              </span>
            </Tabs.Trigger>
          </Tabs.List>

          {/* 1. Members tab */}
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
            ) : staff.length === 0 ? (
              <Card className="border border-border-gray p-6 shadow-none">
                <EmptyState
                  size="section"
                  icon="user-plus"
                  title="No team members yet"
                  description="Invite managers, cashiers, fulfillment staff, or catalog editors to collaborate on this store."
                  action={
                    canInviteBelowManager ? (
                      <Button
                        mode="secondary"
                        iconStart={
                          <UserPlusIcon className="size-4" aria-hidden="true" />
                        }
                        onClick={() => setInviteOpen(true)}
                      >
                        Invite staff
                      </Button>
                    ) : undefined
                  }
                />
              </Card>
            ) : (
              <>
                <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden">
                  {staff.map((member) => (
                    <div key={member.id} className="flex flex-col gap-3 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <MemberIdentity member={member} compact />
                        <Badge
                          title={STORE_ROLE_META[member.role].label}
                          type={ROLE_BADGE_TYPES[member.role]}
                          size="small"
                        />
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
                  ))}
                </div>

                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Team members table"
                  className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:block"
                >
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                      <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                        <th className="w-[38%] px-4 py-2.5 font-medium">
                          Staff member
                        </th>
                        <th className="w-[18%] px-4 py-2.5 font-medium">
                          Role
                        </th>
                        <th className="w-[26%] px-4 py-2.5 font-medium">
                          Telegram alerts
                        </th>
                        <th className="w-[18%] px-4 py-2.5 text-right font-medium">
                          Order alerts
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-gray">
                      {staff.map((member) => (
                        <tr
                          key={member.id}
                          className="transition-none hover:bg-brand-tint-subtle"
                        >
                          <td className="px-4 py-3">
                            <MemberIdentity member={member} />
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge
                              title={STORE_ROLE_META[member.role].label}
                              type={ROLE_BADGE_TYPES[member.role]}
                              size="small"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-col gap-0.5">
                              <Badge
                                title={
                                  member.telegramLinked
                                    ? "Linked"
                                    : "Not linked"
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
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Tabs.Content>

          {/* 2. Roles & permissions tab */}
          <Tabs.Content value="roles" className="flex flex-col gap-6">
            <RolePermissionsMatrix
              groups={PERMISSION_GROUPS}
              labels={PERMISSION_LABELS}
            />
          </Tabs.Content>
        </Tabs>
      </div>

      {/* Invite Staff Dialog */}
      <Dialog
        open={inviteOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && invitingRef.current) return
          if (!nextOpen) setInviteErrors({})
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
              noValidate
              onSubmit={(event) => void handleInviteSubmit(event)}
              className="flex flex-col gap-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  ref={inviteNameInputRef}
                  label="Full name"
                  placeholder="e.g. Sokha Chan"
                  value={inviteName}
                  error={Boolean(inviteErrors.name)}
                  errorMessage={inviteErrors.name}
                  reserveFeedbackSpace
                  onChange={(event) => {
                    setInviteName(event.target.value)
                    if (inviteErrors.name) {
                      setInviteErrors((prev) => ({ ...prev, name: undefined }))
                    }
                  }}
                  required
                />
                <Input
                  ref={inviteEmailInputRef}
                  label="Email address"
                  type="email"
                  placeholder="name@example.com"
                  value={inviteEmail}
                  error={Boolean(inviteErrors.email)}
                  errorMessage={inviteErrors.email}
                  reserveFeedbackSpace
                  onChange={(event) => {
                    setInviteEmail(event.target.value)
                    if (inviteErrors.email) {
                      setInviteErrors((prev) => ({ ...prev, email: undefined }))
                    }
                  }}
                  required
                />
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Role permissions
                </span>
                <RadioGroup
                  aria-label="Role permissions"
                  value={inviteRole}
                  onValueChange={(next) => setInviteRole(next as StoreRole)}
                  className="grid justify-items-start gap-2 sm:grid-cols-2"
                >
                  {invitableRoles.map((candidateRole) => {
                    const meta = STORE_ROLE_META[candidateRole]
                    return (
                      <RadioGroupItem
                        key={candidateRole}
                        value={candidateRole}
                        className="h-auto w-fit max-w-full items-start py-1.5"
                        childrenWrapperClassName="flex-col items-start gap-0.5 text-left"
                      >
                        <span className="text-body-small-medium text-text-primary">
                          {meta.label}
                        </span>
                        <span className="text-body-mini-regular leading-relaxed text-text-secondary">
                          {meta.summary}
                        </span>
                      </RadioGroupItem>
                    )
                  })}
                </RadioGroup>
              </div>
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="ghost"
              disabled={inviting}
              onClick={() => setInviteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              mode="primary"
              type="submit"
              form="invite-staff-form"
              iconStart={<UserPlusIcon className="size-4" aria-hidden="true" />}
              loading={{ isLoading: inviting }}
            >
              Send invitation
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
