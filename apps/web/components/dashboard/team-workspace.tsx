"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { RiUserAddLine } from "@remixicon/react"

import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { cx } from "@workspace/ui/utils/cx"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "@workspace/ui/components/base/tabs/tabs"
import {
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { InviteStaffDialog } from "@/components/dashboard/invite-staff-dialog"
import { PendingInvitations } from "@/components/dashboard/pending-invitations"
import {
  RolePermissionsMatrix,
  type PermissionGroupDef,
} from "@/components/dashboard/role-permissions-matrix"
import {
  hasStorePermission,
  STORE_ROLE_META,
  type StaffMember,
  type StorePermission,
  type StoreRole,
} from "@/lib/hangbong-types"
import { ROLE_BADGE_TYPES } from "@/components/dashboard/role-badges"
import { ButtonNextLink } from "@/components/ui/links"
import { chipColor } from "@/lib/chip-color"
import { PersonAvatar } from "@/components/ui/person-avatar"
import {
  DataTableCard,
  DataTableList,
  DataTableMessage,
  DataTableSkeleton,
} from "@/components/ui/data-table"

type TeamTab = "members" | "roles"

const BUILTIN_ROLE_COUNT = 5

function MemberIdentity({
  member,
  compact = false,
}: {
  member: StaffMember
  compact?: boolean
}) {
  return (
    <div
      className={cx("flex min-w-0 items-center", compact ? "gap-2.5" : "gap-3")}
    >
      <PersonAvatar
        name={member.name || member.email}
        src={toSafeMediaUrl(member.avatarUrl)}
        size="lg"
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-body-medium text-text-primary">
          {member.name}
        </span>
        <span className="truncate text-body-2-regular text-text-tertiary">
          {member.email}
        </span>
      </div>
    </div>
  )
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
    invitations,
    invitationsStatus,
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

  if (!canViewTeam) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          figure="no-files"
          size="page"
          title="Team management is restricted"
          description="Only owner and manager roles can view staff members and manage invitations."
          actions={
            <ButtonNextLink size="small" href="/dashboard/orders">
              Back to orders
            </ButtonNextLink>
          }
        />
      </div>
    )
  }

  return (
    <>
      <div
        className={cx(
          "flex flex-1 flex-col gap-5",
          !embedded && "mx-auto w-full max-w-6xl p-4 md:p-6"
        )}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            {!embedded ? (
              <h1
                className={cx(
                  "text-title-1-medium text-text-primary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {locale === "km"
                  ? "ក្រុមការងារ និងសិទ្ធិប្រើប្រាស់"
                  : "Team & RBAC permissions"}
              </h1>
            ) : null}
            <Chip variant="caption" color="soft" className="tabular-nums">
              {new Intl.PluralRules("en-US").select(staff.length) === "one"
                ? `${staff.length} member`
                : `${staff.length} members`}
            </Chip>
          </div>

          {canInviteBelowManager ? (
            <Button
              size="small"
              leadingIcon={RiUserAddLine}
              onClick={() => setInviteOpen(true)}
            >
              Invite staff
            </Button>
          ) : null}
        </div>

        <Tabs
          selectedKey={activeTab}
          onSelectionChange={(next) => setActiveTab(next as TeamTab)}
          className="flex flex-col gap-4"
        >
          <TabList aria-label="Team sections">
            <Tab id="members" count={staff.length}>
              Members
            </Tab>
            <Tab id="roles" count={BUILTIN_ROLE_COUNT}>
              Roles & permissions
            </Tab>
          </TabList>

          {/* 1. Members tab */}
          <TabPanel id="members" className="flex flex-col gap-4">
            <DataTableCard
              label="Total results"
              count={`${staff.length} ${staff.length === 1 ? "member" : "members"}`}
              countLoading={membersStatus.loading}
            >
              {membersStatus.loading ? (
                <DataTableSkeleton
                  label="Loading team members"
                  rows={4}
                  columns={4}
                />
              ) : membersStatus.error && staff.length === 0 ? (
                <DashboardQueryError
                  title="Could not load team members"
                  message={membersStatus.error}
                  onRetry={() => void membersStatus.retry()}
                  retrying={membersStatus.refreshing}
                  framed={false}
                />
              ) : staff.length === 0 ? (
                <DataTableMessage>
                  <EmptyState
                    figure="no-files"
                    size="section"
                    title="No team members yet"
                    description="Invite managers, cashiers, fulfillment staff, or catalog editors to collaborate on this store."
                    actions={
                      canInviteBelowManager ? (
                        <Button
                          variant="secondary"
                          size="small"
                          leadingIcon={RiUserAddLine}
                          onClick={() => setInviteOpen(true)}
                        >
                          Invite staff
                        </Button>
                      ) : undefined
                    }
                  />
                </DataTableMessage>
              ) : (
                <>
                  <DataTableList className="sm:hidden">
                    {staff.map((member) => (
                      <div
                        key={member.id}
                        className="flex flex-col gap-3 px-3 py-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <MemberIdentity member={member} compact />
                          <Chip
                            variant="caption"
                            color={chipColor(ROLE_BADGE_TYPES[member.role])}
                          >
                            {STORE_ROLE_META[member.role].label}
                          </Chip>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-2">
                            <Chip
                              variant="caption"
                              color={member.telegramLinked ? "lime" : "soft"}
                            >
                              {member.telegramLinked ? "Linked" : "Not linked"}
                            </Chip>
                            {member.telegramHandle ? (
                              <span className="truncate text-body-2-regular text-text-tertiary">
                                {member.telegramHandle}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="text-body-2-regular text-text-secondary">
                              Alerts
                            </span>
                            <Switch
                              aria-label={`Toggle order alerts for ${member.name}`}
                              isSelected={member.receiveOrderAlerts}
                              onChange={() => void toggleStaffAlerts(member.id)}
                              isDisabled={
                                !member.telegramLinked ||
                                isActionPending(`staff:${member.id}`)
                              }
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </DataTableList>

                  <div className="hidden sm:block">
                    <Table
                      aria-label="Team members"
                      className="w-full table-fixed"
                    >
                      <TableHeader>
                        <TableColumn isRowHeader className="w-[38%]">
                          Staff member
                        </TableColumn>
                        <TableColumn className="w-[18%]">Role</TableColumn>
                        <TableColumn className="w-[26%]">
                          Telegram alerts
                        </TableColumn>
                        <TableColumn className="w-[18%] text-end">
                          Order alerts
                        </TableColumn>
                      </TableHeader>
                      <TableBody>
                        {staff.map((member) => (
                          <TableRow key={member.id} id={member.id}>
                            <TableCell>
                              <MemberIdentity member={member} />
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Chip
                                variant="bold"
                                color={chipColor(ROLE_BADGE_TYPES[member.role])}
                              >
                                {STORE_ROLE_META[member.role].label}
                              </Chip>
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-col items-start gap-0.5">
                                <Chip
                                  variant="bold"
                                  color={
                                    member.telegramLinked ? "lime" : "soft"
                                  }
                                >
                                  {member.telegramLinked
                                    ? "Linked"
                                    : "Not linked"}
                                </Chip>
                                {member.telegramHandle ? (
                                  <span className="truncate text-body-2-regular text-text-tertiary">
                                    {member.telegramHandle}
                                  </span>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="text-end">
                              <div className="flex justify-end">
                                <Switch
                                  aria-label={`Toggle order alerts for ${member.name}`}
                                  isSelected={member.receiveOrderAlerts}
                                  onChange={() =>
                                    void toggleStaffAlerts(member.id)
                                  }
                                  isDisabled={
                                    !member.telegramLinked ||
                                    isActionPending(`staff:${member.id}`)
                                  }
                                />
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </DataTableCard>

            <PendingInvitations
              invitations={invitations}
              status={invitationsStatus}
              manageableRoles={canInviteBelowManager ? invitableRoles : []}
            />
          </TabPanel>

          {/* 2. Roles & permissions tab */}
          <TabPanel id="roles" className="flex flex-col gap-6">
            <RolePermissionsMatrix
              groups={PERMISSION_GROUPS}
              labels={PERMISSION_LABELS}
            />
          </TabPanel>
        </Tabs>
      </div>

      <InviteStaffDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        roles={invitableRoles}
      />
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
