"use client"

import * as React from "react"

import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { cx } from "@workspace/ui/utils/cx"
import { AuthNotice } from "@/components/auth/auth-notice"
import { AuthHeading, AuthShell } from "@/components/auth/auth-shell"
import { ButtonNextLink } from "@/components/ui/links"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import type { InvitationPreview } from "@/lib/api/schemas"
import {
  acceptInviteAction,
  switchInviteAccountAction,
} from "@/lib/auth/invite-actions"
import { STORE_ROLE_META } from "@/lib/hangbong-types"
import { getBrowserQueryClient } from "@/lib/query/client"
import { resetPrivateQueries } from "@/lib/query/invalidation"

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
      <AuthHeading
        title={
          <span className={cx(containsKhmer(title) && "leading-relaxed")}>
            {title}
          </span>
        }
      >
        {children}
      </AuthHeading>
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
    <ButtonNextLink
      variant="secondary"
      className="w-full"
      href={account ? "/dashboard" : "/login"}
    >
      {account ? "Open dashboard" : "Sign in"}
    </ButtonNextLink>
  )

  if (!invitation || invitation.status !== "pending") {
    const accepted = invitation?.status === "accepted"
    return (
      <AuthShell
        mainLabel="Invitation"
        headline="There is a place for you behind the counter."
      >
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
    <AuthShell
      mainLabel="Invitation"
      headline="There is a place for you behind the counter."
    >
      <InviteMessage title={`Join ${invitation.storeName}`}>
        {invitation.inviterName} invited {invitation.email} to join with the{" "}
        {role.label.toLowerCase()} role.
      </InviteMessage>

      <AuthNotice className="mt-6">{role.summary}</AuthNotice>

      {state.error ? (
        <AuthNotice tone="error" className="mt-4">
          {state.error}
        </AuthNotice>
      ) : null}

      <div className="mt-6 flex flex-col gap-3">
        {!account ? (
          <>
            <ButtonNextLink className="w-full" href={`/signup?next=${next}`}>
              Create account
            </ButtonNextLink>
            <ButtonNextLink
              variant="secondary"
              className="w-full"
              href={`/login?next=${next}`}
            >
              I have an account
            </ButtonNextLink>
          </>
        ) : matches ? (
          <form action={accept}>
            <LoadingButton
              type="submit"
              className="w-full"
              isLoading={accepting}
            >
              Join store
            </LoadingButton>
          </form>
        ) : (
          <>
            <p className="text-body-regular wrap-anywhere text-text-secondary">
              You are signed in as {account.email ?? account.displayName}. Sign
              in with {invitation.email} to accept.
            </p>
            <LoadingButton
              className="w-full"
              isLoading={switching}
              onClick={() =>
                startSwitch(async () => {
                  resetPrivateQueries(getBrowserQueryClient())
                  await switchInviteAccountAction(token)
                })
              }
            >
              Switch account
            </LoadingButton>
          </>
        )}
      </div>
    </AuthShell>
  )
}
