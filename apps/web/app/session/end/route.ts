import { cookies } from "next/headers"
import { NextResponse } from "next/server"

import { PROFILE_COOKIE, SESSION_COOKIE } from "@/lib/auth/dal"

export async function GET(request: Request) {
  const jar = await cookies()
  jar.delete(SESSION_COOKIE)
  jar.delete(PROFILE_COOKIE)
  return NextResponse.redirect(new URL("/login?expired=1", request.url))
}
