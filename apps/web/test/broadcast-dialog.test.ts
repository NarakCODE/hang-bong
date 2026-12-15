import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import {
  CreateBroadcastDialog,
  validateCreateBroadcastForm,
} from "@/app/(merchant)/dashboard/broadcasts/_client"

test("validateCreateBroadcastForm checks required fields, label audience, limits, and CTA URL pairs", () => {
  const missing = validateCreateBroadcastForm({
    title: "   ",
    audienceMode: "labels",
    includeLabelIds: [],
    recipientCount: 0,
    messageText: "",
    maxMessageChars: 1000,
    photoUrl: "ftp://example.com/a.jpg",
    scheduledLocal: "",
    ctaLabel: "Open shop",
    ctaUrl: "not-a-url",
  })

  assert.match(missing.title ?? "", /campaign name/i)
  assert.match(missing.audience ?? "", /at least one customer label/i)
  assert.match(missing.messageText ?? "", /message/i)
  assert.match(missing.photoUrl ?? "", /http/i)
  assert.match(missing.ctaUrl ?? "", /http/i)

  const ok = validateCreateBroadcastForm({
    title: "Weekend restock",
    audienceMode: "all_telegram",
    includeLabelIds: [],
    recipientCount: 12,
    messageText: "Fresh roast available now.",
    maxMessageChars: 2000,
    photoUrl: "",
    scheduledLocal: "",
    ctaLabel: "Open shop",
    ctaUrl: "https://t.me/roastco_bot",
  })
  assert.deepEqual(ok, {})
})

test("CreateBroadcastDialog renders structured dialog with accessible form labels, enabled submit, and Tag toggles", () => {
  const html = renderToStaticMarkup(
    React.createElement(CreateBroadcastDialog, {
      storeId: "11111111-1111-4111-8111-111111111111",
      botUsername: "@roastco_bot",
      labels: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          storeId: "11111111-1111-4111-8111-111111111111",
          name: "VIP",
          color: "blue",
          customerCount: 3,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      open: true,
      disablePortal: true,
      onOpenChange: () => {},
      onCreated: () => {},
    })
  )

  assert.match(html, /role="dialog"/)
  assert.match(html, /data-slot="dialog-content"/)
  assert.match(html, /data-variant="structured"/)
  assert.match(html, /New Telegram broadcast/)
  assert.match(html, /<form[^>]*novalidate=""/i)
  assert.doesNotMatch(html, /<button[^>]*type="submit"[^>]*\sdisabled(?:=|\s|>)/i)
  assert.match(html, /role="radiogroup"/)
  assert.match(html, /role="radio"/)
  assert.match(html, /data-slot="tag"/)
  assert.match(html, /aria-pressed="/)
  assert.match(html, /Use bot link/)
  assert.doesNotMatch(html, /text-text-link/)
  assert.doesNotMatch(
    html,
    /<label\b[^>]*>(?:(?!<\/label>)[\s\S])*?<button(?![^>]*role="radio")\b/i
  )
})
