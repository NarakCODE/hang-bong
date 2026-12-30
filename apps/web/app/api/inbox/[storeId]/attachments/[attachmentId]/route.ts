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
  context: { params: Promise<{ storeId: string; attachmentId: string }> }
) {
  const token = await readSessionToken()
  if (!token) {
    return NextResponse.json(
      { error: "Sign in required" },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const { storeId, attachmentId } = await context.params
  if (
    !z.uuid().safeParse(storeId).success ||
    !z.uuid().safeParse(attachmentId).success
  ) {
    return NextResponse.json(
      { error: "Invalid attachment path" },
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
    accept:
      "image/webp,image/png,image/jpeg,audio/mp4,audio/mpeg,audio/ogg,audio/*;q=0.9,image/*;q=0.8",
    authorization: `Bearer ${token}`,
  })
  const rangeHeader = request.headers.get("range")
  if (rangeHeader) {
    headers.set("range", rangeHeader)
  }
  applyNgrokBypassHeader(baseUrl, headers)
  if (impersonationSessionId) {
    headers.set("x-impersonation-session", impersonationSessionId)
  }

  let upstream: Response
  try {
    upstream = await fetch(
      `${baseUrl}/api/v1/stores/${encodeURIComponent(storeId)}/inbox/attachments/${encodeURIComponent(attachmentId)}`,
      {
        method: "GET",
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }
    )
  } catch {
    return NextResponse.json(
      { error: "Attachment service unavailable" },
      { status: 502, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  if (upstream.status === 416) {
    void upstream.body?.cancel()
    const rangeHeaders: Record<string, string> = { ...PRIVATE_NO_STORE_HEADERS }
    const contentRange = upstream.headers.get("content-range")
    if (contentRange) rangeHeaders["content-range"] = contentRange
    return new NextResponse(null, { status: 416, headers: rangeHeaders })
  }

  if (!upstream.ok) {
    void upstream.body?.cancel()
    return NextResponse.json(
      {
        error:
          upstream.status === 404
            ? "Attachment not found"
            : "Attachment unavailable",
      },
      { status: upstream.status || 502, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const contentType = (upstream.headers.get("content-type") ?? "").toLowerCase()
  const isAllowedImage =
    contentType.startsWith("image/") && !contentType.includes("svg")
  const isAllowedAudio = contentType.startsWith("audio/")
  if (!isAllowedImage && !isAllowedAudio) {
    void upstream.body?.cancel()
    return NextResponse.json(
      { error: "Unsupported attachment media type" },
      { status: 415, headers: PRIVATE_NO_STORE_HEADERS }
    )
  }

  const responseHeaders: Record<string, string> = {
    "content-type": contentType,
    ...PRIVATE_NO_STORE_HEADERS,
  }
  const acceptRanges = upstream.headers.get("accept-ranges")
  if (acceptRanges) {
    responseHeaders["accept-ranges"] = acceptRanges
  }
  const contentRange = upstream.headers.get("content-range")
  if (contentRange) {
    responseHeaders["content-range"] = contentRange
  }
  const contentLength = upstream.headers.get("content-length")
  if (contentLength && !upstream.headers.has("content-encoding")) {
    responseHeaders["content-length"] = contentLength
  }

  return new NextResponse(upstream.body, {
    status: upstream.status === 206 ? 206 : 200,
    headers: responseHeaders,
  })
}
