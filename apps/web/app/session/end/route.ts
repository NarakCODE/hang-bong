import { cookies } from "next/headers"
import { NextResponse } from "next/server"

import { apiBaseUrl, PROFILE_COOKIE, SESSION_COOKIE } from "@/lib/auth/dal"
import { safeNextPath } from "@/lib/models/access"

export async function GET(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Cross-site logout rejected" } },
      { status: 403 }
    )
  }
  const jar = await cookies()
  const token = jar.get(SESSION_COOKIE)?.value
  if (token) {
    await fetch(`${apiBaseUrl()}/api/v1/auth/logout`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    }).catch(() => {})
  }
  jar.delete(SESSION_COOKIE)
  jar.delete(PROFILE_COOKIE)
  const url = new URL("/login?expired=1", request.url)
  const next = safeNextPath(new URL(request.url).searchParams.get("next"))
  if (next) url.searchParams.set("next", next)
  return NextResponse.redirect(url)
}
