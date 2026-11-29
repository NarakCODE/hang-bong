import type { Bot } from "grammy"
import type { Update } from "grammy/types"

import { redis } from "../lib/redis.js"

import {
  classifyTelegramUpdate,
  decideBacklogAction,
  isExpiredCallbackError,
} from "./update-guard-pure.js"

export { classifyTelegramUpdate, decideBacklogAction, isExpiredCallbackError }

const UPDATE_DEDUPE_TTL_SECONDS = 86_400
const LATEST_UPDATE_TTL_SECONDS = 120
const BACKLOG_IDLE_DEBOUNCE_MS = 1_000

const SET_IF_GREATER_LUA = `
local prev = tonumber(redis.call('get', KEYS[1]) or '0')
local nextId = tonumber(ARGV[1])
if nextId > prev then
  redis.call('set', KEYS[1], ARGV[1], 'EX', ARGV[2])
  return 1
end
return 0
`

type PendingDebounceEntry = {
  update: Update
  timer: ReturnType<typeof setTimeout>
}

const pendingByChat = new Map<string, PendingDebounceEntry>()

function chatKey(storeId: string, chatId: number): string {
  return `${storeId}:${chatId}`
}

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

export async function guardIncomingWebhookUpdate(input: {
  storeId: string
  bot: Bot
  update: Update
}): Promise<"handled_immediately" | "skip_duplicate" | "queued_debounce"> {
  const { storeId, bot, update } = input
  if (!(await markFirstSeenUpdate(storeId, update.update_id))) {
    return "skip_duplicate"
  }

  const classified = classifyTelegramUpdate(update)
  if (
    !classified.isPrivate ||
    classified.chatId === null ||
    classified.kind === "photo_slip" ||
    classified.kind === "staff_decision" ||
    classified.kind === "other"
  ) {
    return "handled_immediately"
  }

  const key = chatKey(storeId, classified.chatId)
  const isLatest = await recordLatestUpdateId(
    storeId,
    classified.chatId,
    update.update_id
  )
  if (!isLatest && classified.kind === "message") {
    return "skip_duplicate"
  }

  const action = decideBacklogAction(classified)
  const existing = pendingByChat.get(key)

  if (action === "debounce") {
    if (existing) {
      clearTimeout(existing.timer)
    }
    const nextUpdate =
      existing && existing.update.update_id > update.update_id
        ? existing.update
        : update
    const timer = setTimeout(() => {
      const current = pendingByChat.get(key)
      if (!current || current.timer !== timer) return
      pendingByChat.delete(key)
      void bot.handleUpdate(current.update).catch((error) => {
        console.error(
          JSON.stringify({
            scope: "telegram-bot-debounce",
            storeId,
            updateId: current.update.update_id,
            message: error instanceof Error ? error.message : "Debounce error",
          })
        )
      })
    }, BACKLOG_IDLE_DEBOUNCE_MS)
    timer.unref?.()
    pendingByChat.set(key, { update: nextUpdate, timer })
    return "queued_debounce"
  }

  if (existing && classified.kind === "message") {
    clearTimeout(existing.timer)
    pendingByChat.delete(key)
  }

  return "handled_immediately"
}
