import { Redis } from "ioredis"

import { env } from "./env.js"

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

function attachErrorLog(client: Redis, scope: string): Redis {
  client.on("error", (error) => {
    console.error(
      JSON.stringify({
        scope,
        message: error instanceof Error ? error.message : "Redis error",
      })
    )
  })
  return client
}

export const redis = attachErrorLog(
  new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    family: 0,
    ...(redisTls ? { tls: redisTls } : {}),
  }),
  "worker-redis"
)

export const queueConnection = attachErrorLog(
  new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    family: 0,
    ...(redisTls ? { tls: redisTls } : {}),
  }),
  "worker-bull-queue-redis"
)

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
  const dbPath = parsedRedisUrl.pathname.replace(/^\//, "")
  const db = dbPath && /^\d+$/.test(dbPath) ? Number(dbPath) : undefined
  return {
    host: parsedRedisUrl.hostname,
    port: Number(parsedRedisUrl.port || 6379),
    username: parsedRedisUrl.username
      ? decodeURIComponent(parsedRedisUrl.username)
      : undefined,
    password: parsedRedisUrl.password
      ? decodeURIComponent(parsedRedisUrl.password)
      : undefined,
    db,
    tls: redisTls,
    family: 0,
    maxRetriesPerRequest: null,
  }
}
