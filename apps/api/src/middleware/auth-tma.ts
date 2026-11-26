import { createHmac } from "node:crypto"
import type { FastifyReply, FastifyRequest } from "fastify"

import { and, eq } from "drizzle-orm"

import { ERROR_CODES } from "@hangbong/contracts"
import { getDb, stores } from "@hangbong/db"

import { upsertTelegramCustomer } from "../modules/customers/service.js"
import { decryptSecret, timingSafeEqualHex } from "../lib/crypto.js"
import { AppError } from "../lib/errors.js"

const db = getDb()
const MAX_AUTH_AGE_SECONDS = 24 * 60 * 60

type TelegramWebAppUser = {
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

export async function requireTma(
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> {
  const header = request.headers.authorization
  if (typeof header !== "string" || !header.startsWith("tma ")) {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      401,
      "Telegram Mini App authorization is required"
    )
  }
  const slug = (request.params as { storeSlug?: string }).storeSlug
  if (!slug) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  const [store] = await db
    .select()
    .from(stores)
    .where(and(eq(stores.slug, slug)))
    .limit(1)
  if (!store || !store.botTokenEncrypted) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  if (store.status !== "active") {
    throw new AppError(
      ERROR_CODES.STORE_NOT_SHOPPABLE,
      403,
      "This store is not accepting orders"
    )
  }
  const botToken = decryptSecret(store.botTokenEncrypted)
  const telegramUser = verifyTelegramInitData(header.slice(4).trim(), botToken)
  const customer = await upsertTelegramCustomer({
    storeId: store.id,
    telegramUserId: telegramUser.id,
    username: telegramUser.username ?? null,
    firstName: telegramUser.first_name ?? null,
    lastName: telegramUser.last_name ?? null,
    languageCode: telegramUser.language_code ?? null,
  })
  request.customer = {
    id: customer.id,
    storeId: store.id,
    telegramUserId: customer.telegramUserId,
    username: customer.telegramUsername,
    firstName: customer.firstName,
  }
}
