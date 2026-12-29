import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { BroadcastFormPage } from "@/components/dashboard/broadcast-form-page"
import {
  broadcastAudienceKey,
  formatCustomerCount,
  insertAtSelection,
  toDateTimeLocalInput,
  validateBroadcastForm,
} from "@/components/dashboard/broadcast-shared"

test("validateBroadcastForm checks required fields, label audience, limits, and CTA URL pairs", () => {
  const missing = validateBroadcastForm({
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

  assert.match(missing.title ?? "", /broadcast name/i)
  assert.match(missing.audience ?? "", /at least one label/i)
  assert.match(missing.messageText ?? "", /message/i)
  assert.match(missing.photoUrl ?? "", /http/i)
  assert.match(missing.ctaUrl ?? "", /http/i)
  assert.equal(formatCustomerCount(1), "1 customer")
  assert.equal(formatCustomerCount(1200), "1,200 customers")

  const ok = validateBroadcastForm({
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

test("validateBroadcastForm requires a future send time and formats datetime-local", () => {
  const nowMs = Date.parse("2026-12-22T04:00:00.000Z")
  const missingSchedule = validateBroadcastForm({
    title: "Scheduled drop",
    audienceMode: "all_telegram",
    includeLabelIds: [],
    recipientCount: 5,
    messageText: "Still scheduled",
    maxMessageChars: 2000,
    photoUrl: "",
    scheduledLocal: "",
    ctaLabel: "",
    ctaUrl: "",
    scheduleRequired: true,
    nowMs,
  })
  assert.match(missingSchedule.scheduledLocal ?? "", /future/i)

  const pastSchedule = validateBroadcastForm({
    title: "Scheduled drop",
    audienceMode: "all_telegram",
    includeLabelIds: [],
    recipientCount: 5,
    messageText: "Still scheduled",
    maxMessageChars: 2000,
    photoUrl: "",
    scheduledLocal: "2020-01-01T10:00",
    ctaLabel: "",
    ctaUrl: "",
    scheduleRequired: true,
    nowMs,
  })
  assert.match(pastSchedule.scheduledLocal ?? "", /future/i)

  assert.equal(toDateTimeLocalInput(null), "")
  assert.equal(toDateTimeLocalInput("invalid"), "")
  assert.match(
    toDateTimeLocalInput("2026-12-25T10:30:00.000Z"),
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
  )
})

test("BroadcastFormPage renders two-column layout with single primary submit, logical edges, and accessible controls", () => {
  const html = renderToStaticMarkup(
    React.createElement(BroadcastFormPage, {
      mode: "create",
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
    })
  )

  assert.match(html, /New Telegram broadcast/)
  assert.match(html, /href="\/dashboard\/marketing\?tab=broadcasts"/)
  assert.match(html, /<form[^>]*novalidate=""/i)
  assert.match(html, /minmax\(0,1fr\)/)
  assert.match(html, /scroll-pt-6/)
  assert.match(html, /scroll-pb-28/)
  assert.match(html, /role="radiogroup"/)
  assert.match(html, /type="radio"/)
  assert.match(html, /Filter by label/)
  assert.doesNotMatch(html, /aria-pressed="/)
  assert.match(html, /Send now/)
  assert.match(html, /Schedule for later/)
  assert.doesNotMatch(html, /type="datetime-local"/)
  assert.match(html, /Telegram preview/)
  assert.match(html, /Add a button under the message/)
  assert.match(html, /role="region"[^>]*aria-label="Broadcast form actions"/)
  const submitButtons = html.match(/<button[^>]*type="submit"/g) ?? []
  assert.equal(submitButtons.length, 1)
  assert.doesNotMatch(
    html,
    /<button[^>]*type="submit"[^>]*\sdisabled(?:=|\s|>)/i
  )
  assert.doesNotMatch(html, /text-text-link/)
  assert.doesNotMatch(
    html,
    /<label\b[^>]*>(?:(?!<\/label>)[\s\S])*?<button(?![^>]*role="radio")\b/i
  )
})

test("BroadcastFormPage renders edit mode copy, Delete trigger, and Save changes primary button", () => {
  const html = renderToStaticMarkup(
    React.createElement(BroadcastFormPage, {
      mode: "edit",
      storeId: "11111111-1111-4111-8111-111111111111",
      botUsername: "@roastco_bot",
      labels: [],
      broadcast: {
        id: "22222222-2222-4222-8222-222222222222",
        storeId: "11111111-1111-4111-8111-111111111111",
        createdByUserId: null,
        title: "Scheduled promo",
        messageText: "Coming soon",
        photoUrl: null,
        attachmentObjectKey: null,
        ctaLabel: null,
        ctaUrl: null,
        audienceMode: "all_telegram",
        includeLabelIds: [],
        excludeLabelIds: [],
        status: "scheduled",
        totalRecipients: 4,
        sentCount: 0,
        failedCount: 0,
        scheduledAt: "2027-01-01T10:00:00.000Z",
        startedAt: null,
        completedAt: null,
        createdAt: "2026-12-22T00:00:00.000Z",
        updatedAt: "2026-12-22T00:00:00.000Z",
      },
    })
  )

  assert.match(html, /Edit scheduled broadcast/)
  assert.match(html, /Save changes/)
  assert.match(html, /Delete/)
  assert.match(html, /type="datetime-local"/)
  assert.doesNotMatch(html, /Send now/)
  // A saved broadcast keeps its own recipient count until the audience changes.
  assert.match(html, /4 customers/)
  const submitButtons = html.match(/<button[^>]*type="submit"/g) ?? []
  assert.equal(submitButtons.length, 1)
})

test("a new broadcast cannot use a past time, which would send it right away", () => {
  const base = {
    title: "Weekend restock",
    audienceMode: "all_telegram" as const,
    includeLabelIds: [],
    recipientCount: 5,
    messageText: "Hello",
    maxMessageChars: 2000,
    photoUrl: "",
    scheduledLocal: "2020-01-01T10:00",
    ctaLabel: "",
    ctaUrl: "",
  }
  assert.match(validateBroadcastForm(base).scheduledLocal ?? "", /future/i)

  const button = validateBroadcastForm({
    ...base,
    scheduledLocal: "",
    buttonRequired: true,
  })
  assert.ok(button.ctaLabel)
  assert.ok(button.ctaUrl)
})

test("broadcast helpers match audiences in any order and insert at the cursor", () => {
  const key = (includeLabelIds: string[], excludeLabelIds: string[] = []) =>
    broadcastAudienceKey({
      audienceMode: "labels",
      includeLabelIds,
      excludeLabelIds,
    })
  assert.equal(key(["b", "a"]), key(["a", "b", "a"]))
  assert.notEqual(key(["a"]), key([], ["a"]))

  assert.deepEqual(insertAtSelection("Hi, welcome", "{{x}}", 2, 2), {
    text: "Hi {{x}}, welcome",
    caret: 8,
  })
  assert.deepEqual(insertAtSelection("Hi NAME!", "{{x}}", 3, 7), {
    text: "Hi {{x}}!",
    caret: 8,
  })
  assert.equal(insertAtSelection("", "{{x}}").text, "{{x}}")
})
