import { loadRootEnv } from "@hangbong/db"

loadRootEnv()

function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`${name} is required`)
  return value
}

export const env = {
  REDIS_URL: required("REDIS_URL"),
  WORKER_HEALTH_PORT: Number(
    process.env.WORKER_HEALTH_PORT ?? process.env.PORT ?? 4001
  ),
  BAKONG_API_TOKEN: process.env.BAKONG_API_TOKEN?.trim() || undefined,
  BAKONG_API_BASE_URL:
    process.env.BAKONG_API_BASE_URL?.trim() || "https://api-bakong.nbc.gov.kh",
}

if (!Number.isInteger(env.WORKER_HEALTH_PORT) || env.WORKER_HEALTH_PORT <= 0) {
  throw new Error("WORKER_HEALTH_PORT must be a positive integer")
}
