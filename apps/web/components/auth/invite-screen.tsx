"use client"

import * as React from "react"

import { Button } from "@workspace/ui/components/ui/button"
import { AuthShell } from "@/components/auth/auth-shell"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import type { InvitationPreview } from "@/lib/api/schemas"
import {
  acceptInviteAction,
  switchInviteAccountAction,
} from "@/lib/auth/invite-actions"
import { STORE_ROLE_META } from "@/lib/hangbong-types"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { cn } from "@/lib/utils"

function InviteMessage({
  title,
  children,
  action,
}: {
  title: string
  children: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <>
      <h1
        className={cn(
          "text-center text-title-small-medium wrap-anywhere text-text-primary",
          containsKhmer(title) && "leading-relaxed"
        )}
      >
        {title}
      </h1>
      <p className="mx-auto mt-1.5 max-w-prose text-center text-body-small-regular wrap-anywhere text-text-secondary">
        {children}
      </p>
      {action ? <div className="mt-6 flex flex-col gap-3">{action}</div> : null}
    </>
  )
}

export function InviteScreen({
  token,
  invitation,
  account,
}: {
  token: string
  invitation: InvitationPreview | null
  account: { email: string | null; displayName: string } | null
}) {
  const [state, accept, accepting] = React.useActionState(
    acceptInviteAction.bind(null, token),
    {}
  )
  const [switching, startSwitch] = React.useTransition()
  const next = encodeURIComponent(`/invite/${token}`)
  const homeAction = (
    <Button
      mode="secondary"
      size="large"
      className="w-full"
      href={account ? "/dashboard" : "/login"}
    >
      {account ? "Open dashboard" : "Sign in"}
    </Button>
  )

  if (!invitation || invitation.status !== "pending") {
    const accepted = invitation?.status === "accepted"
    return (
      <AuthShell mainLabel="Invitation">
        <InviteMessage
          title={
            accepted
              ? "Invitation already accepted"
              : invitation
                ? "This invitation has expired"
                : "This invitation link no longer works"
          }
          action={homeAction}
        >
          {accepted
            ? `Sign in with ${invitation.email} to open ${invitation.storeName}.`
            : invitation
              ? `Ask ${invitation.inviterName} to send you a new one.`
              : "It may have been cancelled or replaced by a newer one. Check your latest email, or ask the store to invite you again."}
        </InviteMessage>
      </AuthShell>
    )
  }

  const role = STORE_ROLE_META[invitation.role]
  const matches =
    account?.email?.toLowerCase() === invitation.email.toLowerCase()

  return (
    <AuthShell mainLabel="Invitation">
      <InviteMessage title={`Join ${invitation.storeName}`}>
        {invitation.inviterName} invited {invitation.email} to join with the{" "}
        {role.label.toLowerCase()} role.
      </InviteMessage>

      <p className="mt-6 rounded-md bg-bg-secondary px-3 py-2.5 text-body-small-regular text-text-secondary">
        {role.summary}
      </p>

      {state.error ? (
        <p
          role="alert"
          className="mt-4 rounded-md border border-red-border bg-red-muted-fill px-3 py-2 text-body-small-regular text-red-emphasis"
        >
          {state.error}
        </p>
      ) : null}

      <div className="mt-6 flex flex-col gap-3">
        {!account ? (
          <>
            <Button
              mode="primary"
              size="large"
              className="w-full"
              href={`/signup?next=${next}`}
            >
              Create account
            </Button>
            <Button
              mode="secondary"
              size="large"
              className="w-full"
              href={`/login?next=${next}`}
            >
              I have an account
            </Button>
          </>
        ) : matches ? (
          <form action={accept}>
            <Button
              mode="primary"
              size="large"
              type="submit"
              className="w-full"
              loading={{ isLoading: accepting }}
            >
              Join store
            </Button>
          </form>
        ) : (
          <>
            <p className="text-center text-body-small-regular wrap-anywhere text-text-secondary">
              You are signed in as {account.email ?? account.displayName}. Sign
              in with {invitation.email} to accept.
            </p>
            <Button
              mode="primary"
              size="large"
              className="w-full"
              loading={{ isLoading: switching }}
              onClick={() =>
                startSwitch(async () => {
                  resetPrivateQueries(getBrowserQueryClient())
                  await switchInviteAccountAction(token)
                })
              }
            >
              Switch account
            </Button>
          </>
        )}
      </div>
    </AuthShell>
  )
}
