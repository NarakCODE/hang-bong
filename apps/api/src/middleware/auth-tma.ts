import type { FastifyReply, FastifyRequest } from "fastify"

import { ERROR_CODES } from "@hangbong/contracts"
import { decryptSecret, getActiveTelegramConnection } from "@hangbong/db"

import { AppError } from "../lib/errors.js"
import {
  verifyTelegramInitData,
  type TelegramWebAppUser,
} from "../lib/tma-verify.js"
import { upsertTelegramCustomer } from "../modules/customers/service.js"
import { loadStoreBySlugCached } from "../modules/stores/service.js"

export { verifyTelegramInitData, type TelegramWebAppUser }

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
  const { store, entitlement } = await loadStoreBySlugCached(slug)
  if (store.status !== "active") {
    throw new AppError(
      ERROR_CODES.STORE_NOT_SHOPPABLE,
      403,
      "This store is not accepting orders"
    )
  }
  const activeTelegram = await getActiveTelegramConnection(store.id)
  if (!activeTelegram) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  const botToken = decryptSecret(activeTelegram.encryptedToken)
  const telegramUser = verifyTelegramInitData(header.slice(4).trim(), botToken)
  const customer = await upsertTelegramCustomer({
    storeId: store.id,
    connectionId: activeTelegram.connection.id,
    telegramUserId: telegramUser.id,
    username: telegramUser.username ?? null,
    firstName: telegramUser.first_name ?? null,
    lastName: telegramUser.last_name ?? null,
    languageCode: telegramUser.language_code ?? null,
  })
  request.tmaStore = { store, entitlement }
  request.tmaCustomer = customer
  request.customer = {
    id: customer.id,
    storeId: store.id,
    telegramUserId: customer.telegramUserId ?? telegramUser.id,
    username: customer.telegramUsername,
    firstName: customer.firstName,
  }
}
