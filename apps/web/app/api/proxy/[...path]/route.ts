import { z } from "zod"

import {
  apiBaseUrl,
  applyNgrokBypassHeader,
  readSessionToken,
} from "@/lib/auth/dal"

export const dynamic = "force-dynamic"

const ALLOWED_ROOTS = new Set(["stores", "notifications", "admin"])
const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/
const API_TIMEOUT_MS = 15_000

const PRIVATE_NO_STORE_HEADERS = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
} as const

function jsonError(status: number, code: string, message: string): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: PRIVATE_NO_STORE_HEADERS }
  )
}

function sanitizeSegments(segments: string[] | undefined): string[] | null {
  if (!segments || segments.length < 1 || segments.length > 10) return null
  if (!ALLOWED_ROOTS.has(segments[0] ?? "")) return null
  for (const segment of segments) {
    if (!segment || segment === "." || segment === ".." || !SAFE_SEGMENT.test(segment)) {
      return null
    }
  }
  return segments
}

export async function GET(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const token = await readSessionToken()
  if (!token) {
    return jsonError(401, "UNAUTHENTICATED", "Sign in required")
  }

  const { path } = await context.params
  const segments = sanitizeSegments(path)
  if (!segments) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid API proxy path")
  }

  const impersonationSessionId = request.headers.get("x-impersonation-session")
  if (
    impersonationSessionId !== null &&
    !z.uuid().safeParse(impersonationSessionId).success
  ) {
    return jsonError(400, "VALIDATION_ERROR", "Invalid impersonation session")
  }

  const incomingUrl = new URL(request.url)
  const baseUrl = apiBaseUrl()
  const encodedPath = segments.map((segment) => encodeURIComponent(segment)).join("/")
  const upstreamUrl = new URL(`/api/v1/${encodedPath}`, baseUrl)
  upstreamUrl.search = incomingUrl.search

  const headers = new Headers({
    accept: "application/json",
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
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    })
  } catch {
    return jsonError(503, "UNAVAILABLE", "HangBong API is unavailable")
  }

  const contentType =
    upstream.headers.get("content-type") ?? "application/json; charset=utf-8"
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "content-type": contentType,
      ...PRIVATE_NO_STORE_HEADERS,
    },
  })
}
