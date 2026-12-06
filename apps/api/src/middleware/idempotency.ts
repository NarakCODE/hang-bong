import { createHash } from "node:crypto"
import { and, eq, lte, or, sql } from "drizzle-orm"
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify"

import { ERROR_CODES } from "@hangbong/contracts"
import { getDb, idempotencyKeys } from "@hangbong/db"

import { AppError } from "../lib/errors.js"

const db = getDb()

const KEY_PATTERN = /^[A-Za-z0-9:_-]{8,128}$/
const COMPLETED_TTL_MS = 24 * 60 * 60 * 1000
const IN_PROGRESS_LEASE_MS = 60 * 1000
const MAX_STORED_BODY_BYTES = 262_144

function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return "null"
  if (typeof value !== "object") return JSON.stringify(value)
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
    .join(",")}}`
}

function hashRequest(request: FastifyRequest): string {
  const payload = canonicalJson({
    method: request.method,
    url: request.routeOptions.url ?? request.url.split("?")[0],
    params: request.params ?? null,
    query: request.query ?? null,
    body: request.body ?? null,
  })
  return createHash("sha256").update(payload).digest("hex")
}

function replayStoredResponse(
  reply: FastifyReply,
  row: {
    statusCode: number | null
    contentType: string | null
    responseBody: string | null
  }
): FastifyReply {
  if (row.contentType) {
    reply.type(row.contentType)
  }
  reply.header("x-idempotent-replay", "true")
  return reply.code(row.statusCode ?? 200).send(row.responseBody ?? "")
}

export async function optionalIdempotency(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  if (request.headers["idempotency-key"] === undefined) return
  return requireIdempotency(request, reply)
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
  const storeId = params.storeId ?? request.tmaStore?.store.id ?? null
  const scopeKey = [
    request.method,
    request.routeOptions.url ?? request.url.split("?")[0],
    storeId ?? params.storeSlug ?? "global",
    request.auth?.userId ?? request.customer?.id ?? "anon",
  ].join(":")

  const requestHash = hashRequest(request)
  const now = new Date()
  const leaseExpiresAt = new Date(now.getTime() + IN_PROGRESS_LEASE_MS)

  const [inserted] = await db
    .insert(idempotencyKeys)
    .values({
      scopeKey,
      storeId,
      idempotencyKey: header,
      requestHash,
      status: "in_progress",
      expiresAt: leaseExpiresAt,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({
      target: [idempotencyKeys.scopeKey, idempotencyKeys.idempotencyKey],
    })
    .returning({ id: idempotencyKeys.id })

  if (inserted) {
    request.idempotencyRecord = {
      id: inserted.id,
      scopeKey,
      idempotencyKey: header,
    }
    return
  }

  const [existing] = await db
    .select()
    .from(idempotencyKeys)
    .where(
      and(
        eq(idempotencyKeys.scopeKey, scopeKey),
        eq(idempotencyKeys.idempotencyKey, header)
      )
    )
    .limit(1)

  if (!existing) {
    throw new AppError(
      ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
      409,
      "A request with this idempotency key is still running"
    )
  }

  const isExpired = existing.expiresAt.getTime() <= now.getTime()
  if (existing.status === "failed" || isExpired) {
    // Allow same-payload retries after 5xx failures or expired leases; reject mismatched payloads.
    if (existing.requestHash !== requestHash && !isExpired) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "Idempotency-Key was already used with a different request payload"
      )
    }
    const [reclaimed] = await db
      .update(idempotencyKeys)
      .set({
        requestHash,
        status: "in_progress",
        statusCode: null,
        contentType: null,
        responseBody: null,
        expiresAt: leaseExpiresAt,
        updatedAt: now,
      })
      .where(
        and(
          eq(idempotencyKeys.id, existing.id),
          or(
            eq(idempotencyKeys.status, "failed"),
            lte(idempotencyKeys.expiresAt, now)
          )
        )
      )
      .returning({ id: idempotencyKeys.id })

    if (reclaimed) {
      request.idempotencyRecord = {
        id: reclaimed.id,
        scopeKey,
        idempotencyKey: header,
      }
      return
    }
  }

  if (existing.requestHash !== requestHash) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Idempotency-Key was already used with a different request payload"
    )
  }

  if (existing.status === "completed" && existing.statusCode !== null) {
    await replayStoredResponse(reply, existing)
    return
  }

  throw new AppError(
    ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
    409,
    "A request with this idempotency key is still running"
  )
}

export function registerIdempotencyPersistence(app: FastifyInstance): void {
  app.addHook("onSend", async (request, reply, payload) => {
    const record = request.idempotencyRecord
    if (!record) return payload
    request.idempotencyRecord = undefined

    const now = new Date()
    if (reply.statusCode >= 500) {
      await db
        .update(idempotencyKeys)
        .set({
          status: "failed",
          statusCode: reply.statusCode,
          expiresAt: new Date(now.getTime() + COMPLETED_TTL_MS),
          updatedAt: now,
        })
        .where(eq(idempotencyKeys.id, record.id))
        .catch(() => {})
      return payload
    }

    const rawBody =
      typeof payload === "string"
        ? payload
        : Buffer.isBuffer(payload)
          ? payload.toString("utf8")
          : payload === null || payload === undefined
            ? null
            : JSON.stringify(payload)

    const contentTypeHeader = reply.getHeader("content-type")
    const contentType =
      typeof contentTypeHeader === "string"
        ? contentTypeHeader
        : "application/json; charset=utf-8"

    const storedBody =
      rawBody !== null && Buffer.byteLength(rawBody, "utf8") <= MAX_STORED_BODY_BYTES
        ? rawBody
        : null

    await db
      .update(idempotencyKeys)
      .set({
        status: "completed",
        statusCode: reply.statusCode,
        contentType,
        responseBody: storedBody,
        expiresAt: new Date(now.getTime() + COMPLETED_TTL_MS),
        updatedAt: now,
      })
      .where(eq(idempotencyKeys.id, record.id))
      .catch(() => {})

    return payload
  })

  app.addHook("onResponse", async (request) => {
    const record = request.idempotencyRecord
    if (!record) return
    request.idempotencyRecord = undefined
    const now = new Date()
    await db
      .update(idempotencyKeys)
      .set({
        status: "failed",
        updatedAt: now,
      })
      .where(
        and(
          eq(idempotencyKeys.id, record.id),
          sql`${idempotencyKeys.status} = 'in_progress'`
        )
      )
      .catch(() => {})
  })
}
