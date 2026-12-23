import type { ChipTone } from "@/lib/chip-color"
import type {
  BroadcastAudienceInput,
  BroadcastAudienceMode,
  BroadcastStatus,
} from "@hangbong/contracts"

export const STATUS_BADGE: Record<
  BroadcastStatus,
  { label: string; labelKm: string; type: ChipTone }
> = {
  scheduled: { label: "Scheduled", labelKm: "បានកំណត់ពេល", type: "amber" },
  queued: { label: "Queued", labelKm: "ក្នុងជួររង់ចាំ", type: "amber" },
  sending: { label: "Sending", labelKm: "កំពុងផ្ញើ", type: "blue" },
  completed: { label: "Completed", labelKm: "បានបញ្ចប់", type: "green" },
  failed: { label: "Failed", labelKm: "បរាជ័យ", type: "red" },
}

export const RECIPIENT_BADGE: Record<
  string,
  { label: string; labelKm: string; type: ChipTone }
> = {
  pending: { label: "Pending", labelKm: "កំពុងរង់ចាំ", type: "amber" },
  sent: { label: "Sent", labelKm: "បានផ្ញើ", type: "green" },
  failed: { label: "Failed", labelKm: "បរាជ័យ", type: "red" },
}

export const AUDIENCE_LABELS: Record<
  BroadcastAudienceMode,
  { title: string; titleKm: string; description: string; descriptionKm: string }
> = {
  all_telegram: {
    title: "All Telegram contacts",
    titleKm: "ទំនាក់ទំនង Telegram ទាំងអស់",
    description: "Every active customer reachable through your Telegram bot.",
    descriptionKm: "អតិថិជនសកម្មទាំងអស់ដែលអាចទទួលសារតាមបូត Telegram បាន។",
  },
  labels: {
    title: "Customers with labels",
    titleKm: "អតិថិជនតាមស្លាក",
    description: "Customers tagged with any of the included labels below.",
    descriptionKm: "អតិថិជនដែលមានស្លាកណាមួយក្នុងបញ្ជីខាងក្រោម។",
  },
  leads_no_orders: {
    title: "Leads with no orders",
    titleKm: "អ្នកទាក់ទងមិនទាន់ទិញ",
    description: "Contacts who started your bot and have not ordered yet.",
    descriptionKm: "អ្នកដែលបានចុច /start ប៉ុន្តែមិនទាន់បានបញ្ជាទិញ។",
  },
  repeat_buyers: {
    title: "Repeat buyers",
    titleKm: "អតិថិជនទិញម្តងទៀត",
    description: "Customers with at least 2 paid orders.",
    descriptionKm: "អតិថិជនដែលបានទូទាត់ការបញ្ជាទិញយ៉ាងតិច 2 ដង។",
  },
}

const enPluralRules = new Intl.PluralRules("en-US")

export function formatBroadcastNumber(value: number, isKm = false): string {
  return new Intl.NumberFormat(isKm ? "km-KH" : "en-US").format(value)
}

export function formatCustomerCount(count: number, isKm = false): string {
  const formatted = formatBroadcastNumber(count, isKm)
  if (isKm) return `${formatted} អតិថិជន`
  return enPluralRules.select(count) === "one"
    ? `${formatted} customer`
    : `${formatted} customers`
}

export function formatBroadcastDateTime(
  iso: string | null | undefined,
  isKm = false
): string {
  if (!iso) return "—"
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return "—"
  return new Intl.DateTimeFormat(isKm ? "km-KH" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts))
}

export function toDateTimeLocalInput(iso: string | null | undefined): string {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** The same audience always gives the same key, whatever order labels were picked in. */
export function broadcastAudienceKey(audience: BroadcastAudienceInput): string {
  return JSON.stringify({
    audienceMode: audience.audienceMode,
    includeLabelIds: [...new Set(audience.includeLabelIds)].sort(),
    excludeLabelIds: [...new Set(audience.excludeLabelIds)].sort(),
  } satisfies BroadcastAudienceInput)
}

/** Puts `token` at the cursor, spaced from the word before it. */
export function insertAtSelection(
  text: string,
  token: string,
  start = text.length,
  end = start
): { text: string; caret: number } {
  const before = text.slice(0, start)
  const inserted = before && !/\s$/.test(before) ? ` ${token}` : token
  return {
    text: before + inserted + text.slice(end),
    caret: before.length + inserted.length,
  }
}

export interface BroadcastFormErrors {
  title?: string
  audience?: string
  messageText?: string
  photoUrl?: string
  scheduledLocal?: string
  ctaLabel?: string
  ctaUrl?: string
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

export function validateBroadcastForm(input: {
  title: string
  audienceMode: BroadcastAudienceMode
  includeLabelIds: readonly string[]
  recipientCount: number | null
  messageText: string
  maxMessageChars: number
  photoUrl: string
  scheduledLocal: string
  ctaLabel: string
  ctaUrl: string
  isKm?: boolean
  /** The link button is switched on, so it needs both a label and a link. */
  buttonRequired?: boolean
  /** A send time must be set. Any time that is set must be in the future. */
  scheduleRequired?: boolean
  nowMs?: number
}): BroadcastFormErrors {
  const errors: BroadcastFormErrors = {}
  const km = Boolean(input.isKm)
  const nowMs = input.nowMs ?? Date.now()
  const maxFormatted = formatBroadcastNumber(input.maxMessageChars, km)

  if (!input.title.trim()) {
    errors.title = km ? "បញ្ចូលឈ្មោះសារជាក្រុម។" : "Add a broadcast name."
  }

  if (input.audienceMode === "labels" && input.includeLabelIds.length === 0) {
    errors.audience = km
      ? "ជ្រើសរើសស្លាកយ៉ាងតិច 1 ដើម្បីកំណត់អ្នកទទួល។"
      : "Select at least one label to choose recipients."
  } else if (input.recipientCount === 0) {
    errors.audience = km
      ? "គ្មានអតិថិជន Telegram ត្រូវគ្នានឹងក្រុមនេះទេ។ សាកល្បងកែតម្រងអ្នកទទួល។"
      : "No Telegram customers match this audience. Adjust the filters to continue."
  }

  const trimmedMessage = input.messageText.trim()
  if (!trimmedMessage) {
    errors.messageText = km ? "បញ្ចូលខ្លឹមសារសារ។" : "Write a message to send."
  } else if (trimmedMessage.length > input.maxMessageChars) {
    errors.messageText = km
      ? `កាត់សារឱ្យនៅ ${maxFormatted} តួអក្សរ ឬតិចជាងនេះ។`
      : `Shorten the message to ${maxFormatted} characters or fewer.`
  }

  const trimmedPhoto = input.photoUrl.trim()
  if (trimmedPhoto && !isValidHttpUrl(trimmedPhoto)) {
    errors.photoUrl = km
      ? "ប្រើតំណដែលចាប់ផ្តើមដោយ http:// ឬ https://។"
      : "Enter a link starting with http:// or https://."
  }

  const trimmedScheduled = input.scheduledLocal.trim()
  if (!trimmedScheduled) {
    if (input.scheduleRequired) {
      errors.scheduledLocal = km
        ? "ជ្រើសរើសកាលបរិច្ឆេទ និងម៉ោងនាពេលអនាគត។"
        : "Pick a future date and time."
    }
  } else {
    const parsed = new Date(trimmedScheduled)
    if (Number.isNaN(parsed.getTime())) {
      errors.scheduledLocal = km
        ? "ជ្រើសរើសកាលបរិច្ឆេទ និងម៉ោងដែលត្រឹមត្រូវ។"
        : "Enter a valid date and time."
    } else if (parsed.getTime() <= nowMs + 10_000) {
      errors.scheduledLocal = km
        ? "ជ្រើសរើសម៉ោងផ្ញើដែលនៅពេលអនាគត។"
        : "Pick a time in the future."
    }
  }

  const trimmedCtaLabel = input.ctaLabel.trim()
  const trimmedCtaUrl = input.ctaUrl.trim()
  if ((trimmedCtaUrl || input.buttonRequired) && !trimmedCtaLabel) {
    errors.ctaLabel = km
      ? "បន្ថែមអក្សរលើប៊ូតុងសម្រាប់តំណនេះ។"
      : "Add a button label to go with this link."
  }
  if ((trimmedCtaLabel || input.buttonRequired) && !trimmedCtaUrl) {
    errors.ctaUrl = km
      ? "បន្ថែមតំណសម្រាប់ប៊ូតុងនេះ។"
      : "Add a button link to go with this label."
  } else if (trimmedCtaUrl && !isValidHttpUrl(trimmedCtaUrl)) {
    errors.ctaUrl = km
      ? "ប្រើតំណដែលចាប់ផ្តើមដោយ http:// ឬ https://។"
      : "Enter a link starting with http:// or https://."
  }

  return errors
}
