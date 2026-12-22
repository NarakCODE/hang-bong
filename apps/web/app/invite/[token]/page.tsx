import type { Metadata } from "next"

import { InviteScreen } from "@/components/auth/invite-screen"
import {
  loadInvitationPreview,
  readSessionToken,
  requireUserSession,
} from "@/lib/auth/dal"
import { inviteTokenFromPath } from "@/lib/models/access"
import { readAccessClaims } from "@/lib/models/session"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Invitation",
  description: "Join a store on HangBong.",
  robots: { index: false, follow: false },
  // The link itself is the secret, so keep it out of requests to other sites.
  referrer: "same-origin",
}

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const path = `/invite/${token}`
  const valid = inviteTokenFromPath(path) !== null
  const signedIn = Boolean(readAccessClaims(await readSessionToken()))

  const [invitation, session] = await Promise.all([
    valid ? loadInvitationPreview(token) : null,
    signedIn
      ? requireUserSession(
          valid
            ? `/session/end?next=${encodeURIComponent(path)}`
            : "/session/end"
        )
      : null,
  ])

  return (
    <InviteScreen
      token={token}
      invitation={invitation}
      account={
        session
          ? {
              email: session.user.email,
              displayName: session.user.displayName,
            }
          : null
      }
    />
  )
}
