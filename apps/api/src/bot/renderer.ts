import { InlineKeyboard, Keyboard } from "grammy"

import type { BotUiConfig } from "@hangbong/contracts"

export function persistentKeyboard(config: BotUiConfig): Keyboard {
  const keyboard = new Keyboard()
  config.persistentMenu.forEach((item, index) => {
    if (index > 0 && index % 2 === 0) keyboard.row()
    keyboard.text(item.label)
  })
  return keyboard.persistent().resized().placeholder(config.inputPlaceholder)
}

export function homeInlineKeyboard(
  config: BotUiConfig,
  miniAppUrl?: string
): InlineKeyboard {
  const keyboard = new InlineKeyboard()
  const isHttpsMiniApp = Boolean(miniAppUrl?.startsWith("https://"))
  config.persistentMenu.forEach((item, index) => {
    if (index > 0 && index % 2 === 0) keyboard.row()
    if (item.action === "miniapp" && isHttpsMiniApp && miniAppUrl) {
      keyboard.webApp(item.label, miniAppUrl)
    } else if (item.action === "miniapp") {
      keyboard.text(item.label, "m:catalog")
    } else {
      keyboard.text(item.label, `m:${item.action}`)
    }
  })
  return keyboard
}

export function inlineRows(
  rows: Array<Array<{ text: string; data: string }>>
): InlineKeyboard {
  const keyboard = new InlineKeyboard()
  for (const row of rows) {
    for (const button of row) keyboard.text(button.text, button.data)
    keyboard.row()
  }
  return keyboard
}

export function miniAppKeyboard(text: string, url: string): InlineKeyboard {
  return new InlineKeyboard()
    .webApp(text, url)
    .row()
    .text("← Menu", "m:home")
}

export function welcomeText(config: BotUiConfig): string {
  if (config.language === "km") {
    return config.welcomeTextKm || config.welcomeText
  }
  if (config.language === "both" && config.welcomeTextKm) {
    return `${config.welcomeText}\n\n${config.welcomeTextKm}`
  }
  return config.welcomeText
}
