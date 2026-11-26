import { Redis } from "ioredis"

import { env } from "../env.js"

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 2,
  enableReadyCheck: true,
})

export function bullConnection(): {
  host: string
  port: number
  username?: string
  password?: string
  maxRetriesPerRequest: null
} {
  const url = new URL(env.REDIS_URL)
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username || undefined,
    password: url.password || undefined,
    maxRetriesPerRequest: null,
  }
}
