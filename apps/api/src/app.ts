import { randomUUID } from "node:crypto"
import cookie from "@fastify/cookie"
import cors from "@fastify/cors"
import rateLimit from "@fastify/rate-limit"
import Fastify from "fastify"
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod"

import { ERROR_CODES } from "@hangbong/contracts"

import { registerWebhookRoutes } from "./bot/routes.js"
import { env } from "./env.js"
import type { EmailTransport } from "./lib/email.js"
import { readMedia } from "./lib/media.js"
import { redis } from "./lib/redis.js"
import { registerErrorHandler } from "./middleware/error-handler.js"
import { registerIdempotencyPersistence } from "./middleware/idempotency.js"
import { registerAdminRoutes } from "./modules/admin/routes.js"
import { registerAuthRoutes } from "./modules/auth/routes.js"
import { registerCatalogRoutes } from "./modules/catalog/routes.js"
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
  registerErrorHandler(app)
  registerIdempotencyPersistence(app)

  app.get("/health", async () => ({
    data: { ok: true, service: "hangbong-api" },
  }))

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
    const media = await readMedia(key)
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
  await registerWebhookRoutes(app)
  return app
}
