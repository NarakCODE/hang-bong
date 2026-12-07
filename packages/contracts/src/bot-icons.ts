import { z } from "zod"

export const BOT_ICON_PACKS = [
  "tgiosicons",
  "tgmacicons",
  "TgAndroidIcons",
  "FinanceAnimations",
] as const

export type BotIconPack = (typeof BOT_ICON_PACKS)[number]

export type BotIconDefinition = {
  /** Adaptive, animated outline custom emoji ID verified via Telegram getCustomEmojiStickers. */
  id: string
  /** Standard Unicode emoji fallback when custom emojis are unavailable. */
  fallback: string
  /** Optional fallback suffix indicator when fallback sits at end (e.g. "▶"). */
  fallbackPosition?: "prefix" | "suffix"
  pack: BotIconPack
  adaptive: true
  animated: true
}

/**
 * Centralized registry of adaptive animated outline custom emojis for Telegram
 * InlineKeyboardButton. Prefers `tgiosicons`, supplemented with compatible native
 * Telegram outline packs (`tgmacicons`, `TgAndroidIcons`, `FinanceAnimations`) where
 * `tgiosicons` has no glyph, so icons share uniform stroke weight and auto-tint
 * cleanly across Telegram light and dark themes.
 */
export const BOT_ICON_REGISTRY = {
  home: {
    id: "5257963315258204021",
    fallback: "🏠",
    pack: "tgmacicons",
    adaptive: true,
    animated: true,
  },
  catalog: {
    id: "5773677501825945508",
    fallback: "🛍",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  shop: {
    id: "5773677501825945508",
    fallback: "🛍",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  miniapp: {
    id: "5773677501825945508",
    fallback: "🛍",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  cart: {
    id: "5773677501825945508",
    fallback: "🛒",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  orders: {
    id: "5258134813302332906",
    fallback: "📦",
    pack: "tgmacicons",
    adaptive: true,
    animated: true,
  },
  qty: {
    id: "5258134813302332906",
    fallback: "📦",
    pack: "tgmacicons",
    adaptive: true,
    animated: true,
  },
  wallet: {
    id: "5258204546391351475",
    fallback: "💼",
    pack: "tgmacicons",
    adaptive: true,
    animated: true,
  },
  khqr: {
    id: "5301166722001168584",
    fallback: "💳",
    pack: "FinanceAnimations",
    adaptive: true,
    animated: true,
  },
  pay: {
    id: "5301166722001168584",
    fallback: "💳",
    pack: "FinanceAnimations",
    adaptive: true,
    animated: true,
  },
  transactions: {
    id: "5775896410780079073",
    fallback: "📜",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  profile: {
    id: "6035084557378654059",
    fallback: "👤",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  language: {
    id: "5879585266426973039",
    fallback: "🌐",
    pack: "TgAndroidIcons",
    adaptive: true,
    animated: true,
  },
  keys: {
    id: "6005570495603282482",
    fallback: "🔑",
    pack: "TgAndroidIcons",
    adaptive: true,
    animated: true,
  },
  support: {
    id: "6030784887093464891",
    fallback: "💬",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  settings: {
    id: "5904258298764334001",
    fallback: "⚙",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  search: {
    id: "6032850693348399258",
    fallback: "🔍",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  refresh: {
    id: "6030657343744644592",
    fallback: "🔄",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  back: {
    id: "5960671702059848143",
    fallback: "◀",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  prev: {
    id: "5960671702059848143",
    fallback: "◀",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  next: {
    id: "6037622221625626773",
    fallback: "▶",
    fallbackPosition: "suffix",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  check: {
    id: "5774022692642492953",
    fallback: "✅",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  cross: {
    id: "5774077015388852135",
    fallback: "❌",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  trash: {
    id: "6039522349517115015",
    fallback: "🗑",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  slip: {
    id: "6039451237743595514",
    fallback: "📎",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  tag: {
    id: "5886285355279193209",
    fallback: "🏷",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  allCategories: {
    id: "5884090188904272855",
    fallback: "🏷",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  listView: {
    id: "5922693616953725714",
    fallback: "📋",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  imageView: {
    id: "6035128606563241721",
    fallback: "🖼",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  page: {
    id: "5766994197705921104",
    fallback: "📄",
    pack: "tgiosicons",
    adaptive: true,
    animated: true,
  },
  plus: {
    id: "5258108352008823107",
    fallback: "➕",
    pack: "tgmacicons",
    adaptive: true,
    animated: true,
  },
  minus: {
    id: "5275969776668134187",
    fallback: "➖",
    pack: "tgmacicons",
    adaptive: true,
    animated: true,
  },
} as const satisfies Record<string, BotIconDefinition>

export type BotIconKey = keyof typeof BOT_ICON_REGISTRY

export const BOT_ICON_KEYS = Object.keys(BOT_ICON_REGISTRY) as [
  BotIconKey,
  ...BotIconKey[],
]

export const botIconKeySchema = z.enum(BOT_ICON_KEYS)

const FALLBACK_BY_CUSTOM_EMOJI_ID = new Map<string, BotIconDefinition>()
for (const entry of Object.values(BOT_ICON_REGISTRY)) {
  if (!FALLBACK_BY_CUSTOM_EMOJI_ID.has(entry.id)) {
    FALLBACK_BY_CUSTOM_EMOJI_ID.set(entry.id, entry)
  }
}

const DECORATIVE_ICON_PATTERN =
  "(?:[\\p{Extended_Pictographic}\\uFE0F\\u200D]+|\\u25C0\\uFE0F?|\\u25B6\\uFE0F?|\\u2713|\\u2714|\\u2716|\\u2715)"
const LEADING_ICON_RE = new RegExp(`^${DECORATIVE_ICON_PATTERN}\\s*`, "u")
const TRAILING_ICON_RE = new RegExp(`\\s*${DECORATIVE_ICON_PATTERN}$`, "u")
const NUMBERED_ICON_RE = new RegExp(
  `^(\\d+\\.\\s+)${DECORATIVE_ICON_PATTERN}\\s*`,
  "u"
)

export function getBotIconFallbackById(
  customEmojiId: string
): BotIconDefinition | undefined {
  return FALLBACK_BY_CUSTOM_EMOJI_ID.get(customEmojiId.trim())
}

export function resolveBotIconId(
  key: BotIconKey,
  customEmojis?: Readonly<Record<string, string>> | null,
  explicitId?: string | null
): string | undefined {
  const explicit = explicitId?.trim()
  if (explicit) return explicit
  const configured = customEmojis?.[key]?.trim()
  if (configured) return configured
  return BOT_ICON_REGISTRY[key]?.id
}

export function cleanBotButtonLabel(
  label: string,
  iconKey?: BotIconKey
): string {
  const trimmed = label.trim()
  if (iconKey === "plus" && trimmed === "➕") return "+"
  if (iconKey === "minus" && trimmed === "➖") return "-"
  const withoutNumberedIcon = trimmed.replace(NUMBERED_ICON_RE, "$1")
  const withoutLeading = withoutNumberedIcon.replace(LEADING_ICON_RE, "")
  const withoutTrailing = withoutLeading.replace(TRAILING_ICON_RE, "").trim()
  if (withoutTrailing.length > 0) return withoutTrailing
  if (iconKey === "plus") return "+"
  if (iconKey === "minus") return "-"
  return trimmed
}

export function ensureBotButtonFallbackLabel(
  label: string,
  fallback: string,
  position: "prefix" | "suffix" = "prefix"
): string {
  const trimmed = label.trim()
  if (
    LEADING_ICON_RE.test(trimmed) ||
    TRAILING_ICON_RE.test(trimmed) ||
    NUMBERED_ICON_RE.test(trimmed)
  ) {
    return trimmed
  }
  if (!fallback) return trimmed
  if ((trimmed === "+" && fallback === "➕") || (trimmed === "-" && fallback === "➖")) {
    return fallback
  }
  const numbered = trimmed.match(/^(\d+\.\s+)(.+)$/)
  if (numbered) {
    return `${numbered[1]}${fallback} ${numbered[2]}`
  }
  return position === "suffix"
    ? `${trimmed} ${fallback}`
    : `${fallback} ${trimmed}`
}

export function applyBotButtonIcon<T extends { text: string }>(
  button: T,
  options: {
    icon?: BotIconKey
    iconCustomEmojiId?: string
    fallbackEmoji?: string
    style?: "primary" | "success" | "danger"
    customEmojis?: Readonly<Record<string, string>> | null
    allowCustomEmoji?: boolean
  }
): T & {
  icon_custom_emoji_id?: string
  style?: "primary" | "success" | "danger"
} {
  const allowCustom = options.allowCustomEmoji ?? true
  const iconDef: BotIconDefinition | undefined = options.icon
    ? BOT_ICON_REGISTRY[options.icon]
    : undefined
  const iconId = allowCustom
    ? options.iconCustomEmojiId?.trim() ||
      (options.icon
        ? resolveBotIconId(options.icon, options.customEmojis)
        : undefined)
    : undefined

  if (iconId) {
    const out: T & {
      icon_custom_emoji_id?: string
      style?: "primary" | "success" | "danger"
    } = {
      ...button,
      text: cleanBotButtonLabel(button.text, options.icon),
      icon_custom_emoji_id: iconId,
    }
    if (options.style) {
      out.style = options.style
    }
    return out
  }

  const fallback =
    options.fallbackEmoji ??
    iconDef?.fallback ??
    ""
  return {
    ...button,
    text: fallback
      ? ensureBotButtonFallbackLabel(
          button.text,
          fallback,
          iconDef?.fallbackPosition
        )
      : button.text,
  }
}

export function isTelegramCustomEmojiError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const errObj = error as { error_code?: unknown; description?: unknown; message?: unknown }
  const text = `${typeof errObj.description === "string" ? errObj.description : ""} ${typeof errObj.message === "string" ? errObj.message : ""}`.toLowerCase()
  return (
    text.includes("custom_emoji") ||
    text.includes("icon_custom_emoji_id") ||
    text.includes("emoji_invalid") ||
    text.includes("document_invalid") ||
    text.includes("button_text_invalid") ||
    text.includes("user_is_not_premium")
  )
}

export function stripInlineKeyboardCustomEmojis<
  T extends {
    inline_keyboard: Array<
      Array<Record<string, unknown> & { text: string; icon_custom_emoji_id?: string }>
    >
  },
>(markup: T): T {
  return {
    ...markup,
    inline_keyboard: markup.inline_keyboard.map((row) =>
      row.map((button) => {
        if (!("icon_custom_emoji_id" in button) || !button.icon_custom_emoji_id) {
          return button
        }
        const { icon_custom_emoji_id: iconId, ...rest } = button
        const def = getBotIconFallbackById(iconId)
        return {
          ...rest,
          text: def
            ? ensureBotButtonFallbackLabel(
                button.text,
                def.fallback,
                def.fallbackPosition
              )
            : button.text,
        }
      })
    ),
  }
}

export function stripReplyKeyboardCustomEmojis<
  T extends {
    keyboard: Array<
      Array<
        | string
        | (Record<string, unknown> & {
            text: string
            icon_custom_emoji_id?: string
            style?: string
          })
      >
    >
  },
>(markup: T): T {
  return {
    ...markup,
    keyboard: markup.keyboard.map((row) =>
      row.map((button) => {
        if (typeof button === "string") return button
        if (!button.icon_custom_emoji_id && !button.style) return button
        const { icon_custom_emoji_id: iconId, style: _style, ...rest } = button
        const def = iconId ? getBotIconFallbackById(iconId) : undefined
        return {
          ...rest,
          text: def
            ? ensureBotButtonFallbackLabel(
                button.text,
                def.fallback,
                def.fallbackPosition
              )
            : button.text,
        }
      })
    ),
  }
}
