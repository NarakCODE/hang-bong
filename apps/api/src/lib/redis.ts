import { Redis } from "ioredis"

import { env } from "../env.js"

function decodePemCa(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim()
  if (!trimmed) return undefined
  if (trimmed.includes("BEGIN CERTIFICATE")) {
    return trimmed.replace(/\\n/g, "\n")
  }
  const decoded = Buffer.from(trimmed, "base64").toString("utf8").trim()
  return decoded.includes("BEGIN CERTIFICATE") ? decoded : trimmed
}

function buildRedisTls(
  url: URL
): { servername: string; ca?: string; rejectUnauthorized?: boolean } | undefined {
  if (url.protocol !== "rediss:") return undefined
  const ca = decodePemCa(process.env.REDIS_TLS_CA)
  const disableVerify = process.env.REDIS_TLS_REJECT_UNAUTHORIZED === "false"
  return {
    servername: url.hostname,
    ...(ca ? { ca } : {}),
    ...(disableVerify ? { rejectUnauthorized: false } : {}),
  }
}

const parsedRedisUrl = new URL(env.REDIS_URL)
const redisTls = buildRedisTls(parsedRedisUrl)

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 2,
  enableReadyCheck: true,
  family: 0,
  ...(redisTls ? { tls: redisTls } : {}),
})

redis.on("error", (error) => {
  console.error(
    JSON.stringify({
      scope: "api-redis",
      message: error instanceof Error ? error.message : "Redis error",
    })
  )
})

// Pub/sub subscribers must skip INFO ready-checks and CLIENT SETINFO to avoid
// "Connection in subscriber mode" errors during concurrent cold-start subscribes.
export function createRedisSubscriber(): Redis {
  return redis.duplicate({
    enableReadyCheck: false,
    disableClientInfo: true,
    maxRetriesPerRequest: null,
  })
}

export function bullConnection(): {
  host: string
  port: number
  username?: string
  password?: string
  db?: number
  tls?: { servername: string; ca?: string; rejectUnauthorized?: boolean }
  family: 0
  maxRetriesPerRequest: null
} {
  const url = new URL(env.REDIS_URL)
  const dbPath = url.pathname.replace(/^\//, "")
  const db = dbPath && /^\d+$/.test(dbPath) ? Number(dbPath) : undefined
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    db,
    tls: buildRedisTls(url),
    family: 0,
    maxRetriesPerRequest: null,
  }
}
