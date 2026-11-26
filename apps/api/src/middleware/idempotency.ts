import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"

import { ERROR_CODES } from "@hangbong/contracts"

import { AppError } from "../lib/errors.js"
import { redis } from "../lib/redis.js"

const KEY_PATTERN = /^[A-Za-z0-9:_-]{8,128}$/

export async function requireIdempotency(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const header = request.headers["idempotency-key"]
  if (typeof header !== "string" || !KEY_PATTERN.test(header)) {
    throw new AppError(
      ERROR_CODES.IDEMPOTENCY_KEY_REQUIRED,
      400,
      "Idempotency-Key header is required"
    )
  }
  const params = request.params as { storeId?: string; storeSlug?: string }
  const scope = [
    request.method,
    request.routeOptions.url,
    params.storeId ?? params.storeSlug ?? "global",
    request.auth?.userId ?? request.customer?.id ?? "anon",
    header,
  ].join(":")
  const redisKey = `idemp:${scope}`
  const existing = await redis.get(redisKey)
  if (existing) {
    const stored = JSON.parse(existing) as {
      state: string
      statusCode?: number
      body?: unknown
    }
    if (stored.state === "done" && stored.statusCode) {
      await reply.code(stored.statusCode).send(stored.body)
      return
    }
    throw new AppError(
      ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
      409,
      "A request with this idempotency key is still running"
    )
  }
  const locked = await redis.set(
    redisKey,
    JSON.stringify({ state: "pending" }),
    "EX",
    86400,
    "NX"
  )
  if (locked !== "OK") {
    throw new AppError(
      ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
      409,
      "A request with this idempotency key is still running"
    )
  }
  request.idempotencyRedisKey = redisKey
}

export function registerIdempotencyPersistence(app: FastifyInstance): void {
  app.addHook("onSend", async (request, reply, payload) => {
    if (!request.idempotencyRedisKey) return payload
    if (reply.statusCode >= 500) {
      await redis.del(request.idempotencyRedisKey)
      return payload
    }
    const text =
      typeof payload === "string"
        ? payload
        : Buffer.isBuffer(payload)
          ? payload.toString("utf8")
          : null
    let body: unknown = text
    if (text) {
      try {
        body = JSON.parse(text) as unknown
      } catch {
        body = text
      }
    }
    await redis.set(
      request.idempotencyRedisKey,
      JSON.stringify({ state: "done", statusCode: reply.statusCode, body }),
      "EX",
      86400
    )
    return payload
  })
}
