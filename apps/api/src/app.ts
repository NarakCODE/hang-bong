import { randomUUID } from "node:crypto"
import cookie from "@fastify/cookie"
import cors from "@fastify/cors"
import rateLimit from "@fastify/rate-limit"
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
import { wsHub } from "./lib/ws-hub.js"
import { registerErrorHandler } from "./middleware/error-handler.js"
import { registerIdempotencyPersistence } from "./middleware/idempotency.js"
import { registerAdminRoutes } from "./modules/admin/routes.js"
import { registerAuthRoutes } from "./modules/auth/routes.js"
import { registerCatalogRoutes } from "./modules/catalog/routes.js"
import {
  registerInboxRoutes,
  registerPublicPayRoutes,
} from "./modules/inbox/routes.js"
import { registerNotificationRoutes } from "./modules/notifications/routes.js"
import { registerOrderRoutes } from "./modules/orders/routes.js"
import { registerStorefrontRoutes } from "./modules/storefront/routes.js"
import { registerStoreRoutes } from "./modules/stores/routes.js"

export async function buildApp(options?: {
  emailTransport?: EmailTransport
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
    // Northflank ingress is the single trusted hop; it appends the real client IP to X-Forwarded-For
    trustProxy: env.NODE_ENV === "production" ? (_address: string, hop: number) => hop < 1 : false,
  }).withTypeProvider<ZodTypeProvider>()

  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)

  await app.register(cors, {
    origin: env.CORS_ORIGIN.split(",").map((origin) => origin.trim()),
    credentials: true,
  })
  await app.register(cookie)
  await app.register(rateLimit, {
    max: 300,
    timeWindow: "1 minute",
    redis,
  })
  await app.register(websocket, {
    options: { maxPayload: 64 * 1024 },
  })
  app.addHook("onClose", async () => {
    await wsHub.close()
  })
  registerErrorHandler(app)
  registerIdempotencyPersistence(app)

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

  app.get("/health", async () => ({
    data: { ok: true, service: "hangbong-api" },
  }))

  app.get("/ready", async (_request, reply) => {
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

    const checks = {
      db: dbCheck.status === "fulfilled" ? "ok" : "error",
      redis: redisCheck.status === "fulfilled" ? "ok" : "error",
    }
    const ok = checks.db === "ok" && checks.redis === "ok"
    return reply.code(ok ? 200 : 503).send({
      data: { ok, service: "hangbong-api", checks },
    })
  })

  // TEMP: proxy-chain diagnostic, remove after trustProxy is pinned
  app.get("/health/proxy-chain", async (request) => ({
    data: {
      ip: request.ip,
      ips: request.ips ?? [],
      remote: request.socket.remoteAddress ?? null,
      xff: request.headers["x-forwarded-for"] ?? null,
    },
  }))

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

  await registerAuthRoutes(app, { emailTransport: options?.emailTransport })
  await registerStoreRoutes(app)
  await registerCatalogRoutes(app)
  await registerOrderRoutes(app)
  await registerStorefrontRoutes(app)
  await registerAdminRoutes(app)
  await registerInboxRoutes(app)
  await registerPublicPayRoutes(app)
  await registerNotificationRoutes(app)
  await registerWebhookRoutes(app)
  return app
}
