import { NextResponse } from "next/server"

import { wsTicketResponseSchema } from "@hangbong/contracts"
import {
  apiBaseUrl,
  applyNgrokBypassHeader,
  readSessionToken,
} from "@/lib/auth/dal"

export const dynamic = "force-dynamic"

const NO_STORE_HEADERS = {
  "cache-control": "no-store",
} as const

function deriveWsUrl(baseApiUrl: string): string {
  const raw = baseApiUrl.replace(/\/$/, "")
  const wsBase = raw
    .replace(/^https:\/\//i, "wss://")
    .replace(/^http:\/\//i, "ws://")
  return `${wsBase}/api/v1/ws`
}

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
    return NextResponse.json(
      { error: "Sign in required" },
      { status: 401, headers: NO_STORE_HEADERS }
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
    upstream = await fetch(`${baseUrl}/api/v1/ws/ticket`, {
      method: "POST",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    return NextResponse.json(
      { error: "Notification service unavailable" },
      { status: 502, headers: NO_STORE_HEADERS }
    )
  }

  const payload = (await upstream.json().catch(() => null)) as unknown
  if (!upstream.ok) {
    const status = upstream.status || 502
    const message =
      status === 401
        ? "Sign in required"
        : readUpstreamErrorMessage(payload, "Failed to mint WebSocket ticket")
    return NextResponse.json(
      { error: message },
      { status, headers: NO_STORE_HEADERS }
    )
  }

  const data =
    payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null
  const parsed = wsTicketResponseSchema.safeParse(data)
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid WebSocket ticket response" },
      { status: 502, headers: NO_STORE_HEADERS }
    )
  }

  return NextResponse.json(
    {
      ticket: parsed.data.ticket,
      wsUrl: deriveWsUrl(baseUrl),
      expiresInSeconds: parsed.data.expiresInSeconds,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  )
}
