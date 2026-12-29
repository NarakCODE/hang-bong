import { loadRootEnv } from "@hangbong/db"

import { assertHttpUrl, resolveEmailMode } from "./lib/email-pure.js"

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

const nodeEnv = process.env.NODE_ENV ?? "development"
const resolvedAppUrl =
  optional("MINI_APP_BASE_URL") ??
  optional("APP_URL") ??
  optional("NEXT_PUBLIC_APP_URL") ??
  "http://localhost:3000"
const resolvedApiPublicUrl =
  optional("API_PUBLIC_URL") ?? optional("API_URL") ?? "http://localhost:4000"

export const env = {
  NODE_ENV: nodeEnv,
  APP_ENV: optional("APP_ENV") ?? nodeEnv,
  LOG_LEVEL: process.env.LOG_LEVEL ?? "info",
  PORT: Number(process.env.PORT ?? 4000),
  REDIS_URL: required("REDIS_URL"),
  JWT_SECRET: required("JWT_SECRET"),
  API_PUBLIC_URL: assertHttpUrl("API_PUBLIC_URL", resolvedApiPublicUrl),
  MINI_APP_BASE_URL: assertHttpUrl("MINI_APP_BASE_URL", resolvedAppUrl),
  CORS_ORIGIN:
    optional("CORS_ORIGIN") ?? assertHttpUrl("MINI_APP_BASE_URL", resolvedAppUrl),
  S3_ENDPOINT: optional("S3_ENDPOINT")?.replace(/\/$/, ""),
  S3_REGION: process.env.S3_REGION?.trim() || "auto",
  S3_BUCKET: optional("S3_BUCKET"),
  S3_ACCESS_KEY_ID: optional("S3_ACCESS_KEY_ID"),
  S3_SECRET_ACCESS_KEY: optional("S3_SECRET_ACCESS_KEY"),
  S3_PUBLIC_BASE_URL: optional("S3_PUBLIC_BASE_URL")?.replace(/\/$/, ""),
  BAKONG_API_TOKEN: optional("BAKONG_API_TOKEN"),
  BAKONG_API_BASE_URL:
    optional("BAKONG_API_BASE_URL") ?? "https://api-bakong.nbc.gov.kh",
  PAYWAY_API_BASE_URL: optional("PAYWAY_API_BASE_URL"),
  GOOGLE_CLIENT_ID: optional("GOOGLE_CLIENT_ID"),
  GOOGLE_CLIENT_SECRET: optional("GOOGLE_CLIENT_SECRET"),
  GOOGLE_REDIRECT_URI: optional("GOOGLE_REDIRECT_URI"),
  TURNSTILE_SECRET_KEY: optional("TURNSTILE_SECRET_KEY"),
  TELEGRAM_CLIENT_ID: optional("TELEGRAM_CLIENT_ID"),
  TELEGRAM_CLIENT_SECRET: optional("TELEGRAM_CLIENT_SECRET"),
  TELEGRAM_REDIRECT_URI: optional("TELEGRAM_REDIRECT_URI"),
  TELEGRAM_OAUTH_SCOPES: optional("TELEGRAM_OAUTH_SCOPES") ?? "openid profile",
  FACEBOOK_CLIENT_ID: optional("FACEBOOK_CLIENT_ID"),
  FACEBOOK_CLIENT_SECRET: optional("FACEBOOK_CLIENT_SECRET"),
  FACEBOOK_REDIRECT_URI: optional("FACEBOOK_REDIRECT_URI"),
  FACEBOOK_OAUTH_SCOPES:
    optional("FACEBOOK_OAUTH_SCOPES") ?? "public_profile,email",
  FACEBOOK_GRAPH_API_VERSION:
    optional("FACEBOOK_GRAPH_API_VERSION") ??
    optional("META_GRAPH_API_VERSION") ??
    "v21.0",
  EMAIL_MODE: resolveEmailMode(nodeEnv, optional("EMAIL_MODE")),
  EMAIL_DEV_OVERRIDE:
    nodeEnv === "production" ? undefined : optional("EMAIL_DEV_OVERRIDE"),
  EMAIL_REDIRECT_TO: optional("EMAIL_REDIRECT_TO"),
  RESEND_API_KEY: optional("RESEND_API_KEY"),
  EMAIL_FROM: optional("EMAIL_FROM") ?? "HangBong <onboarding@resend.dev>",
  EMAIL_REPLY_TO: optional("EMAIL_REPLY_TO"),
  ALLOW_TELEGRAM_DIGITAL_KHQR:
    process.env.ALLOW_TELEGRAM_DIGITAL_KHQR === "true",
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
      Boolean(optional("META_APP_ID") && optional("META_APP_SECRET"))
    )
  })(),
  META_APP_ID: optional("META_APP_ID"),
  META_APP_SECRET: optional("META_APP_SECRET"),
  META_WEBHOOK_VERIFY_TOKEN: optional("META_WEBHOOK_VERIFY_TOKEN"),
  META_OAUTH_REDIRECT_URI: optional("META_OAUTH_REDIRECT_URI"),
  META_INSTAGRAM_OAUTH_REDIRECT_URI: optional("META_INSTAGRAM_OAUTH_REDIRECT_URI"),
  META_GRAPH_API_VERSION: optional("META_GRAPH_API_VERSION") ?? "v21.0",
  META_OAUTH_PKCE_ENABLED: process.env.META_OAUTH_PKCE_ENABLED !== "false",
  MESSENGER_RATE_LIMIT_PER_SEC: positiveInt("MESSENGER_RATE_LIMIT_PER_SEC", 20),
  OUTBOX_DISPATCH_CONCURRENCY: positiveInt("OUTBOX_DISPATCH_CONCURRENCY", 5),
  INBOUND_DISPATCH_CONCURRENCY: positiveInt("INBOUND_DISPATCH_CONCURRENCY", 5),
  CHANNEL_LEASE_MS: positiveInt("CHANNEL_LEASE_MS", 60_000),
  GEMINI_API_KEY: optional("GEMINI_API_KEY"),
  METRICS_TOKEN: optional("METRICS_TOKEN"),
  COUNTRY_ACCESS_MODE: ((): "off" | "monitor" | "enforce" => {
    const raw = optional("COUNTRY_ACCESS_MODE")?.toLowerCase()
    if (raw === "off" || raw === "monitor" || raw === "enforce") {
      return raw
    }
    return "monitor"
  })(),
  ALLOWED_SIGNUP_COUNTRIES: optional("ALLOWED_SIGNUP_COUNTRIES") ?? "KH",
  GEO_FORWARD_SECRET: optional("GEO_FORWARD_SECRET"),
  TRUSTED_GEO_HEADER: optional("TRUSTED_GEO_HEADER")?.toLowerCase(),
  SSE_MEMORY_WARN_MB: (() => {
    const raw = optional("SSE_MEMORY_WARN_MB")
    const n = raw ? Number(raw) : 400
    return Number.isFinite(n) && n > 0 ? n : 400
  })(),
  TELEGRAM_NOTIFY_BOT_TOKEN: optional("TELEGRAM_NOTIFY_BOT_TOKEN"),
  TELEGRAM_NOTIFY_CHAT_ID: optional("TELEGRAM_NOTIFY_CHAT_ID"),
  SECURITY_ALERT_ENABLED: process.env.SECURITY_ALERT_ENABLED !== "false",
  MCP_OAUTH_CLIENT_ID: optional("MCP_OAUTH_CLIENT_ID"),
  MCP_OAUTH_CLIENT_SECRET: optional("MCP_OAUTH_CLIENT_SECRET"),
  MCP_ALLOWED_REDIRECT_URIS: optional("MCP_ALLOWED_REDIRECT_URIS"),
}

if (!Number.isInteger(env.PORT) || env.PORT <= 0) {
  throw new Error("PORT must be a positive integer")
}
if (env.NODE_ENV === "production" && env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters in production")
}
