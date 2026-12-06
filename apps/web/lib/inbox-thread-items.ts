import type { InboxMessage } from "@hangbong/contracts"

import type { Locale } from "@/lib/hangbong-types"

const GROUP_GAP_MS = 5 * 60 * 1000

export type ThreadEventTone = "neutral" | "amber" | "green"
export type ThreadMessageSenderType = "human" | "ai" | "system"

export function getMessageSenderType(
  msg: Pick<InboxMessage, "direction" | "metadata">
): ThreadMessageSenderType {
  const raw = msg.metadata?.senderType
  if (raw === "ai") return "ai"
  if (raw === "system" || msg.direction === "system") return "system"
  return "human"
}

export function isAiAuthoredMessage(
  msg: Pick<InboxMessage, "metadata">
): boolean {
  return msg.metadata?.senderType === "ai"
}

export function isAiNeedsHumanMessage(
  msg: Pick<InboxMessage, "metadata">
): boolean {
  return msg.metadata?.needsHuman === true
}

export type ThreadRenderItem =
  | {
      kind: "date_marker"
      key: string
      label: string
    }
  | {
      kind: "unread_marker"
      key: string
    }
  | {
      kind: "event_marker"
      key: string
      tone: ThreadEventTone
      label: string
      timestampIso?: string
    }
  | {
      kind: "message_group"
      key: string
      direction: "inbound" | "outbound" | "system"
      senderUserId: string | null
      senderType: ThreadMessageSenderType
      messages: InboxMessage[]
    }

function toLocalDayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function isRichCardMessage(
  msg: Pick<InboxMessage, "type">
): boolean {
  return (
    msg.type === "product_card" ||
    msg.type === "payment_request" ||
    msg.type === "receipt"
  )
}

export function classifySystemEventTone(body: string | null): ThreadEventTone {
  const text = (body ?? "").toLowerCase()
  if (
    text.includes("paused") ||
    text.includes("handover") ||
    text.includes("takeover") ||
    text.includes("resumed") ||
    text.includes("ផ្អាក")
  ) {
    return "amber"
  }
  if (
    text.includes("verified") ||
    text.includes("confirmed") ||
    text.includes("paid") ||
    text.includes("receipt") ||
    text.includes("ផ្ទៀងផ្ទាត់")
  ) {
    return "green"
  }
  return "neutral"
}

export function formatThreadDateLabel(
  iso: string,
  locale: Locale,
  nowMs: number | null
): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""

  if (nowMs !== null) {
    const today = new Date(nowMs)
    const targetKey = toLocalDayKey(date)
    if (targetKey === toLocalDayKey(today)) {
      return locale === "km" ? "ថ្ងៃនេះ" : "Today"
    }
    const yesterday = new Date(today)
    yesterday.setDate(today.getDate() - 1)
    if (targetKey === toLocalDayKey(yesterday)) {
      return locale === "km" ? "ម្សិលមិញ" : "Yesterday"
    }
    if (date.getFullYear() === today.getFullYear()) {
      return date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    }
  }

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

export function buildThreadRenderItems(input: {
  messages: readonly InboxMessage[]
  locale: Locale
  nowMs: number | null
  unreadAfterSeq?: number | null
  automationPausedAt?: string | null
}): ThreadRenderItem[] {
  const { messages, locale, nowMs, unreadAfterSeq, automationPausedAt } = input
  if (messages.length === 0) return []

  const pausedMs = automationPausedAt ? Date.parse(automationPausedAt) : Number.NaN
  const hasExplicitHandoverEvent = messages.some(
    (msg) =>
      msg.direction === "system" &&
      !isRichCardMessage(msg) &&
      classifySystemEventTone(msg.body) === "amber"
  )
  let handoverInserted =
    !automationPausedAt || Number.isNaN(pausedMs) || hasExplicitHandoverEvent

  const maybeMakeHandoverItem = (): ThreadRenderItem => ({
    kind: "event_marker",
    key: "event-handover-paused",
    tone: "amber",
    label:
      locale === "km"
        ? "ផ្អាកបូត — បុគ្គលិកកំពុងឆ្លើយតប"
        : "Bot paused — human takeover",
    timestampIso: automationPausedAt ?? undefined,
  })

  const items: ThreadRenderItem[] = []
  let lastDayKey: string | null = null
  let unreadInserted = false
  let currentGroup: Extract<ThreadRenderItem, { kind: "message_group" }> | null =
    null
  let lastGroupMsgMs: number | null = null

  const flushGroup = () => {
    if (currentGroup) {
      items.push(currentGroup)
      currentGroup = null
      lastGroupMsgMs = null
    }
  }

  for (const msg of messages) {
    const msgMs = Date.parse(msg.createdAt)
    const msgDate = Number.isNaN(msgMs) ? null : new Date(msgMs)
    const dayKey = msgDate ? toLocalDayKey(msgDate) : null

    if (!handoverInserted && !Number.isNaN(msgMs) && msgMs >= pausedMs) {
      flushGroup()
      items.push(maybeMakeHandoverItem())
      handoverInserted = true
    }

    if (dayKey && dayKey !== lastDayKey) {
      flushGroup()
      items.push({
        kind: "date_marker",
        key: `date-${dayKey}`,
        label: formatThreadDateLabel(msg.createdAt, locale, nowMs),
      })
      lastDayKey = dayKey
    }

    if (
      !unreadInserted &&
      unreadAfterSeq !== null &&
      unreadAfterSeq !== undefined &&
      unreadAfterSeq > 0 &&
      msg.direction === "inbound" &&
      msg.seq > unreadAfterSeq
    ) {
      flushGroup()
      items.push({
        kind: "unread_marker",
        key: `unread-${msg.seq}`,
      })
      unreadInserted = true
    }

    const richCard = isRichCardMessage(msg)
    if (msg.direction === "system" && !richCard) {
      flushGroup()
      items.push({
        kind: "event_marker",
        key: `event-${msg.id}`,
        tone: classifySystemEventTone(msg.body),
        label: msg.body?.trim() || "System update",
        timestampIso: msg.createdAt,
      })
      continue
    }

    const msgSenderId = msg.senderUserId ?? null
    const msgSenderType = getMessageSenderType(msg)
    const canJoinCurrent =
      !richCard &&
      currentGroup !== null &&
      currentGroup.messages.length > 0 &&
      !isRichCardMessage(currentGroup.messages[currentGroup.messages.length - 1]!) &&
      currentGroup.direction === msg.direction &&
      currentGroup.senderUserId === msgSenderId &&
      currentGroup.senderType === msgSenderType &&
      lastGroupMsgMs !== null &&
      !Number.isNaN(msgMs) &&
      msgMs - lastGroupMsgMs <= GROUP_GAP_MS

    if (canJoinCurrent && currentGroup) {
      currentGroup.messages.push(msg)
      lastGroupMsgMs = Number.isNaN(msgMs) ? null : msgMs
      continue
    }

    flushGroup()
    currentGroup = {
      kind: "message_group",
      key: `group-${msg.id}`,
      direction: msg.direction,
      senderUserId: msgSenderId,
      senderType: msgSenderType,
      messages: [msg],
    }
    lastGroupMsgMs = Number.isNaN(msgMs) ? null : msgMs
  }

  flushGroup()

  if (!handoverInserted) {
    items.push(maybeMakeHandoverItem())
  }

  return items
}
