import { loadRootEnv } from "@hangbong/db"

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

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? "development",
  LOG_LEVEL: process.env.LOG_LEVEL ?? "info",
  PORT: Number(process.env.PORT ?? 4000),
  REDIS_URL: required("REDIS_URL"),
  JWT_SECRET: required("JWT_SECRET"),
  API_PUBLIC_URL: (
    process.env.API_PUBLIC_URL ?? "http://localhost:4000"
  ).replace(/\/$/, ""),
  MINI_APP_BASE_URL: (
    process.env.MINI_APP_BASE_URL ?? "http://localhost:3000"
  ).replace(/\/$/, ""),
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? "http://localhost:3000",
  S3_ENDPOINT: optional("S3_ENDPOINT")?.replace(/\/$/, ""),
  S3_REGION: process.env.S3_REGION?.trim() || "auto",
  S3_BUCKET: optional("S3_BUCKET"),
  S3_ACCESS_KEY_ID: optional("S3_ACCESS_KEY_ID"),
  S3_SECRET_ACCESS_KEY: optional("S3_SECRET_ACCESS_KEY"),
  S3_PUBLIC_BASE_URL: optional("S3_PUBLIC_BASE_URL")?.replace(/\/$/, ""),
  BAKONG_API_TOKEN: optional("BAKONG_API_TOKEN"),
  BAKONG_API_BASE_URL:
    optional("BAKONG_API_BASE_URL") ?? "https://api-bakong.nbc.gov.kh",
  GOOGLE_CLIENT_ID: optional("GOOGLE_CLIENT_ID"),
  GOOGLE_CLIENT_SECRET: optional("GOOGLE_CLIENT_SECRET"),
  GOOGLE_REDIRECT_URI: optional("GOOGLE_REDIRECT_URI"),
  TELEGRAM_CLIENT_ID: optional("TELEGRAM_CLIENT_ID"),
  TELEGRAM_CLIENT_SECRET: optional("TELEGRAM_CLIENT_SECRET"),
  TELEGRAM_REDIRECT_URI: optional("TELEGRAM_REDIRECT_URI"),
  TELEGRAM_OAUTH_SCOPES: optional("TELEGRAM_OAUTH_SCOPES") ?? "openid profile",
  RESEND_API_KEY: optional("RESEND_API_KEY"),
  EMAIL_FROM: optional("EMAIL_FROM") ?? "HangBong <onboarding@resend.dev>",
  EMAIL_REPLY_TO: optional("EMAIL_REPLY_TO"),
  ALLOW_TEST_WALLET_TOPUP: process.env.ALLOW_TEST_WALLET_TOPUP === "true",
}

export function isTestWalletTopupEnabled(): boolean {
  return env.NODE_ENV !== "production" || env.ALLOW_TEST_WALLET_TOPUP
}

if (!Number.isInteger(env.PORT) || env.PORT <= 0) {
  throw new Error("PORT must be a positive integer")
}
