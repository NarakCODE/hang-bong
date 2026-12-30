import assert from "node:assert/strict"
import test from "node:test"

import type { InboxMessage } from "@hangbong/contracts"
import {
  buildQuotePreview,
  composeQuotedMessageBody,
  findMatchingThreadMessageIds,
  resolveBubblePosition,
} from "@/lib/inbox-thread-helpers"

const STORE_ID = "00000000-0000-4000-8000-0000000000a1"
const CONV_ID = "00000000-0000-4000-8000-000000000101"

function makeMsg(
  seq: number,
  overrides: Partial<InboxMessage> = {}
): InboxMessage {
  return {
    id: `msg-${seq}`,
    seq,
    storeId: STORE_ID,
    conversationId: CONV_ID,
    direction: "inbound",
    type: "text",
    body: `Message ${seq}`,
    metadata: {},
    senderUserId: null,
    providerMessageId: null,
    deliveryStatus: "sent",
    deliveryError: null,
    attachments: [],
    createdAt: "2026-12-03T10:00:00.000Z",
    ...overrides,
  }
}

test("resolveBubblePosition returns single, first, middle, and last", () => {
  assert.equal(resolveBubblePosition(0, 1), "single")
  assert.equal(resolveBubblePosition(0, 3), "first")
  assert.equal(resolveBubblePosition(1, 3), "middle")
  assert.equal(resolveBubblePosition(2, 3), "last")
})

test("findMatchingThreadMessageIds searches message bodies and rich card metadata", () => {
  const messages = [
    makeMsg(1, { body: "Do you have Iced Latte?" }),
    makeMsg(2, {
      type: "product_card",
      body: null,
      metadata: { name: "Matcha Cold Brew" },
    }),
    makeMsg(3, {
      type: "payment_request",
      body: null,
      metadata: { title: "Latte order deposit" },
    }),
  ]

  assert.deepEqual(findMatchingThreadMessageIds(messages, ""), [])
  assert.deepEqual(findMatchingThreadMessageIds(messages, "latte"), [
    "msg-1",
    "msg-3",
  ])
  assert.deepEqual(findMatchingThreadMessageIds(messages, "matcha"), ["msg-2"])
})

test("buildQuotePreview and composeQuotedMessageBody format Telegram-style quotes", () => {
  const inbound = makeMsg(1, {
    direction: "inbound",
    body: "Can I pick up\naround 3pm?",
  })
  const quote = buildQuotePreview(inbound, "Sokha", "en")
  assert.deepEqual(quote, {
    messageId: "msg-1",
    senderLabel: "Sokha",
    snippet: "Can I pick up around 3pm?",
  })

  assert.equal(
    composeQuotedMessageBody(quote, "Yes, ready at 3pm!"),
    "> Sokha: Can I pick up around 3pm?\nYes, ready at 3pm!"
  )
  assert.equal(composeQuotedMessageBody(null, "  Plain reply  "), "Plain reply")
})

test("buildQuotePreview formats audio messages in EN/KM and sharedAttachment titles", () => {
  const voice = makeMsg(2, { type: "audio", body: null })
  assert.equal(buildQuotePreview(voice, "Sokha", "en").snippet, "Voice message")
  assert.equal(buildQuotePreview(voice, "Sokha", "km").snippet, "សារសំឡេង")

  const shared = makeMsg(3, {
    type: "text",
    body: null,
    metadata: {
      sharedAttachment: {
        kind: "fallback",
        title: "Autumn Jacket Promo",
        url: "https://example.com/promo",
      },
    },
  })
  assert.equal(
    buildQuotePreview(shared, "Sokha", "en").snippet,
    "Autumn Jacket Promo"
  )
})
