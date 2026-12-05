import { GrammyError } from "grammy"
import type { Update } from "grammy/types"

const BACKLOG_DEBOUNCE_MIN_AGE_SECONDS = 3
const DEFAULT_BACKLOG_IDLE_DEBOUNCE_MS = 1_000

export type UpdateKind =
  | "photo_slip"
  | "staff_decision"
  | "callback"
  | "command"
  | "message"
  | "other"

export type ClassifiedUpdate = {
  kind: UpdateKind
  chatId: number | null
  isPrivate: boolean
  ageSec: number | null
}

export type UpdateGuardDecision =
  | "handled_immediately"
  | "skip_duplicate"
  | "queued_debounce"

export type UpdateGuardDeps = {
  markFirstSeenUpdate: (storeId: string, updateId: number) => Promise<boolean>
  recordLatestUpdateId: (
    storeId: string,
    chatId: number,
    updateId: number
  ) => Promise<boolean>
  debounceMs?: number
  nowSec?: () => number
}

export function classifyTelegramUpdate(
  update: Update,
  nowSec = Math.floor(Date.now() / 1000)
): ClassifiedUpdate {
  const msg = update.message ?? update.edited_message
  if (msg) {
    const isPrivate = msg.chat.type === "private"
    const hasPhoto = Boolean(msg.photo && msg.photo.length > 0)
    const trimmedText = typeof msg.text === "string" ? msg.text.trim() : ""
    const kind: UpdateKind = hasPhoto
      ? "photo_slip"
      : trimmedText.startsWith("/")
        ? "command"
        : "message"
    return {
      kind,
      chatId: msg.chat.id,
      isPrivate,
      ageSec: Math.max(0, nowSec - msg.date),
    }
  }
  const cb = update.callback_query
  if (cb) {
    const data = cb.data ?? ""
    const chat = cb.message?.chat
    const isStaffDecision =
      data.startsWith("ord:approve:") || data.startsWith("ord:reject:")
    return {
      kind: isStaffDecision ? "staff_decision" : "callback",
      chatId: chat?.id ?? cb.from.id,
      isPrivate: chat ? chat.type === "private" : true,
      ageSec: null,
    }
  }
  return {
    kind: "other",
    chatId: null,
    isPrivate: false,
    ageSec: null,
  }
}

export function decideBacklogAction(input: {
  kind: UpdateKind
  ageSec: number | null
}): "process" | "debounce" {
  if (input.kind !== "command" || input.ageSec === null) {
    return "process"
  }
  if (input.ageSec > BACKLOG_DEBOUNCE_MIN_AGE_SECONDS) {
    return "debounce"
  }
  return "process"
}

type PendingDebounceEntry = {
  update: Update
  timer: ReturnType<typeof setTimeout>
  onFlush: (update: Update) => void
}

/**
 * Deduplicates exact Telegram update IDs for all updates while limiting
 * latest-only/backlog debouncing to private bot `/commands`.
 */
export function createWebhookUpdateGuard(deps: UpdateGuardDeps) {
  const pendingByChat = new Map<string, PendingDebounceEntry>()
  const debounceMs = deps.debounceMs ?? DEFAULT_BACKLOG_IDLE_DEBOUNCE_MS

  return async function guardUpdate(input: {
    storeId: string
    update: Update
    onDebouncedUpdate: (update: Update) => void
  }): Promise<UpdateGuardDecision> {
    const { storeId, update, onDebouncedUpdate } = input
    if (!(await deps.markFirstSeenUpdate(storeId, update.update_id))) {
      return "skip_duplicate"
    }

    const nowSec = deps.nowSec ? deps.nowSec() : Math.floor(Date.now() / 1000)
    const classified = classifyTelegramUpdate(update, nowSec)
    if (
      !classified.isPrivate ||
      classified.chatId === null ||
      classified.kind === "photo_slip" ||
      classified.kind === "staff_decision" ||
      classified.kind === "message" ||
      classified.kind === "other"
    ) {
      return "handled_immediately"
    }

    const key = `${storeId}:${classified.chatId}`
    const isLatest = await deps.recordLatestUpdateId(
      storeId,
      classified.chatId,
      update.update_id
    )
    if (classified.kind === "callback") {
      return "handled_immediately"
    }

    if (!isLatest) {
      return "skip_duplicate"
    }

    const action = decideBacklogAction(classified)
    const existing = pendingByChat.get(key)

    if (action === "debounce") {
      if (existing) {
        clearTimeout(existing.timer)
      }
      const keepExisting =
        existing !== undefined && existing.update.update_id > update.update_id
      const nextUpdate = keepExisting ? existing.update : update
      const nextFlush = keepExisting ? existing.onFlush : onDebouncedUpdate
      const timer = setTimeout(() => {
        const current = pendingByChat.get(key)
        if (!current || current.timer !== timer) return
        pendingByChat.delete(key)
        current.onFlush(current.update)
      }, debounceMs)
      timer.unref?.()
      pendingByChat.set(key, {
        update: nextUpdate,
        timer,
        onFlush: nextFlush,
      })
      return "queued_debounce"
    }

    if (existing) {
      clearTimeout(existing.timer)
      pendingByChat.delete(key)
    }

    return "handled_immediately"
  }
}

export function isExpiredCallbackError(error: unknown): boolean {
  if (!(error instanceof GrammyError) || error.error_code !== 400) return false
  const desc = error.description.toLowerCase()
  return (
    desc.includes("query is too old") ||
    desc.includes("query_id_invalid") ||
    desc.includes("response timeout expired")
  )
}

export type TelegramWebhookLane = "interactive_fast" | "durable_inbox"

export function decideTelegramWebhookLane(input: {
  update: Update
  durableInboundEnabled: boolean
  nowSec?: number
}): TelegramWebhookLane {
  if (!input.durableInboundEnabled) {
    return "interactive_fast"
  }
  const classified = classifyTelegramUpdate(input.update, input.nowSec)
  if (!classified.isPrivate || classified.chatId === null) {
    return "interactive_fast"
  }
  if (classified.kind === "message" || classified.kind === "photo_slip") {
    return "durable_inbox"
  }
  return "interactive_fast"
}
