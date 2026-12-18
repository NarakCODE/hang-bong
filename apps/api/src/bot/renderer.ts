import { InlineKeyboard, Keyboard } from "grammy"
import type { InlineKeyboardButton, KeyboardButton } from "grammy/types"

import {
  BOT_ICON_REGISTRY,
  applyBotButtonIcon,
  cleanBotButtonLabel,
  isValidBotButtonUrl,
  layoutBotMenuRows,
  resolveBotIconId,
  stripDeprecatedBotMenuItems,
  type BotIconKey,
  type BotMenuAction,
  type BotMenuItem,
  type BotUiConfig,
} from "@hangbong/contracts"

import { localizedPersistentLabel } from "./i18n.js"
import type { BotLanguage } from "./state-pure.js"

export type BotButtonSpec = {
  text: string
  data?: string
  url?: string
  webAppUrl?: string
  icon?: BotIconKey
  iconCustomEmojiId?: string
  fallbackEmoji?: string
  style?: "primary" | "success" | "danger"
}

export type InlineRowsOptions = {
  config?: BotUiConfig
  allowCustomEmoji?: boolean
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
  const explicit = explicitId?.trim()
  if (explicit) return explicit
  const configured = config.customEmojis?.[key]?.trim()
  if (configured) return configured
  if (key in BOT_ICON_REGISTRY) {
    return BOT_ICON_REGISTRY[key as BotIconKey].id
  }
  return undefined
}

export function resolveReplyButtonIcon(
  config: BotUiConfig,
  key: string,
  explicitId?: string
): string | undefined {
  return resolveButtonIcon(config, key, explicitId)
}

function startsWithEmoji(label: string): boolean {
  return /^[\p{Extended_Pictographic}\uFE0F\u200D]/u.test(label.trim())
}

const ACTION_FALLBACK_ICON: Record<BotMenuAction, string> = {
  catalog: "🛒",
  wallet: "💼",
  profile: "👤",
  orders: "📦",
  language: "🌐",
  transactions: "📜",
  keys: "🔑",
  support: "💬",
  miniapp: "🛍",
  reply: "💬",
  url: "🔗",
}

function resolveActionIconKey(action: BotMenuAction): BotIconKey {
  if (action === "reply") return "support"
  if (action === "url") return "language"
  return action
}

function buildTextKeyboardButton(
  text: string,
  action: BotMenuAction,
  iconCustomEmojiId?: string,
  style?: "primary" | "success" | "danger"
): KeyboardButton {
  if (!iconCustomEmojiId) {
    return {
      text: startsWithEmoji(text)
        ? text
        : `${ACTION_FALLBACK_ICON[action]} ${text}`.slice(0, 32),
    }
  }
  const button: Record<string, unknown> = {
    text: cleanBotButtonLabel(text, resolveActionIconKey(action)),
    icon_custom_emoji_id: iconCustomEmojiId,
  }
  if (style) {
    button.style = style
  }
  return button as unknown as KeyboardButton
}

export function buildInlineButton(
  spec: BotButtonSpec,
  options?: InlineRowsOptions
): InlineKeyboardButton {
  const customEmojis = options?.config?.customEmojis
  const iconCustomEmojiId =
    spec.iconCustomEmojiId?.trim() ||
    (spec.icon ? resolveBotIconId(spec.icon, customEmojis) : undefined)

  let base: Record<string, unknown>
  if (spec.webAppUrl) {
    base = { text: spec.text, web_app: { url: spec.webAppUrl } }
  } else if (spec.url) {
    base = { text: spec.text, url: spec.url }
  } else {
    base = { text: spec.text, callback_data: spec.data ?? "q:noop" }
  }

  return applyBotButtonIcon(base as { text: string } & Record<string, unknown>, {
    icon: spec.icon,
    iconCustomEmojiId,
    fallbackEmoji: spec.fallbackEmoji,
    style: spec.style,
    customEmojis,
    allowCustomEmoji: options?.allowCustomEmoji ?? true,
  }) as unknown as InlineKeyboardButton
}

export function persistentKeyboard(
  config: BotUiConfig,
  locale: BotLanguage = "en",
  options?: Pick<InlineRowsOptions, "allowCustomEmoji">
): Keyboard {
  const keyboard = new Keyboard()
  const allowCustom = options?.allowCustomEmoji ?? true
  const activeMenu = stripDeprecatedBotMenuItems(config.persistentMenu)
  const hasLanguageButton = activeMenu.some(
    (item) => item.action === "language"
  )
  const items: BotMenuItem[] =
    config.language === "both" && !hasLanguageButton
      ? [
          ...activeMenu,
          { label: "🌐 Language", action: "language" as const },
        ]
      : activeMenu
  const rows = layoutBotMenuRows(items)
  rows.forEach((row, rowIndex) => {
    if (rowIndex > 0) keyboard.row()
    for (const { item } of row) {
      const iconKey = resolveActionIconKey(item.action)
      const iconId = allowCustom
        ? resolveReplyButtonIcon(config, iconKey, item.customEmojiId)
        : undefined
      const label = localizedPersistentLabel(item, locale)
      const style =
        iconId && (item.action === "catalog" || item.action === "miniapp")
          ? ("primary" as const)
          : undefined
      keyboard.add(buildTextKeyboardButton(label, item.action, iconId, style))
    }
  })
  const placeholder =
    locale === "km" ? "សរសេរសារទៅកាន់ហាង" : config.inputPlaceholder
  return keyboard.persistent().resized().placeholder(placeholder)
}

export function homeInlineKeyboard(
  config: BotUiConfig,
  miniAppUrl?: string,
  options?: Pick<InlineRowsOptions, "allowCustomEmoji"> & {
    locale?: BotLanguage
    cartButton?: { text: string; data: string }
  }
): InlineKeyboard {
  const keyboard = new InlineKeyboard()
  const isHttpsMiniApp = Boolean(miniAppUrl?.startsWith("https://"))
  const locale = options?.locale ?? "en"
  const iconOptions: InlineRowsOptions = {
    config,
    allowCustomEmoji: options?.allowCustomEmoji,
  }
  const rows = layoutBotMenuRows(
    stripDeprecatedBotMenuItems(config.persistentMenu)
  )

  rows.forEach((row, rowIndex) => {
    if (rowIndex > 0) keyboard.row()
    for (const { item, index } of row) {
      const text = localizedPersistentLabel(item, locale)
      const iconKey = resolveActionIconKey(item.action)
      const iconId = resolveButtonIcon(config, iconKey, item.customEmojiId)

      if (item.action === "miniapp" && isHttpsMiniApp && miniAppUrl) {
        keyboard.add(
          buildInlineButton(
            {
              text,
              webAppUrl: miniAppUrl,
              icon: "miniapp",
              iconCustomEmojiId: iconId,
              style: "primary",
            },
            iconOptions
          )
        )
      } else if (item.action === "miniapp") {
        keyboard.add(
          buildInlineButton(
            {
              text,
              data: "m:catalog",
              icon: "catalog",
              iconCustomEmojiId: iconId,
              style: "primary",
            },
            iconOptions
          )
        )
      } else if (
        item.action === "url" &&
        item.url &&
        isValidBotButtonUrl(item.url)
      ) {
        keyboard.add(
          buildInlineButton(
            {
              text,
              url: item.url,
              icon: "language",
              fallbackEmoji: "🔗",
              iconCustomEmojiId: iconId,
            },
            iconOptions
          )
        )
      } else if (item.action === "url") {
        keyboard.add(
          buildInlineButton(
            {
              text,
              data: `mb:${index}`,
              icon: "language",
              fallbackEmoji: "🔗",
              iconCustomEmojiId: iconId,
            },
            iconOptions
          )
        )
      } else if (item.action === "reply") {
        keyboard.add(
          buildInlineButton(
            {
              text,
              data: `mb:${index}`,
              icon: "support",
              fallbackEmoji: "💬",
              iconCustomEmojiId: iconId,
            },
            iconOptions
          )
        )
      } else {
        keyboard.add(
          buildInlineButton(
            {
              text,
              data: `m:${item.action}`,
              icon: iconKey,
              iconCustomEmojiId: iconId,
              style:
                iconId && item.action === "catalog"
                  ? ("primary" as const)
                  : undefined,
            },
            iconOptions
          )
        )
      }
    }
  })

  if (options?.cartButton) {
    if (rows.length > 0) keyboard.row()
    keyboard.add(
      buildInlineButton(
        {
          text: options.cartButton.text,
          data: options.cartButton.data,
          icon: "cart",
        },
        iconOptions
      )
    )
  }

  return keyboard
}

export function inlineRows(
  rows: Array<Array<BotButtonSpec>>,
  options?: InlineRowsOptions
): InlineKeyboard {
  const keyboard = new InlineKeyboard()
  for (const row of rows) {
    if (row.length === 0) continue
    for (const button of row) {
      keyboard.add(buildInlineButton(button, options))
    }
    keyboard.row()
  }
  return keyboard
}

export function miniAppKeyboard(
  text: string,
  url: string,
  options?: InlineRowsOptions
): InlineKeyboard {
  const label = startsWithEmoji(text) ? text : `🛍 ${text}`
  return inlineRows(
    [
      [{ text: label, webAppUrl: url, icon: "miniapp" }],
      [{ text: "🏠 Menu", data: "m:home", icon: "home" }],
    ],
    options
  )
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
