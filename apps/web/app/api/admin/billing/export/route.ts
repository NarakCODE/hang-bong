import { NextResponse } from "next/server"

import {
  apiBaseUrl,
  applyNgrokBypassHeader,
  readSessionToken,
} from "@/lib/auth/dal"

export const dynamic = "force-dynamic"

const PRIVATE_NO_STORE_HEADERS = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
} as const

export async function GET(request: Request) {
  const token = await readSessionToken()
  if (!token) {
    return NextResponse.json(
      { error: "Sign in required" },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const reqUrl = new URL(request.url)
  const baseUrl = apiBaseUrl()
  const upstreamUrl = new URL("/api/v1/admin/billing/export", baseUrl)
  const from = reqUrl.searchParams.get("from")
  const to = reqUrl.searchParams.get("to")
  if (from) upstreamUrl.searchParams.set("from", from)
  if (to) upstreamUrl.searchParams.set("to", to)

  const headers = new Headers({
    accept: "text/csv",
    authorization: `Bearer ${token}`,
  })
  applyNgrokBypassHeader(baseUrl, headers)

  let upstream: Response
  try {
    upstream = await fetch(upstreamUrl, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    })
  } catch {
    return NextResponse.json(
      { error: "Billing export service unavailable" },
      { status: 502, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  if (!upstream.ok) {
    void upstream.body?.cancel()
    return NextResponse.json(
      { error: "Could not export subscription revenue CSV" },
      { status: upstream.status || 502, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const contentDisposition =
    upstream.headers.get("content-disposition") ??
    'attachment; filename="hangbong-subscription-revenue.csv"'

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": contentDisposition,
      ...PRIVATE_NO_STORE_HEADERS,
    },
  })
}
