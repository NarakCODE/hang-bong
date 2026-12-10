import type { FastifyInstance } from "fastify"

import { ERROR_CODES } from "@hangbong/contracts"

import { AppError, toAppError } from "../lib/errors.js"
import { redactTelegramSecrets } from "../lib/media.js"

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    const requestId = request.id
    const mapped = toAppError(error)
    if (mapped) {
      request.securityErrorCode = mapped.code
      return reply.code(mapped.statusCode).send({
        error: {
          code: mapped.code,
          message: mapped.message,
          details: mapped.details,
          requestId,
        },
      })
    }
    const statusCode = readStatusCode(error)
    if (statusCode === 429) {
      request.securityErrorCode = ERROR_CODES.RATE_LIMITED
      return reply.code(429).send({
        error: {
          code: ERROR_CODES.RATE_LIMITED,
          message: "Too many requests",
          details: null,
          requestId,
        },
      })
    }
    if (statusCode >= 400 && statusCode < 500) {
      request.securityErrorCode = ERROR_CODES.VALIDATION_ERROR
      return reply.code(statusCode).send({
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: "Request validation failed",
          details: readValidation(error),
          requestId,
        },
      })
    }
    request.securityErrorCode = ERROR_CODES.INTERNAL
    const rawMessage = error instanceof Error ? error.message : "Unknown error"
    const message = redactTelegramSecrets(rawMessage)
    if (reply.raw.headersSent) {
      request.log.error({ message }, "unhandled error after headers sent")
      if (!reply.raw.writableEnded) {
        reply.raw.end()
      }
      return
    }
    request.log.error({ message }, "unhandled error")
    return reply.code(500).send({
      error: {
        code: ERROR_CODES.INTERNAL,
        message: "Internal error",
        details: null,
        requestId,
      },
    })
  })
}

function readStatusCode(error: unknown): number {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const statusCode = error.statusCode
    if (typeof statusCode === "number") return statusCode
  }
  return 500
}

function readValidation(error: unknown): unknown {
  if (typeof error === "object" && error !== null && "validation" in error) {
    return error.validation ?? null
  }
  return null
}

export { AppError }
