import { timingSafeEqual } from "node:crypto"
import { cookies } from "next/headers"
import { NextResponse, type NextRequest } from "next/server"

import {
  completeGoogleOAuthFlow,
  MFA_CHALLENGE_COOKIE,
  OAUTH_STATE_COOKIE,
  writeSession,
} from "@/lib/auth/dal"
import { landingPath, safeNextPath } from "@/lib/models/access"

function statesMatch(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8")
  const b = Buffer.from(right, "utf8")
  return a.length === b.length && timingSafeEqual(a, b)
}

function redirectToLoginError(origin: string, reason: string) {
  const url = new URL("/login", origin)
  url.searchParams.set("oauth_error", reason)
  return NextResponse.redirect(url)
}

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin
  const error = request.nextUrl.searchParams.get("error")
  const code = request.nextUrl.searchParams.get("code")
  const state = request.nextUrl.searchParams.get("state")

  const jar = await cookies()
  const cookieState = jar.get(OAUTH_STATE_COOKIE)?.value
  jar.delete({ name: OAUTH_STATE_COOKIE, path: "/api/auth/google" })

  if (error) {
    return redirectToLoginError(
      origin,
      error === "access_denied" ? "cancelled" : "failed"
    )
  }

  if (!code || !state || !cookieState || !statesMatch(state, cookieState)) {
    return redirectToLoginError(origin, "invalid_state")
  }

  const redirectUri = new URL(
    "/api/auth/google/callback",
    origin
  ).toString()

  const completed = await completeGoogleOAuthFlow({
    code,
    state,
    redirectUri,
  })

  if (!completed.ok) {
    return redirectToLoginError(origin, "failed")
  }

  const nextPath = safeNextPath(completed.result.nextPath)

  if (completed.result.mfaRequired) {
    jar.set(MFA_CHALLENGE_COOKIE, completed.result.challengeToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/login",
      maxAge: 5 * 60,
    })
    const mfaUrl = new URL("/login", origin)
    mfaUrl.searchParams.set("mfa", "1")
    if (nextPath) mfaUrl.searchParams.set("next", nextPath)
    return NextResponse.redirect(mfaUrl)
  }

  await writeSession(
    completed.result.accessToken,
    completed.result.user.displayName
  )

  const destination =
    nextPath ?? landingPath(completed.result.user.platformRole, ["oauth"])
  return NextResponse.redirect(new URL(destination, origin))
}
