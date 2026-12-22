"use server"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { acceptInvitation } from "@/lib/api/team"
import { apiBaseUrl, clearSession, readSessionToken } from "@/lib/auth/dal"
import { inviteTokenFromPath } from "@/lib/models/access"

export type AcceptInviteState = { error?: string }

function invitePath(token: string): string {
  const path = `/invite/${token}`
  return inviteTokenFromPath(path) ? path : "/login"
}

export async function acceptInviteAction(
  token: string,
  _state: AcceptInviteState
): Promise<AcceptInviteState> {
  const result = await acceptInvitation(token)
  if (!result.ok) return { error: result.message }
  const jar = await cookies()
  // Same cookie the store switcher writes, so the dashboard opens this store.
  jar.set("hb_active_store", result.data.storeId, {
    path: "/",
    maxAge: 31_536_000,
    sameSite: "lax",
  })
  redirect("/dashboard")
}

/** Signs out, then returns to the invitation after the next sign-in. */
export async function switchInviteAccountAction(token: string): Promise<void> {
  const session = await readSessionToken()
  if (session) {
    await fetch(`${apiBaseUrl()}/api/v1/auth/logout`, {
      method: "POST",
      headers: { authorization: `Bearer ${session}` },
      cache: "no-store",
    }).catch(() => undefined)
  }
  await clearSession()
  redirect(`/login?next=${encodeURIComponent(invitePath(token))}`)
}
