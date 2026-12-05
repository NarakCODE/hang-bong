import { z } from "zod"

import { ERROR_CODES } from "@hangbong/contracts"
import {
  hashWebhookSecret,
  timingSafeEqualHex,
  touchChannelConnectionWebhook,
} from "@hangbong/db"

import { AppError } from "../lib/errors.js"
import { resolveTelegramWebhookConnection } from "../modules/channels/service.js"
import { loadStoreCached } from "../modules/stores/service.js"
import type { ZodApp } from "../types.js"

import { botWebhookForStore } from "./engine.js"

const paramsSchema = z.object({ storeId: z.uuid() })

export async function registerWebhookRoutes(app: ZodApp): Promise<void> {
  app.post(
    "/webhooks/telegram/:storeId",
    {
      config: { rateLimit: { max: 2000, timeWindow: "1 minute" } },
      schema: { params: paramsSchema },
    },
    async (request, reply) => {
      let loaded
      try {
        loaded = await loadStoreCached(request.params.storeId)
      } catch (error) {
        if (error instanceof AppError && error.statusCode === 404) {
          return reply.code(404).send({
            error: {
              code: ERROR_CODES.NOT_FOUND,
              message: "Store not found",
              details: null,
              requestId: request.id,
            },
          })
        }
        throw error
      }
      const { store, entitlement } = loaded
      const connection = await resolveTelegramWebhookConnection(
        store.id,
        store.botId
      ).catch(() => null)
      const expectedSecretHash =
        connection?.webhookSecretHash ?? store.webhookSecretHash
      const header = request.headers["x-telegram-bot-api-secret-token"]
      const presented = typeof header === "string" ? header : ""
      const authorized = expectedSecretHash
        ? timingSafeEqualHex(hashWebhookSecret(presented), expectedSecretHash)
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
      if (connection) {
        void touchChannelConnectionWebhook(connection.id).catch(() => {})
      }
      const { webhookHandler } = botWebhookForStore(
        store,
        entitlement,
        connection?.id ?? null
      )
      await webhookHandler(request, reply)
      return reply
    }
  )
}
