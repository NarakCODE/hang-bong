import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import {
  BOTFATHER_DEEPLINK,
  BotFatherDeeplinkPanel,
  ConnectTelegramBotDialogView,
  validateTelegramBotToken,
} from "@/components/dashboard/connect-telegram-bot-dialog"

test("validateTelegramBotToken validates trimmed BotFather tokens", () => {
  assert.match(validateTelegramBotToken("   ") ?? "", /BotFather/)
  assert.match(validateTelegramBotToken("@my_shop_bot") ?? "", /valid/)
  assert.equal(
    validateTelegramBotToken("  123456789:AAH_validBotTokenPayload123  "),
    null
  )
})

test("ConnectTelegramBotDialogView exposes accessible form labels, validation, and busy submit state", () => {
  const idleHtml = renderToStaticMarkup(
    React.createElement(ConnectTelegramBotDialogView, {
      open: true,
      disablePortal: true,
      onOpenChange: () => {},
      storeName: "Phnom Coffee",
      botToken: "bad-token",
      onBotTokenChange: () => {},
      showToken: false,
      onToggleShowToken: () => {},
      errorMessage: "Enter a valid @BotFather token.",
      submitting: false,
      statusAnnouncement: "",
      onSubmit: () => {},
    })
  )

  assert.match(idleHtml, /<form[^>]*novalidate=""/i)
  assert.match(idleHtml, /name="botToken"/)
  assert.match(idleHtml, /aria-invalid="true"/)
  assert.match(idleHtml, /aria-describedby="[^"]*-error"/)
  assert.match(idleHtml, /aria-label="Show bot token"/)
  assert.match(idleHtml, /\(opens in a new tab\)/)
  assert.match(idleHtml, /role="status"/)
  assert.doesNotMatch(idleHtml, /<button[^>]*type="submit"[^>]*\sdisabled(?:=|\s|>)/i)

  const busyHtml = renderToStaticMarkup(
    React.createElement(ConnectTelegramBotDialogView, {
      open: true,
      disablePortal: true,
      onOpenChange: () => {},
      botToken: "123456789:AAH_validBotTokenPayload123",
      onBotTokenChange: () => {},
      showToken: true,
      onToggleShowToken: () => {},
      errorMessage: null,
      submitting: true,
      statusAnnouncement: "Connecting Telegram bot…",
      onSubmit: () => {},
    })
  )

  assert.match(busyHtml, /aria-label="Hide bot token"/)
  assert.match(busyHtml, /aria-disabled="true"/)
  assert.match(busyHtml, /aria-busy="true"/)
  assert.match(busyHtml, /Connecting…/)
  assert.doesNotMatch(busyHtml, /<button[^>]*type="submit"[^>]*\sdisabled(?:=|\s|>)/i)
})

test("BotFatherDeeplinkPanel renders a scannable dark-on-light QR code and visible deeplink", () => {
  const enHtml = renderToStaticMarkup(
    React.createElement(BotFatherDeeplinkPanel)
  )
  assert.match(enHtml, /role="img"/)
  assert.match(enHtml, /aria-label="QR code to open @BotFather in Telegram"/)
  assert.match(enHtml, /<path d="M\d+ \d+h1v1h-1z/)
  assert.match(enHtml, /bg-text-white[^"]*text-text-black/)
  assert.match(enHtml, new RegExp(`href="${BOTFATHER_DEEPLINK}"`))
  assert.match(enHtml, />https:\/\/t\.me\/BotFather</)
  assert.match(enHtml, /Open Telegram/)
  assert.match(enHtml, /Copy link/)

  const kmHtml = renderToStaticMarkup(
    React.createElement(BotFatherDeeplinkPanel, {
      isKm: true,
      variant: "embedded",
      showCommandHint: false,
    })
  )
  assert.match(kmHtml, /កូដ QR សម្រាប់បើក @BotFather ក្នុង Telegram/)
  assert.match(kmHtml, /បើក Telegram/)
  assert.match(kmHtml, /ចម្លងតំណ/)
  assert.doesNotMatch(kmHtml, /bg-bg-secondary/)
})
