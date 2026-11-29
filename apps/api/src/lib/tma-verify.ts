import { createHmac } from "node:crypto"

import { ERROR_CODES } from "@hangbong/contracts"
import { timingSafeEqualHex } from "@hangbong/db"

import { AppError } from "./errors.js"

const MAX_AUTH_AGE_SECONDS = 24 * 60 * 60

export type TelegramWebAppUser = {
  id: number
  username?: string
  first_name?: string
  last_name?: string
  language_code?: string
}

export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  nowMs = Date.now()
): TelegramWebAppUser {
  const params = new URLSearchParams(initData)
  const hash = params.get("hash")
  const authDateRaw = params.get("auth_date")
  if (!hash || !authDateRaw) {
    throw new AppError(
      ERROR_CODES.TMA_INIT_DATA_INVALID,
      401,
      "Telegram init data is incomplete"
    )
  }
  const authDate = Number(authDateRaw)
  if (!Number.isFinite(authDate)) {
    throw new AppError(
      ERROR_CODES.TMA_INIT_DATA_INVALID,
      401,
      "Telegram auth_date is invalid"
    )
  }
  if (nowMs / 1000 - authDate > MAX_AUTH_AGE_SECONDS) {
    throw new AppError(
      ERROR_CODES.TMA_AUTH_DATE_EXPIRED,
      401,
      "Telegram init data is older than 24 hours"
    )
  }
  const pairs: string[] = []
  for (const [key, value] of params.entries()) {
    if (key === "hash") continue
    pairs.push(`${key}=${value}`)
  }
  pairs.sort()
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest()
  const computed = createHmac("sha256", secretKey)
    .update(pairs.join("\n"))
    .digest("hex")
  if (!timingSafeEqualHex(computed, hash)) {
    throw new AppError(
      ERROR_CODES.TMA_HASH_INVALID,
      401,
      "Telegram init data hash is invalid"
    )
  }
  const userRaw = params.get("user")
  if (!userRaw) {
    throw new AppError(
      ERROR_CODES.TMA_INIT_DATA_INVALID,
      401,
      "Telegram user is missing"
    )
  }
  let user: TelegramWebAppUser
  try {
    user = JSON.parse(userRaw) as TelegramWebAppUser
  } catch {
    throw new AppError(
      ERROR_CODES.TMA_INIT_DATA_INVALID,
      401,
      "Telegram user payload is invalid"
    )
  }
  if (!Number.isSafeInteger(user.id)) {
    throw new AppError(
      ERROR_CODES.TMA_INIT_DATA_INVALID,
      401,
      "Telegram user id is invalid"
    )
  }
  return user
}
