import { NextResponse } from "next/server"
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
  context: { params: Promise<{ storeId: string; proofId: string }> }
) {
  const token = await readSessionToken()
  if (!token) {
    return NextResponse.json(
      { error: "Sign in required" },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const { storeId, proofId } = await context.params
  if (
    !z.uuid().safeParse(storeId).success ||
    !z.uuid().safeParse(proofId).success
  ) {
    return NextResponse.json(
      { error: "Invalid payment proof path" },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const url = new URL(request.url)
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
  const headers = new Headers({
    accept: "image/webp,image/png,image/jpeg,image/*;q=0.8",
    authorization: `Bearer ${token}`,
  })
  applyNgrokBypassHeader(baseUrl, headers)
  if (impersonationSessionId) {
    headers.set("x-impersonation-session", impersonationSessionId)
  }

  let upstream: Response
  try {
    upstream = await fetch(
      `${baseUrl}/api/v1/stores/${encodeURIComponent(storeId)}/payment-proofs/${encodeURIComponent(proofId)}/image`,
      {
        method: "GET",
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }
    )
  } catch {
    return NextResponse.json(
      { error: "Payment proof service unavailable" },
      { status: 502, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  if (!upstream.ok) {
    void upstream.body?.cancel()
    return NextResponse.json(
      {
        error:
          upstream.status === 404
            ? "Payment proof image not found"
            : "Payment proof unavailable",
      },
      { status: upstream.status || 502, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const contentType = (upstream.headers.get("content-type") ?? "").toLowerCase()
  if (!contentType.startsWith("image/") || contentType.includes("svg")) {
    void upstream.body?.cancel()
    return NextResponse.json(
      { error: "Unsupported payment proof media type" },
      { status: 415, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const responseHeaders: Record<string, string> = {
    "content-type": contentType,
    ...PRIVATE_NO_STORE_HEADERS,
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
