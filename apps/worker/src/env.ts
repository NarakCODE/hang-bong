import { loadRootEnv, resolveEmailMode } from "@hangbong/db"

loadRootEnv()

function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`${name} is required`)
  return value
}

function optional(name: string): string | undefined {
  const value = process.env[name]?.trim()
  return value ? value : undefined
}

function positiveInt(name: string, fallback: number): number {
  const raw = optional(name)
  if (!raw) return fallback
  const n = Number(raw)
  return Number.isInteger(n) && n > 0 ? n : fallback
}

function boundedInt(
  name: string,
  fallback: number,
  min: number,
  max: number
): number {
  const raw = optional(name)
  if (!raw) return fallback
  const n = Number(raw)
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback
}

const nodeEnv = optional("NODE_ENV") ?? "development"

const resolvedAppUrl = (
  optional("MINI_APP_BASE_URL") ??
  optional("APP_URL") ??
  optional("NEXT_PUBLIC_APP_URL") ??
  "http://localhost:3000"
).replace(/\/+$/, "")

export const env = {
  NODE_ENV: nodeEnv,
  APP_ENV: optional("APP_ENV") ?? nodeEnv,
  REDIS_URL: required("REDIS_URL"),
  WORKER_HEALTH_PORT: Number(
    process.env.WORKER_HEALTH_PORT ?? process.env.PORT ?? 4001
  ),
  S3_ENDPOINT: optional("S3_ENDPOINT")?.replace(/\/$/, ""),
  S3_REGION: optional("S3_REGION") || "auto",
  S3_BUCKET: optional("S3_BUCKET"),
  S3_ACCESS_KEY_ID: optional("S3_ACCESS_KEY_ID"),
  S3_SECRET_ACCESS_KEY: optional("S3_SECRET_ACCESS_KEY"),
  S3_PUBLIC_BASE_URL: optional("S3_PUBLIC_BASE_URL")?.replace(/\/$/, ""),
  BAKONG_API_TOKEN: process.env.BAKONG_API_TOKEN?.trim() || undefined,
  BAKONG_API_BASE_URL:
    process.env.BAKONG_API_BASE_URL?.trim() || "https://api-bakong.nbc.gov.kh",
  PAYWAY_API_BASE_URL: process.env.PAYWAY_API_BASE_URL?.trim() || undefined,
  TELEGRAM_NOTIFY_BOT_TOKEN:
    process.env.TELEGRAM_NOTIFY_BOT_TOKEN?.trim() || undefined,
  TELEGRAM_NOTIFY_CHAT_ID:
    process.env.TELEGRAM_NOTIFY_CHAT_ID?.trim() || undefined,
  DAILY_OPS_CRON: process.env.DAILY_OPS_CRON?.trim() || "0 0 * * *",
  DAILY_OPS_TZ: process.env.DAILY_OPS_TZ?.trim() || "Asia/Phnom_Penh",
  OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED:
    process.env.OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED === "true",
  OMNICHANNEL_DURABLE_INBOUND_ENABLED:
    process.env.OMNICHANNEL_DURABLE_INBOUND_ENABLED === "true",
  OMNICHANNEL_MESSENGER_ENABLED:
    process.env.OMNICHANNEL_MESSENGER_ENABLED === "true",
  OMNICHANNEL_INSTAGRAM_ENABLED: (() => {
    const raw = optional("OMNICHANNEL_INSTAGRAM_ENABLED")?.toLowerCase()
    if (raw === "true") return true
    if (raw === "false") return false
    return (
      process.env.OMNICHANNEL_MESSENGER_ENABLED === "true" ||
      Boolean(optional("META_APP_ID"))
    )
  })(),
  MESSENGER_COMMERCE_ENABLED:
    process.env.MESSENGER_COMMERCE_ENABLED === "true",
  MINI_APP_BASE_URL: resolvedAppUrl,
  META_GRAPH_API_VERSION: optional("META_GRAPH_API_VERSION") ?? "v21.0",
  MESSENGER_RATE_LIMIT_PER_SEC: positiveInt("MESSENGER_RATE_LIMIT_PER_SEC", 20),
  OUTBOX_DISPATCH_CONCURRENCY: positiveInt("OUTBOX_DISPATCH_CONCURRENCY", 5),
  INBOUND_DISPATCH_CONCURRENCY: positiveInt("INBOUND_DISPATCH_CONCURRENCY", 5),
  CHANNEL_LEASE_MS: positiveInt("CHANNEL_LEASE_MS", 60_000),
  EMAIL_MODE: resolveEmailMode(nodeEnv, optional("EMAIL_MODE")),
  RESEND_API_KEY: optional("RESEND_API_KEY"),
  EMAIL_FROM: optional("EMAIL_FROM") ?? "HangBong <onboarding@resend.dev>",
  EMAIL_REPLY_TO: optional("EMAIL_REPLY_TO"),
  EMAIL_REDIRECT_TO: optional("EMAIL_REDIRECT_TO"),
  EMAIL_DEV_OVERRIDE:
    nodeEnv === "production" ? undefined : optional("EMAIL_DEV_OVERRIDE"),
  SUBSCRIPTION_ALERT_CRON: optional("SUBSCRIPTION_ALERT_CRON") ?? "0 * * * *",
  SUBSCRIPTION_ALERT_TZ: optional("SUBSCRIPTION_ALERT_TZ") ?? "Asia/Phnom_Penh",
  SUBSCRIPTION_ALERT_WINDOW_START_HOUR: boundedInt(
    "SUBSCRIPTION_ALERT_WINDOW_START_HOUR",
    9,
    0,
    23
  ),
  SUBSCRIPTION_ALERT_WINDOW_END_HOUR: boundedInt(
    "SUBSCRIPTION_ALERT_WINDOW_END_HOUR",
    20,
    1,
    24
  ),
}

if (!Number.isInteger(env.WORKER_HEALTH_PORT) || env.WORKER_HEALTH_PORT <= 0) {
  throw new Error("WORKER_HEALTH_PORT must be a positive integer")
}
