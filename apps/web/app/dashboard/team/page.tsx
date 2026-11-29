"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { LockIcon, UserPlusIcon } from "lucide-react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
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
import { Switch } from "@workspace/ui/components/ui/switch"
import {
  DashboardListSkeleton,
  DashboardQueryError,
  DashboardRouteSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  hasStorePermission,
  STORE_ROLE_META,
  type StoreRole,
} from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

const ROLE_BADGE_TYPES: Record<StoreRole, BadgeType> = {
  owner: "blue",
  manager: "purple",
  cashier: "green",
  fulfillment: "amber",
  catalog_editor: "gray",
}

function TeamContent() {
  const searchParams = useSearchParams()
  const {
    role,
    locale,
    staff,
    membersStatus,
    toggleStaffAlerts,
    linkCurrentStaffTelegram,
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

  const [inviteOpen, setInviteOpen] = React.useState(
    () => searchParams.get("invite") === "1" && canInviteBelowManager
  )
  const [inviteName, setInviteName] = React.useState("")
  const [inviteEmail, setInviteEmail] = React.useState("")
  const [inviteRole, setInviteRole] = React.useState<StoreRole>("cashier")
  const [inviting, setInviting] = React.useState(false)
  const invitingRef = React.useRef(false)
  const linkingTelegram = isActionPending("staff:telegram-link")

  const hasUnlinkedMember =
    !membersStatus.loading && staff.some((m) => !m.telegramLinked)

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

  if (!canViewTeam) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon={<LockIcon aria-hidden="true" />}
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
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
          {canInviteBelowManager ? (
            <Button
              mode="primary"
              size="small"
              iconStart={<UserPlusIcon aria-hidden="true" />}
              onClick={() => setInviteOpen(true)}
            >
              Invite staff
            </Button>
          ) : null}
        </div>

        {hasUnlinkedMember ? (
          <div className="flex flex-col gap-3 rounded-xl border border-border-gray bg-bg-secondary/60 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-0.5">
              <span className="text-body-small-medium text-text-primary">
                Link Telegram for 1-tap order alerts
              </span>
              <span className="text-body-mini-regular text-text-secondary">
                Staff with linked Telegram receive bank slip screenshots with
                inline confirm paid and reject buttons.
              </span>
            </div>
            <Button
              mode="secondary"
              size="small"
              loading={{ isLoading: linkingTelegram }}
              onClick={() => void linkCurrentStaffTelegram()}
            >
              Link Telegram
            </Button>
          </div>
        ) : null}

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
          {staff.map((member) => (
            <div key={member.id} className="flex flex-col gap-3 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar
                    fallbackText={member.name}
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
                <div className="flex min-w-0 items-center gap-2">
                  <Badge
                    title={member.telegramLinked ? "Linked" : "Not linked"}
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
                    onCheckedChange={() => void toggleStaffAlerts(member.id)}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop table (>= sm) */}
        <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                <th className="px-4 py-2.5 font-medium">Staff member</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Telegram alerts</th>
                <th className="px-4 py-2.5 text-right font-medium">
                  Receive order alerts
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-gray">
              {staff.map((member) => (
                <tr
                  key={member.id}
                  className="transition-none hover:bg-control-hover/40"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar
                        fallbackText={member.name}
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
                    <div className="flex flex-col gap-0.5">
                      <Badge
                        title={member.telegramLinked ? "Linked" : "Not linked"}
                        type={member.telegramLinked ? "green" : "gray"}
                        size="small"
                      />
                      {member.telegramHandle ? (
                        <span className="text-body-mini-regular text-text-tertiary">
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
                        isLoading={isActionPending(`staff:${member.id}`)}
                        aria-label={`Toggle order alerts for ${member.name}`}
                        onCheckedChange={() => void toggleStaffAlerts(member.id)}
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
      </div>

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
              disabled={!inviteEmail.trim() || !inviteName.trim()}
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

export default function TeamPage() {
  return (
    <React.Suspense
      fallback={
        <DashboardRouteSkeleton
          label="Loading team members"
          showToolbar={false}
        />
      }
    >
      <TeamContent />
    </React.Suspense>
  )
}
