import { readMessageReactions } from "@hangbong/contracts"

export type QuickInboxReaction = {
  key: string
  emoji: string
  label: string
  labelKm: string
}

export type AggregatedInboxReaction = {
  key: string
  emoji: string
  count: number
  staffReacted: boolean
  customerReacted: boolean
  label: string
}

const fromCodePoints = (...codes: number[]): string =>
  String.fromCodePoint(...codes)

export function normalizeReactionEmoji(emoji: string): string {
  return emoji.trim().replace(/\uFE0F/g, "")
}

export const QUICK_INBOX_REACTIONS: readonly QuickInboxReaction[] = [
  {
    key: "1f44d",
    emoji: fromCodePoints(0x1f44d),
    label: "Thumbs up",
    labelKm: "ពេញចិត្ត",
  },
  {
    key: "2764",
    emoji: fromCodePoints(0x2764),
    label: "Love",
    labelKm: "ស្រឡាញ់",
  },
  {
    key: "1f525",
    emoji: fromCodePoints(0x1f525),
    label: "Fire",
    labelKm: "អស្ចារ្យ",
  },
  {
    key: "1f602",
    emoji: fromCodePoints(0x1f602),
    label: "Haha",
    labelKm: "សើច",
  },
  {
    key: "1f62e",
    emoji: fromCodePoints(0x1f62e),
    label: "Wow",
    labelKm: "ភ្ញាក់ផ្អើល",
  },
  {
    key: "1f64f",
    emoji: fromCodePoints(0x1f64f),
    label: "Thanks",
    labelKm: "អរគុណ",
  },
  {
    key: "1f389",
    emoji: fromCodePoints(0x1f389),
    label: "Celebrate",
    labelKm: "អបអរ",
  },
] as const

const REACTION_LABEL_BY_NORMALIZED = new Map(
  QUICK_INBOX_REACTIONS.map((item) => [
    normalizeReactionEmoji(item.emoji),
    item,
  ])
)

export function resolveReactionLabel(
  emoji: string,
  locale: "en" | "km" = "en"
): string {
  const known = REACTION_LABEL_BY_NORMALIZED.get(normalizeReactionEmoji(emoji))
  if (!known) return emoji
  return locale === "km" ? known.labelKm : known.label
}

export function getStaffSelectedReaction(
  metadata: Record<string, unknown> | null | undefined
): string | null {
  const entries = readMessageReactions(metadata)
  const staffEntry = entries.find((entry) => entry.actor === "staff")
  return staffEntry ? staffEntry.emoji : null
}

export function resolveNextStaffReaction(
  metadata: Record<string, unknown> | null | undefined,
  targetEmoji: string
): string | null {
  const current = getStaffSelectedReaction(metadata)
  if (
    current &&
    normalizeReactionEmoji(current) === normalizeReactionEmoji(targetEmoji)
  ) {
    return null
  }
  return targetEmoji
}

export function aggregateMessageReactions(
  metadata: Record<string, unknown> | null | undefined,
  locale: "en" | "km" = "en"
): AggregatedInboxReaction[] {
  const entries = readMessageReactions(metadata)
  if (entries.length === 0) return []

  const groups = new Map<
    string,
    {
      emoji: string
      staffReacted: boolean
      customerReacted: boolean
    }
  >()

  for (const entry of entries) {
    const key = normalizeReactionEmoji(entry.emoji)
    if (!key) continue
    const existing = groups.get(key)
    if (existing) {
      if (entry.actor === "staff") existing.staffReacted = true
      if (entry.actor === "customer") existing.customerReacted = true
      continue
    }
    groups.set(key, {
      emoji: entry.emoji,
      staffReacted: entry.actor === "staff",
      customerReacted: entry.actor === "customer",
    })
  }

  const aggregated: AggregatedInboxReaction[] = []
  for (const [key, item] of groups.entries()) {
    const count =
      (item.staffReacted ? 1 : 0) + (item.customerReacted ? 1 : 0)
    const labelName = resolveReactionLabel(item.emoji, locale)
    aggregated.push({
      key,
      emoji: item.emoji,
      count,
      staffReacted: item.staffReacted,
      customerReacted: item.customerReacted,
      label: `${labelName}, ${count}`,
    })
  }
  return aggregated
}
