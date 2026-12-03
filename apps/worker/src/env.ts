import { loadRootEnv } from "@hangbong/db"

loadRootEnv()

function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`${name} is required`)
  return value
}

export const env = {
  APP_ENV:
    process.env.APP_ENV?.trim() || process.env.NODE_ENV?.trim() || "development",
  REDIS_URL: required("REDIS_URL"),
  WORKER_HEALTH_PORT: Number(
    process.env.WORKER_HEALTH_PORT ?? process.env.PORT ?? 4001
  ),
  BAKONG_API_TOKEN: process.env.BAKONG_API_TOKEN?.trim() || undefined,
  BAKONG_API_BASE_URL:
    process.env.BAKONG_API_BASE_URL?.trim() || "https://api-bakong.nbc.gov.kh",
  PAYWAY_API_BASE_URL: process.env.PAYWAY_API_BASE_URL?.trim() || undefined,
  PAYWAY_MOCK_MODE: process.env.PAYWAY_MOCK_MODE === "true",
  TELEGRAM_NOTIFY_BOT_TOKEN:
    process.env.TELEGRAM_NOTIFY_BOT_TOKEN?.trim() || undefined,
  TELEGRAM_NOTIFY_CHAT_ID:
    process.env.TELEGRAM_NOTIFY_CHAT_ID?.trim() || undefined,
  DAILY_OPS_CRON: process.env.DAILY_OPS_CRON?.trim() || "0 0 * * *",
  DAILY_OPS_TZ: process.env.DAILY_OPS_TZ?.trim() || "Asia/Phnom_Penh",
}

if (!Number.isInteger(env.WORKER_HEALTH_PORT) || env.WORKER_HEALTH_PORT <= 0) {
  throw new Error("WORKER_HEALTH_PORT must be a positive integer")
}
