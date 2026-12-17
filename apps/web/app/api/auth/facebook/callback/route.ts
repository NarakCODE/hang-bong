import { timingSafeEqual } from "node:crypto"
import { cookies } from "next/headers"
import { NextResponse, type NextRequest } from "next/server"

import {
  completeFacebookOAuthFlow,
  FACEBOOK_OAUTH_STATE_COOKIE,
  MFA_CHALLENGE_COOKIE,
  writeSession,
} from "@/lib/auth/dal"
import { isHttpsOrigin, resolvePublicOrigin } from "@/lib/auth/oauth-origin"
import { resolvePostAuthDestination, safeNextPath } from "@/lib/models/access"

function statesMatch(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8")
  const b = Buffer.from(right, "utf8")
  return a.length === b.length && timingSafeEqual(a, b)
}

function redirectToLoginError(reason: string) {
  const params = new URLSearchParams({
    oauth_error: reason,
    oauth_provider: "facebook",
  })
  return new NextResponse(null, {
    status: 307,
    headers: { location: `/login?${params.toString()}` },
  })
}

export async function GET(request: NextRequest) {
  const origin = resolvePublicOrigin(request.headers, request.nextUrl.origin)
  const secureCookies = isHttpsOrigin(origin)
  const error = request.nextUrl.searchParams.get("error")
  const errorReason = request.nextUrl.searchParams.get("error_reason")
  const code = request.nextUrl.searchParams.get("code")
  const state = request.nextUrl.searchParams.get("state")

  const jar = await cookies()
  const cookieState = jar.get(FACEBOOK_OAUTH_STATE_COOKIE)?.value
  jar.delete({ name: FACEBOOK_OAUTH_STATE_COOKIE, path: "/api/auth/facebook" })

  if (error || errorReason) {
    return redirectToLoginError(
      error === "access_denied" || errorReason === "user_denied"
        ? "cancelled"
        : "failed"
    )
  }

  if (!code || !state || !cookieState || !statesMatch(state, cookieState)) {
    return redirectToLoginError("invalid_state")
  }

  const redirectUri = new URL(
    "/api/auth/facebook/callback",
    origin
  ).toString()

  const completed = await completeFacebookOAuthFlow({
    code,
    state,
    redirectUri,
  })

  if (!completed.ok) {
    return redirectToLoginError(completed.code)
  }

  const nextPath = safeNextPath(completed.result.nextPath)

  if (completed.result.mfaRequired) {
    jar.set(MFA_CHALLENGE_COOKIE, completed.result.challengeToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookies,
      path: "/login",
      maxAge: 5 * 60,
    })
    const params = new URLSearchParams({ mfa: "1" })
    if (nextPath) params.set("next", nextPath)
    return new NextResponse(null, {
      status: 307,
      headers: { location: `/login?${params.toString()}` },
    })
  }

  await writeSession(
    completed.result.accessToken,
    completed.result.user.displayName,
    { secure: secureCookies }
  )

  const destination = resolvePostAuthDestination({
    platformRole: completed.result.user.platformRole,
    mfaEnabled: completed.result.user.mfaEnabled,
    amr: ["oauth"],
    onboardingComplete: completed.result.user.onboardingComplete,
    nextPath,
  })
  return new NextResponse(null, {
    status: 307,
    headers: { location: destination },
  })
}
