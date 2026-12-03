import {
  formatMinor,
  RESERVED_INBOX_SLASH_COMMANDS,
  type Currency,
  type InboxQuickReply,
} from "@hangbong/contracts"

import type { InboxCustomerOrderSummary } from "@/lib/api/inbox"
import type { Locale } from "@/lib/hangbong-types"
import { filterQuickReplies } from "@/lib/inbox-state"

export { RESERVED_INBOX_SLASH_COMMANDS }

export type BuiltinSlashCommandName =
  (typeof RESERVED_INBOX_SLASH_COMMANDS)[number]

export interface BuiltinSlashCommandMeta {
  name: BuiltinSlashCommandName
  usage: string
  titleEn: string
  titleKm: string
  descriptionEn: string
  descriptionKm: string
}

export const BUILTIN_SLASH_COMMANDS: readonly BuiltinSlashCommandMeta[] = [
  {
    name: "khqr",
    usage: "/khqr <amount> [note]",
    titleEn: "Request KHQR payment",
    titleKm: "ស្នើការទូទាត់ KHQR",
    descriptionEn: "Open payment dialog with prefilled amount and note",
    descriptionKm: "បើកប្រអប់ស្នើ KHQR ដោយបំពេញទឹកប្រាក់ និងកំណត់ចំណាំ",
  },
  {
    name: "item",
    usage: "/item <query>",
    titleEn: "Send product card",
    titleKm: "ផ្ញើកាតផលិតផល",
    descriptionEn: "Search store catalog and live single-store stock",
    descriptionKm: "ស្វែងរកផលិតផល និងស្តុកហាងផ្ទាល់",
  },
  {
    name: "order",
    usage: "/order <ref>",
    titleEn: "Insert order status",
    titleKm: "បញ្ចូលស្ថានភាពការបញ្ជាទិញ",
    descriptionEn: "Pick a customer order to insert its status summary",
    descriptionKm: "ជ្រើសរើសការបញ្ជាទិញដើម្បីបញ្ចូលសេចក្តីសង្ខេបស្ថានភាព",
  },
  {
    name: "km",
    usage: "/km [query]",
    titleEn: "Khmer quick reply",
    titleKm: "ចម្លើយរហ័សជាភាសាខ្មែរ",
    descriptionEn: "Filter and insert saved Khmer reply text",
    descriptionKm: "ស្វែងរក និងបញ្ចូលអត្ថបទចម្លើយជាភាសាខ្មែរ",
  },
  {
    name: "en",
    usage: "/en [query]",
    titleEn: "English quick reply",
    titleKm: "ចម្លើយរហ័សជាភាសាអង់គ្លេស",
    descriptionEn: "Filter and insert saved English reply text",
    descriptionKm: "ស្វែងរក និងបញ្ចូលអត្ថបទចម្លើយជាភាសាអង់គ្លេស",
  },
] as const

const RESERVED_SET = new Set<string>(RESERVED_INBOX_SLASH_COMMANDS)

export function normalizeSlashShortcut(raw: string): string {
  return raw.trim().toLowerCase().replace(/^\/+/, "")
}

export function isReservedSlashShortcut(raw: string): boolean {
  const normalized = normalizeSlashShortcut(raw)
  return normalized.length > 0 && RESERVED_SET.has(normalized)
}

export interface ParsedKhqrSlashArgs {
  amountInput: string
  amountValid: boolean
  currencyHint: Currency | null
  note: string
  hasArgs: boolean
}

export function parseKhqrSlashArgs(rawArgs: string): ParsedKhqrSlashArgs {
  const trimmed = rawArgs.trim()
  if (!trimmed) {
    return {
      amountInput: "",
      amountValid: false,
      currencyHint: null,
      note: "",
      hasArgs: false,
    }
  }

  const parts = /^(\S+)(?:\s+([\s\S]*))?$/.exec(trimmed)
  const rawToken = parts?.[1] ?? ""
  const note = (parts?.[2] ?? "").trim()

  let currencyHint: Currency | null = null
  let cleaned = rawToken.replaceAll(",", "")

  if (cleaned.startsWith("$")) {
    currencyHint = "USD"
    cleaned = cleaned.slice(1)
  } else if (/usd$/i.test(cleaned)) {
    currencyHint = "USD"
    cleaned = cleaned.slice(0, -3)
  } else if (cleaned.endsWith("៛")) {
    currencyHint = "KHR"
    cleaned = cleaned.slice(0, -1)
  } else if (/khr$/i.test(cleaned)) {
    currencyHint = "KHR"
    cleaned = cleaned.slice(0, -3)
  } else if (/riel$/i.test(cleaned)) {
    currencyHint = "KHR"
    cleaned = cleaned.slice(0, -4)
  }

  if (cleaned.startsWith(".")) {
    cleaned = `0${cleaned}`
  }

  const isPositiveFormat = /^(?:\d+(?:\.\d{1,2})?)$/.test(cleaned)
  if (!isPositiveFormat) {
    return {
      amountInput: "",
      amountValid: false,
      currencyHint: null,
      note,
      hasArgs: true,
    }
  }

  const numeric = Number(cleaned)
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return {
      amountInput: "",
      amountValid: false,
      currencyHint: null,
      note,
      hasArgs: true,
    }
  }

  const hasDecimal = cleaned.includes(".")
  if (hasDecimal) {
    if (currencyHint === "KHR") {
      return {
        amountInput: "",
        amountValid: false,
        currencyHint: null,
        note,
        hasArgs: true,
      }
    }
    currencyHint = "USD"
  }

  return {
    amountInput: cleaned,
    amountValid: true,
    currencyHint,
    note,
    hasArgs: true,
  }
}

export type ParsedInboxSlashInput =
  | { active: false }
  | { active: true; mode: "root"; query: "" }
  | { active: true; mode: "command_search"; query: string }
  | ({ active: true; mode: "khqr" } & ParsedKhqrSlashArgs)
  | { active: true; mode: "item"; query: string }
  | { active: true; mode: "order"; query: string }
  | {
      active: true
      mode: "lang_quick_reply"
      lang: "km" | "en"
      query: string
    }

export function parseInboxSlashInput(draftText: string): ParsedInboxSlashInput {
  if (!draftText.startsWith("/")) return { active: false }
  if (draftText.includes("\n") || draftText.includes("\r")) {
    return { active: false }
  }

  const body = draftText.slice(1)
  if (body.length === 0) {
    return { active: true, mode: "root", query: "" }
  }

  const wsIdx = body.search(/\s/)
  if (wsIdx === -1) {
    return {
      active: true,
      mode: "command_search",
      query: body.toLowerCase(),
    }
  }

  const commandToken = body.slice(0, wsIdx).toLowerCase()
  const rest = body.slice(wsIdx + 1).trim()

  if (commandToken === "khqr") {
    return {
      active: true,
      mode: "khqr",
      ...parseKhqrSlashArgs(rest),
    }
  }
  if (commandToken === "item") {
    return { active: true, mode: "item", query: rest }
  }
  if (commandToken === "order") {
    return { active: true, mode: "order", query: rest }
  }
  if (commandToken === "km" || commandToken === "en") {
    return {
      active: true,
      mode: "lang_quick_reply",
      lang: commandToken,
      query: rest,
    }
  }

  return { active: false }
}

export function filterBuiltinSlashCommands(
  query: string,
  options?: { khqrEnabled?: boolean }
): BuiltinSlashCommandMeta[] {
  const q = query.trim().toLowerCase()
  const khqrEnabled = options?.khqrEnabled ?? true

  return BUILTIN_SLASH_COMMANDS.filter((cmd) => {
    if (cmd.name === "khqr" && !khqrEnabled) return false
    if (!q) return true
    return (
      cmd.name.includes(q) ||
      cmd.titleEn.toLowerCase().includes(q) ||
      cmd.descriptionEn.toLowerCase().includes(q)
    )
  })
}

export function filterQuickRepliesForLanguage(
  replies: readonly InboxQuickReply[],
  query: string,
  lang: "km" | "en"
): InboxQuickReply[] {
  const withLanguageBody = replies.filter((reply) =>
    lang === "km"
      ? reply.bodyKm.trim().length > 0
      : reply.bodyEn.trim().length > 0
  )
  return filterQuickReplies(withLanguageBody, query)
}

export function filterCustomerOrdersForSlash(
  orders: readonly InboxCustomerOrderSummary[],
  query: string,
  limit = 6
): InboxCustomerOrderSummary[] {
  const q = query.trim().replace(/^#+/, "").toLowerCase()
  if (!q) return orders.slice(0, limit)

  const matched = orders.filter((order) => {
    const cleanNum = order.orderNumber.replace(/^#+/, "").toLowerCase()
    return (
      cleanNum.includes(q) ||
      order.status.toLowerCase().replaceAll("_", " ").includes(q)
    )
  })

  matched.sort((a, b) => {
    const aExact = a.orderNumber.replace(/^#+/, "").toLowerCase().startsWith(q)
      ? 0
      : 1
    const bExact = b.orderNumber.replace(/^#+/, "").toLowerCase().startsWith(q)
      ? 0
      : 1
    return aExact - bExact
  })

  return matched.slice(0, limit)
}

const ORDER_STATUS_LABELS: Record<string, { en: string; km: string }> = {
  pending_payment: {
    en: "Pending payment",
    km: "រង់ចាំការទូទាត់",
  },
  awaiting_verification: {
    en: "Awaiting payment verification",
    km: "រង់ចាំការផ្ទៀងផ្ទាត់ការទូទាត់",
  },
  paid: {
    en: "Paid",
    km: "បានបង់ប្រាក់",
  },
  preparing: {
    en: "Preparing",
    km: "កំពុងរៀបចំ",
  },
  shipped: {
    en: "Out for delivery",
    km: "កំពុងដឹកជញ្ជូន",
  },
  completed: {
    en: "Completed",
    km: "បានបញ្ចប់",
  },
  rejected: {
    en: "Payment rejected",
    km: "ការទូទាត់ត្រូវបានបដិសេធ",
  },
  cancelled: {
    en: "Cancelled",
    km: "បានបោះបង់",
  },
  expired: {
    en: "Expired",
    km: "ផុតកំណត់",
  },
}

export function getOrderStatusLabel(status: string, locale: Locale): string {
  const entry = ORDER_STATUS_LABELS[status]
  if (entry) return locale === "km" ? entry.km : entry.en
  return status.replaceAll("_", " ")
}

export function formatOrderStatusSummary(
  order: InboxCustomerOrderSummary,
  locale: Locale
): string {
  const cleanNumber = order.orderNumber.replace(/^#+/, "")
  const currency: Currency = order.currency === "KHR" ? "KHR" : "USD"
  const amountLabel = formatMinor(order.totalMinor, currency)
  const statusLabel = getOrderStatusLabel(order.status, locale)

  if (locale === "km") {
    return `ការបញ្ជាទិញ #${cleanNumber} — ${statusLabel} (${amountLabel})`
  }
  return `Order #${cleanNumber} — ${statusLabel} (${amountLabel})`
}
