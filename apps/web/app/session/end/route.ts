import { cookies } from "next/headers"
import { NextResponse } from "next/server"

import { PROFILE_COOKIE, SESSION_COOKIE } from "@/lib/auth/dal"
import { safeNextPath } from "@/lib/models/access"

export async function GET(request: Request) {
  const jar = await cookies()
  jar.delete(SESSION_COOKIE)
  jar.delete(PROFILE_COOKIE)
  const url = new URL("/login?expired=1", request.url)
  const next = safeNextPath(new URL(request.url).searchParams.get("next"))
  if (next) url.searchParams.set("next", next)
  return NextResponse.redirect(url)
}
