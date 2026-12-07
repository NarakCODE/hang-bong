import type { FastifyReply, FastifyRequest } from "fastify"
import { z } from "zod"

import {
  ERROR_CODES,
  type NotificationItem,
  type PaymentRequestStatus,
  type PaymentVerificationSource,
  type WsTicketResponse,
} from "@hangbong/contracts"

import { AppError } from "../../lib/errors.js"
import {
  SSE_RETRY_MS,
  type RealtimeHub,
  type SseSink,
} from "../../lib/realtime-pure.js"
import type { AuthContext, ZodApp } from "../../types.js"

const storeParamsSchema = z.object({ storeId: z.uuid() })
const publicPayParamsSchema = z.object({
  token: z.string().trim().min(8).max(128),
})

const storeInboxEventsQuerySchema = z.object({
  afterSeq: z.coerce.number().int().nonnegative().optional(),
  lastEventId: z.string().trim().min(1).max(128).optional(),
  impersonationSessionId: z.uuid().optional(),
  ticket: z.string().trim().min(1).max(512).optional(),
})

const realtimeEventsQuerySchema = z.object({
  storeId: z.uuid().optional(),
  inboxStoreId: z.uuid().optional(),
  impersonationSessionId: z.uuid().optional(),
  afterSeq: z.coerce.number().int().nonnegative().optional(),
  afterInboxSeq: z.coerce.number().int().nonnegative().optional(),
  lastEventId: z.string().trim().min(1).max(128).optional(),
  ticket: z.string().trim().min(1).max(512).optional(),
})

export type PublicPaymentSnapshot = {
  publicToken: string
  status: PaymentRequestStatus
  verifiedAt: string | null
  verificationSource: PaymentVerificationSource | null
  providerTxRef: string | null
}

export type RealtimeRouteDeps = {
  hub: RealtimeHub
  requireUser: (request: FastifyRequest, reply: FastifyReply) => Promise<void>
  requireUserOrTicket: (
    request: FastifyRequest,
    reply: FastifyReply
  ) => Promise<void>
  requireStoreInboxAccess: (
    request: FastifyRequest,
    reply: FastifyReply
  ) => Promise<void>
  canSubscribeStoreOrders: (
    userId: string,
    storeId: string,
    impersonationSessionId?: string
  ) => Promise<boolean>
  canSubscribeStoreInbox: (
    userId: string,
    storeId: string,
    impersonationSessionId?: string
  ) => Promise<boolean>
  isPlatformNotificationEligible: (auth: AuthContext) => boolean
  issueTicket: (auth: AuthContext) => Promise<WsTicketResponse>
  getUserNotificationSummary: (
    userId: string,
    options: { includePlatform: boolean }
  ) => Promise<{ latestSeq: number; unreadCount: number }>
  listMissedNotifications: (
    userId: string,
    afterSeq: number,
    options: { includePlatform: boolean }
  ) => Promise<NotificationItem[]>
  getPublicPaymentSnapshot: (
    token: string
  ) => Promise<PublicPaymentSnapshot | null>
}

const SSE_PROXY_FLUSH_COMMENT = `: ${" ".repeat(2048)}\n\n`

function commitSseStreamHeaders(reply: FastifyReply): void {
  reply.header("cache-control", "no-cache, no-transform")
  reply.sse.keepAlive()
  reply.sse.sendHeaders()
  if (reply.sse.isConnected && !reply.raw.writableEnded && !reply.raw.destroyed) {
    reply.raw.write(SSE_PROXY_FLUSH_COMMENT)
  }
}

function createSseSink(reply: FastifyReply): SseSink {
  return {
    get isConnected() {
      return reply.sse.isConnected
    },
    send: (message) => reply.sse.send(message),
    close: () => reply.sse.close(),
    destroy: () => {
      reply.sse.close()
      if (!reply.raw.destroyed) {
        reply.raw.destroy()
      }
    },
  }
}

export async function registerRealtimeRoutesWithDeps(
  app: ZodApp,
  deps: RealtimeRouteDeps
): Promise<void> {
  app.post(
    "/api/v1/realtime/ticket",
    {
      preHandler: deps.requireUser,
      config: { rateLimit: { max: 600, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await deps.issueTicket(request.auth!),
      }
    }
  )

  app.get(
    "/api/v1/stores/:storeId/inbox/events",
    {
      sse: "only",
      preHandler: [deps.requireUserOrTicket, deps.requireStoreInboxAccess],
      config: { rateLimit: { max: 3000, timeWindow: "1 minute" } },
      schema: {
        params: storeParamsSchema,
        querystring: storeInboxEventsQuerySchema,
      },
    },
    async (request, reply) => {
      const auth = request.auth!
      const includePlatform = deps.isPlatformNotificationEligible(auth)
      const sink = createSseSink(reply)

      commitSseStreamHeaders(reply)

      const client = await deps.hub.registerUserClient({
        sink,
        userId: auth.userId,
        sessionVersion: auth.sessionVersion,
        includePlatform,
      })
      reply.sse.onClose(() => {
        void deps.hub.unregisterClient(client)
      })

      const subscribed = await deps.hub.subscribeStoreInbox(
        client,
        request.params.storeId,
        {
          impersonationSessionId: request.impersonation?.sessionId,
          lastEventId:
            reply.sse.lastEventId ?? request.query.lastEventId ?? null,
          afterSeq: request.query.afterSeq,
        }
      )

      if (!subscribed) {
        deps.hub.sendEvent(client, {
          event: "inbox.access_revoked",
          data: {
            type: "inbox.access_revoked",
            storeId: request.params.storeId,
            reason: "access_denied",
          },
        })
        await client.writeChain.catch(() => {})
        await deps.hub.unregisterClient(client)
        reply.sse.close()
      }
    }
  )

  app.get(
    "/api/v1/realtime/events",
    {
      sse: "only",
      preHandler: [deps.requireUserOrTicket],
      config: { rateLimit: { max: 3000, timeWindow: "1 minute" } },
      schema: {
        querystring: realtimeEventsQuerySchema,
      },
    },
    async (request, reply) => {
      const auth = request.auth!
      const includePlatform = deps.isPlatformNotificationEligible(auth)
      const {
        storeId,
        inboxStoreId,
        impersonationSessionId: queryImpersonation,
        afterSeq,
        afterInboxSeq,
        lastEventId,
      } = request.query

      const headerImpersonation = request.headers["x-impersonation-session"]
      const impersonationSessionId =
        typeof headerImpersonation === "string" && headerImpersonation.length > 0
          ? headerImpersonation
          : queryImpersonation

      if (storeId) {
        const allowed = await deps.canSubscribeStoreOrders(
          auth.userId,
          storeId,
          impersonationSessionId
        )
        if (!allowed) {
          throw new AppError(ERROR_CODES.FORBIDDEN, 403, "Store access denied")
        }
      }
      if (inboxStoreId) {
        const allowed = await deps.canSubscribeStoreInbox(
          auth.userId,
          inboxStoreId,
          impersonationSessionId
        )
        if (!allowed) {
          throw new AppError(ERROR_CODES.FORBIDDEN, 403, "Store access denied")
        }
      }

      const summary = await deps.getUserNotificationSummary(auth.userId, {
        includePlatform,
      })

      const sink = createSseSink(reply)
      commitSseStreamHeaders(reply)

      const client = await deps.hub.registerUserClient({
        sink,
        userId: auth.userId,
        sessionVersion: auth.sessionVersion,
        includePlatform,
      })
      reply.sse.onClose(() => {
        void deps.hub.unregisterClient(client)
      })

      deps.hub.sendEvent(client, {
        event: "auth.ok",
        retry: SSE_RETRY_MS,
        data: {
          type: "auth.ok",
          latestSeq: summary.latestSeq,
          unreadCount: summary.unreadCount,
          serverTime: new Date().toISOString(),
        },
      })

      if (afterSeq !== undefined && summary.latestSeq > afterSeq) {
        try {
          const missed = await deps.listMissedNotifications(
            auth.userId,
            afterSeq,
            { includePlatform }
          )
          for (const item of missed) {
            if (!sink.isConnected) break
            deps.hub.sendEvent(client, {
              event: "notification.created",
              data: {
                type: "notification.created",
                notification: item,
              },
            })
          }
        } catch {
          // Client can backfill via REST if notification recovery fails.
        }
      }

      if (storeId && sink.isConnected) {
        await deps.hub.subscribeStoreOrders(
          client,
          storeId,
          impersonationSessionId
        )
      }
      if (inboxStoreId && sink.isConnected) {
        await deps.hub.subscribeStoreInbox(client, inboxStoreId, {
          impersonationSessionId,
          lastEventId: reply.sse.lastEventId ?? lastEventId ?? null,
          afterSeq: afterInboxSeq,
        })
      }
    }
  )

  app.get(
    "/api/v1/pay/:token/events",
    {
      sse: "only",
      config: { rateLimit: { max: 300, timeWindow: "1 minute" } },
      schema: { params: publicPayParamsSchema },
    },
    async (request, reply) => {
      const snapshot = await deps.getPublicPaymentSnapshot(request.params.token)
      if (!snapshot) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          404,
          "Payment request not found"
        )
      }

      const sink = createSseSink(reply)
      commitSseStreamHeaders(reply)

      const client = await deps.hub.registerPublicPayClient(
        sink,
        snapshot.publicToken
      )
      reply.sse.onClose(() => {
        void deps.hub.unregisterClient(client)
      })

      deps.hub.sendEvent(client, {
        event: "payment.connected",
        retry: SSE_RETRY_MS,
        data: {
          type: "payment.connected",
          publicToken: snapshot.publicToken,
          status: snapshot.status,
          verifiedAt: snapshot.verifiedAt,
          verificationSource: snapshot.verificationSource,
          providerTxRef: snapshot.providerTxRef,
          serverTime: new Date().toISOString(),
        },
      })
    }
  )
}
