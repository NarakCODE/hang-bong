import { z } from "zod"

export const adminApiHealthSchema = z.object({
  ok: z.boolean(),
  reachable: z.boolean(),
  statusCode: z.number().int().nullable(),
  latencyMs: z.number().int().nonnegative(),
  service: z.string(),
  reason: z.string().nullable(),
  checks: z
    .object({
      db: z.string(),
      redis: z.string(),
      realtimeSubscriber: z.string(),
    })
    .nullable(),
  realtime: z
    .object({
      connectedClients: z.number().int().nonnegative(),
      activeChannels: z.number().int().nonnegative(),
      subscriberStatus: z.string(),
      maxClients: z.number().int().nonnegative().optional(),
      droppedEvents: z.number().int().nonnegative().optional(),
    })
    .nullable(),
  process: z
    .object({
      uptimeSeconds: z.number().int().nonnegative(),
      rssBytes: z.number().int().nonnegative(),
      heapUsedBytes: z.number().int().nonnegative(),
    })
    .nullable(),
  error: z.string().nullable(),
})

export const adminWorkerHealthSchema = z.object({
  ok: z.boolean(),
  reachable: z.boolean(),
  healthOk: z.boolean(),
  statusCode: z.number().int().nullable(),
  latencyMs: z.number().int().nonnegative(),
  service: z.string(),
  reason: z.string().nullable(),
  checks: z
    .object({
      db: z.string(),
      redis: z.string(),
    })
    .nullable(),
  process: z
    .object({
      uptimeSeconds: z.number().int().nonnegative(),
      rssBytes: z.number().int().nonnegative(),
      heapUsedBytes: z.number().int().nonnegative(),
    })
    .nullable(),
  error: z.string().nullable(),
})

export const adminSystemHealthSchema = z.object({
  checkedAt: z.string(),
  api: adminApiHealthSchema,
  worker: adminWorkerHealthSchema,
})

export type AdminApiHealth = z.infer<typeof adminApiHealthSchema>
export type AdminWorkerHealth = z.infer<typeof adminWorkerHealthSchema>
export type AdminSystemHealth = z.infer<typeof adminSystemHealthSchema>

export async function fetchAdminSystemHealth(): Promise<AdminSystemHealth> {
  const response = await fetch("/api/admin/system/health", {
    method: "GET",
    headers: { accept: "application/json" },
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  })

  if (response.status === 401) {
    if (
      typeof window !== "undefined" &&
      typeof window.location?.replace === "function" &&
      !window.location.pathname.startsWith("/session/end")
    ) {
      window.location.replace("/session/end")
    }
    throw new Error("Sign in required")
  }

  const payload = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    const message =
      payload &&
      typeof payload === "object" &&
      "error" in payload &&
      typeof (payload as { error?: unknown }).error === "string"
        ? (payload as { error: string }).error
        : "Could not load system health"
    throw new Error(message)
  }

  const parsed = z.object({ data: adminSystemHealthSchema }).safeParse(payload)
  if (!parsed.success) {
    throw new Error("System health response was not recognized")
  }
  return parsed.data.data
}
