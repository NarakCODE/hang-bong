import { NextResponse } from "next/server"

import { apiBaseUrl, readSessionToken } from "@/lib/auth/dal"

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const dynamic = "force-dynamic"

export async function GET(
  request: Request,
  context: { params: Promise<{ storeId: string }> }
) {
  const { storeId } = await context.params
  if (!UUID_PATTERN.test(storeId)) {
    return NextResponse.json({ error: "Invalid store id" }, { status: 400 })
  }

  const token = await readSessionToken()
  if (!token) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 })
  }

  const url = new URL(request.url)
  const impersonationSessionId = url.searchParams.get("impersonationSessionId")
  const headers = new Headers({
    accept: "text/event-stream",
    authorization: `Bearer ${token}`,
  })
  if (impersonationSessionId && UUID_PATTERN.test(impersonationSessionId)) {
    headers.set("x-impersonation-session", impersonationSessionId)
  }

  let upstream: Response
  try {
    upstream = await fetch(
      `${apiBaseUrl()}/api/v1/stores/${encodeURIComponent(storeId)}/orders/events`,
      {
        headers,
        cache: "no-store",
        signal: request.signal,
      }
    )
  } catch {
    return NextResponse.json(
      { error: "Order stream unavailable" },
      { status: 502 }
    )
  }

  if (!upstream.ok || !upstream.body) {
    void upstream.body?.cancel()
    return NextResponse.json(
      { error: "Order stream unavailable" },
      { status: upstream.status || 502 }
    )
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  })
}
