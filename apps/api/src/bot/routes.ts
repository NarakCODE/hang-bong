import { eq } from "drizzle-orm"
import { webhookCallback } from "grammy"
import { z } from "zod"

import { ERROR_CODES } from "@hangbong/contracts"
import {
  getDb,
  hashWebhookSecret,
  stores,
  timingSafeEqualHex,
} from "@hangbong/db"

import type { ZodApp } from "../types.js"

import { botForStore } from "./engine.js"

const db = getDb()
const paramsSchema = z.object({ storeId: z.uuid() })

export async function registerWebhookRoutes(app: ZodApp): Promise<void> {
  app.post(
    "/webhooks/telegram/:storeId",
    {
      config: { rateLimit: { max: 2000, timeWindow: "1 minute" } },
      schema: { params: paramsSchema },
    },
    async (request, reply) => {
      const [store] = await db
        .select()
        .from(stores)
        .where(eq(stores.id, request.params.storeId))
        .limit(1)
      if (!store) {
        return reply.code(404).send({
          error: {
            code: ERROR_CODES.NOT_FOUND,
            message: "Store not found",
            details: null,
            requestId: request.id,
          },
        })
      }
      const header = request.headers["x-telegram-bot-api-secret-token"]
      const presented = typeof header === "string" ? header : ""
      const authorized = store.webhookSecretHash
        ? timingSafeEqualHex(
            hashWebhookSecret(presented),
            store.webhookSecretHash
          )
        : false
      if (!authorized) {
        return reply.code(401).send({
          error: {
            code: ERROR_CODES.WEBHOOK_UNAUTHORIZED,
            message: "Webhook secret is invalid",
            details: null,
            requestId: request.id,
          },
        })
      }
      const bot = await botForStore(store)
      const handle = webhookCallback(bot, "fastify")
      await handle(request, reply)
      return reply
    }
  )
}
