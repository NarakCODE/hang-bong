import assert from "node:assert/strict"
import test from "node:test"

import { getAuditActionMeta } from "@/lib/admin-audit-meta"
import { mapApiAuditLogToAdmin } from "@/lib/api/mappers"
import { runAdminSystemHealthProbe } from "@/lib/api/system-health-server"
import { SESSION_COOKIE } from "@/lib/auth/dal"
import { __resetCookies, __seedCookie } from "./stubs/next-headers"

test("mapApiAuditLogToAdmin and getAuditActionMeta preserve new and unknown actions without crashing", () => {
  const storeNames = new Map<string, string>([
    ["11111111-1111-4111-8111-111111111111", "Roast & Co."],
  ])
  const baseLog = {
    id: "22222222-2222-4222-8222-222222222222",
    actorUserId: "33333333-3333-4333-8333-333333333333",
    targetType: "store",
    targetId: "11111111-1111-4111-8111-111111111111",
    storeId: "11111111-1111-4111-8111-111111111111",
    metadata: { ok: true },
    requestId: "req-123",
    createdAt: "2026-12-16T10:00:00.000Z",
  }

  for (const action of [
    "store.impersonate_revoked",
    "user.approval_email_super_admin",
    "user.sessions_revoked",
    "outbox.dead_letter.requeue",
    "country_access.policy_updated",
    "country_access.policy_reset",
    "country_access.verification_token_issued",
    "subscription.reminder_sent",
  ]) {
    const mapped = mapApiAuditLogToAdmin(
      { ...baseLog, action },
      storeNames,
      "super_admin"
    )
    assert.equal(mapped.action, action)
    const meta = getAuditActionMeta(mapped.action)
    assert.equal(meta.label, action)
  }
  assert.equal(
    getAuditActionMeta("subscription.reminder_sent").shortLabel,
    "Subscription reminder sent"
  )

  const outboxMapped = mapApiAuditLogToAdmin(
    {
      ...baseLog,
      action: "outbox.dead_letter.requeue",
      targetType: "outbox_event",
      targetId: "batch",
      storeId: null,
    },
    storeNames,
    "super_admin"
  )
  assert.equal(outboxMapped.action, "outbox.dead_letter.requeue")
  assert.equal(outboxMapped.storeName, "Outbox queue")

  const futureMapped = mapApiAuditLogToAdmin(
    { ...baseLog, action: "future.custom_event" },
    storeNames,
    "platform_admin"
  )
  assert.equal(futureMapped.action, "future.custom_event")
  assert.deepEqual(getAuditActionMeta(futureMapped.action), {
    label: "future.custom_event",
    shortLabel: "future.custom_event",
    type: "gray",
  })
})

test("runAdminSystemHealthProbe enforces auth + MFA, probes API/worker safely, and never leaks METRICS_TOKEN", async () => {
  const originalFetch = globalThis.fetch
  const secretToken = "super-secret-metrics-token-999"

  try {
    __resetCookies()
    const unauthRes = await runAdminSystemHealthProbe({
      metricsToken: secretToken,
      workerHealthUrl: "http://127.0.0.1:4999",
    })
    assert.equal(unauthRes.status, 401)

    __seedCookie(SESSION_COOKIE, "valid-session-token")
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          data: {
            userId: "33333333-3333-4333-8333-333333333333",
            email: "admin@hangbong.test",
            platformRole: "super_admin",
            mfaEnabled: true,
            amr: ["pwd"],
            onboardingComplete: true,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )) as typeof fetch

    const noMfaRes = await runAdminSystemHealthProbe({
      metricsToken: secretToken,
      workerHealthUrl: "http://127.0.0.1:4999",
    })
    assert.equal(noMfaRes.status, 403)

    let readyAuthHeader: string | null = null
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit
    ) => {
      const url = String(input)
      if (url.endsWith("/api/v1/auth/me")) {
        return new Response(
          JSON.stringify({
            data: {
              userId: "33333333-3333-4333-8333-333333333333",
              email: "admin@hangbong.test",
              platformRole: "super_admin",
              mfaEnabled: true,
              amr: ["pwd", "otp"],
              onboardingComplete: true,
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      }
      if (url.endsWith("/ready") && !url.includes("4999")) {
        readyAuthHeader = new Headers(init?.headers).get("authorization")
        return new Response(
          JSON.stringify({
            data: {
              ok: true,
              service: "hangbong-api",
              checks: { db: "ok", redis: "ok", realtimeSubscriber: "ok" },
              realtime: {
                connectedClients: 4,
                activeChannels: 2,
                subscriberStatus: "ready",
              },
              process: {
                uptimeSeconds: 1200,
                rssBytes: 64 * 1024 * 1024,
                heapUsedBytes: 32 * 1024 * 1024,
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      }
      throw new Error("ECONNREFUSED")
    }) as typeof fetch

    const okRes = await runAdminSystemHealthProbe({
      metricsToken: secretToken,
      workerHealthUrl: "http://127.0.0.1:4999",
    })
    assert.equal(okRes.status, 200)
    assert.equal(readyAuthHeader, `Bearer ${secretToken}`)

    const rawText = JSON.stringify(okRes.body)
    assert.equal(rawText.includes(secretToken), false)
    assert.equal(okRes.body.data.api.ok, true)
    assert.equal(okRes.body.data.api.checks?.db, "ok")
    assert.equal(okRes.body.data.worker.ok, false)
    assert.equal(okRes.body.data.worker.reachable, false)
    assert.equal(okRes.body.data.worker.error, "Unreachable")
  } finally {
    globalThis.fetch = originalFetch
    __resetCookies()
  }
})
