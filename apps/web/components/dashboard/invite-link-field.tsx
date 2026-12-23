"use client"

import { Input } from "@workspace/ui/components/base/input/input"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { toast } from "@/lib/toast"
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
      toast.success("Link copied")
    } catch {
      toast.warning("Could not copy. Select the link instead.")
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {invitation.emailSent ? (
        <p
          role="status"
          className="text-body-regular wrap-anywhere text-text-secondary"
        >
          We emailed a link to {invitation.email}. You can also share it
          yourself, for example in Telegram.
        </p>
      ) : (
        <p
          role="alert"
          className="rounded-md border border-transparent bg-status-yellow-background px-3 py-2 text-body-regular wrap-anywhere text-status-yellow-text"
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
            isReadOnly
            onFocus={(event) => event.target.select()}
          />
        </div>
        <Button
          variant="secondary"
          size="small"
          type="button"
          onClick={() => void copyLink()}
          className="shrink-0"
        >
          Copy link
        </Button>
      </div>
      <p className="text-body-2-regular wrap-anywhere text-text-tertiary">
        Works for 7 days, and only for an account that uses {invitation.email}.
      </p>
    </div>
  )
}
