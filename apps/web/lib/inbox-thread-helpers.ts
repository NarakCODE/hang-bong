import type { InboxMessage } from "@hangbong/contracts"

import type { BubblePosition } from "@workspace/ui/components/base/chat/bubble"
import type { Locale } from "@/lib/hangbong-types"

export interface QuotedInboxMessage {
  messageId: string
  senderLabel: string
  snippet: string
}

export function resolveBubblePosition(
  index: number,
  total: number
): BubblePosition {
  if (total <= 1) return "single"
  if (index <= 0) return "first"
  if (index >= total - 1) return "last"
  return "middle"
}

function readMetaText(
  meta: Record<string, unknown>,
  key: string
): string | null {
  const value = meta[key]
  return typeof value === "string" && value.trim() ? value.trim() : null
}

export function findMatchingThreadMessageIds(
  messages: readonly InboxMessage[],
  query: string
): string[] {
  const q = query.trim().toLowerCase()
  if (!q) return []

  const matches: string[] = []
  for (const msg of messages) {
    const meta = msg.metadata ?? {}
    const haystack = [
      msg.body,
      readMetaText(meta, "name"),
      readMetaText(meta, "title"),
      readMetaText(meta, "providerTxRef"),
    ]
      .filter((part): part is string => Boolean(part))
      .join("\n")
      .toLowerCase()

    if (haystack.includes(q)) {
      matches.push(msg.id)
    }
  }
  return matches
}

function resolveMessageSnippet(msg: InboxMessage, locale: Locale): string {
  const meta = msg.metadata ?? {}
  const shared =
    meta.sharedAttachment &&
    typeof meta.sharedAttachment === "object" &&
    !Array.isArray(meta.sharedAttachment)
      ? (meta.sharedAttachment as Record<string, unknown>)
      : null
  const sharedTitle = shared ? readMetaText(shared, "title") : null
  const raw =
    msg.body?.trim() ||
    readMetaText(meta, "name") ||
    readMetaText(meta, "title") ||
    sharedTitle ||
    ""

  if (raw) {
    const singleLine = raw.replace(/\s+/g, " ").trim()
    return singleLine.length > 120 ? `${singleLine.slice(0, 119)}…` : singleLine
  }

  if (msg.type === "image") return locale === "km" ? "រូបភាព" : "Photo"
  if (msg.type === "audio") return locale === "km" ? "សារសំឡេង" : "Voice message"
  if (msg.type === "product_card") {
    return locale === "km" ? "កាតផលិតផល" : "Product card"
  }
  if (msg.type === "payment_request") {
    return locale === "km" ? "សំណើទូទាត់ KHQR" : "KHQR payment request"
  }
  if (msg.type === "receipt") {
    return locale === "km" ? "បង្កាន់ដៃទូទាត់" : "Payment receipt"
  }
  return locale === "km" ? "សារ" : "Message"
}

export function buildQuotePreview(
  msg: InboxMessage,
  customerName: string,
  locale: Locale
): QuotedInboxMessage {
  const senderLabel =
    msg.direction === "outbound"
      ? locale === "km"
        ? "អ្នក"
        : "You"
      : customerName

  return {
    messageId: msg.id,
    senderLabel,
    snippet: resolveMessageSnippet(msg, locale),
  }
}

export function composeQuotedMessageBody(
  quote: QuotedInboxMessage | null,
  draftBody: string
): string {
  const trimmed = draftBody.trim()
  if (!quote) return trimmed
  const header = `> ${quote.senderLabel}: ${quote.snippet}`
  return trimmed ? `${header}\n${trimmed}` : header
}
