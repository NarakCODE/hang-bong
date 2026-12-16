import { z } from "zod"

import type {
  AdminApiHealth,
  AdminSystemHealth,
  AdminWorkerHealth,
} from "@/lib/api/system-health"
import {
  apiBaseUrl,
  applyNgrokBypassHeader,
  readSessionToken,
} from "@/lib/auth/dal"
import { isPlatformAdminSession } from "@/lib/models/access"
import { meSchema } from "@/lib/models/session"

const PROBE_TIMEOUT_MS = 3_000

const rawApiReadyDataSchema = z.object({
  ok: z.boolean().optional(),
  service: z.string().optional(),
  reason: z.string().nullable().optional(),
  checks: z
    .object({
      db: z.string(),
      redis: z.string(),
      realtimeSubscriber: z.string(),
    })
    .optional(),
  realtime: z
    .object({
      connectedClients: z.number(),
      activeChannels: z.number(),
      subscriberStatus: z.string(),
      maxClients: z.number().optional(),
      droppedEvents: z.number().optional(),
    })
    .optional(),
  process: z
    .object({
      uptimeSeconds: z.number(),
      rssBytes: z.number(),
      heapUsedBytes: z.number(),
    })
    .optional(),
})

const rawWorkerReadyDataSchema = z.object({
  ok: z.boolean().optional(),
  service: z.string().optional(),
  reason: z.string().nullable().optional(),
  checks: z
    .object({
      db: z.string(),
      redis: z.string(),
    })
    .optional(),
  process: z
    .object({
      uptimeSeconds: z.number(),
      rssBytes: z.number(),
      heapUsedBytes: z.number(),
    })
    .optional(),
})

export type SystemHealthProbeResult =
  | { status: 200; body: { data: AdminSystemHealth } }
  | { status: 401 | 403 | 502 | 503; body: { error: string } }

function resolveWorkerBaseUrl(configured?: string): string {
  const trimmed = configured?.trim()
  if (!trimmed) return "http://127.0.0.1:4001"
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "http://127.0.0.1:4001"
    }
    return trimmed.replace(/\/+$/, "")
  } catch {
    return "http://127.0.0.1:4001"
  }
}

function unwrapData(payload: unknown): unknown {
  if (payload && typeof payload === "object" && "data" in payload) {
    return (payload as { data: unknown }).data
  }
  return null
}

async function probeApiReady(
  baseUrl: string,
  metricsToken?: string
): Promise<AdminApiHealth> {
  const startedAt = Date.now()
  const headers = new Headers({ accept: "application/json" })
  applyNgrokBypassHeader(baseUrl, headers)
  const token = metricsToken?.trim()
  if (token) {
    headers.set("authorization", `Bearer ${token}`)
  }

  try {
    const response = await fetch(`${baseUrl}/ready`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    })
    const latencyMs = Math.max(0, Date.now() - startedAt)
    const payload = (await response.json().catch(() => null)) as unknown
    const parsed = rawApiReadyDataSchema.safeParse(unwrapData(payload))
    if (!parsed.success) {
      return {
        ok: response.ok,
        reachable: true,
        statusCode: response.status,
        latencyMs,
        service: "hangbong-api",
        reason: null,
        checks: null,
        realtime: null,
        process: null,
        error: response.ok ? null : `HTTP ${response.status}`,
      }
    }
    const data = parsed.data
    return {
      ok: Boolean(data.ok ?? response.ok),
      reachable: true,
      statusCode: response.status,
      latencyMs,
      service: data.service ?? "hangbong-api",
      reason: data.reason ?? null,
      checks: data.checks ?? null,
      realtime: data.realtime
        ? {
            connectedClients: Math.max(
              0,
              Math.trunc(data.realtime.connectedClients)
            ),
            activeChannels: Math.max(
              0,
              Math.trunc(data.realtime.activeChannels)
            ),
            subscriberStatus: data.realtime.subscriberStatus,
            maxClients:
              data.realtime.maxClients !== undefined
                ? Math.max(0, Math.trunc(data.realtime.maxClients))
                : undefined,
            droppedEvents:
              data.realtime.droppedEvents !== undefined
                ? Math.max(0, Math.trunc(data.realtime.droppedEvents))
                : undefined,
          }
        : null,
      process: data.process
        ? {
            uptimeSeconds: Math.max(0, Math.trunc(data.process.uptimeSeconds)),
            rssBytes: Math.max(0, Math.trunc(data.process.rssBytes)),
            heapUsedBytes: Math.max(0, Math.trunc(data.process.heapUsedBytes)),
          }
        : null,
      error: response.ok ? null : `HTTP ${response.status}`,
    }
  } catch {
    return {
      ok: false,
      reachable: false,
      statusCode: null,
      latencyMs: Math.max(0, Date.now() - startedAt),
      service: "hangbong-api",
      reason: null,
      checks: null,
      realtime: null,
      process: null,
      error: "Unreachable",
    }
  }
}

async function probeWorker(workerUrl?: string): Promise<AdminWorkerHealth> {
  const baseUrl = resolveWorkerBaseUrl(workerUrl)
  const startedAt = Date.now()
  const headers = new Headers({ accept: "application/json" })
  applyNgrokBypassHeader(baseUrl, headers)

  const [healthResult, readyResult] = await Promise.allSettled([
    fetch(`${baseUrl}/health`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    }),
    fetch(`${baseUrl}/ready`, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    }),
  ])

  const latencyMs = Math.max(0, Date.now() - startedAt)
  const healthRes =
    healthResult.status === "fulfilled" ? healthResult.value : null
  const readyRes = readyResult.status === "fulfilled" ? readyResult.value : null

  if (!healthRes && !readyRes) {
    return {
      ok: false,
      reachable: false,
      healthOk: false,
      statusCode: null,
      latencyMs,
      service: "hangbong-worker",
      reason: null,
      checks: null,
      process: null,
      error: "Unreachable",
    }
  }

  let healthOk = false
  if (healthRes) {
    healthOk = healthRes.ok
    void healthRes.body?.cancel()
  }

  if (!readyRes) {
    return {
      ok: false,
      reachable: true,
      healthOk,
      statusCode: healthRes?.status ?? null,
      latencyMs,
      service: "hangbong-worker",
      reason: null,
      checks: null,
      process: null,
      error: "Readiness probe unreachable",
    }
  }

  const readyPayload = (await readyRes.json().catch(() => null)) as unknown
  const parsed = rawWorkerReadyDataSchema.safeParse(unwrapData(readyPayload))
  if (!parsed.success) {
    return {
      ok: readyRes.ok && healthOk,
      reachable: true,
      healthOk,
      statusCode: readyRes.status,
      latencyMs,
      service: "hangbong-worker",
      reason: null,
      checks: null,
      process: null,
      error: readyRes.ok ? null : `HTTP ${readyRes.status}`,
    }
  }

  const data = parsed.data
  return {
    ok: Boolean(data.ok ?? readyRes.ok) && healthOk,
    reachable: true,
    healthOk,
    statusCode: readyRes.status,
    latencyMs,
    service: data.service ?? "hangbong-worker",
    reason: data.reason ?? null,
    checks: data.checks ?? null,
    process: data.process
      ? {
          uptimeSeconds: Math.max(0, Math.trunc(data.process.uptimeSeconds)),
          rssBytes: Math.max(0, Math.trunc(data.process.rssBytes)),
          heapUsedBytes: Math.max(0, Math.trunc(data.process.heapUsedBytes)),
        }
      : null,
    error: readyRes.ok ? null : `HTTP ${readyRes.status}`,
  }
}

export async function runAdminSystemHealthProbe(options?: {
  metricsToken?: string
  workerHealthUrl?: string
}): Promise<SystemHealthProbeResult> {
  const token = await readSessionToken()
  if (!token) {
    return { status: 401, body: { error: "Sign in required" } }
  }

  const baseUrl = apiBaseUrl()
  const meHeaders = new Headers({
    accept: "application/json",
    authorization: `Bearer ${token}`,
  })
  applyNgrokBypassHeader(baseUrl, meHeaders)

  let meRes: Response
  try {
    meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      method: "GET",
      headers: meHeaders,
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    })
  } catch {
    return { status: 503, body: { error: "HangBong API is unavailable" } }
  }

  if (meRes.status === 401) {
    void meRes.body?.cancel()
    return { status: 401, body: { error: "Sign in required" } }
  }

  if (!meRes.ok) {
    void meRes.body?.cancel()
    return { status: 502, body: { error: "Could not verify session" } }
  }

  const mePayload = (await meRes.json().catch(() => null)) as unknown
  const parsedMe = meSchema.safeParse(unwrapData(mePayload))
  if (!parsedMe.success) {
    return {
      status: 502,
      body: { error: "Session response was not recognized" },
    }
  }

  const allowed = isPlatformAdminSession(
    parsedMe.data.platformRole,
    parsedMe.data.mfaEnabled,
    parsedMe.data.amr
  )
  if (!allowed) {
    return { status: 403, body: { error: "Admin access with MFA required" } }
  }

  const [api, worker] = await Promise.all([
    probeApiReady(baseUrl, options?.metricsToken ?? process.env.METRICS_TOKEN),
    probeWorker(options?.workerHealthUrl ?? process.env.WORKER_HEALTH_URL),
  ])

  return {
    status: 200,
    body: {
      data: {
        checkedAt: new Date().toISOString(),
        api,
        worker,
      },
    },
  }
}
