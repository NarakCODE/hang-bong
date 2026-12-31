import type { FastifyInstance } from "fastify"
import type { Redis } from "ioredis"

import { ERROR_CODES } from "@hangbong/contracts"

import { isSensitiveProbePath } from "../lib/security-alerts-pure.js"

const DEFAULT_BAN_THRESHOLD = 20
const DEFAULT_BAN_WINDOW_SECONDS = 60
const DEFAULT_BAN_TTL_SECONDS = 900
const EXEMPT_PATH_PREFIXES = ["/health", "/ready", "/metrics"]

export interface IpBanStore {
  getBanTtlSeconds(ip: string): Promise<number>
  recordNotFound(
    ip: string,
    opts: { windowSeconds: number; threshold: number; banTtlSeconds: number }
  ): Promise<{ banned: boolean; count: number }>
}

function normalizeIp(rawIp: string | undefined): string {
  const ip = (rawIp ?? "").trim()
  return ip.startsWith("::ffff:") ? ip.slice(7) : ip
}

export function isExemptBanIp(rawIp: string | undefined): boolean {
  const ip = normalizeIp(rawIp)
  return !ip || ip === "127.0.0.1" || ip === "::1"
}

function isExemptBanPath(rawUrl: string): boolean {
  const pathOnly = rawUrl.split("?")[0]?.split("#")[0] ?? ""
  return EXEMPT_PATH_PREFIXES.some(
    (prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`)
  )
}

export function createRedisIpBanStore(client: Redis): IpBanStore {
  const banKey = (ip: string) => `ipban:404:${ip}`
  const countKey = (ip: string) => `ip404:${ip}`

  return {
    async getBanTtlSeconds(ip) {
      try {
        const ttl = await client.ttl(banKey(ip))
        return ttl > 0 ? ttl : 0
      } catch {
        return 0
      }
    },
    async recordNotFound(ip, opts) {
      try {
        const key = countKey(ip)
        const count = await client.incr(key)
        if (count === 1) {
          await client.expire(key, opts.windowSeconds)
        }
        if (count >= opts.threshold) {
          const created = await client.set(
            banKey(ip),
            "1",
            "EX",
            opts.banTtlSeconds,
            "NX"
          )
          return { banned: created === "OK", count }
        }
        return { banned: false, count }
      } catch {
        return { banned: false, count: 0 }
      }
    },
  }
}

export function registerNotFoundSecurityHandler(
  app: FastifyInstance,
  options?: {
    max?: number
    timeWindow?: string | number
    banStore?: IpBanStore
    banThreshold?: number
    banWindowSeconds?: number
    banTtlSeconds?: number
  }
): void {
  const max = options?.max ?? 20
  const timeWindow = options?.timeWindow ?? "1 minute"
  const banStore = options?.banStore
  const banThreshold = options?.banThreshold ?? DEFAULT_BAN_THRESHOLD
  const banWindowSeconds =
    options?.banWindowSeconds ?? DEFAULT_BAN_WINDOW_SECONDS
  const banTtlSeconds = options?.banTtlSeconds ?? DEFAULT_BAN_TTL_SECONDS

  if (banStore) {
    app.addHook("onRequest", async (request, reply) => {
      if (isExemptBanPath(request.url) || isExemptBanIp(request.ip)) return
      const ip = normalizeIp(request.ip)
      const ttl = await banStore.getBanTtlSeconds(ip)
      if (ttl > 0) {
        request.securityErrorCode = ERROR_CODES.RATE_LIMITED
        return reply
          .header("retry-after", String(ttl))
          .code(429)
          .send({
            error: {
              code: ERROR_CODES.RATE_LIMITED,
              message: "Too many invalid requests. Try again later.",
              details: null,
              requestId: request.id,
            },
          })
      }
    })
  }

  app.setNotFoundHandler(
    {
      preHandler: app.rateLimit({
        max,
        timeWindow,
        keyGenerator: (request) => `not-found:${request.ip}`,
      }),
    },
    async (request, reply) => {
      if (banStore && !isExemptBanIp(request.ip)) {
        const ip = normalizeIp(request.ip)
        const outcome = await banStore.recordNotFound(ip, {
          windowSeconds: banWindowSeconds,
          threshold: banThreshold,
          banTtlSeconds,
        })
        if (outcome.banned) {
          request.log.warn(
            {
              scope: "security-audit",
              event: "ip_temp_banned",
              ip,
              count: outcome.count,
              banTtlSeconds,
              requestId: request.id,
            },
            "Temporarily banned IP after 404/probe flood"
          )
        }
      }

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
