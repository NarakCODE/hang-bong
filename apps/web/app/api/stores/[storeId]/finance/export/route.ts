import { NextResponse } from "next/server"
import { financeExportQuerySchema } from "@hangbong/contracts"
import { z } from "zod"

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

export async function GET(
  request: Request,
  context: { params: Promise<{ storeId: string }> }
) {
  const token = await readSessionToken()
  if (!token) {
    return NextResponse.json(
      { error: "Sign in required" },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const { storeId } = await context.params
  if (!z.uuid().safeParse(storeId).success) {
    return NextResponse.json(
      { error: "Invalid store identifier" },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const url = new URL(request.url)
  const parsedQuery = financeExportQuerySchema.safeParse({
    format: url.searchParams.get("format") ?? undefined,
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
  })
  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: "Invalid export query parameters" },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const impersonationSessionId = url.searchParams.get("impersonationSessionId")
  if (
    impersonationSessionId !== null &&
    !z.uuid().safeParse(impersonationSessionId).success
  ) {
    return NextResponse.json(
      { error: "Invalid impersonation session" },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const baseUrl = apiBaseUrl()
  const upstreamUrl = new URL(
    `/api/v1/stores/${encodeURIComponent(storeId)}/finance/export`,
    baseUrl
  )
  upstreamUrl.searchParams.set("format", parsedQuery.data.format)
  if (parsedQuery.data.from) {
    upstreamUrl.searchParams.set("from", parsedQuery.data.from)
  }
  if (parsedQuery.data.to) {
    upstreamUrl.searchParams.set("to", parsedQuery.data.to)
  }

  const headers = new Headers({
    accept:
      parsedQuery.data.format === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : "text/csv; charset=utf-8",
    authorization: `Bearer ${token}`,
  })
  applyNgrokBypassHeader(baseUrl, headers)
  if (impersonationSessionId) {
    headers.set("x-impersonation-session", impersonationSessionId)
  }

  let upstream: Response
  try {
    upstream = await fetch(upstreamUrl, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    })
  } catch {
    return NextResponse.json(
      { error: "Finance export service unavailable" },
      { status: 502, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  if (!upstream.ok) {
    void upstream.body?.cancel()
    return NextResponse.json(
      { error: "Could not export finance report" },
      { status: upstream.status || 502, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const responseHeaders: Record<string, string> = {
    "content-type":
      upstream.headers.get("content-type") ??
      (parsedQuery.data.format === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : "text/csv; charset=utf-8"),
    ...PRIVATE_NO_STORE_HEADERS,
  }
  const contentDisposition = upstream.headers.get("content-disposition")
  if (contentDisposition) {
    responseHeaders["content-disposition"] = contentDisposition
  }
  const contentLength = upstream.headers.get("content-length")
  if (contentLength && !upstream.headers.has("content-encoding")) {
    responseHeaders["content-length"] = contentLength
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers: responseHeaders,
  })
}
