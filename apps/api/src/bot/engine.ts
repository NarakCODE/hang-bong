import { Bot, GrammyError } from "grammy"
import type { BotFullInfo } from "grammy/types"

import { ERROR_CODES } from "@hangbong/contracts"
import { decryptSecret, type Store } from "@hangbong/db"

import { AppError } from "../lib/errors.js"
import { redis } from "../lib/redis.js"

import { registerBotHandlers } from "./handlers.js"

const bots = new Map<string, Bot>()

export async function botForStore(store: Store): Promise<Bot> {
  if (!store.botTokenEncrypted || !store.botId) {
    throw new AppError(
      ERROR_CODES.BOT_TOKEN_INVALID,
      409,
      "Bot is not connected"
    )
  }
  const cacheKey = `${store.id}:${store.botId}:${store.updatedAt.getTime()}`
  const cached = bots.get(cacheKey)
  if (cached) return cached
  const token = decryptSecret(store.botTokenEncrypted)
  const botInfo = await cachedBotInfo(store)
  const bot = new Bot(token, { botInfo })
  registerBotHandlers(bot, store)
  bot.catch((error) => {
    const code = error.error instanceof GrammyError ? error.error.error_code : 0
    console.error(
      JSON.stringify({
        scope: "telegram-bot",
        code,
        updateId: error.ctx.update.update_id,
      })
    )
  })
  bots.set(cacheKey, bot)
  if (bots.size > 200) {
    const oldest = bots.keys().next().value
    if (oldest) bots.delete(oldest)
  }
  return bot
}

async function cachedBotInfo(store: Store): Promise<BotFullInfo> {
  const raw = await redis.get(`botinfo:${store.id}`)
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as BotFullInfo
      if (parsed && typeof parsed.id === "number") return parsed
    } catch {
      // Fall through to the stored bot id.
    }
  }
  const info = syntheticBotInfo(store)
  await redis.set(`botinfo:${store.id}`, JSON.stringify(info), "EX", 86_400)
  return info
}

function syntheticBotInfo(store: Store): BotFullInfo {
  const id = Number(store.botId)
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
    username: store.botUsername ?? undefined,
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
