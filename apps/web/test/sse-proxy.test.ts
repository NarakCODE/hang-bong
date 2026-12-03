import assert from "node:assert/strict"
import http from "node:http"
import test from "node:test"

import { SESSION_COOKIE } from "@/lib/auth/dal"
import { resolveServerDirectSseOrigin } from "@/lib/realtime/direct-stream"
import { proxySseRequest } from "@/lib/sse-proxy"
import { POST as issueRealtimeTicket } from "@/app/api/realtime/ticket/route"

import { __resetCookies, __seedCookie } from "./stubs/next-headers"

test("proxySseRequest forwards auth + Last-Event-ID and aborts upstream cleanly on cancel without leaking connections", async () => {
  __resetCookies()
  const originalApiUrl = process.env.API_PUBLIC_URL
  const originalMock = process.env.INBOX_MOCK

  let upstreamConnectionsOpen = 0
  let seenAuth = ""
  let seenLastEventId = ""
  let seenAfterSeq = ""
  let upstreamClosedPromiseResolve!: () => void
  const upstreamClosedPromise = new Promise<void>((resolve) => {
    upstreamClosedPromiseResolve = resolve
  })

  const server = http.createServer((req, res) => {
    upstreamConnectionsOpen += 1
    seenAuth = String(req.headers.authorization ?? "")
    seenLastEventId = String(req.headers["last-event-id"] ?? "")
    seenAfterSeq = new URL(req.url ?? "/", "http://127.0.0.1").searchParams.get("afterSeq") ?? ""

    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
    })
    res.write('id: 1700000000000-1\nevent: inbox.connected\ndata: {"type":"inbox.connected"}\n\n')

    const heartbeat = setInterval(() => {
      if (!res.destroyed) {
        res.write(": heartbeat\n\n")
      }
    }, 50)

    req.on("close", () => {
      clearInterval(heartbeat)
      upstreamConnectionsOpen -= 1
      upstreamClosedPromiseResolve()
    })
  })

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve())
  })

  try {
    const addr = server.address() as { port: number }
    process.env.API_PUBLIC_URL = `http://127.0.0.1:${addr.port}`
    process.env.INBOX_MOCK = "false"

    // 1. Rejects missing session when requireAuth=true
    const unauthRes = await proxySseRequest({
      request: new Request("http://localhost:3000/api/inbox/s1/events"),
      upstreamPath: "/api/v1/stores/s1/inbox/events",
    })
    assert.equal(unauthRes.status, 401)

    // 2. Streams authenticated SSE, forwards headers/query, and aborts upstream when cancelled
    __seedCookie(SESSION_COOKIE, "test-jwt-token")
    const ac = new AbortController()
    const okRes = await proxySseRequest({
      request: new Request(
        "http://localhost:3000/api/inbox/s1/events?afterSeq=42",
        {
          headers: { "last-event-id": "1700000000000-0" },
          signal: ac.signal,
        }
      ),
      upstreamPath: "/api/v1/stores/s1/inbox/events",
      forwardQueryParams: ["afterSeq"],
    })

    assert.equal(okRes.status, 200)
    assert.match(okRes.headers.get("content-type") ?? "", /text\/event-stream/)
    assert.equal(seenAuth, "Bearer test-jwt-token")
    assert.equal(seenLastEventId, "1700000000000-0")
    assert.equal(seenAfterSeq, "42")

    const reader = okRes.body!.getReader()
    const firstChunk = await reader.read()
    assert.equal(firstChunk.done, false)
    const text = new TextDecoder().decode(firstChunk.value)
    assert.match(text, /event: inbox\.connected/)
    assert.equal(upstreamConnectionsOpen, 1)

    await reader.cancel()
    ac.abort()
    await Promise.race([
      upstreamClosedPromise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Upstream connection leaked")), 2000)
      ),
    ])
    assert.equal(upstreamConnectionsOpen, 0)
  } finally {
    __resetCookies()
    if (originalApiUrl === undefined) delete process.env.API_PUBLIC_URL
    else process.env.API_PUBLIC_URL = originalApiUrl
    if (originalMock === undefined) delete process.env.INBOX_MOCK
    else process.env.INBOX_MOCK = originalMock
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test("resolveServerDirectSseOrigin resolves explicit origin and production API fallback while filtering local origins", () => {
  const env = process.env as Record<string, string | undefined>
  const origEnv = env.NODE_ENV
  const origMock = env.INBOX_MOCK
  const origExplicit = env.NEXT_PUBLIC_SSE_ORIGIN
  const origApi = env.API_PUBLIC_URL

  try {
    env.INBOX_MOCK = "true"
    env.NODE_ENV = "development"
    env.NEXT_PUBLIC_SSE_ORIGIN = "https://api.hangbong.test/ignored-path"
    assert.equal(resolveServerDirectSseOrigin(), null)

    env.INBOX_MOCK = "false"
    assert.equal(resolveServerDirectSseOrigin(), "https://api.hangbong.test")

    delete env.NEXT_PUBLIC_SSE_ORIGIN
    env.API_PUBLIC_URL = "https://api-prod.hangbong.test"
    assert.equal(resolveServerDirectSseOrigin(), null)

    env.NODE_ENV = "production"
    assert.equal(resolveServerDirectSseOrigin(), "https://api-prod.hangbong.test")

    env.API_PUBLIC_URL = "http://127.0.0.1:4000"
    assert.equal(resolveServerDirectSseOrigin(), null)
  } finally {
    if (origEnv === undefined) delete env.NODE_ENV
    else env.NODE_ENV = origEnv
    if (origMock === undefined) delete env.INBOX_MOCK
    else env.INBOX_MOCK = origMock
    if (origExplicit === undefined) delete env.NEXT_PUBLIC_SSE_ORIGIN
    else env.NEXT_PUBLIC_SSE_ORIGIN = origExplicit
    if (origApi === undefined) delete env.API_PUBLIC_URL
    else env.API_PUBLIC_URL = origApi
  }
})

test("POST /api/realtime/ticket returns 401 when signed out and mints single-use upstream ticket when direct SSE origin is enabled", async () => {
  __resetCookies()
  const env = process.env as Record<string, string | undefined>
  const origMock = env.INBOX_MOCK
  const origExplicit = env.NEXT_PUBLIC_SSE_ORIGIN
  const origApi = env.API_PUBLIC_URL

  let seenAuth = ""
  const server = http.createServer((req, res) => {
    if (req.url === "/api/v1/realtime/ticket" && req.method === "POST") {
      seenAuth = String(req.headers.authorization ?? "")
      res.writeHead(200, { "content-type": "application/json" })
      res.end(
        JSON.stringify({
          data: { ticket: "ticket-abc-123", expiresInSeconds: 30 },
        })
      )
      return
    }
    res.writeHead(404).end()
  })

  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()))
    const addr = server.address() as { port: number }
    const origin = `http://127.0.0.1:${addr.port}`
    env.INBOX_MOCK = "false"
    env.API_PUBLIC_URL = origin
    env.NEXT_PUBLIC_SSE_ORIGIN = origin

    const unauth = await issueRealtimeTicket()
    assert.equal(unauth.status, 401)

    __seedCookie(SESSION_COOKIE, "jwt-direct-sse")
    const minted = await issueRealtimeTicket()
    assert.equal(minted.status, 200)
    assert.equal(seenAuth, "Bearer jwt-direct-sse")
    assert.deepEqual(await minted.json(), {
      ticket: "ticket-abc-123",
      expiresInSeconds: 30,
      streamOrigin: origin,
    })
  } finally {
    __resetCookies()
    if (origMock === undefined) delete env.INBOX_MOCK
    else env.INBOX_MOCK = origMock
    if (origExplicit === undefined) delete env.NEXT_PUBLIC_SSE_ORIGIN
    else env.NEXT_PUBLIC_SSE_ORIGIN = origExplicit
    if (origApi === undefined) delete env.API_PUBLIC_URL
    else env.API_PUBLIC_URL = origApi
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
