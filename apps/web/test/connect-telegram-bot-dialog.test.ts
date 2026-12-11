import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import {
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
