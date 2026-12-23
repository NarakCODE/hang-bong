"use client"

import * as React from "react"
import { z } from "zod"
import { RiMailLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTrigger,
} from "@workspace/ui/components/base/modal/modal"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { InviteLinkField } from "@/components/dashboard/invite-link-field"
import type { CreatedInvitation } from "@/lib/api/schemas"
import { STORE_ROLE_META, type StoreRole } from "@/lib/hangbong-types"

function InviteStaffModalContent({
  roles,
  storeName,
  sending,
  sendingRef,
  setSending,
  close,
}: {
  roles: readonly StoreRole[]
  storeName: string
  sending: boolean
  sendingRef: React.MutableRefObject<boolean>
  setSending: (next: boolean) => void
  close: () => void
}) {
  const { inviteStaff } = useHangBong()
  const defaultRole: StoreRole = roles.includes("cashier")
    ? "cashier"
    : (roles[0] ?? "cashier")
  const [email, setEmail] = React.useState("")
  const [role, setRole] = React.useState<StoreRole>(defaultRole)
  const [error, setError] = React.useState<string | null>(null)
  const [sent, setSent] = React.useState<CreatedInvitation | null>(null)
  const emailInputRef = React.useRef<HTMLInputElement | null>(null)
  const selectedRoleMeta = STORE_ROLE_META[role]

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
    <>
      <ModalHeader
        title={
          sent
            ? sent.emailSent
              ? "Invitation sent"
              : "Invitation created"
            : "Invite staff"
        }
        description={
          sent
            ? `They get the ${STORE_ROLE_META[sent.role].label.toLowerCase()} role once they accept.`
            : `They get an email with a link to join ${storeName || "this store"}.`
        }
      />
      <ModalBody>
        {sent ? (
          <InviteLinkField invitation={sent} />
        ) : (
          <form
            id="invite-staff-form"
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => void handleSubmit(event)}
          >
            <Input
              ref={emailInputRef}
              label="Email address"
              type="email"
              autoComplete="off"
              placeholder="name@company.com"
              leadingIcon={RiMailLine}
              value={email}
              isInvalid={Boolean(error)}
              errorMessage={error ?? undefined}
              isDisabled={sending}
              isRequired
              validationBehavior="aria"
              onChange={(value) => {
                setEmail(value)
                if (error) setError(null)
              }}
            />
            <Select
              label="Role"
              selectedKey={role}
              renderValue={selectedRoleMeta.label}
              className="gap-1.5"
              triggerClassName="w-full"
              popoverClassName="w-(--trigger-width)"
              isDisabled={sending}
              onSelectionChange={(key) => {
                if (key !== null) setRole(String(key) as StoreRole)
              }}
            >
              {roles.map((candidateRole) => {
                const meta = STORE_ROLE_META[candidateRole]
                return (
                  <SelectItem
                    id={candidateRole}
                    key={candidateRole}
                    textValue={meta.label}
                  >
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
          </form>
        )}
      </ModalBody>
      <ModalFooter>
        {sent ? (
          <Button key="done" type="button" onClick={close}>
            Done
          </Button>
        ) : (
          <>
            <Button
              key="cancel"
              variant="secondary"
              type="button"
              disabled={sending}
              onClick={close}
            >
              Cancel
            </Button>
            <LoadingButton
              key="send"
              type="submit"
              form="invite-staff-form"
              isLoading={sending}
            >
              Send invite
            </LoadingButton>
          </>
        )}
      </ModalFooter>
    </>
  )
}

export function InviteStaffDialog({
  open,
  onOpenChange,
  roles,
  trigger,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  roles: readonly StoreRole[]
  trigger?: React.ReactNode
}) {
  const { activeStore } = useHangBong()
  const [sending, setSending] = React.useState(false)
  const sendingRef = React.useRef(false)

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && sendingRef.current) return
    onOpenChange(nextOpen)
  }

  const modal = (
    <Modal
      isOpen={trigger ? undefined : open}
      onOpenChange={trigger ? undefined : handleOpenChange}
      isDismissable={!sending}
      isKeyboardDismissDisabled={sending}
    >
      {({ close }) => (
        <InviteStaffModalContent
          roles={roles}
          storeName={activeStore.name}
          sending={sending}
          sendingRef={sendingRef}
          setSending={setSending}
          close={close}
        />
      )}
    </Modal>
  )

  if (!trigger) return modal

  return (
    <ModalTrigger isOpen={open} onOpenChange={handleOpenChange}>
      {trigger}
      {modal}
    </ModalTrigger>
  )
}
