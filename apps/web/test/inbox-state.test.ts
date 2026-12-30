import assert from "node:assert/strict"
import test from "node:test"

import {
  mergeMessageReactionsMetadata,
  type InboxConversationItem,
  type InboxMessage,
  type InboxQuickReply,
} from "@hangbong/contracts"
import {
  QUICK_INBOX_REACTIONS,
  aggregateMessageReactions,
  resolveNextStaffReaction,
} from "@/lib/inbox-reactions"
import {
  applyInboxConversationUpdated,
  applyInboxMessageCreated,
  applyInboxMessageStatusChanged,
  applyInboxMessageUpdated,
  applyInboxUnreadCount,
  applyOptimisticMessageToConversation,
  createOptimisticOutboundMessage,
  filterQuickReplies,
  mergeConversationMessages,
  privateAttachmentUrl,
  removeOptimisticMessage,
  resolveHandoverAutoReturnState,
  shouldRedirectDashboardToInbox,
} from "@/lib/inbox-state"
import {
  buildThreadRenderItems,
  formatThreadDateLabel,
} from "@/lib/inbox-thread-items"

const STORE_ID = "00000000-0000-4000-8000-0000000000a1"
const CONN_A = "00000000-0000-4000-8000-0000000000b1"
const CONTACT_A = "00000000-0000-4000-8000-0000000000c1"
const CONV_A = "00000000-0000-4000-8000-000000000101"
const CONV_B = "00000000-0000-4000-8000-000000000102"
const CUST_A = "00000000-0000-4000-8000-000000000201"
const CUST_B = "00000000-0000-4000-8000-000000000202"

function makeMessage(
  seq: number,
  overrides: Partial<InboxMessage> = {}
): InboxMessage {
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    seq,
    storeId: STORE_ID,
    conversationId: CONV_A,
    direction: "inbound",
    type: "text",
    body: `Message ${seq}`,
    metadata: {},
    senderUserId: null,
    providerMessageId: `tg-${seq}`,
    deliveryStatus: "sent",
    deliveryError: null,
    attachments: [],
    createdAt: `2026-12-02T10:${String(seq % 60).padStart(2, "0")}:00.000Z`,
    ...overrides,
  }
}

function makeConversation(
  id: string,
  overrides: Partial<InboxConversationItem> = {}
): InboxConversationItem {
  return {
    id,
    storeId: STORE_ID,
    customerId: CUST_A,
    channel: "telegram",
    connectionId: CONN_A,
    contactId: CONTACT_A,
    externalThreadId: "123456",
    status: "open",
    automationPausedAt: null,
    automationPausedBy: null,
    lastMessageSeq: 1,
    lastMessagePreview: "Initial message",
    lastMessageAt: "2026-12-02T10:01:00.000Z",
    customer: {
      id: CUST_A,
      telegramUserId: 123456,
      telegramUsername: "sokha",
      firstName: "Sokha",
      lastName: "Chan",
      phone: null,
      avatarUrl: null,
      languageCode: "km",
    },
    createdAt: "2026-12-02T10:00:00.000Z",
    updatedAt: "2026-12-02T10:01:00.000Z",
    unreadCount: 0,
    ...overrides,
  }
}

test("mergeConversationMessages dedupes by id, prefers incoming status, and sorts ascending by seq", () => {
  const m1 = makeMessage(1)
  const m2Pending = makeMessage(2, {
    direction: "outbound",
    deliveryStatus: "pending",
    providerMessageId: null,
  })
  const m2Sent = makeMessage(2, {
    direction: "outbound",
    deliveryStatus: "sent",
    providerMessageId: "999",
  })
  const m3 = makeMessage(3)

  const merged = mergeConversationMessages([m3, m2Pending], [m1, m2Sent])

  assert.deepEqual(
    merged.map((m) => m.seq),
    [1, 2, 3]
  )
  assert.equal(merged[1]?.deliveryStatus, "sent")
  assert.equal(merged[1]?.providerMessageId, "999")
})

test("applyInboxMessageCreated appends, dedupes, updates unreadCount/status, and bubbles conversation to top", () => {
  const convA = makeConversation(CONV_A, {
    status: "resolved",
    lastMessageSeq: 1,
    lastMessageAt: "2026-12-02T10:01:00.000Z",
    unreadCount: 0,
  })
  const convB = makeConversation(CONV_B, {
    customerId: CUST_B,
    lastMessageSeq: 2,
    lastMessageAt: "2026-12-02T10:05:00.000Z",
    unreadCount: 1,
  })

  const incoming = makeMessage(10, {
    conversationId: CONV_A,
    direction: "inbound",
    body: "Do you deliver to Toul Kork?",
    createdAt: "2026-12-02T10:10:00.000Z",
  })

  const next = applyInboxMessageCreated(
    [convB, convA],
    { [CONV_A]: [makeMessage(1)] },
    CONV_B,
    {
      type: "inbox.message.created",
      storeId: STORE_ID,
      conversationId: CONV_A,
      message: incoming,
    }
  )

  assert.equal(next.inserted, true)
  assert.equal(next.conversations[0]?.id, CONV_A)
  assert.equal(next.conversations[0]?.status, "open")
  assert.equal(next.conversations[0]?.unreadCount, 1)
  assert.equal(
    next.conversations[0]?.lastMessagePreview,
    "Do you deliver to Toul Kork?"
  )
  assert.deepEqual(
    next.messagesByConv[CONV_A]?.map((m) => m.seq),
    [1, 10]
  )

  // Duplicate WS frame does not double-increment unreadCount
  const dup = applyInboxMessageCreated(
    next.conversations,
    next.messagesByConv,
    CONV_B,
    {
      type: "inbox.message.created",
      storeId: STORE_ID,
      conversationId: CONV_A,
      message: incoming,
    }
  )
  assert.equal(dup.inserted, false)
  assert.equal(dup.conversations[0]?.unreadCount, 1)

  // Inbound message on currently selected conversation keeps unreadCount at 0
  const selectedActive = applyInboxMessageCreated(
    dup.conversations,
    dup.messagesByConv,
    CONV_A,
    {
      type: "inbox.message.created",
      storeId: STORE_ID,
      conversationId: CONV_A,
      message: makeMessage(11, {
        conversationId: CONV_A,
        direction: "inbound",
        body: "Thanks",
        createdAt: "2026-12-02T10:11:00.000Z",
      }),
    }
  )
  assert.equal(selectedActive.conversations[0]?.unreadCount, 0)
})

test("applyInboxMessageStatusChanged transitions pending to sent or failed", () => {
  const m1 = makeMessage(1, {
    direction: "outbound",
    deliveryStatus: "pending",
    providerMessageId: null,
  })
  const m2 = makeMessage(2, {
    direction: "outbound",
    deliveryStatus: "pending",
    providerMessageId: null,
  })

  const afterSent = applyInboxMessageStatusChanged([m1, m2], {
    type: "inbox.message.status_changed",
    storeId: STORE_ID,
    conversationId: CONV_A,
    messageId: m1.id,
    deliveryStatus: "sent",
    providerMessageId: "tg-42",
    deliveryError: null,
  })
  assert.equal(afterSent[0]?.deliveryStatus, "sent")
  assert.equal(afterSent[0]?.providerMessageId, "tg-42")
  assert.equal(afterSent[1]?.deliveryStatus, "pending")

  const afterFailed = applyInboxMessageStatusChanged(afterSent, {
    type: "inbox.message.status_changed",
    storeId: STORE_ID,
    conversationId: CONV_A,
    messageId: m2.id,
    deliveryStatus: "failed",
    providerMessageId: null,
    deliveryError: "Bot blocked by user",
  })
  assert.equal(afterFailed[1]?.deliveryStatus, "failed")
  assert.equal(afterFailed[1]?.deliveryError, "Bot blocked by user")
})

test("applyInboxConversationUpdated upserts and updates status and handover state", () => {
  const convA = makeConversation(CONV_A, { unreadCount: 3 })
  const updatedA = {
    ...convA,
    status: "pending" as const,
    automationPausedAt: "2026-12-02T10:15:00.000Z",
  }

  const next = applyInboxConversationUpdated([convA], updatedA)
  assert.equal(next.length, 1)
  assert.equal(next[0]?.status, "pending")
  assert.equal(next[0]?.unreadCount, 3)
  assert.equal(next[0]?.automationPausedAt, "2026-12-02T10:15:00.000Z")
})

test("filterQuickReplies matches shortcut prefix, title, and Khmer/English bodies", () => {
  const replies: InboxQuickReply[] = [
    {
      id: "00000000-0000-4000-8000-000000000301",
      storeId: STORE_ID,
      shortcut: "khqr",
      title: "KHQR payment info",
      bodyEn: "Scan the KHQR code to pay.",
      bodyKm: "សូមស្កេន KHQR ដើម្បីទូទាត់។",
      createdAt: "2026-12-02T09:00:00.000Z",
      updatedAt: "2026-12-02T09:00:00.000Z",
    },
    {
      id: "00000000-0000-4000-8000-000000000302",
      storeId: STORE_ID,
      shortcut: "delivery",
      title: "Phnom Penh delivery",
      bodyEn: "Delivery takes 1-2 hours.",
      bodyKm: "ដឹកជញ្ជូនប្រើពេល ១-២ ម៉ោង។",
      createdAt: "2026-12-02T09:00:00.000Z",
      updatedAt: "2026-12-02T09:00:00.000Z",
    },
  ]

  assert.equal(filterQuickReplies(replies, "").length, 2)
  assert.deepEqual(
    filterQuickReplies(replies, "del").map((r) => r.shortcut),
    ["delivery"]
  )
  assert.deepEqual(
    filterQuickReplies(replies, "ស្កេន").map((r) => r.shortcut),
    ["khqr"]
  )
})

test("shouldRedirectDashboardToInbox redirects only when botConnected, inbox:view, and view !== overview", () => {
  assert.equal(
    shouldRedirectDashboardToInbox({
      botConnected: true,
      hasInboxView: true,
      viewParam: null,
    }),
    true
  )
  assert.equal(
    shouldRedirectDashboardToInbox({
      botConnected: true,
      hasInboxView: true,
      viewParam: "overview",
    }),
    false
  )
  assert.equal(
    shouldRedirectDashboardToInbox({
      botConnected: false,
      hasInboxView: true,
      viewParam: null,
    }),
    false
  )
  assert.equal(
    shouldRedirectDashboardToInbox({
      botConnected: true,
      hasInboxView: false,
      viewParam: null,
    }),
    false
  )
  assert.equal(
    shouldRedirectDashboardToInbox({
      botConnected: true,
      hasInboxView: true,
      viewParam: null,
      tabParam: "finance",
    }),
    false
  )
})

test("privateAttachmentUrl builds same-origin proxy path", () => {
  assert.equal(
    privateAttachmentUrl(STORE_ID, "00000000-0000-4000-8000-000000000999"),
    `/api/inbox/${STORE_ID}/attachments/00000000-0000-4000-8000-000000000999`
  )
})

test("formatThreadDateLabel formats Today, Yesterday, and older dates", () => {
  const nowMs = Date.parse("2026-12-03T12:00:00.000Z")
  assert.equal(
    formatThreadDateLabel("2026-12-03T08:00:00.000Z", "en", nowMs),
    "Today"
  )
  assert.equal(
    formatThreadDateLabel("2026-12-02T08:00:00.000Z", "en", nowMs),
    "Yesterday"
  )
  assert.equal(
    formatThreadDateLabel("2026-11-20T08:00:00.000Z", "en", nowMs),
    "Nov 20"
  )
})

test("buildThreadRenderItems groups consecutive sender messages and inserts date, unread, and handover markers", () => {
  const nowMs = Date.parse("2026-12-03T12:00:00.000Z")
  const m1 = makeMessage(1, {
    direction: "inbound",
    createdAt: "2026-12-02T10:00:00.000Z",
  })
  const m2 = makeMessage(2, {
    direction: "inbound",
    createdAt: "2026-12-02T10:02:00.000Z",
  })
  const m3 = makeMessage(3, {
    direction: "inbound",
    createdAt: "2026-12-02T10:15:00.000Z",
  })
  const m4 = makeMessage(4, {
    direction: "outbound",
    senderUserId: "00000000-0000-4000-8000-000000000801",
    createdAt: "2026-12-03T09:00:00.000Z",
  })

  const items = buildThreadRenderItems({
    messages: [m1, m2, m3, m4],
    locale: "en",
    nowMs,
    unreadAfterSeq: 2,
    automationPausedAt: "2026-12-03T08:30:00.000Z",
  })

  assert.deepEqual(
    items.map((item) => item.kind),
    [
      "date_marker",
      "message_group",
      "unread_marker",
      "message_group",
      "event_marker",
      "date_marker",
      "message_group",
    ]
  )
  const firstGroup = items[1]
  assert.equal(firstGroup?.kind, "message_group")
  if (firstGroup?.kind === "message_group") {
    assert.deepEqual(
      firstGroup.messages.map((m) => m.seq),
      [1, 2]
    )
  }
})

test("resolveHandoverAutoReturnState handles paused countdown, missing expiry, and expired auto-return", () => {
  const pausedAt = "2026-12-03T10:00:00.000Z"
  const expiresAt = "2026-12-03T10:45:00.000Z"

  assert.deepEqual(
    resolveHandoverAutoReturnState({
      automationPausedAt: null,
      automationPauseExpiresAt: expiresAt,
      nowMs: Date.parse("2026-12-03T10:07:00.000Z"),
      locale: "en",
    }),
    { isPaused: false, resumeLabel: null }
  )

  assert.deepEqual(
    resolveHandoverAutoReturnState({
      automationPausedAt: pausedAt,
      automationPauseExpiresAt: null,
      nowMs: Date.parse("2026-12-03T10:07:00.000Z"),
      locale: "en",
    }),
    { isPaused: true, resumeLabel: null }
  )

  assert.deepEqual(
    resolveHandoverAutoReturnState({
      automationPausedAt: pausedAt,
      automationPauseExpiresAt: expiresAt,
      nowMs: null,
      locale: "en",
    }),
    { isPaused: true, resumeLabel: null }
  )

  assert.deepEqual(
    resolveHandoverAutoReturnState({
      automationPausedAt: pausedAt,
      automationPauseExpiresAt: expiresAt,
      nowMs: Date.parse("2026-12-03T10:07:00.000Z"),
      locale: "en",
    }),
    { isPaused: true, resumeLabel: "Bot resumes in 38m" }
  )

  assert.deepEqual(
    resolveHandoverAutoReturnState({
      automationPausedAt: pausedAt,
      automationPauseExpiresAt: expiresAt,
      nowMs: Date.parse("2026-12-03T10:07:00.000Z"),
      locale: "km",
    }),
    { isPaused: true, resumeLabel: "បូតនឹងបន្តក្នុង 38 នាទី" }
  )

  assert.deepEqual(
    resolveHandoverAutoReturnState({
      automationPausedAt: pausedAt,
      automationPauseExpiresAt: expiresAt,
      nowMs: Date.parse("2026-12-03T10:45:00.000Z"),
      locale: "en",
    }),
    { isPaused: false, resumeLabel: null }
  )
})

test("reconciles optimistic outbound messages with SSE/HTTP responses without duplication and supports rollback & unread sync", () => {
  const clientMessageId = "11111111-1111-4111-8111-111111111111"
  const existing = makeMessage(5)
  const optimistic = createOptimisticOutboundMessage({
    storeId: STORE_ID,
    conversationId: CONV_A,
    clientMessageId,
    type: "text",
    body: "On the way!",
  })

  const afterOptimistic = mergeConversationMessages([existing], [optimistic])
  assert.equal(afterOptimistic.length, 2)
  assert.equal(afterOptimistic[1]?.id, `optimistic:${clientMessageId}`)

  const serverMessage = makeMessage(6, {
    id: "22222222-2222-4222-8222-222222222222",
    direction: "outbound",
    body: "On the way!",
    metadata: { clientMessageId },
    deliveryStatus: "pending",
  })

  const afterSse = mergeConversationMessages(afterOptimistic, [serverMessage])
  assert.equal(afterSse.length, 2)
  assert.equal(afterSse[1]?.id, serverMessage.id)

  // Subsequent HTTP response with same serverMessage dedupes cleanly
  const afterHttp = mergeConversationMessages(afterSse, [serverMessage])
  assert.equal(afterHttp.length, 2)

  // Rollback removes only failed optimistic item
  const rolledBack = removeOptimisticMessage(afterOptimistic, clientMessageId)
  assert.deepEqual(rolledBack.map((m) => m.id), [existing.id])

  // Optimistic preview & unread count sync
  const convA = makeConversation(CONV_A, { unreadCount: 3 })
  const convB = makeConversation(CONV_B, {
    unreadCount: 1,
    lastMessageAt: "2026-12-02T10:05:00.000Z",
  })
  const bubbled = applyOptimisticMessageToConversation(
    [convB, convA],
    CONV_A,
    optimistic
  )
  assert.equal(bubbled[0]?.id, CONV_A)
  assert.equal(bubbled[0]?.lastMessagePreview, "On the way!")

  const cleared = applyInboxUnreadCount(bubbled, {
    type: "inbox.unread_count",
    storeId: STORE_ID,
    unreadTotal: 1,
    conversationId: CONV_A,
    conversationUnreadCount: 0,
    lastReadSeq: 6,
  })
  assert.equal(cleared.find((c) => c.id === CONV_A)?.unreadCount, 0)
  assert.equal(cleared.find((c) => c.id === CONV_A)?.lastReadSeq, 6)
})

test("applyInboxMessageUpdated and aggregateMessageReactions merge customer & staff emojis", () => {
  const like = QUICK_INBOX_REACTIONS[0]!.emoji
  const heart = QUICK_INBOX_REACTIONS[1]!.emoji
  const base = makeMessage(10, {
    providerMessageId: "42",
    metadata: mergeMessageReactionsMetadata({}, "customer", [heart], "2026-12-06T10:00:00.000Z"),
  })
  const updated = {
    ...base,
    metadata: mergeMessageReactionsMetadata(
      base.metadata,
      "staff",
      [heart],
      "2026-12-06T10:01:00.000Z"
    ),
  }

  const next = applyInboxMessageUpdated([base], {
    type: "inbox.message.updated",
    storeId: STORE_ID,
    conversationId: CONV_A,
    message: updated,
  })
  assert.equal(next.length, 1)

  const grouped = aggregateMessageReactions(next[0]!.metadata, "en")
  assert.equal(grouped.length, 1)
  assert.equal(grouped[0]?.emoji, heart)
  assert.equal(grouped[0]?.count, 2)
  assert.equal(grouped[0]?.customerReacted, true)
  assert.equal(grouped[0]?.staffReacted, true)
  assert.equal(resolveNextStaffReaction(next[0]!.metadata, heart), null)
  assert.equal(resolveNextStaffReaction(next[0]!.metadata, like), like)
})

test("applyInboxMessageCreated clears archivedAt on inbound messages only", () => {
  const archived = makeConversation(CONV_A, {
    status: "resolved",
    archivedAt: "2026-12-02T11:00:00.000Z",
  })

  const outboundRes = applyInboxMessageCreated([archived], {}, null, {
    type: "inbox.message.created",
    storeId: STORE_ID,
    conversationId: CONV_A,
    message: makeMessage(2, { direction: "outbound" }),
  })
  assert.equal(outboundRes.conversations[0]?.archivedAt, "2026-12-02T11:00:00.000Z")

  const inboundRes = applyInboxMessageCreated([archived], {}, null, {
    type: "inbox.message.created",
    storeId: STORE_ID,
    conversationId: CONV_A,
    message: makeMessage(3, { direction: "inbound" }),
  })
  assert.equal(inboundRes.conversations[0]?.archivedAt, null)
  assert.equal(inboundRes.conversations[0]?.status, "open")
})

test("applyInboxMessageCreated formats audio previews and applyInboxMessageUpdated merges hydrated attachments", () => {
  const conv = makeConversation(CONV_A, { channel: "messenger" })
  const audioMsg = makeMessage(2, {
    type: "audio",
    body: null,
    attachments: [
      {
        id: "att-voice-1",
        storeId: STORE_ID,
        messageId: "00000000-0000-4000-8000-000000000002",
        objectKey: `private/inbox/${STORE_ID}/voice.m4a`,
        mimeType: "audio/mp4",
        byteSize: 4096,
        telegramFileId: null,
        providerMediaId: "mid-att-1",
        processingState: "ready",
        createdAt: "2026-12-02T10:02:00.000Z",
      },
    ],
  })

  const created = applyInboxMessageCreated([conv], {}, CONV_A, {
    type: "inbox.message.created",
    storeId: STORE_ID,
    conversationId: CONV_A,
    message: audioMsg,
  })
  assert.equal(created.conversations[0]?.lastMessagePreview, "Voice message")

  const blankEcho = makeMessage(3, {
    direction: "outbound",
    type: "text",
    body: null,
    attachments: [],
  })
  const hydrated = applyInboxMessageUpdated([blankEcho], {
    type: "inbox.message.updated",
    storeId: STORE_ID,
    conversationId: CONV_A,
    message: {
      ...blankEcho,
      type: "audio",
      metadata: { hydrationAttempted: true, hydratedFromGraph: true },
      attachments: audioMsg.attachments,
    },
  })
  assert.equal(hydrated[0]?.type, "audio")
  assert.equal(hydrated[0]?.attachments.length, 1)
  assert.equal(hydrated[0]?.attachments[0]?.mimeType, "audio/mp4")
})
