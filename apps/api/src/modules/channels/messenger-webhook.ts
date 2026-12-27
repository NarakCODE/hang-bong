import {
  ERROR_CODES,
  type ChannelInboundJob,
  type ChannelProvider,
} from "@hangbong/contracts"
import {
  findActiveChannelConnectionByExternalAccount,
  recordInboundEvent,
  touchChannelConnectionWebhook,
} from "@hangbong/db"

import { env } from "../../env.js"
import { enqueueChannelInbound } from "../../queues.js"
import type { ZodApp } from "../../types.js"

import {
  getMessengerDeletionStatus,
  handleMessengerDataDeletion,
} from "./messenger-oauth.js"
import {
  resolveWebhookChallenge,
  splitMessengerWebhookBody,
  verifyMetaSignature,
} from "./messenger-pure.js"

declare module "fastify" {
  interface FastifyRequest {
    rawBody?: Buffer
  }
}

export const MESSENGER_WEBHOOK_BODY_LIMIT = 1_048_576

export type MessengerWebhookDeps = {
  enabled: boolean
  instagramEnabled?: boolean
  appSecret: string | undefined
  verifyToken: string | undefined
  findConnection(
    provider: ChannelProvider,
    externalAccountId: string
  ): Promise<{ id: string; storeId: string } | null>
  recordEvent(input: {
    storeId: string
    connectionId: string
    provider?: ChannelProvider
    eventType: string
    dedupeKey: string
    payload: Record<string, unknown>
    providerEventAt: Date | null
  }): Promise<{ eventId: string | null; inserted: boolean }>
  touch(connectionId: string): Promise<void>
  enqueue(job: ChannelInboundJob): Promise<void>
}

export function createDefaultMessengerWebhookDeps(): MessengerWebhookDeps {
  return {
    enabled: env.OMNICHANNEL_MESSENGER_ENABLED,
    instagramEnabled: env.OMNICHANNEL_INSTAGRAM_ENABLED,
    appSecret: env.META_APP_SECRET,
    verifyToken: env.META_WEBHOOK_VERIFY_TOKEN,
    findConnection: (provider, externalAccountId) =>
      findActiveChannelConnectionByExternalAccount(provider, externalAccountId),
    recordEvent: async (input) => {
      const { event, inserted } = await recordInboundEvent({
        storeId: input.storeId,
        connectionId: input.connectionId,
        provider: input.provider ?? "messenger",
        eventType: input.eventType,
        dedupeKey: input.dedupeKey,
        payload: input.payload,
        providerEventAt: input.providerEventAt,
      })
      return { eventId: event?.id ?? null, inserted }
    },
    touch: (connectionId) => touchChannelConnectionWebhook(connectionId),
    enqueue: enqueueChannelInbound,
  }
}

/**
 * Registers Meta webhook + data-deletion routes inside an encapsulated Fastify
 * scope so the raw-body JSON parser and form parser never leak to other routes.
 */
export async function registerMessengerWebhookRoutes(
  app: ZodApp,
  deps: MessengerWebhookDeps = createDefaultMessengerWebhookDeps()
): Promise<void> {
  await app.register(async (scope) => {
    scope.addContentTypeParser(
      "application/json",
      { parseAs: "buffer", bodyLimit: MESSENGER_WEBHOOK_BODY_LIMIT },
      (request, body, done) => {
        request.rawBody = body as Buffer
        try {
          done(null, JSON.parse((body as Buffer).toString("utf8")))
        } catch {
          done(null, undefined)
        }
      }
    )
    scope.addContentTypeParser(
      "application/x-www-form-urlencoded",
      { parseAs: "string", bodyLimit: 16_384 },
      (_request, body, done) => {
        done(null, Object.fromEntries(new URLSearchParams(body as string)))
      }
    )

    const disabledReply = (requestId: string) => ({
      error: {
        code: ERROR_CODES.CHANNEL_UNSUPPORTED,
        message: "Meta webhooks are not enabled",
        details: null,
        requestId,
      },
    })

    const webhookEnabled = () => deps.enabled || Boolean(deps.instagramEnabled)

    const registerWebhookPair = (path: string) => {
      scope.get(
        path,
        { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } },
        async (request, reply) => {
          if (!webhookEnabled()) {
            return reply.code(503).send(disabledReply(request.id))
          }
          const query = request.query as Record<string, unknown>
          const challenge = resolveWebhookChallenge({
            mode: query["hub.mode"],
            verifyToken: query["hub.verify_token"],
            challenge: query["hub.challenge"],
            expectedToken: deps.verifyToken,
          })
          if (challenge === null) {
            return reply.code(403).send({
              error: {
                code: ERROR_CODES.WEBHOOK_UNAUTHORIZED,
                message: "Webhook verification failed",
                details: null,
                requestId: request.id,
              },
            })
          }
          return reply.type("text/plain; charset=utf-8").code(200).send(challenge)
        }
      )

      scope.post(
        path,
        {
          bodyLimit: MESSENGER_WEBHOOK_BODY_LIMIT,
          config: { rateLimit: { max: 3000, timeWindow: "1 minute" } },
        },
        async (request, reply) => {
          if (!webhookEnabled()) {
            return reply.code(503).send(disabledReply(request.id))
          }
          const valid = verifyMetaSignature({
            appSecret: deps.appSecret,
            header: request.headers["x-hub-signature-256"],
            rawBody: request.rawBody,
          })
          if (!valid) {
            return reply.code(401).send({
              error: {
                code: ERROR_CODES.WEBHOOK_UNAUTHORIZED,
                message: "Webhook signature is invalid",
                details: null,
                requestId: request.id,
              },
            })
          }

          const { events } = splitMessengerWebhookBody(request.body)
          const connectionCache = new Map<
            string,
            { id: string; storeId: string } | null
          >()
          const touched = new Set<string>()
          const toEnqueue: ChannelInboundJob[] = []

          for (const event of events) {
            if (event.provider === "messenger" && !deps.enabled) {
              continue
            }
            if (event.provider === "instagram" && !deps.instagramEnabled) {
              continue
            }
            const cacheKey = `${event.provider}:${event.pageId}`
            let connection = connectionCache.get(cacheKey)
            if (connection === undefined) {
              connection = await deps.findConnection(event.provider, event.pageId)
              connectionCache.set(cacheKey, connection)
            }
            // Unknown/disconnected accounts are acknowledged but never routed.
            if (!connection) continue

            // A failure here propagates as 5xx so Meta redelivers the batch.
            const recorded = await deps.recordEvent({
              storeId: connection.storeId,
              connectionId: connection.id,
              provider: event.provider,
              eventType: event.eventType,
              dedupeKey: event.dedupeKey,
              payload: event.payload,
              providerEventAt: event.providerEventAt,
            })
            if (recorded.inserted && recorded.eventId) {
              toEnqueue.push({
                inboundEventId: recorded.eventId,
                storeId: connection.storeId,
                connectionId: connection.id,
                provider: event.provider,
              })
            }
            touched.add(connection.id)
          }

          for (const connectionId of touched) {
            void deps.touch(connectionId).catch(() => {})
          }
          for (const job of toEnqueue) {
            // Durable row already committed; the 20s recovery sweep covers failures.
            await deps.enqueue(job).catch((error) => {
              request.log.warn(
                {
                  scope: "messenger-webhook",
                  inboundEventId: job.inboundEventId,
                  message: error instanceof Error ? error.message : "enqueue failed",
                },
                "inbound enqueue failed; recovery sweep will requeue"
              )
            })
          }

          return reply.code(200).type("text/plain; charset=utf-8").send("EVENT_RECEIVED")
        }
      )
    }

    registerWebhookPair("/webhooks/messenger")
    registerWebhookPair("/webhooks/instagram")

    scope.post(
      "/api/v1/integrations/messenger/data-deletion",
      { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
      async (request) => {
        const body = (request.body ?? {}) as { signed_request?: unknown }
        return handleMessengerDataDeletion({ signedRequest: body.signed_request })
      }
    )

    scope.get(
      "/api/v1/integrations/messenger/data-deletion/status",
      { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
      async (request, reply) => {
        const code = (request.query as { code?: unknown }).code
        reply.header("cache-control", "no-store")
        return getMessengerDeletionStatus(typeof code === "string" ? code : "")
      }
    )
  })
}
