"use client"

import * as React from "react"
import { UserPlusIcon } from "lucide-react"
import { z } from "zod"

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
import { Input } from "@workspace/ui/components/ui/input"
import {
  RadioGroup,
  RadioGroupItem,
} from "@workspace/ui/components/ui/radio-group"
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
  const [email, setEmail] = React.useState("")
  const [role, setRole] = React.useState<StoreRole>("cashier")
  const [error, setError] = React.useState<string | null>(null)
  const [sending, setSending] = React.useState(false)
  const [sent, setSent] = React.useState<CreatedInvitation | null>(null)
  const sendingRef = React.useRef(false)
  const emailInputRef = React.useRef<HTMLInputElement | null>(null)

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && sendingRef.current) return
    onOpenChange(nextOpen)
  }

  // Runs once the dialog has left the screen, so its content never flips back
  // to the form while it is closing.
  const reset = () => {
    setEmail("")
    setRole("cashier")
    setError(null)
    setSent(null)
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (sendingRef.current) return
    const parsed = z.email().max(254).safeParse(email.trim())
    if (!parsed.success) {
      setError(
        email.trim() ? "Enter a valid email address." : "Enter an email address."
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
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        variant="structured"
        size="lg"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
        onCloseAutoFocus={reset}
      >
        <DialogHeader divider>
          <div className="flex items-start justify-between gap-3">
            <DialogTitle>
              {sent
                ? sent.emailSent
                  ? "Invitation sent"
                  : "Invitation created"
                : "Invite staff member"}
            </DialogTitle>
            <DialogCloseButton />
          </div>
          <DialogDescription>
            {sent
              ? `They get the ${STORE_ROLE_META[sent.role].label.toLowerCase()} role once they accept.`
              : "Choose a role with only the permissions this staff member needs."}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {sent ? (
            <InviteLinkField invitation={sent} />
          ) : (
            <form
              id="invite-staff-form"
              noValidate
              onSubmit={(event) => void handleSubmit(event)}
              className="flex flex-col gap-4"
            >
              <Input
                ref={emailInputRef}
                label="Email address"
                type="email"
                autoComplete="off"
                placeholder="name@example.com"
                value={email}
                error={Boolean(error)}
                errorMessage={error ?? undefined}
                reserveFeedbackSpace
                onChange={(event) => {
                  setEmail(event.target.value)
                  if (error) setError(null)
                }}
                required
              />

              <div className="flex flex-col gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Role permissions
                </span>
                <RadioGroup
                  aria-label="Role permissions"
                  value={role}
                  onValueChange={(next) => setRole(next as StoreRole)}
                  className="grid justify-items-start gap-2 sm:grid-cols-2"
                >
                  {roles.map((candidateRole) => {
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
          )}
        </DialogBody>
        <DialogFooter divider>
          {sent ? (
            <Button
              key="done"
              type="button"
              mode="primary"
              onClick={() => handleOpenChange(false)}
            >
              Done
            </Button>
          ) : (
            <>
              <Button
                type="button"
                mode="ghost"
                disabled={sending}
                onClick={() => handleOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                key="send"
                mode="primary"
                type="submit"
                form="invite-staff-form"
                iconStart={
                  <UserPlusIcon className="size-4" aria-hidden="true" />
                }
                loading={{ isLoading: sending }}
              >
                Send invitation
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
