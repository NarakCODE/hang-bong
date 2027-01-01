import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  SecurityMonitor,
  formatSecurityAlertHtml,
  isSensitiveProbePath,
  sanitizeRoutePath,
  scrubSecurityText,
} from "../../src/lib/security-alerts-pure.js"
import {
  SecurityAlertDispatcher,
  createTelegramSecurityTransport,
  type SecurityAlertTransport,
} from "../../src/lib/security-alerts.js"

describe("security-alerts", () => {
  it("coalesces single-IP 429 bursts and global DDoS surges within cooldown", () => {
    const monitor = new SecurityMonitor({
      serviceEnv: "production",
      windowMs: 60_000,
      cooldownMs: 180_000,
      ipRateLimitBurstThreshold: 3,
      globalRateLimitSurgeThreshold: 5,
      maxBuckets: 4,
    })

    const t0 = 1_700_000_000_000
    for (let i = 0; i < 2; i += 1) {
      const res = monitor.recordHttpSample({
        method: "GET",
        route: "/api/v1/storefront/demo?token=secret",
        statusCode: 429,
        ip: "203.0.113.10",
        nowMs: t0 + i * 100,
      })
      assert.equal(res.alerts.length, 0)
      assert.equal(res.auditLog?.event, "rate_limit_exceeded")
    }

    const burst = monitor.recordHttpSample({
      method: "GET",
      route: "/api/v1/storefront/demo?token=secret",
      statusCode: 429,
      ip: "203.0.113.10",
      nowMs: t0 + 300,
    })
    assert.equal(burst.alerts.length, 1)
    assert.equal(burst.alerts[0]?.kind, "rate_limit_burst")

    const suppressed = monitor.recordHttpSample({
      method: "GET",
      route: "/api/v1/storefront/demo",
      statusCode: 429,
      ip: "203.0.113.10",
      nowMs: t0 + 400,
    })
    assert.equal(suppressed.alerts.length, 0)

    const surge = monitor.recordHttpSample({
      method: "GET",
      route: "/api/v1/storefront/demo",
      statusCode: 429,
      ip: "203.0.113.11",
      nowMs: t0 + 500,
    })
    assert.equal(surge.alerts.length, 1)
    assert.equal(surge.alerts[0]?.kind, "ddos_flood_surge")
    assert.equal(surge.alerts[0]?.severity, "critical")
  })

  it("detects 404 scans, auth brute-force, webhook probes, 5xx spikes, and runtime alerts", () => {
    const monitor = new SecurityMonitor({
      serviceEnv: "production",
      notFoundSpikeThreshold: 3,
      authFailureIpThreshold: 2,
      webhookUnauthorizedThreshold: 2,
      serverErrorThreshold: 2,
    })
    const now = 1_700_000_100_000

    for (let i = 0; i < 3; i += 1) {
      monitor.recordHttpSample({
        method: "GET",
        route: `/missing-${i}`,
        statusCode: 404,
        ip: "198.51.100.1",
        nowMs: now,
      })
    }

    monitor.recordHttpSample({
      method: "POST",
      route: "/api/v1/auth/login",
      statusCode: 401,
      ip: "198.51.100.2",
      nowMs: now,
    })
    const authRes = monitor.recordHttpSample({
      method: "POST",
      route: "/api/v1/auth/login",
      statusCode: 401,
      ip: "198.51.100.2",
      nowMs: now,
    })
    assert.equal(authRes.alerts[0]?.kind, "auth_bruteforce_spike")

    monitor.recordHttpSample({
      method: "POST",
      route: "/webhooks/telegram/store-1",
      statusCode: 401,
      ip: "198.51.100.3",
      nowMs: now,
    })
    const whRes = monitor.recordHttpSample({
      method: "POST",
      route: "/webhooks/telegram/store-1",
      statusCode: 401,
      ip: "198.51.100.3",
      nowMs: now,
    })
    assert.equal(whRes.alerts[0]?.kind, "webhook_unauthorized_spike")

    monitor.recordHttpSample({
      method: "GET",
      route: "/ready",
      statusCode: 503,
      ip: "198.51.100.4",
      nowMs: now,
    })
    const errRes = monitor.recordHttpSample({
      method: "GET",
      route: "/ready",
      statusCode: 500,
      ip: "198.51.100.4",
      nowMs: now,
    })
    assert.equal(errRes.alerts[0]?.kind, "server_error_spike")

    const runtime = monitor.recordRuntimeAlert({
      alert: "sse_event_loop_saturated",
      severity: "critical",
      message: "API event loop utilization high at 96.0%",
      value: 96,
      nowMs: now,
    })
    assert.equal(runtime?.kind, "runtime_health_alert")
    assert.equal(monitor.recordRuntimeAlert({
      alert: "sse_event_loop_saturated",
      severity: "critical",
      message: "API event loop utilization high at 97.0%",
      value: 97,
      nowMs: now + 30_000,
    }), null)
  })

  it("strips query params, scrubs secrets, escapes HTML, and stays within Telegram size limits", () => {
    assert.equal(
      sanitizeRoutePath("/api/v1/realtime/events?ticket=secret123"),
      "/api/v1/realtime/events"
    )
    const fakeBearer = ["Bearer", " ", "jwt-", "a".repeat(14)].join("")
    const fakeBotToken = ["bot123456", ":", "A".repeat(20)].join("")
    const fakePassword = ["password", "=", "demo_secret"].join("")
    const scrubbed = scrubSecurityText(
      `${fakeBearer} ${fakeBotToken} ${fakePassword}`
    )
    assert.ok(!scrubbed.includes("a".repeat(14)))
    assert.ok(!scrubbed.includes("A".repeat(20)))
    assert.ok(!scrubbed.includes("demo_secret"))

    const html = formatSecurityAlertHtml({
      kind: "server_error_spike",
      severity: "critical",
      title: "Error <script> & Alert",
      service: "hangbong-api",
      env: "production",
      message: `${fakeBearer} <bad>`,
      details: Array.from({ length: 40 }, (_, i) => `detail_${i}=${"x".repeat(120)}`),
      dedupeKey: "k",
      occurredAt: "2026-12-10T15:52:11.000Z",
      silent: false,
    })
    assert.ok(!html.includes("<script>"))
    assert.ok(!html.includes("a".repeat(14)))
    assert.ok(html.includes("&lt;script&gt;"))
    assert.ok(html.length <= 3850)
  })

  it("formats Bot API payload and handles Telegram 429 retry_after cleanly", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = []
    let attempt = 0
    const mockFetch: typeof fetch = async (input, init) => {
      attempt += 1
      calls.push({
        url: String(input),
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      })
      if (attempt === 1) {
        return new Response(JSON.stringify({ parameters: { retry_after: 1 } }), {
          status: 429,
          headers: { "content-type": "application/json" },
        })
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }

    const transport = createTelegramSecurityTransport({
      botToken: ["123456", ":", "A".repeat(20)].join(""),
      chatId: "-1001234567890",
      fetchImpl: mockFetch,
    })
    assert.ok(transport)

    const monitor = new SecurityMonitor({ serviceEnv: "production" })
    const alert = monitor.createLifecycleAlert({
      event: "started",
      message: "Monitor online",
    })
    const first = await transport.send(alert)
    assert.equal(first.ok, false)
    assert.equal(first.status, 429)
    assert.equal(first.retryAfterSeconds, 1)

    const second = await transport.send(alert)
    assert.equal(second.ok, true)
    assert.equal(calls[0]?.body.parse_mode, "HTML")
    assert.equal(calls[0]?.body.disable_notification, true)
    assert.deepEqual(calls[0]?.body.link_preview_options, { is_disabled: true })

    const sent: string[] = []
    const stubTransport: SecurityAlertTransport = {
      async send(item) {
        sent.push(item.dedupeKey)
        return { ok: true }
      },
    }
    const dispatcher = new SecurityAlertDispatcher({
      transport: stubTransport,
      maxQueueSize: 2,
      minIntervalMs: 5,
    })
    dispatcher.enqueue({ ...alert, severity: "info", dedupeKey: "i1" })
    dispatcher.enqueue({ ...alert, severity: "critical", dedupeKey: "c1" })
    dispatcher.enqueue({ ...alert, severity: "warning", dedupeKey: "w1" })
    assert.equal(dispatcher.dropped, 1)
    dispatcher.close()
  })

  it("formats non-silent login and register monitor alerts with escaped user metadata", () => {
    const monitor = new SecurityMonitor({ serviceEnv: "production" })
    const t0 = 1_700_000_200_000

    const loginAlert = monitor.createAuthActivityAlert({
      event: "login",
      userId: "user-123",
      displayName: "Alice <Owner>",
      email: "alice@example.com",
      method: "password",
      platformRole: "user",
      approvalStatus: "approved",
      ip: "203.0.113.42",
      countryCode: "KH",
      userAgent: "Mozilla/5.0",
      requestId: "req-1",
      nowMs: t0,
    })
    assert.equal(loginAlert.kind, "user_login")
    assert.equal(loginAlert.silent, false)
    assert.equal(loginAlert.title, "User Signed In")
    const loginHtml = formatSecurityAlertHtml(loginAlert)
    assert.ok(loginHtml.includes("User Signed In"))
    assert.ok(loginHtml.includes("Alice &lt;Owner&gt; (alice@example.com) signed in via password"))
    assert.ok(loginHtml.includes("ip=203.0.113.42"))
    assert.ok(loginHtml.includes("country=KH"))

    const registerAlert = monitor.createAuthActivityAlert({
      event: "register",
      userId: "user-456",
      displayName: "Bob",
      email: null,
      username: "@bob_shop",
      method: "telegram",
      platformRole: "user",
      approvalStatus: "pending",
      ip: "198.51.100.7",
      nowMs: t0 + 1,
    })
    assert.equal(registerAlert.kind, "user_register")
    assert.equal(registerAlert.silent, false)
    assert.equal(registerAlert.title, "New User Registered")
    const registerHtml = formatSecurityAlertHtml(registerAlert)
    assert.ok(registerHtml.includes("New User Registered"))
    assert.ok(registerHtml.includes("Bob (@bob_shop) registered via telegram"))
    assert.ok(registerHtml.includes("telegram=@bob_shop"))
    assert.ok(registerHtml.includes("status=pending"))
  })

  it("matches sensitive probe paths while preserving .well-known and legitimate API routes", () => {
    const blocked = [
      "/.env",
      "/laravel5/.env",
      "/v1/.env.production",
      "/%2eenv",
      "/.git/config",
      "/app/.git/HEAD",
      "/.htaccess",
      "/.vscode/sftp.json",
      "/.idea/workspace.xml",
      "/wp-login.php",
      "/wp-admin/install.php",
      "/backup.sql",
      "/certs/server.key",
      "/phpinfo.php?x=1",
    ]
    for (const path of blocked) {
      assert.equal(isSensitiveProbePath(path), true, `expected blocked: ${path}`)
    }

    const allowed = [
      "/.well-known/oauth-protected-resource",
      "/.well-known/oauth-protected-resource/mcp",
      "/.well-known/acme-challenge/token123",
      "/health",
      "/ready",
      "/api/v1/auth/login",
      "/api/v1/stores/123/products",
      "/media/store-1/photo.webp",
      "/v1/environment",
    ]
    for (const path of allowed) {
      assert.equal(isSensitiveProbePath(path), false, `expected allowed: ${path}`)
    }
  })

  it("alerts critically on unexpected 2xx responses to sensitive paths and detects distributed scans", () => {
    const monitor = new SecurityMonitor({
      serviceEnv: "production",
      notFoundSpikeThreshold: 10,
      distributedScanIpThreshold: 3,
      distributedScanRequestThreshold: 6,
    })
    const now = 1_700_000_300_000

    const normalOk = monitor.recordHttpSample({
      method: "GET",
      route: "/api/v1/health",
      statusCode: 200,
      ip: "203.0.113.1",
      nowMs: now,
    })
    assert.equal(normalOk.alerts.length, 0)

    const suspiciousOk = monitor.recordHttpSample({
      method: "GET",
      route: "/laravel5/.env",
      statusCode: 200,
      ip: "34.154.191.168",
      requestId: "req-env-200",
      nowMs: now + 10,
    })
    assert.equal(suspiciousOk.auditLog?.event, "suspicious_sensitive_access")
    assert.equal(suspiciousOk.alerts.length, 1)
    assert.equal(suspiciousOk.alerts[0]?.kind, "suspicious_sensitive_access")
    assert.equal(suspiciousOk.alerts[0]?.severity, "critical")

    // Distributed scan across 3 distinct IPs with 6 mixed 404 and blocked-probe 403 hits
    let distributedAlert = null
    const ips = ["198.51.100.10", "198.51.100.11", "198.51.100.12"]
    for (let i = 0; i < 6; i += 1) {
      const res = monitor.recordHttpSample({
        method: "GET",
        route: i % 2 === 0 ? `/v${i}/.env` : `/scan-${i}`,
        statusCode: i % 2 === 0 ? 403 : 404,
        ip: ips[i % ips.length]!,
        nowMs: now + 100 + i * 10,
      })
      if (res.alerts.length > 0) {
        distributedAlert = res.alerts[0]
      }
    }
    assert.ok(distributedAlert)
    assert.equal(distributedAlert.kind, "distributed_scan_spike")
    assert.ok(distributedAlert.details.includes("unique_ips=3"))
  })

  it("rate-limits repeated unmatched routes per IP and rejects sensitive probes with 403", async () => {
    const { default: Fastify } = await import("fastify")
    const { default: rateLimit } = await import("@fastify/rate-limit")
    const { ERROR_CODES } = await import("@hangbong/contracts")
    const { registerNotFoundSecurityHandler } = await import(
      "../../src/middleware/not-found.js"
    )

    const app = Fastify()
    await app.register(rateLimit, { max: 300, timeWindow: "1 minute" })
    registerNotFoundSecurityHandler(app, { max: 3, timeWindow: "1 minute" })

    const r1 = await app.inject({ method: "GET", url: "/laravel5/.env" })
    assert.equal(r1.statusCode, 403)
    assert.equal(r1.json().error.code, ERROR_CODES.FORBIDDEN)

    const r2 = await app.inject({ method: "GET", url: "/v1/.env" })
    assert.equal(r2.statusCode, 403)

    const r3 = await app.inject({ method: "GET", url: "/does-not-exist" })
    assert.equal(r3.statusCode, 404)
    assert.equal(r3.json().error.code, ERROR_CODES.NOT_FOUND)

    // 4th unmatched request from the same IP across distinct paths must be throttled with 429
    const r4 = await app.inject({ method: "GET", url: "/v2/.env" })
    assert.equal(r4.statusCode, 429)

    await app.close()
  })

  it("temporarily bans non-loopback IPs after repeated 404/probe hits while exempting loopback and /health", async () => {
    const { default: Fastify } = await import("fastify")
    const { default: rateLimit } = await import("@fastify/rate-limit")
    const { ERROR_CODES } = await import("@hangbong/contracts")
    const { registerNotFoundSecurityHandler } = await import(
      "../../src/middleware/not-found.js"
    )

    const counts = new Map<string, number>()
    const bans = new Map<string, number>()
    const banStore = {
      async getBanTtlSeconds(ip: string) {
        return bans.get(ip) ?? 0
      },
      async recordNotFound(
        ip: string,
        opts: { windowSeconds: number; threshold: number; banTtlSeconds: number }
      ) {
        const next = (counts.get(ip) ?? 0) + 1
        counts.set(ip, next)
        if (next >= opts.threshold && !bans.has(ip)) {
          bans.set(ip, opts.banTtlSeconds)
          return { banned: true, count: next }
        }
        return { banned: false, count: next }
      },
    }

    const app = Fastify()
    await app.register(rateLimit, { max: 300, timeWindow: "1 minute" })
    app.get("/health", async () => ({ ok: true }))
    registerNotFoundSecurityHandler(app, {
      max: 20,
      timeWindow: "1 minute",
      banStore,
      banThreshold: 2,
      banWindowSeconds: 60,
      banTtlSeconds: 900,
    })

    const scannerIp = "54.92.195.208"
    assert.equal(
      (await app.inject({ method: "GET", url: "/crm/.env", remoteAddress: scannerIp })).statusCode,
      403
    )
    assert.equal(
      (await app.inject({ method: "GET", url: "/erp/.env", remoteAddress: scannerIp })).statusCode,
      403
    )
    const blocked = await app.inject({
      method: "GET",
      url: "/anything",
      remoteAddress: scannerIp,
    })
    assert.equal(blocked.statusCode, 429)
    assert.equal(blocked.headers["retry-after"], "900")
    assert.equal(blocked.json().error.code, ERROR_CODES.RATE_LIMITED)

    // Health checks remain reachable even for a banned IP.
    assert.equal(
      (await app.inject({ method: "GET", url: "/health", remoteAddress: scannerIp })).statusCode,
      200
    )

    // Loopback is never banned.
    for (let i = 0; i < 4; i += 1) {
      assert.equal(
        (await app.inject({ method: "GET", url: `/miss-${i}`, remoteAddress: "127.0.0.1" })).statusCode,
        404
      )
    }

    await app.close()
  })
})

