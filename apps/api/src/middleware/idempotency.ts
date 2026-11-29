import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"

import { ERROR_CODES } from "@hangbong/contracts"

import { AppError } from "../lib/errors.js"
import { redis } from "../lib/redis.js"

const KEY_PATTERN = /^[A-Za-z0-9:_-]{8,128}$/
const PENDING_TTL_SECONDS = 60
const COMPLETED_TTL_SECONDS = 86_400

type StoredIdempotency = {
  state: "pending" | "done"
  statusCode?: number
  contentType?: string
  rawBody?: string | null
  body?: unknown
}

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

  const locked = await redis.set(
    redisKey,
    JSON.stringify({ state: "pending" }),
    "EX",
    PENDING_TTL_SECONDS,
    "NX"
  )
  if (locked === "OK") {
    request.idempotencyRedisKey = redisKey
    return
  }

  const existing = await redis.get(redisKey)
  if (existing) {
    const stored = JSON.parse(existing) as StoredIdempotency
    if (stored.state === "done" && stored.statusCode) {
      if (stored.rawBody !== undefined) {
        if (stored.contentType) {
          reply.type(stored.contentType)
        }
        await reply.code(stored.statusCode).send(stored.rawBody)
        return
      }
      await reply.code(stored.statusCode).send(stored.body)
      return
    }
  }
  throw new AppError(
    ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
    409,
    "A request with this idempotency key is still running"
  )
}

export function registerIdempotencyPersistence(app: FastifyInstance): void {
  app.addHook("onSend", async (request, reply, payload) => {
    if (!request.idempotencyRedisKey) return payload
    if (reply.statusCode >= 500) {
      await redis.del(request.idempotencyRedisKey)
      return payload
    }
    const rawBody =
      typeof payload === "string"
        ? payload
        : Buffer.isBuffer(payload)
          ? payload.toString("utf8")
          : null
    const contentTypeHeader = reply.getHeader("content-type")
    const contentType =
      typeof contentTypeHeader === "string"
        ? contentTypeHeader
        : "application/json; charset=utf-8"
    const entry: StoredIdempotency = {
      state: "done",
      statusCode: reply.statusCode,
      contentType,
      rawBody,
    }
    await redis.set(
      request.idempotencyRedisKey,
      JSON.stringify(entry),
      "EX",
      COMPLETED_TTL_SECONDS
    )
    return payload
  })
}
