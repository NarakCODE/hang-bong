import { Bot, GrammyError, webhookCallback } from "grammy"
import type { BotFullInfo, Update } from "grammy/types"

import { ERROR_CODES } from "@hangbong/contracts"
import {
  decryptSecret,
  getActiveTelegramConnection,
  type ChannelConnection,
  type Store,
  type StoreEntitlement,
} from "@hangbong/db"

type ActiveTelegramConnectionInfo = NonNullable<
  Awaited<ReturnType<typeof getActiveTelegramConnection>>
>

import { AppError } from "../lib/errors.js"
import { redactTelegramSecrets } from "../lib/telegram-redact.js"

import { registerBotHandlers } from "./handlers.js"
import { guardIncomingWebhookUpdate } from "./update-guard.js"

function createWebhookHandler(storeId: string, bot: Bot) {
  const rawHandler = webhookCallback(bot, "fastify")
  type WebhookFn = typeof rawHandler
  return (async (request, reply) => {
    const body = request.body as Update | undefined
    if (body && typeof body.update_id === "number") {
      const decision = await guardIncomingWebhookUpdate({
        storeId,
        bot,
        update: body,
      })
      if (decision !== "handled_immediately") {
        void reply
          .headers({ "content-type": "application/json" })
          .code(200)
          .send('{"ok":true}')
        return
      }
    }
    return rawHandler(request, reply)
  }) as WebhookFn
}

type CachedBotEntry = {
  version: string
  bot: Bot
  webhookHandler: ReturnType<typeof createWebhookHandler>
}

const MAX_CACHED_BOTS = 200
const bots = new Map<string, CachedBotEntry>()

export function botWebhookForStore(
  store: Store,
  entitlement: StoreEntitlement,
  activeTelegram: ActiveTelegramConnectionInfo
): CachedBotEntry {
  const { connection, encryptedToken } = activeTelegram
  if (!encryptedToken || !connection.externalAccountId) {
    throw new AppError(
      ERROR_CODES.BOT_TOKEN_INVALID,
      409,
      "Bot is not connected"
    )
  }
  const version = `${connection.externalAccountId}:${connection.id}:${store.updatedAt.getTime()}:${entitlement.updatedAt.getTime()}:${connection.updatedAt.getTime()}`
  const existing = bots.get(store.id)
  if (existing && existing.version === version) {
    return existing
  }

  const token = decryptSecret(encryptedToken)
  const botInfo = syntheticBotInfo(store, connection)
  const bot = new Bot(token, { botInfo })
  registerBotHandlers(bot, store, entitlement, { connectionId: connection.id })
  bot.catch((error) => {
    const code = error.error instanceof GrammyError ? error.error.error_code : 0
    const rawMessage =
      error.error instanceof Error ? error.error.message : "Unknown bot error"
    console.error(
      JSON.stringify({
        scope: "telegram-bot",
        storeId: store.id,
        code,
        updateId: error.ctx.update.update_id,
        message: redactTelegramSecrets(rawMessage),
      })
    )
  })

  const entry: CachedBotEntry = {
    version,
    bot,
    webhookHandler: createWebhookHandler(store.id, bot),
  }
  if (existing) {
    bots.delete(store.id)
  } else if (bots.size >= MAX_CACHED_BOTS) {
    const oldest = bots.keys().next().value
    if (oldest !== undefined) bots.delete(oldest)
  }
  bots.set(store.id, entry)
  return entry
}

function syntheticBotInfo(
  store: Store,
  connection: ChannelConnection
): BotFullInfo {
  const id = Number(connection.externalAccountId)
  if (!Number.isSafeInteger(id)) {
    throw new AppError(
      ERROR_CODES.BOT_TOKEN_INVALID,
      409,
      "Bot is not connected"
    )
  }
  return {
    id,
    is_bot: true,
    first_name: store.name.slice(0, 64) || "HangBong",
    username: connection.handle ?? undefined,
    can_join_groups: false,
    can_read_all_group_messages: false,
    supports_guest_queries: false,
    supports_inline_queries: false,
    needs_inline_query_location: false,
    can_connect_to_business: false,
    has_main_web_app: false,
    has_topics_enabled: false,
    allows_users_to_create_topics: false,
    has_topic_sidebar: false,
    can_manage_bots: false,
    supports_join_request_queries: false,
  }
}
