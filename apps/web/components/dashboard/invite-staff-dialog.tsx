"use client"

import * as React from "react"
import { z } from "zod"
import { RiUserAddLine } from "@remixicon/react"

import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Input } from "@workspace/ui/components/base/input/input"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { InviteLinkField } from "@/components/dashboard/invite-link-field"
import type { CreatedInvitation } from "@/lib/api/schemas"
import { STORE_ROLE_META, type StoreRole } from "@/lib/hangbong-types"

export function InviteStaffDialog({
  open,
  onOpenChange,
  roles,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  roles: readonly StoreRole[]
}) {
  const { inviteStaff } = useHangBong()
  const defaultRole: StoreRole = roles.includes("cashier")
    ? "cashier"
    : (roles[0] ?? "cashier")
  const [email, setEmail] = React.useState("")
  const [role, setRole] = React.useState<StoreRole>(defaultRole)
  const [error, setError] = React.useState<string | null>(null)
  const [sending, setSending] = React.useState(false)
  const [sent, setSent] = React.useState<CreatedInvitation | null>(null)
  const sendingRef = React.useRef(false)
  const emailInputRef = React.useRef<HTMLInputElement | null>(null)
  const roleLabelId = React.useId()
  const roleSummaryId = React.useId()
  const selectedRoleMeta = STORE_ROLE_META[role]

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && sendingRef.current) return
    onOpenChange(nextOpen)
  }

  // Runs once the dialog has left the screen, so its content never flips back
  // to the form while it is closing.
  const reset = () => {
    setEmail("")
    setRole(defaultRole)
    setError(null)
    setSent(null)
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (sendingRef.current) return
    const parsed = z.email().max(254).safeParse(email.trim())
    if (!parsed.success) {
      setError(
        email.trim()
          ? "Enter a valid email address."
          : "Enter an email address."
      )
      emailInputRef.current?.focus()
      return
    }
    setError(null)
    sendingRef.current = true
    setSending(true)
    try {
      const result = await inviteStaff({ email: parsed.data, role })
      if (result.ok) setSent(result.data)
      else setError(result.message)
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  return (
    <Modal isOpen={open} onOpenChange={handleOpenChange}>
      <ModalHeader
        title={
          sent
            ? sent.emailSent
              ? "Invitation sent"
              : "Invitation created"
            : "Invite staff member"
        }
        description={
          sent
            ? `They get the ${STORE_ROLE_META[sent.role].label.toLowerCase()} role once they accept.`
            : "Choose a role with only the permissions this staff member needs."
        }
      />
      <ModalBody>
        {sent ? (
          <InviteLinkField invitation={sent} />
        ) : (
          <form
            id="invite-staff-form"
            noValidate
            onSubmit={(event) => void handleSubmit(event)}
            className="flex flex-col gap-2"
          >
            <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
              <Input
                ref={emailInputRef}
                label="Email address"
                type="email"
                autoComplete="off"
                placeholder="name@example.com"
                value={email}
                errorMessage={error ?? undefined}
                isRequired
                onChange={(value) => {
                  setEmail(value)
                  if (error) setError(null)
                }}
                isInvalid={Boolean(error)}
                validationBehavior="aria"
              />

              <div className="flex min-w-0 flex-col gap-2">
                <span
                  id={roleLabelId}
                  className="text-body-medium text-text-primary"
                >
                  Role
                </span>
                <Select
                  aria-labelledby={roleLabelId}
                  aria-describedby={roleSummaryId}
                  className="w-full min-w-0"
                  isDisabled={sending}
                  selectedKey={role}
                  renderValue={selectedRoleMeta.label}
                  popoverClassName="w-80 max-w-[calc(100vw-2rem)]"
                  onSelectionChange={(key) => {
                    const next = String(key)
                    setRole(next as StoreRole)
                  }}
                >
                  {roles.map((candidateRole) => {
                    const meta = STORE_ROLE_META[candidateRole]
                    return (
                      <SelectItem id={candidateRole} key={candidateRole}>
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate">{meta.label}</span>
                          <span className="text-body-2-regular text-text-secondary">
                            {meta.summary}
                          </span>
                        </span>
                      </SelectItem>
                    )
                  })}
                </Select>
              </div>
            </div>

            <p
              id={roleSummaryId}
              className="text-body-2-regular leading-relaxed text-text-secondary"
            >
              {selectedRoleMeta.summary}
            </p>
          </form>
        )}
      </ModalBody>
      <ModalFooter>
        {sent ? (
          <Button
            size="small"
            key="done"
            type="button"
            onClick={() => handleOpenChange(false)}
          >
            Done
          </Button>
        ) : (
          <>
            <Button
              variant="secondary"
              size="small"
              type="button"
              disabled={sending}
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <LoadingButton
              size="small"
              leadingIcon={RiUserAddLine}
              isLoading={sending}
              key="send"
              type="submit"
              form="invite-staff-form"
            >
              Send invitation
            </LoadingButton>
          </>
        )}
      </ModalFooter>
    </Modal>
  )
}
