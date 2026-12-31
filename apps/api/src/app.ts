import { randomUUID } from "node:crypto"
import cookie from "@fastify/cookie"
import cors from "@fastify/cors"
import rateLimit from "@fastify/rate-limit"
import { fastifySSE } from "@fastify/sse"
import websocket from "@fastify/websocket"
import Fastify from "fastify"
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod"

import { ERROR_CODES } from "@hangbong/contracts"
import { pingDb } from "@hangbong/db"

import { registerWebhookRoutes } from "./bot/routes.js"
import { env } from "./env.js"
import type { EmailTransport } from "./lib/email.js"
import {
  isRejectedPublicMediaKey,
  r2ConfigStatus,
  readMedia,
} from "./lib/media.js"
import { redis } from "./lib/redis.js"
import { isOperationalRequestAuthorized } from "./lib/realtime-pure.js"
import {
  SSE_HEARTBEAT_INTERVAL_MS,
  evaluateSseHealthAlerts,
  formatRealtimePrometheusMetrics,
  realtimeHub,
  type RealtimeHubStats,
} from "./lib/realtime.js"
import { SecurityMonitor } from "./lib/security-alerts-pure.js"
import {
  SecurityAlertDispatcher,
  createTelegramSecurityTransport,
  type SecurityAlertTransport,
} from "./lib/security-alerts.js"
import type { TurnstileVerifier } from "./lib/turnstile.js"
import { parseAllowedOrigins } from "./lib/ws-hub-pure.js"
import { wsHub } from "./lib/ws-hub.js"
import { registerErrorHandler } from "./middleware/error-handler.js"
import { registerIdempotencyPersistence } from "./middleware/idempotency.js"
import {
  createRedisIpBanStore,
  registerNotFoundSecurityHandler,
} from "./middleware/not-found.js"
import { registerAdminRoutes } from "./modules/admin/routes.js"
import { registerAuthRoutes } from "./modules/auth/routes.js"
import { registerBillingRoutes } from "./modules/billing/routes.js"
import { registerBroadcastRoutes } from "./modules/broadcasts/routes.js"
import { registerCaptionRoutes } from "./modules/captions/routes.js"
import { registerContentCalendarRoutes } from "./modules/content-calendar/routes.js"
import { registerCatalogRoutes } from "./modules/catalog/routes.js"
import { registerChannelRoutes } from "./modules/channels/routes.js"
import { registerCustomerRoutes } from "./modules/customers/routes.js"
import { registerDeliveryRoutes } from "./modules/delivery/routes.js"
import { registerFinanceRoutes } from "./modules/finance/routes.js"
import { registerGrowthRoutes } from "./modules/growth/routes.js"
import { registerInboxRoutes, registerPublicPayRoutes } from "./modules/inbox/routes.js"
import { registerLiveRoutes } from "./modules/live/routes.js"
import { registerManualQrRoutes } from "./modules/manual-qr/routes.js"
import { isAllowedMcpCorsOrigin } from "./modules/mcp/pure.js"
import { registerMcpRoutes } from "./modules/mcp/routes.js"
import { registerMediaRoutes } from "./modules/media/routes.js"
import { registerNotificationRoutes } from "./modules/notifications/routes.js"
import { registerOrderRoutes } from "./modules/orders/routes.js"
import { registerRealtimeRoutes } from "./modules/realtime/routes.js"
import { registerStorefrontRoutes } from "./modules/storefront/routes.js"
import { registerStoreRoutes } from "./modules/stores/routes.js"
import { registerSyncRoutes } from "./modules/sync/routes.js"
import {
  formatSyncDeltaPrometheusMetrics,
  getSyncDeltaStats,
} from "./modules/sync/sync-metrics.js"
import { registerTmaAdminRoutes } from "./modules/tma-admin/routes.js"
import { startStoreCacheSubscriber } from "./modules/stores/service.js"

export { isOperationalRequestAuthorized }

export async function buildApp(options?: {
  emailTransport?: EmailTransport
  securityAlertTransport?: SecurityAlertTransport | null
  turnstileVerifier?: TurnstileVerifier
}) {
  const app = Fastify({
    disableRequestLogging: true,
    logger: {
      level: env.LOG_LEVEL,
      redact: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.headers.x-telegram-bot-api-secret-token",
      ],
    },
    bodyLimit: 2_000_000,
    genReqId: (request) => {
      const header = request.headers["x-request-id"]
      if (
        typeof header === "string" &&
        header.length > 0 &&
        header.length < 80
      ) {
        return header
      }
      return randomUUID()
    },
    // Reverse proxy (Caddy / Traefik) is the single trusted hop; it appends the real client IP to X-Forwarded-For
    trustProxy: env.NODE_ENV === "production" ? (_address: string, hop: number) => hop < 1 : false,
  }).withTypeProvider<ZodTypeProvider>()

  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)

  const appAllowedOrigins = parseAllowedOrigins(env.CORS_ORIGIN)
  await app.register(cors, {
    delegator: (req, callback) => {
      const urlPath = req.url.split("?")[0] ?? req.url
      if (
        urlPath === "/mcp" ||
        urlPath.startsWith("/mcp/") ||
        urlPath.startsWith("/.well-known/")
      ) {
        return callback(null, {
          origin: (origin, cb) =>
            cb(
              null,
              isAllowedMcpCorsOrigin(origin, env.NODE_ENV, appAllowedOrigins)
            ),
          credentials: false,
          strictPreflight: false,
          methods: ["GET", "POST", "DELETE", "OPTIONS"],
          allowedHeaders: [
            "Accept",
            "Authorization",
            "Content-Type",
            "Last-Event-ID",
            "Mcp-Protocol-Version",
            "Mcp-Session-Id",
            "X-Request-Id",
          ],
          exposedHeaders: ["Mcp-Session-Id", "WWW-Authenticate"],
          maxAge: 86_400,
        })
      }
      return callback(null, {
        origin: appAllowedOrigins,
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: [
          "Authorization",
          "Content-Type",
          "Idempotency-Key",
          "Last-Event-ID",
          "X-Impersonation-Session",
          "X-Request-Id",
          "X-Telegram-Bot-Api-Secret-Token",
        ],
        maxAge: 86_400,
      })
    },
  })
  await app.register(cookie)
  await app.register(rateLimit, {
    max: 300,
    timeWindow: "1 minute",
    redis,
  })
  await app.register(fastifySSE, {
    heartbeatInterval: SSE_HEARTBEAT_INTERVAL_MS,
  })
  await app.register(websocket, {
    options: { maxPayload: 64 * 1024 },
  })
  const storeCacheSubscriber = await startStoreCacheSubscriber()
  const securityMonitor = new SecurityMonitor({ serviceEnv: env.APP_ENV })
  const securityTransport =
    options?.securityAlertTransport !== undefined
      ? options.securityAlertTransport
      : env.SECURITY_ALERT_ENABLED && env.NODE_ENV !== "test"
        ? createTelegramSecurityTransport({
            botToken: env.TELEGRAM_NOTIFY_BOT_TOKEN,
            chatId: env.TELEGRAM_NOTIFY_CHAT_ID,
            logger: app.log,
          })
        : null
  const securityDispatcher = new SecurityAlertDispatcher({
    transport: securityTransport,
  })
  let shuttingDown = false
  let prevStats: RealtimeHubStats | null = null
  const activeAlertSet = new Set<string>()
  const monitorTimer = setInterval(() => {
    const current = realtimeHub.getStats()
    const alerts = evaluateSseHealthAlerts(current, {
      previous: prevStats,
      memoryWarnMb: env.SSE_MEMORY_WARN_MB,
    })
    prevStats = current
    const firing = new Set<string>(alerts.map((a) => a.alert))
    for (const item of alerts) {
      if (!activeAlertSet.has(item.alert)) {
        const logFn = item.severity === "critical" ? app.log.error.bind(app.log) : app.log.warn.bind(app.log)
        logFn({ scope: "sse-monitor", ...item }, item.message)
        const runtimeAlert = securityMonitor.recordRuntimeAlert({
          alert: item.alert,
          severity: item.severity,
          message: item.message,
          value: item.value,
          stats: {
            connectedClients: current.connectedClients,
            activeChannels: current.activeChannels,
            subscriberStatus: current.subscriberStatus,
          },
        })
        if (runtimeAlert) {
          securityDispatcher.enqueue(runtimeAlert)
        }
      }
    }
    for (const prevAlert of activeAlertSet) {
      if (!firing.has(prevAlert)) {
        app.log.info(
          { scope: "sse-monitor", alert: prevAlert, event: "resolved" },
          `SSE alert resolved: ${prevAlert}`
        )
      }
    }
    activeAlertSet.clear()
    for (const name of firing) activeAlertSet.add(name)
  }, 30_000)
  monitorTimer.unref()

  app.addHook("onSend", async (_request, reply, payload) => {
    if (!reply.hasHeader("x-content-type-options")) {
      reply.header("x-content-type-options", "nosniff")
    }
    if (!reply.hasHeader("referrer-policy")) {
      reply.header("referrer-policy", "no-referrer")
    }
    if (!reply.hasHeader("x-frame-options")) {
      reply.header("x-frame-options", "DENY")
    }
    if (
      env.NODE_ENV === "production" &&
      !reply.hasHeader("strict-transport-security")
    ) {
      reply.header(
        "strict-transport-security",
        "max-age=63072000; includeSubDomains"
      )
    }
    return payload
  })

  app.addHook("onResponse", async (request, reply) => {
    const route = request.routeOptions?.url ?? request.url
    const { auditLog, alerts } = securityMonitor.recordHttpSample({
      method: request.method,
      route,
      statusCode: reply.statusCode,
      ip: request.ip,
      errorCode: request.securityErrorCode,
      requestId: request.id,
    })
    if (auditLog) {
      if (
        reply.statusCode >= 500 ||
        auditLog.event === "suspicious_sensitive_access"
      ) {
        request.log.error(auditLog, "API security error event")
      } else {
        request.log.warn(auditLog, "API security audit event")
      }
    }
    for (const alert of alerts) {
      securityDispatcher.enqueue(alert)
    }
  })

  app.addHook("preClose", async () => {
    shuttingDown = true
    clearInterval(monitorTimer)
    securityDispatcher.close()
    await storeCacheSubscriber.close()
    await Promise.allSettled([realtimeHub.close(), wsHub.close()])
  })
  app.addHook("onClose", async () => {
    shuttingDown = true
    clearInterval(monitorTimer)
    securityDispatcher.close()
    await storeCacheSubscriber.close()
    await Promise.allSettled([realtimeHub.close(), wsHub.close()])
  })
  registerErrorHandler(app)
  registerIdempotencyPersistence(app)
  registerNotFoundSecurityHandler(app, {
    banStore: createRedisIpBanStore(redis),
  })

  const mediaStorage = r2ConfigStatus()
  if (mediaStorage.status === "partial") {
    app.log.warn(
      { missing: mediaStorage.missing },
      "Partial S3/R2 storage configuration; falling back to local disk"
    )
  } else if (mediaStorage.status === "disabled" && env.NODE_ENV === "production") {
    app.log.warn(
      "S3/R2 storage is not configured in production; uploads will use ephemeral container disk"
    )
  }

  app.get("/health", { config: { rateLimit: false } }, async () => ({
    data: { ok: true, service: "hangbong-api" },
  }))

  app.get("/metrics", { config: { rateLimit: false } }, async (request, reply) => {
    if (
      !isOperationalRequestAuthorized(request, env.METRICS_TOKEN, env.NODE_ENV)
    ) {
      return reply.code(403).send({
        error: {
          code: ERROR_CODES.FORBIDDEN,
          message: "Operational metrics endpoint restricted",
          details: null,
          requestId: request.id,
        },
      })
    }
    return reply
      .header("content-type", "text/plain; version=0.0.4; charset=utf-8")
      .header("cache-control", "no-store")
      .send(
        `${formatRealtimePrometheusMetrics(realtimeHub.getStats(), {
          memoryWarnMb: env.SSE_MEMORY_WARN_MB,
        })}\n${formatSyncDeltaPrometheusMetrics(getSyncDeltaStats())}`
      )
  })

  app.get("/ready", { config: { rateLimit: false } }, async (request, reply) => {
    const realtime = realtimeHub.getStats()
    const authorizedOps = isOperationalRequestAuthorized(
      request,
      env.METRICS_TOKEN,
      env.NODE_ENV
    )
    if (shuttingDown) {
      return reply.code(503).send({
        data: {
          ok: false,
          service: "hangbong-api",
          reason: "shutting_down",
          checks: {
            db: "skipped",
            redis: "skipped",
            realtimeSubscriber: realtime.subscriberStatus,
          },
          ...(authorizedOps ? { realtime } : {}),
        },
      })
    }

    const withTimeout = async <T>(promise: Promise<T>, label: string): Promise<T> => {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        return await Promise.race([
          promise,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`${label} timeout`)), 3000)
          }),
        ])
      } finally {
        if (timer) clearTimeout(timer)
      }
    }

    const [dbCheck, redisCheck] = await Promise.allSettled([
      withTimeout(pingDb(), "db"),
      withTimeout(
        redis.ping().then((res) => {
          if (res !== "PONG") throw new Error(`unexpected ping: ${res}`)
        }),
        "redis"
      ),
    ])

    const subscriberHealthy =
      realtime.subscriberStatus === "idle" ||
      realtime.subscriberStatus === "ready" ||
      realtime.subscriberStatus === "connecting"

    const checks = {
      db: dbCheck.status === "fulfilled" ? "ok" : "error",
      redis: redisCheck.status === "fulfilled" ? "ok" : "error",
      realtimeSubscriber: subscriberHealthy ? "ok" : realtime.subscriberStatus,
    }
    const ok = checks.db === "ok" && checks.redis === "ok"
    return reply.code(ok ? 200 : 503).send({
      data: {
        ok,
        service: "hangbong-api",
        checks,
        ...(authorizedOps
          ? {
              realtime,
              sync: getSyncDeltaStats(),
              process: {
                uptimeSeconds: Math.floor(process.uptime()),
                rssBytes: process.memoryUsage().rss,
                heapUsedBytes: process.memoryUsage().heapUsed,
              },
            }
          : {}),
      },
    })
  })

  // Diagnostic endpoint restricted alongside /metrics in production.
  app.get("/health/proxy-chain", async (request, reply) => {
    if (
      !isOperationalRequestAuthorized(request, env.METRICS_TOKEN, env.NODE_ENV)
    ) {
      return reply.code(403).send({
        error: {
          code: ERROR_CODES.FORBIDDEN,
          message: "Operational diagnostic endpoint restricted",
          details: null,
          requestId: request.id,
        },
      })
    }
    return {
      data: {
        ip: request.ip,
        ips: request.ips ?? [],
        remote: request.socket.remoteAddress ?? null,
        xff: request.headers["x-forwarded-for"] ?? null,
      },
    }
  })

  app.get("/media/*", async (request, reply) => {
    const key = (request.params as { "*": string })["*"]
    const media = isRejectedPublicMediaKey(key) ? null : await readMedia(key)
    if (!media) {
      return reply.code(404).send({
        error: {
          code: ERROR_CODES.NOT_FOUND,
          message: "Media not found",
          details: null,
          requestId: request.id,
        },
      })
    }
    return reply
      .header("cache-control", "public, max-age=31536000, immutable")
      .header("x-content-type-options", "nosniff")
      .type(media.contentType)
      .send(media.body)
  })

  await registerAuthRoutes(app, {
    emailTransport: options?.emailTransport,
    turnstileVerifier: options?.turnstileVerifier,
    onAuthActivity: (event) => {
      securityDispatcher.enqueue(securityMonitor.createAuthActivityAlert(event))
    },
  })
  await registerStoreRoutes(app, { emailTransport: options?.emailTransport })
  await registerChannelRoutes(app)
  await registerDeliveryRoutes(app)
  await registerManualQrRoutes(app)
  await registerFinanceRoutes(app)
  await registerCatalogRoutes(app)
  await registerCaptionRoutes(app)
  await registerContentCalendarRoutes(app)
  await registerMediaRoutes(app)
  await registerCustomerRoutes(app)
  await registerBroadcastRoutes(app)
  await registerOrderRoutes(app)
  await registerStorefrontRoutes(app)
  await registerAdminRoutes(app, { emailTransport: options?.emailTransport })
  await registerBillingRoutes(app)
  await registerInboxRoutes(app)
  await registerPublicPayRoutes(app)
  await registerNotificationRoutes(app)
  await registerRealtimeRoutes(app)
  await registerWebhookRoutes(app)
  await registerGrowthRoutes(app)
  await registerLiveRoutes(app)
  await registerSyncRoutes(app)
  await registerTmaAdminRoutes(app)
  await registerMcpRoutes(app)
  return app
}
