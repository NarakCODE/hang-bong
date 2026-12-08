import { z } from "zod"

import {
  apiBaseUrl,
  applyNgrokBypassHeader,
  readSessionToken,
} from "@/lib/auth/dal"

const NO_STORE_HEADERS = {
  "cache-control": "no-store",
} as const

const SSE_RESPONSE_HEADERS = {
  "content-type": "text/event-stream; charset=utf-8",
  "cache-control": "no-cache, no-transform",
  connection: "keep-alive",
  "x-accel-buffering": "no",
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

export async function proxySseRequest(options: {
  request: Request
  upstreamPath: string
  forwardQueryParams?: readonly string[]
  requireAuth?: boolean
}): Promise<Response> {
  const {
    request,
    upstreamPath,
    forwardQueryParams = [],
    requireAuth = true,
  } = options

  let token: string | undefined
  if (requireAuth) {
    token = await readSessionToken()
    if (!token) {
      return Response.json(
        { error: "Sign in required" },
        { status: 401, headers: NO_STORE_HEADERS }
      )
    }
  }

  const incomingUrl = new URL(request.url)
  const impersonationSessionId = incomingUrl.searchParams.get(
    "impersonationSessionId"
  )
  if (
    impersonationSessionId !== null &&
    !z.uuid().safeParse(impersonationSessionId).success
  ) {
    return Response.json(
      { error: "Invalid impersonation session" },
      { status: 400, headers: NO_STORE_HEADERS }
    )
  }

  const baseUrl = apiBaseUrl()
  const upstreamUrl = new URL(upstreamPath, baseUrl)
  for (const key of forwardQueryParams) {
    const val = incomingUrl.searchParams.get(key)
    if (val !== null && val.length > 0) {
      upstreamUrl.searchParams.set(key, val)
    }
  }

  const headers = new Headers({
    accept: "text/event-stream",
  })
  applyNgrokBypassHeader(baseUrl, headers)
  if (token) {
    headers.set("authorization", `Bearer ${token}`)
  }
  if (impersonationSessionId) {
    headers.set("x-impersonation-session", impersonationSessionId)
  }
  const lastEventId = request.headers.get("last-event-id")
  if (lastEventId) {
    headers.set("last-event-id", lastEventId)
  }

  const upstreamAbort = new AbortController()
  const abortUpstream = () => {
    upstreamAbort.abort()
  }
  if (request.signal.aborted) {
    abortUpstream()
  } else {
    request.signal.addEventListener("abort", abortUpstream, { once: true })
  }

  let upstream: Response
  try {
    upstream = await fetch(upstreamUrl, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: upstreamAbort.signal,
    })
  } catch {
    request.signal.removeEventListener("abort", abortUpstream)
    return Response.json(
      { error: "Real-time stream unavailable" },
      { status: 502, headers: NO_STORE_HEADERS }
    )
  }

  if (!upstream.ok || !upstream.body) {
    request.signal.removeEventListener("abort", abortUpstream)
    const payload = (await upstream.json().catch(() => null)) as unknown
    const status = upstream.status || 502
    const message =
      status === 401
        ? "Sign in required"
        : readUpstreamErrorMessage(payload, "Failed to open real-time stream")
    return Response.json(
      { error: message },
      { status, headers: NO_STORE_HEADERS }
    )
  }

  const upstreamReader = upstream.body.getReader()
  const passthrough = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await upstreamReader.read()
        if (done) {
          request.signal.removeEventListener("abort", abortUpstream)
          controller.close()
          return
        }
        controller.enqueue(value)
      } catch {
        request.signal.removeEventListener("abort", abortUpstream)
        try {
          controller.close()
        } catch {
          // Ignore close errors.
        }
      }
    },
    async cancel() {
      request.signal.removeEventListener("abort", abortUpstream)
      abortUpstream()
      await upstreamReader.cancel().catch(() => {})
    },
  })

  return new Response(passthrough, {
    status: 200,
    headers: SSE_RESPONSE_HEADERS,
  })
}
