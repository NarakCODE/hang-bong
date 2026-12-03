import { z } from "zod"

import {
  ERROR_CODES,
  markAllReadBodySchema,
  notificationListQuerySchema,
  wsClientFrameSchema,
} from "@hangbong/contracts"
import {
  getUserNotificationSummary,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@hangbong/db"

import { env } from "../../env.js"
import { AppError } from "../../lib/errors.js"
import {
  WS_AUTH_TIMEOUT_MS,
  WS_READY_STATE_OPEN,
  isAllowedWsOrigin,
  publishUserEvent,
  wsHub,
  type WsConnection,
} from "../../lib/ws-hub.js"
import {
  requireUser,
  verifyUserSessionVersion,
} from "../../middleware/auth-merchant.js"
import type { ZodApp } from "../../types.js"
import {
  isPlatformNotificationEligible,
  issueWsTicket,
  redeemWsTicket,
} from "./service.js"

const notificationParams = z.object({ id: z.string().uuid() })

function messageDataToString(data: unknown): string | null {
  if (typeof data === "string") return data
  if (Buffer.isBuffer(data)) return data.toString("utf8")
  if (Array.isArray(data)) {
    return Buffer.concat(
      data.filter((chunk): chunk is Buffer => Buffer.isBuffer(chunk))
    ).toString("utf8")
  }
  if (data instanceof ArrayBuffer) {
    return Buffer.from(data).toString("utf8")
  }
  return null
}

export async function registerNotificationRoutes(app: ZodApp): Promise<void> {
  app.post(
    "/api/v1/ws/ticket",
    {
      preHandler: requireUser,
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      return {
        data: await issueWsTicket(request.auth!),
      }
    }
  )

  app.get("/api/v1/ws", { websocket: true }, (socket, request) => {
    if (
      !isAllowedWsOrigin(request.headers.origin, env.CORS_ORIGIN, env.NODE_ENV)
    ) {
      socket.close(4003, "Origin not allowed")
      return
    }

    let conn: WsConnection | null = null
    let closed = false
    let messageQueue = Promise.resolve()

    const authTimer = setTimeout(() => {
      if (conn || closed) return
      closed = true
      wsHub.sendFrame(socket, {
        type: "error",
        code: ERROR_CODES.UNAUTHENTICATED,
        message: "WebSocket authentication timeout",
      })
      try {
        socket.close(4002, "Authentication timeout")
      } catch {
        // Ignore close errors.
      }
    }, WS_AUTH_TIMEOUT_MS)
    authTimer.unref?.()

    const cleanup = () => {
      if (closed) return
      closed = true
      clearTimeout(authTimer)
      if (conn) {
        const active = conn
        conn = null
        void wsHub.unregisterConnection(active)
      }
    }

    const rejectAuth = (
      message: string,
      closeCode: 4001 | 4002 | 1011 = 4002
    ) => {
      clearTimeout(authTimer)
      closed = true
      wsHub.sendFrame(socket, {
        type: "error",
        code:
          closeCode === 1011
            ? ERROR_CODES.INTERNAL
            : ERROR_CODES.UNAUTHENTICATED,
        message,
      })
      try {
        socket.close(closeCode, message)
      } catch {
        // Ignore close errors.
      }
    }

    const handleIncoming = async (rawData: unknown) => {
      if (closed) return
      const text = messageDataToString(rawData)
      if (text === null) {
        if (!conn) {
          rejectAuth("Invalid WebSocket frame")
        } else {
          wsHub.sendFrame(socket, {
            type: "error",
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "Unsupported frame payload",
          })
        }
        return
      }

      let json: unknown
      try {
        json = JSON.parse(text)
      } catch {
        if (!conn) {
          rejectAuth("Invalid JSON frame")
        } else {
          wsHub.sendFrame(socket, {
            type: "error",
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "Invalid JSON frame",
          })
        }
        return
      }

      const parsed = wsClientFrameSchema.safeParse(json)
      if (!parsed.success) {
        if (!conn) {
          rejectAuth("First frame must be auth")
        } else {
          wsHub.sendFrame(socket, {
            type: "error",
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "Invalid WebSocket frame",
          })
        }
        return
      }

      const frame = parsed.data
      if (!conn) {
        if (frame.type !== "auth") {
          rejectAuth("First frame must be auth")
          return
        }
        const ticketData = await redeemWsTicket(frame.ticket)
        if (!ticketData) {
          rejectAuth("Invalid or expired WebSocket ticket", 4002)
          return
        }
        const sessionValid = await verifyUserSessionVersion(
          ticketData.userId,
          ticketData.sessionVersion
        )
        if (!sessionValid) {
          rejectAuth("Session expired", 4001)
          return
        }
        if (closed || socket.readyState !== WS_READY_STATE_OPEN) {
          return
        }

        clearTimeout(authTimer)
        const includePlatform =
          ticketData.mfaVerified && ticketData.platformRole !== "user"
        const registered = await wsHub.registerConnection({
          socket,
          userId: ticketData.userId,
          sessionVersion: ticketData.sessionVersion,
          includePlatform,
        })
        if (closed || socket.readyState !== WS_READY_STATE_OPEN) {
          await wsHub.unregisterConnection(registered)
          return
        }

        let summary: Awaited<ReturnType<typeof getUserNotificationSummary>>
        try {
          summary = await getUserNotificationSummary(ticketData.userId, {
            includePlatform,
          })
        } catch (error) {
          await wsHub.unregisterConnection(registered)
          throw error
        }
        if (closed || socket.readyState !== WS_READY_STATE_OPEN) {
          await wsHub.unregisterConnection(registered)
          return
        }

        conn = registered
        wsHub.sendFrame(socket, {
          type: "auth.ok",
          latestSeq: summary.latestSeq,
          unreadCount: summary.unreadCount,
          serverTime: new Date().toISOString(),
        })
        return
      }

      wsHub.recordActivity(conn)
      switch (frame.type) {
        case "auth":
          wsHub.sendFrame(socket, {
            type: "error",
            code: ERROR_CODES.VALIDATION_ERROR,
            message: "Already authenticated",
          })
          break
        case "subscribe_store":
          await wsHub.subscribeStore(
            conn,
            frame.storeId,
            frame.impersonationSessionId
          )
          break
        case "unsubscribe_store":
          await wsHub.unsubscribeStore(conn, frame.storeId)
          break
        case "subscribe_inbox":
          await wsHub.subscribeInbox(
            conn,
            frame.storeId,
            frame.impersonationSessionId
          )
          break
        case "unsubscribe_inbox":
          await wsHub.unsubscribeInbox(conn, frame.storeId)
          break
        case "ping":
          wsHub.sendFrame(socket, {
            type: "pong",
            serverTime: new Date().toISOString(),
          })
          break
      }
    }

    socket.on("message", (rawData) => {
      messageQueue = messageQueue
        .then(() => handleIncoming(rawData))
        .catch((error) => {
          request.log.error({ err: error }, "ws message handler failed")
          if (!conn && !closed) {
            rejectAuth("Internal server error", 1011)
          }
        })
    })
    socket.on("close", cleanup)
    socket.on("error", cleanup)
  })

  app.get(
    "/api/v1/notifications",
    {
      preHandler: requireUser,
      schema: { querystring: notificationListQuerySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      const auth = request.auth!
      return listUserNotifications(auth.userId, request.query, {
        includePlatform: isPlatformNotificationEligible(auth),
      })
    }
  )

  app.patch(
    "/api/v1/notifications/:id/read",
    {
      preHandler: requireUser,
      schema: { params: notificationParams },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      const auth = request.auth!
      const updated = await markNotificationRead(auth.userId, request.params.id)
      if (!updated) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          404,
          "Notification not found"
        )
      }
      publishUserEvent(auth.userId, {
        type: "notification.read",
        id: updated.id,
        seq: updated.seq,
        readAt: updated.readAt!,
      })
      return { data: updated }
    }
  )

  app.post(
    "/api/v1/notifications/read-all",
    {
      preHandler: requireUser,
      schema: { body: markAllReadBodySchema },
    },
    async (request, reply) => {
      reply.header("cache-control", "no-store")
      const auth = request.auth!
      const result = await markAllNotificationsRead(auth.userId, request.body)
      publishUserEvent(auth.userId, {
        type: "notification.read_all",
        upToSeq: request.body.upToSeq,
        storeId: request.body.storeId ?? null,
        readAt: result.readAt,
      })
      return { data: result }
    }
  )
}
