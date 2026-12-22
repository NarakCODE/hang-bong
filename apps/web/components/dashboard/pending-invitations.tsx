"use client"

import * as React from "react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { InviteLinkField } from "@/components/dashboard/invite-link-field"
import { ROLE_BADGE_TYPES } from "@/components/dashboard/role-badges"
import type { QueryStatus } from "@/hooks/use-server-call"
import type { CreatedInvitation, InvitationRecord } from "@/lib/api/schemas"
import { STORE_ROLE_META, type StoreRole } from "@/lib/hangbong-types"
import { invitationExpiryLabel } from "@/lib/models/invitation"

export function PendingInvitations({
  invitations,
  status,
  manageableRoles,
}: {
  invitations: readonly InvitationRecord[]
  status: QueryStatus
  manageableRoles: readonly StoreRole[]
}) {
  const { resendStaffInvitation, cancelStaffInvitation, isActionPending } =
    useHangBong()
  const [resent, setResent] = React.useState<CreatedInvitation | null>(null)
  const [resentOpen, setResentOpen] = React.useState(false)
  const [cancelling, setCancelling] = React.useState<InvitationRecord | null>(
    null
  )
  const [cancelOpen, setCancelOpen] = React.useState(false)

  const handleResend = async (invitation: InvitationRecord) => {
    const result = await resendStaffInvitation(invitation.id)
    if (!result) return
    setResent(result)
    setResentOpen(true)
  }

  const handleCancel = async () => {
    if (!cancelling) return
    await cancelStaffInvitation(cancelling.id)
    setCancelOpen(false)
  }

  return (
    <>
      {status.error && invitations.length === 0 ? (
        <DashboardQueryError
          title="Could not load pending invitations"
          message={status.error}
          onRetry={() => void status.retry()}
          retrying={status.refreshing}
        />
      ) : invitations.length > 0 ? (
        <section
          aria-labelledby="pending-invitations-heading"
          className="mt-2 flex flex-col gap-2.5"
        >
          <h2
            id="pending-invitations-heading"
            className="text-body-regular-medium text-text-primary"
          >
            Pending invitations
          </h2>
          <ul className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary">
            {invitations.map((invitation) => {
              const canManage = manageableRoles.includes(invitation.role)
              const pending = isActionPending(`invitation:${invitation.id}`)
              return (
                <li
                  key={invitation.id}
                  className="flex flex-col gap-3 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4"
                >
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-3 sm:justify-start">
                    <div className="flex min-w-0 flex-col gap-0.5 sm:w-1/2">
                      <span className="truncate text-body-small-medium text-text-primary">
                        {invitation.email}
                      </span>
                      <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                        {invitationExpiryLabel(invitation.expiresAt)}
                      </span>
                    </div>
                    <Badge
                      title={STORE_ROLE_META[invitation.role].label}
                      type={ROLE_BADGE_TYPES[invitation.role]}
                      size="small"
                    />
                  </div>
                  {canManage ? (
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        mode="secondary"
                        size="small"
                        loading={{ isLoading: pending && !cancelOpen }}
                        disabled={pending}
                        aria-label={`Resend invitation to ${invitation.email}`}
                        onClick={() => void handleResend(invitation)}
                      >
                        Resend
                      </Button>
                      <Button
                        mode="ghost"
                        size="small"
                        disabled={pending}
                        aria-label={`Cancel invitation to ${invitation.email}`}
                        onClick={() => {
                          setCancelling(invitation)
                          setCancelOpen(true)
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel invitation"
        description={`The link sent to ${cancelling?.email ?? "this person"} will stop working.`}
        confirmText="Cancel invitation"
        cancelText="Keep"
        variant="destructive"
        isLoading={
          cancelling ? isActionPending(`invitation:${cancelling.id}`) : false
        }
        onConfirm={() => void handleCancel()}
      />

      <Dialog open={resentOpen} onOpenChange={setResentOpen}>
        <DialogContent
          variant="structured"
          size="lg"
          contentPadding="regions"
          hasAccessibleTitle
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>
                {resent?.emailSent ? "Invitation sent again" : "New link created"}
              </DialogTitle>
              <DialogCloseButton />
            </div>
          </DialogHeader>
          <DialogBody>
            {resent ? <InviteLinkField invitation={resent} /> : null}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  )
}
