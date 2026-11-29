import { GrammyError } from "grammy"
import type { Update } from "grammy/types"

const BACKLOG_DEBOUNCE_MIN_AGE_SECONDS = 3

export type UpdateKind =
  | "photo_slip"
  | "staff_decision"
  | "callback"
  | "message"
  | "other"

export type ClassifiedUpdate = {
  kind: UpdateKind
  chatId: number | null
  isPrivate: boolean
  ageSec: number | null
}

export function classifyTelegramUpdate(
  update: Update,
  nowSec = Math.floor(Date.now() / 1000)
): ClassifiedUpdate {
  const msg = update.message ?? update.edited_message
  if (msg) {
    const isPrivate = msg.chat.type === "private"
    const hasPhoto = Boolean(msg.photo && msg.photo.length > 0)
    return {
      kind: hasPhoto ? "photo_slip" : "message",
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
  if (input.kind !== "message" || input.ageSec === null) {
    return "process"
  }
  if (input.ageSec > BACKLOG_DEBOUNCE_MIN_AGE_SECONDS) {
    return "debounce"
  }
  return "process"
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
