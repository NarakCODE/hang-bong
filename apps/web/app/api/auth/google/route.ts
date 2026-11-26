import { cookies } from "next/headers"
import { NextResponse, type NextRequest } from "next/server"

import { OAUTH_STATE_COOKIE, startGoogleOAuthFlow } from "@/lib/auth/dal"
import { safeNextPath } from "@/lib/models/access"

export async function GET(request: NextRequest) {
  const nextPath = safeNextPath(request.nextUrl.searchParams.get("next"))
  const redirectUri = new URL(
    "/api/auth/google/callback",
    request.nextUrl.origin
  ).toString()

  const started = await startGoogleOAuthFlow({
    redirectUri,
    nextPath: nextPath ?? undefined,
  })

  if (!started.ok) {
    const loginUrl = new URL("/login", request.nextUrl.origin)
    loginUrl.searchParams.set("oauth_error", started.code)
    if (nextPath) loginUrl.searchParams.set("next", nextPath)
    return NextResponse.redirect(loginUrl)
  }

  const jar = await cookies()
  jar.set(OAUTH_STATE_COOKIE, started.result.state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google",
    maxAge: 10 * 60,
  })

  return NextResponse.redirect(started.result.authorizationUrl)
}
