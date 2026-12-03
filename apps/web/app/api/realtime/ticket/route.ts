import { wsTicketResponseSchema } from "@hangbong/contracts"

import { isInboxMockEnabled } from "@/lib/api/inbox-mock"
import {
  apiBaseUrl,
  applyNgrokBypassHeader,
  readSessionToken,
} from "@/lib/auth/dal"
import { resolveServerDirectSseOrigin } from "@/lib/realtime/direct-stream"

export const dynamic = "force-dynamic"

const NO_STORE_HEADERS = {
  "cache-control": "no-store",
} as const

function readUpstreamErrorMessage(payload: unknown, fallback: string): string {
  if (
    payload &&
    typeof payload === "object" &&
    "error" in payload &&
    payload.error &&
    typeof payload.error === "object" &&
    "message" in payload.error &&
    typeof payload.error.message === "string"
  ) {
    return payload.error.message
  }
  return fallback
}

export async function POST() {
  const token = await readSessionToken()
  if (!token) {
    return Response.json(
      { error: "Sign in required" },
      { status: 401, headers: NO_STORE_HEADERS }
    )
  }

  if (isInboxMockEnabled()) {
    return Response.json(
      { ticket: null, expiresInSeconds: 0, streamOrigin: null },
      { status: 200, headers: NO_STORE_HEADERS }
    )
  }

  const streamOrigin = resolveServerDirectSseOrigin()
  if (!streamOrigin) {
    return Response.json(
      { ticket: null, expiresInSeconds: 0, streamOrigin: null },
      { status: 200, headers: NO_STORE_HEADERS }
    )
  }

  const baseUrl = apiBaseUrl()
  const headers = new Headers({
    accept: "application/json",
    authorization: `Bearer ${token}`,
  })
  applyNgrokBypassHeader(baseUrl, headers)

  let upstream: Response
  try {
    upstream = await fetch(`${baseUrl}/api/v1/realtime/ticket`, {
      method: "POST",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    return Response.json(
      { error: "Realtime service unavailable" },
      { status: 502, headers: NO_STORE_HEADERS }
    )
  }

  const payload = (await upstream.json().catch(() => null)) as unknown
  if (!upstream.ok) {
    const status = upstream.status || 502
    const message =
      status === 401
        ? "Sign in required"
        : readUpstreamErrorMessage(payload, "Failed to mint SSE ticket")
    return Response.json(
      { error: message },
      { status, headers: NO_STORE_HEADERS }
    )
  }

  const rawData =
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  const parsed = wsTicketResponseSchema.safeParse(rawData)
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid SSE ticket response" },
      { status: 502, headers: NO_STORE_HEADERS }
    )
  }

  return Response.json(
    {
      ticket: parsed.data.ticket,
      expiresInSeconds: parsed.data.expiresInSeconds,
      streamOrigin,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  )
}
