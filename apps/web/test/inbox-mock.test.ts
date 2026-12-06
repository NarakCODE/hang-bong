import assert from "node:assert/strict"
import test from "node:test"

import {
  inboxMock,
  isInboxMockEnabled,
  resetInboxMock,
} from "../lib/api/inbox-mock.js"
import { ApiClientError } from "../lib/api/result.js"

const STORE_ID = "11111111-1111-4111-8111-111111111111"

const mutableEnv = process.env as Record<string, string | undefined>

function withEnv(
  patch: Record<string, string | undefined>,
  run: () => void
): void {
  const previous = new Map<string, string | undefined>()
  for (const key of Object.keys(patch)) {
    previous.set(key, mutableEnv[key])
    if (patch[key] === undefined) delete mutableEnv[key]
    else mutableEnv[key] = patch[key]
  }
  try {
    run()
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete mutableEnv[key]
      else mutableEnv[key] = value
    }
  }
}

test("inbox mock is development-only and ignored on preprod", () => {
  withEnv({ NODE_ENV: "development", INBOX_MOCK: undefined }, () => {
    assert.equal(isInboxMockEnabled(), true)
  })
  withEnv({ NODE_ENV: "development", INBOX_MOCK: "false" }, () => {
    assert.equal(isInboxMockEnabled(), false)
  })
  withEnv({ NODE_ENV: "production", INBOX_MOCK: "true" }, () => {
    assert.equal(isInboxMockEnabled(), false)
  })
  withEnv({ NODE_ENV: "test", INBOX_MOCK: "true" }, () => {
    assert.equal(isInboxMockEnabled(), false)
  })
})

test("static inbox fixture covers conversations, threads, and payment states", () => {
  resetInboxMock()
  const list = inboxMock.listConversations(STORE_ID, {
    limit: 30,
  })
  assert.equal(list.data.length, 6)
  assert.ok(list.meta.unreadTotal > 0)
  assert.deepEqual(
    list.data.map((item) => item.status).sort(),
    ["open", "open", "open", "pending", "pending", "resolved"]
  )

  const tgList = inboxMock.listConversations(STORE_ID, {
    provider: "telegram",
    limit: 30,
  })
  assert.equal(tgList.data.length, 4)

  const fbList = inboxMock.listConversations(STORE_ID, {
    provider: "messenger",
    limit: 30,
  })
  assert.equal(fbList.data.length, 2)

  const srey = inboxMock.listConversations(STORE_ID, {
    search: "ស្រីមុំ",
    limit: 30,
  })
  assert.equal(srey.data.length, 1)
  assert.equal(srey.data[0]?.automationPausedAt == null, false)

  const daraId = list.data.find((item) => item.customer.firstName === "Dara")?.id
  assert.ok(daraId)
  const thread = inboxMock.listMessages(STORE_ID, daraId, { limit: 50 })
  assert.equal(
    thread.data.some((item) => item.type === "image" && item.attachments.length === 1),
    true
  )
  assert.equal(
    thread.data.some((item) => item.deliveryStatus === "failed"),
    true
  )

  const payments = inboxMock.listPayments(STORE_ID, { limit: 30 })
  assert.deepEqual(
    payments.data.map((item) => item.status).sort(),
    ["expired", "pending", "review_required", "verified", "verified"]
  )
  assert.equal(
    payments.data.some((item) => item.verificationSource === "provider_verified"),
    true
  )
  assert.equal(
    payments.data.some((item) => item.verificationSource === "staff_confirmed"),
    true
  )
  assert.equal(payments.data.some((item) => item.currency === "KHR"), true)
  assert.equal(inboxMock.listQuickReplies(STORE_ID).length, 3)
  assert.equal(inboxMock.searchProducts(STORE_ID, "matcha", 10).length, 1)
  resetInboxMock()
})

test("inbox mock applies merchant actions in memory", () => {
  resetInboxMock()
  const list = inboxMock.listConversations(STORE_ID, { limit: 30 })
  const srey = list.data.find((item) => item.customer.telegramUsername === "sreymom")
  const dara = list.data.find((item) => item.customer.firstName === "Dara")
  assert.ok(srey && dara)

  const sent = inboxMock.sendMessage(
    STORE_ID,
    srey.id,
    { type: "text", body: "On the way." },
    "idem-send-1"
  )
  const replay = inboxMock.sendMessage(
    STORE_ID,
    srey.id,
    { type: "text", body: "Ignored." },
    "idem-send-1"
  )
  assert.equal(replay.message.id, sent.message.id)

  inboxMock.markRead(STORE_ID, srey.id, {})
  assert.equal(inboxMock.getConversation(STORE_ID, srey.id).conversation.unreadCount, 0)

  const failed = inboxMock
    .listMessages(STORE_ID, dara.id, { limit: 50 })
    .data.find((item) => item.deliveryStatus === "failed")
  assert.ok(failed)
  const retried = inboxMock.retryMessage(STORE_ID, dara.id, failed.id)
  assert.equal(retried.deliveryStatus, "sent")
  assert.equal(retried.deliveryError, null)

  const slip = inboxMock
    .listMessages(STORE_ID, dara.id, { limit: 50 })
    .data.find((item) => item.type === "image")
  assert.ok(slip?.attachments[0])
  assert.equal(slip.attachments[0].messageId, slip.id)
  const bytes = inboxMock.readAttachment(STORE_ID, slip.attachments[0].id)
  assert.equal(bytes?.mimeType, "image/png")
  assert.ok((bytes?.bytes.byteLength ?? 0) > 0)

  const reply = inboxMock.createQuickReply(STORE_ID, {
    shortcut: "thanks",
    title: "Thanks",
    bodyEn: "Thank you.",
    bodyKm: "អរគុណ។",
  })
  assert.throws(
    () =>
      inboxMock.createQuickReply(STORE_ID, {
        shortcut: "thanks",
        title: "Again",
        bodyEn: "Again.",
        bodyKm: "",
      }),
    (error: unknown) => error instanceof ApiClientError && error.status === 409
  )
  assert.equal(inboxMock.deleteQuickReply(STORE_ID, reply.id).deleted, true)

  const product = inboxMock.searchProducts(STORE_ID, "latte", 10)[0]
  assert.ok(product)
  const card = inboxMock.sendProductCard(STORE_ID, srey.id, {
    productId: product.id,
    locale: "km",
  })
  assert.equal(card.message.body, product.nameKm)

  const draft = inboxMock.listDrafts(STORE_ID, dara.id)[0]
  assert.ok(draft)
  const confirmed = inboxMock.confirmDraft(STORE_ID, draft.id)
  assert.equal(confirmed.alreadyConfirmed, false)
  assert.equal(inboxMock.confirmDraft(STORE_ID, draft.id).alreadyConfirmed, true)

  const created = inboxMock.createPayment(
    STORE_ID,
    {
      conversationId: dara.id,
      title: "Extra pastry",
      amountMinor: 200,
      expiresInMinutes: 15,
    },
    "idem-pay-1"
  )
  assert.equal(created.paymentRequest.status, "pending")
  assert.equal(created.message?.type, "payment_request")
  const staff = inboxMock.confirmPayment(
    STORE_ID,
    created.paymentRequest.id,
    "Matched the slip."
  )
  assert.equal(staff.applied, true)
  assert.equal(
    inboxMock.confirmPayment(STORE_ID, created.paymentRequest.id, "Matched the slip.")
      .alreadyVerified,
    true
  )
  assert.equal(inboxMock.checkPayment(STORE_ID, created.paymentRequest.id).applied, true)

  const sreyDraft = inboxMock.draftAiReply(STORE_ID, srey.id)
  assert.ok(sreyDraft.draftText.length > 0)
  assert.equal(sreyDraft.needsHuman, false)
  assert.ok(sreyDraft.matchedProductIds.includes(product.id))

  const chenda = list.data.find((item) => item.customer.telegramUsername === "chenda_ly")
  assert.ok(chenda)
  const chendaDraft = inboxMock.draftAiReply(STORE_ID, chenda.id)
  assert.ok(chendaDraft.draftText.length > 0)
  assert.equal(chendaDraft.needsHuman, true)

  resetInboxMock()
})
