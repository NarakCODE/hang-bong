import { InlineKeyboard, Keyboard } from "grammy"
import type { InlineKeyboardButton, KeyboardButton } from "grammy/types"

import type { BotUiConfig } from "@hangbong/contracts"

import { localizedPersistentLabel } from "./i18n.js"
import type { BotLanguage } from "./state-pure.js"

export type BotButtonSpec = {
  text: string
  data: string
  iconCustomEmojiId?: string
  style?: "primary" | "success" | "danger"
}

export function renderBotIcon(
  config: BotUiConfig,
  key: string,
  fallback: string
): string {
  const customEmojiId = config.customEmojis?.[key]?.trim()
  if (!customEmojiId) return fallback
  return `<tg-emoji emoji-id="${customEmojiId}">${fallback}</tg-emoji>`
}

export function resolveButtonIcon(
  config: BotUiConfig,
  key: string,
  explicitId?: string
): string | undefined {
  const id = explicitId?.trim() || config.customEmojis?.[key]?.trim()
  return id || undefined
}

function stripLeadingEmoji(label: string): string {
  return label.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u, "").trim() || label
}

const ACTION_FALLBACK_ICON: Record<BotUiConfig["persistentMenu"][number]["action"], string> = {
  catalog: "🛒",
  wallet: "💼",
  profile: "👤",
  orders: "📦",
  language: "🌐",
  transactions: "📜",
  keys: "🔑",
  support: "💬",
  miniapp: "🛍",
}

function startsWithEmoji(label: string): boolean {
  return /^[\p{Extended_Pictographic}\uFE0F\u200D]/u.test(label.trim())
}

function buildTextKeyboardButton(
  text: string,
  action: BotUiConfig["persistentMenu"][number]["action"],
  iconCustomEmojiId?: string
): KeyboardButton {
  if (!iconCustomEmojiId) {
    return {
      text: startsWithEmoji(text)
        ? text
        : `${ACTION_FALLBACK_ICON[action]} ${text}`.slice(0, 32),
    }
  }
  return {
    text: stripLeadingEmoji(text),
    icon_custom_emoji_id: iconCustomEmojiId,
  } as KeyboardButton
}

function buildInlineButton(spec: BotButtonSpec): InlineKeyboardButton {
  const base: Record<string, unknown> = {
    text: spec.iconCustomEmojiId ? stripLeadingEmoji(spec.text) : spec.text,
    callback_data: spec.data,
  }
  if (spec.iconCustomEmojiId) {
    base.icon_custom_emoji_id = spec.iconCustomEmojiId
  }
  if (spec.style) {
    base.style = spec.style
  }
  return base as unknown as InlineKeyboardButton
}

export function persistentKeyboard(
  config: BotUiConfig,
  locale: BotLanguage = "en"
): Keyboard {
  const keyboard = new Keyboard()
  const hasLanguageButton = config.persistentMenu.some(
    (item) => item.action === "language"
  )
  const items = hasLanguageButton
    ? config.persistentMenu
    : [
        ...config.persistentMenu,
        { label: "🌐 Language", action: "language" as const },
      ]
  items.forEach((item, index) => {
    if (index === 1 || (index > 1 && (index - 1) % 2 === 0)) keyboard.row()
    const iconId = resolveButtonIcon(config, item.action, item.customEmojiId)
    const label = localizedPersistentLabel(item, locale)
    keyboard.add(buildTextKeyboardButton(label, item.action, iconId))
  })
  const placeholder =
    locale === "km" ? "សរសេរសារទៅកាន់ហាង" : config.inputPlaceholder
  return keyboard.persistent().resized().placeholder(placeholder)
}

export function homeInlineKeyboard(
  config: BotUiConfig,
  miniAppUrl?: string
): InlineKeyboard {
  const keyboard = new InlineKeyboard()
  const isHttpsMiniApp = Boolean(miniAppUrl?.startsWith("https://"))
  const primary = config.persistentMenu.find((item) => item.action === "catalog")
  if (primary) {
    const iconId = resolveButtonIcon(config, primary.action, primary.customEmojiId)
    keyboard.add(
      buildInlineButton({
        text: primary.label,
        data: "m:catalog",
        iconCustomEmojiId: iconId,
        style: iconId ? "primary" : undefined,
      })
    )
    keyboard.row()
  }
  const secondary = config.persistentMenu.filter(
    (item) => item !== primary
  )
  secondary.slice(0, 4).forEach((item, index) => {
    if (index > 0 && index % 2 === 0) keyboard.row()
    const iconId = resolveButtonIcon(config, item.action, item.customEmojiId)
    if (item.action === "miniapp" && isHttpsMiniApp && miniAppUrl) {
      const btn: Record<string, unknown> = {
        text: iconId ? stripLeadingEmoji(item.label) : item.label,
        web_app: { url: miniAppUrl },
      }
      if (iconId) btn.icon_custom_emoji_id = iconId
      keyboard.add(btn as unknown as InlineKeyboardButton)
    } else if (item.action === "miniapp") {
      keyboard.add(
        buildInlineButton({
          text: item.label,
          data: "m:catalog",
          iconCustomEmojiId: iconId,
        })
      )
    } else {
      keyboard.add(
        buildInlineButton({
          text: item.label,
          data: `m:${item.action}`,
          iconCustomEmojiId: iconId,
        })
      )
    }
  })
  return keyboard
}

export function inlineRows(rows: Array<Array<BotButtonSpec>>): InlineKeyboard {
  const keyboard = new InlineKeyboard()
  for (const row of rows) {
    for (const button of row) keyboard.add(buildInlineButton(button))
    keyboard.row()
  }
  return keyboard
}

export function miniAppKeyboard(text: string, url: string): InlineKeyboard {
  const label = startsWithEmoji(text) ? text : `🛍 ${text}`
  return new InlineKeyboard()
    .webApp(label, url)
    .row()
    .text("🏠 Menu", "m:home")
}

export function welcomeText(
  config: BotUiConfig,
  locale?: BotLanguage
): string {
  if (locale === "km") {
    return config.welcomeTextKm || config.welcomeText
  }
  if (locale === "en") {
    return config.welcomeText
  }
  if (config.language === "km") {
    return config.welcomeTextKm || config.welcomeText
  }
  if (config.language === "both" && config.welcomeTextKm) {
    return `${config.welcomeText}\n\n${config.welcomeTextKm}`
  }
  return config.welcomeText
}
