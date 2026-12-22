"use client"

import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { toast } from "@workspace/ui/components/ui/toast"

import type { CreatedInvitation } from "@/lib/api/schemas"

/** The outcome of sending an invitation, with a link to share by hand. */
export function InviteLinkField({
  invitation,
}: {
  invitation: CreatedInvitation
}) {
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(invitation.inviteUrl)
      toast.success({ heading: "Link copied" })
    } catch {
      toast.warning({ heading: "Could not copy. Select the link instead." })
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {invitation.emailSent ? (
        <p
          role="status"
          className="text-body-small-regular wrap-anywhere text-text-secondary"
        >
          We emailed a link to {invitation.email}. You can also share it
          yourself, for example in Telegram.
        </p>
      ) : (
        <p
          role="alert"
          className="rounded-md border border-amber-border bg-amber-muted-fill px-3 py-2 text-body-small-regular wrap-anywhere text-amber-emphasis"
        >
          The email to {invitation.email} could not be sent. Share this link
          with them instead.
        </p>
      )}
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input
            label="Invitation link"
            value={invitation.inviteUrl}
            readOnly
            onFocus={(event) => event.target.select()}
          />
        </div>
        <Button
          type="button"
          mode="secondary"
          className="shrink-0"
          onClick={() => void copyLink()}
        >
          Copy link
        </Button>
      </div>
      <p className="text-body-mini-regular wrap-anywhere text-text-tertiary">
        Works for 7 days, and only for an account that uses {invitation.email}.
      </p>
    </div>
  )
}
