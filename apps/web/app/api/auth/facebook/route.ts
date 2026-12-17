import { cookies } from "next/headers"
import { NextResponse, type NextRequest } from "next/server"

import {
  FACEBOOK_OAUTH_STATE_COOKIE,
  startFacebookOAuthFlow,
} from "@/lib/auth/dal"
import { isHttpsOrigin, resolvePublicOrigin } from "@/lib/auth/oauth-origin"
import { safeNextPath } from "@/lib/models/access"

export async function GET(request: NextRequest) {
  const origin = resolvePublicOrigin(request.headers, request.nextUrl.origin)
  const nextPath = safeNextPath(request.nextUrl.searchParams.get("next"))
  const redirectUri = new URL("/api/auth/facebook/callback", origin).toString()

  const started = await startFacebookOAuthFlow({
    redirectUri,
    nextPath: nextPath ?? undefined,
  })

  if (!started.ok) {
    const params = new URLSearchParams({
      oauth_error: started.code,
      oauth_provider: "facebook",
    })
    if (nextPath) params.set("next", nextPath)
    return new NextResponse(null, {
      status: 307,
      headers: { location: `/login?${params.toString()}` },
    })
  }

  const jar = await cookies()
  jar.set(FACEBOOK_OAUTH_STATE_COOKIE, started.result.state, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsOrigin(origin),
    path: "/api/auth/facebook",
    maxAge: 10 * 60,
  })

  return NextResponse.redirect(started.result.authorizationUrl)
}
