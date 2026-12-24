"use client"

import * as React from "react"
import { RiCloseCircleLine, RiMailSendLine } from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSection,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import {
  Modal,
  ModalBody,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { RowMenuButton } from "@/components/ui/data-table"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { InviteLinkField } from "@/components/dashboard/invite-link-field"
import { ROLE_BADGE_TYPES } from "@/components/dashboard/role-badges"
import type { QueryStatus } from "@/hooks/use-server-call"
import type { CreatedInvitation, InvitationRecord } from "@/lib/api/schemas"
import { STORE_ROLE_META, type StoreRole } from "@/lib/hangbong-types"
import { invitationExpiryLabel } from "@/lib/models/invitation"
import { chipColor } from "@/lib/chip-color"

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
            className="text-headline-medium text-text-primary"
          >
            Pending invitations
          </h2>
          <ul className="divide-y divide-separator-border overflow-hidden rounded-2xl surface-card">
            {invitations.map((invitation) => {
              const canManage = manageableRoles.includes(invitation.role)
              const pending = isActionPending(`invitation:${invitation.id}`)
              return (
                <li
                  key={invitation.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-3 sm:px-4"
                >
                  <div className="flex min-w-0 flex-1 items-center justify-between gap-3 sm:justify-start">
                    <div className="flex min-w-0 flex-col gap-0.5 sm:w-1/2">
                      <span className="truncate text-body-medium text-text-primary">
                        {invitation.email}
                      </span>
                      <span className="text-body-2-regular text-text-tertiary tabular-nums">
                        {invitationExpiryLabel(invitation.expiresAt)}
                      </span>
                    </div>
                    <Chip
                      variant="caption"
                      color={chipColor(ROLE_BADGE_TYPES[invitation.role])}
                    >
                      {STORE_ROLE_META[invitation.role].label}
                    </Chip>
                  </div>
                  {canManage ? (
                    <div className="shrink-0">
                      <ActionMenu
                        aria-label={`Actions for ${invitation.email}`}
                        trigger={
                          <RowMenuButton
                            isLoading={pending && !cancelOpen}
                            disabled={pending}
                            aria-label={`Actions for ${invitation.email}`}
                          />
                        }
                      >
                        <ActionMenuSection>
                          <ActionMenuItem
                            icon={RiMailSendLine}
                            onAction={() => void handleResend(invitation)}
                          >
                            Resend invitation
                          </ActionMenuItem>
                          <ActionMenuItem
                            icon={RiCloseCircleLine}
                            variant="danger"
                            onAction={() => {
                              setCancelling(invitation)
                              setCancelOpen(true)
                            }}
                          >
                            Cancel invitation
                          </ActionMenuItem>
                        </ActionMenuSection>
                      </ActionMenu>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      <ConfirmModal
        variant="danger"
        isOpen={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel invitation"
        description={`The link sent to ${cancelling?.email ?? "this person"} will stop working.`}
        confirmLabel="Cancel invitation"
        cancelLabel="Keep"
        isLoading={
          cancelling ? isActionPending(`invitation:${cancelling.id}`) : false
        }
        onConfirm={() => void handleCancel()}
      />

      <Modal isOpen={resentOpen} onOpenChange={setResentOpen} size="lg">
        <ModalHeader
          title={
            resent?.emailSent ? "Invitation sent again" : "New link created"
          }
        />
        <ModalBody>
          {resent ? <InviteLinkField invitation={resent} /> : null}
        </ModalBody>
      </Modal>
    </>
  )
}
