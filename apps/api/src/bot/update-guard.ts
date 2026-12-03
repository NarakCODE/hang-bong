import type { Bot } from "grammy"
import type { Update } from "grammy/types"

import { redis } from "../lib/redis.js"

import {
  classifyTelegramUpdate,
  createWebhookUpdateGuard,
  decideBacklogAction,
  isExpiredCallbackError,
  type UpdateGuardDecision,
} from "./update-guard-pure.js"

export { classifyTelegramUpdate, decideBacklogAction, isExpiredCallbackError }

const UPDATE_DEDUPE_TTL_SECONDS = 86_400
const LATEST_UPDATE_TTL_SECONDS = 120

const SET_IF_GREATER_LUA = `
local prev = tonumber(redis.call('get', KEYS[1]) or '0')
local nextId = tonumber(ARGV[1])
if nextId > prev then
  redis.call('set', KEYS[1], ARGV[1], 'EX', ARGV[2])
  return 1
end
return 0
`

async function markFirstSeenUpdate(
  storeId: string,
  updateId: number
): Promise<boolean> {
  const dedupeKey = `tgupd:${storeId}:${updateId}`
  const firstSeen = await redis
    .set(dedupeKey, "1", "EX", UPDATE_DEDUPE_TTL_SECONDS, "NX")
    .catch(() => "OK")
  return firstSeen === "OK"
}

async function recordLatestUpdateId(
  storeId: string,
  chatId: number,
  updateId: number
): Promise<boolean> {
  const latestKey = `botlatest:${storeId}:${chatId}`
  const isGreatest = await redis
    .eval(
      SET_IF_GREATER_LUA,
      1,
      latestKey,
      String(updateId),
      String(LATEST_UPDATE_TTL_SECONDS)
    )
    .catch(() => 1)
  return Number(isGreatest) === 1
}

const guardUpdate = createWebhookUpdateGuard({
  markFirstSeenUpdate,
  recordLatestUpdateId,
})

export async function guardIncomingWebhookUpdate(input: {
  storeId: string
  bot: Bot
  update: Update
}): Promise<UpdateGuardDecision> {
  const { storeId, bot, update } = input
  return guardUpdate({
    storeId,
    update,
    onDebouncedUpdate: (debouncedUpdate) => {
      void bot.handleUpdate(debouncedUpdate).catch((error) => {
        console.error(
          JSON.stringify({
            scope: "telegram-bot-debounce",
            storeId,
            updateId: debouncedUpdate.update_id,
            message: error instanceof Error ? error.message : "Debounce error",
          })
        )
      })
    },
  })
}
