import type { FastifyInstance } from "fastify"

import { ERROR_CODES } from "@hangbong/contracts"

import { isSensitiveProbePath } from "../lib/security-alerts-pure.js"

export function registerNotFoundSecurityHandler(
  app: FastifyInstance,
  options?: {
    max?: number
    timeWindow?: string | number
  }
): void {
  const max = options?.max ?? 20
  const timeWindow = options?.timeWindow ?? "1 minute"

  app.setNotFoundHandler(
    {
      preHandler: app.rateLimit({
        max,
        timeWindow,
        keyGenerator: (request) => `not-found:${request.ip}`,
      }),
    },
    async (request, reply) => {
      if (isSensitiveProbePath(request.url)) {
        request.securityErrorCode = ERROR_CODES.FORBIDDEN
        return reply.code(403).send({
          error: {
            code: ERROR_CODES.FORBIDDEN,
            message: "Forbidden",
            details: null,
            requestId: request.id,
          },
        })
      }
      request.securityErrorCode = ERROR_CODES.NOT_FOUND
      return reply.code(404).send({
        error: {
          code: ERROR_CODES.NOT_FOUND,
          message: "Route not found",
          details: null,
          requestId: request.id,
        },
      })
    }
  )
}
