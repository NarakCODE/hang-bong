import { NextResponse, type NextRequest } from "next/server"

import { hasPlatformPermission } from "@hangbong/contracts"

import { landingPath, safeNextPath } from "@/lib/models/access"
import { readAccessClaims } from "@/lib/models/session"

const SESSION_COOKIE = "hb_session"

function isAsset(pathname: string): boolean {
  return (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname === "/session/end"
  )
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (isAsset(pathname)) return NextResponse.next()

  const claims = readAccessClaims(request.cookies.get(SESSION_COOKIE)?.value)
  const signedIn = Boolean(claims)
  const merchant =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/settings" ||
    pathname.startsWith("/settings/")
  const onboarding =
    pathname === "/onboarding" || pathname.startsWith("/onboarding/")
  const admin = pathname === "/admin" || pathname.startsWith("/admin/")
  const authEntry = pathname === "/login" || pathname === "/signup"

  if ((merchant || admin) && !signedIn) {
    const url = request.nextUrl.clone()
    url.pathname = "/login"
    url.search = ""
    url.searchParams.set("next", pathname)
    return NextResponse.redirect(url)
  }

  if (onboarding && !signedIn) {
    const url = request.nextUrl.clone()
    url.pathname = "/signup"
    url.search = ""
    url.searchParams.set("next", pathname)
    return NextResponse.redirect(url)
  }

  if (admin && claims) {
    const allowed =
      claims.mfaEnabled &&
      claims.amr.includes("otp") &&
      hasPlatformPermission(claims.platformRole, "stores:read")
    if (!allowed) {
      const url = request.nextUrl.clone()
      url.pathname = "/dashboard"
      url.search = ""
      return NextResponse.redirect(url)
    }
  }

  if (authEntry && claims) {
    const url = request.nextUrl.clone()
    const next = safeNextPath(request.nextUrl.searchParams.get("next"))
    url.pathname = next ?? landingPath(claims.platformRole, claims.amr)
    url.search = ""
    return NextResponse.redirect(url)
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|.*\\.(?:png|svg|jpg|jpeg|gif|webp|ico)$).*)",
  ],
}
