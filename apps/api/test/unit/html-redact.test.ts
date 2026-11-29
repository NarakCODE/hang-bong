import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { ERROR_CODES } from "@hangbong/contracts"
import { CommerceError } from "@hangbong/db"

import { AppError, pgErrorCode, toAppError } from "../../src/lib/errors.js"
import { escapeHtml } from "../../src/lib/html.js"
import {
  isTelegramBotFileUrl,
  redactTelegramSecrets,
} from "../../src/lib/telegram-redact.js"

describe("HTML escaping, Telegram secret redaction, and error mapping", () => {
  it("escapes HTML special characters", () => {
    assert.equal(
      escapeHtml(`<a href="x">Tom & 'Jerry'</a>`),
      "&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;"
    )
  })

  it("detects and scrubs Telegram bot file URLs and tokens", () => {
    const url =
      "https://api.telegram.org/file/bot12345678:AAH_secretTokenValue12345/photos/a.jpg"
    assert.equal(isTelegramBotFileUrl(url), true)
    assert.equal(isTelegramBotFileUrl("https://cdn.example.com/img.webp"), false)

    const scrubbed = redactTelegramSecrets(
      `Failed fetching ${url} using 12345678:AAH_secretTokenValue12345`
    )
    assert.equal(scrubbed.includes("AAH_secretTokenValue12345"), false)
    assert.ok(scrubbed.includes("[REDACTED_TELEGRAM_SECRET]"))
  })

  it("maps CommerceError and nested Postgres error codes", () => {
    const mapped = toAppError(
      new CommerceError("INSUFFICIENT_STOCK", "Out of stock", { available: 0 })
    )
    assert.ok(mapped instanceof AppError)
    assert.equal(mapped.code, ERROR_CODES.INSUFFICIENT_STOCK)
    assert.equal(mapped.statusCode, 409)
    assert.deepEqual(mapped.details, { available: 0 })

    assert.equal(pgErrorCode({ cause: { code: "23505" } }), "23505")
    assert.equal(pgErrorCode(null), undefined)
  })
})
