import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

import {
  CONVERSATION_CHANNELS,
  CONVERSATION_STATUSES,
  INBOX_HANDOVER_TTL_MS,
  MESSAGE_DELIVERY_STATUSES,
  MESSAGE_DIRECTIONS,
  MESSAGE_TYPES,
  PLAN_INBOX_RETENTION_DAYS,
  RESERVED_INBOX_SLASH_COMMANDS,
  WRITE_STORE_PERMISSIONS,
  conversationListQuerySchema,
  hasStorePermission,
  inboxAttachmentSchema,
  inboxConversationItemSchema,
  inboxEntryKitSchema,
  inboxMessageSchema,
  inboxQuickReplySchema,
  markConversationReadBodySchema,
  messageListQuerySchema,
  patchConversationBodySchema,
  quickReplyBodySchema,
  quickReplyPatchSchema,
  sendInboxMessageBodySchema,
  telegramOutboundJobSchema,
  wsClientFrameSchema,
  wsServerFrameSchema,
} from "@hangbong/contracts"

import {
  DEFAULT_INBOX_RETENTION_DAYS,
  PRESERVED_INBOX_MESSAGE_TYPES,
  buildMessagePreview,
  computeHandoverPauseExpiry,
  decodeConversationCursor,
  encodeConversationCursor,
  getInboxRetentionCutoff,
  getInboxRetentionDaysForPlan,
  toInboxAttachment,
  toInboxConversation,
  toInboxConversationItem,
  toInboxMessage,
  toInboxQuickReply,
} from "../src/inbox.js"

const TEST_UUID_1 = "11111111-1111-4111-8111-111111111111"
const TEST_UUID_2 = "22222222-2222-4222-8222-222222222222"
const TEST_UUID_3 = "33333333-3333-4333-8333-333333333333"
const TEST_UUID_4 = "44444444-4444-4444-8444-444444444444"

describe("inbox RBAC permissions", () => {
  it("grants inbox:view and inbox:reply to owner, manager, cashier, fulfillment only", () => {
    for (const role of ["owner", "manager", "cashier", "fulfillment"] as const) {
      assert.equal(hasStorePermission(role, "inbox:view"), true)
      assert.equal(hasStorePermission(role, "inbox:reply"), true)
    }
    assert.equal(hasStorePermission("catalog_editor", "inbox:view"), false)
    assert.equal(hasStorePermission("catalog_editor", "inbox:reply"), false)
    assert.equal(WRITE_STORE_PERMISSIONS.has("inbox:reply"), true)
    assert.equal(WRITE_STORE_PERMISSIONS.has("inbox:view"), false)
  })
})

describe("inbox contracts", () => {
  it("exposes expected inbox enum arrays", () => {
    assert.deepEqual(CONVERSATION_CHANNELS, [
      "telegram",
      "messenger",
      "instagram",
      "whatsapp",
    ])
    assert.deepEqual(CONVERSATION_STATUSES, ["open", "pending", "resolved"])
    assert.deepEqual(MESSAGE_DIRECTIONS, ["inbound", "outbound", "system"])
    assert.deepEqual(MESSAGE_TYPES, [
      "text",
      "image",
      "product_card",
      "payment_request",
      "receipt",
    ])
    assert.deepEqual(MESSAGE_DELIVERY_STATUSES, [
      "pending",
      "sending",
      "sent",
      "delivered",
      "read",
      "failed",
      "unknown",
      "blocked",
    ])
  })

  it("validates conversationListQuerySchema and messageListQuerySchema", () => {
    const convDefault = conversationListQuerySchema.parse({})
    assert.equal(convDefault.limit, 30)

    const convFiltered = conversationListQuerySchema.parse({
      status: "open",
      search: "  dara ",
      cursor: "abc",
      limit: "50",
    })
    assert.equal(convFiltered.status, "open")
    assert.equal(convFiltered.search, "dara")
    assert.equal(convFiltered.limit, 50)

    const msgDefault = messageListQuerySchema.parse({})
    assert.equal(msgDefault.limit, 50)

    const msgBackfill = messageListQuerySchema.parse({
      afterSeq: "0",
      limit: "25",
    })
    assert.equal(msgBackfill.afterSeq, 0)
    assert.equal(msgBackfill.limit, 25)

    assert.equal(
      messageListQuerySchema.safeParse({ beforeSeq: 0 }).success,
      false
    )
    assert.equal(
      messageListQuerySchema.safeParse({ beforeSeq: 10, afterSeq: 0 }).success,
      false
    )
  })

  it("validates sendInboxMessageBodySchema, patch, read, and quick reply schemas", () => {
    const textMsg = sendInboxMessageBodySchema.parse({ body: " Hello " })
    assert.equal(textMsg.type, "text")
    assert.equal(textMsg.body, "Hello")

    const imgMsg = sendInboxMessageBodySchema.parse({
      type: "image",
      attachmentIds: [TEST_UUID_1],
    })
    assert.equal(imgMsg.type, "image")

    assert.equal(sendInboxMessageBodySchema.safeParse({}).success, false)
    assert.equal(
      sendInboxMessageBodySchema.safeParse({ type: "image", body: "caption" })
        .success,
      false
    )

    assert.deepEqual(
      patchConversationBodySchema.parse({
        status: "resolved",
        automationPaused: false,
      }),
      { status: "resolved", automationPaused: false }
    )
    assert.equal(patchConversationBodySchema.safeParse({}).success, false)

    assert.deepEqual(markConversationReadBodySchema.parse({}), {})
    assert.deepEqual(
      markConversationReadBodySchema.parse({ lastReadSeq: 12 }),
      { lastReadSeq: 12 }
    )

    const qr = quickReplyBodySchema.parse({
      shortcut: " Greeting_1 ",
      title: "Greeting",
      bodyEn: "Hello!",
      bodyKm: "សួស្តី!",
    })
    assert.equal(qr.shortcut, "greeting_1")

    assert.equal(
      quickReplyBodySchema.safeParse({
        shortcut: "bad shortcut",
        title: "Bad",
        bodyEn: "Hi",
      }).success,
      false
    )
    assert.equal(
      quickReplyBodySchema.safeParse({
        shortcut: "empty",
        title: "Empty",
      }).success,
      false
    )

    assert.equal(quickReplyPatchSchema.safeParse({}).success, false)
    assert.equal(
      quickReplyPatchSchema.safeParse({ title: "Updated" }).success,
      true
    )

    assert.deepEqual(RESERVED_INBOX_SLASH_COMMANDS, [
      "khqr",
      "item",
      "order",
      "km",
      "en",
    ])
    for (const cmd of RESERVED_INBOX_SLASH_COMMANDS) {
      for (const variant of [cmd, `/${cmd}`, ` /${cmd.toUpperCase()} `]) {
        assert.equal(
          quickReplyBodySchema.safeParse({
            shortcut: variant,
            title: "Reserved",
            bodyEn: "Text",
          }).success,
          false
        )
        assert.equal(
          quickReplyPatchSchema.safeParse({ shortcut: variant }).success,
          false
        )
      }
    }
    const strippedShortcut = quickReplyBodySchema.parse({
      shortcut: " /Promo_1 ",
      title: "Promo",
      bodyEn: "Promo text",
    })
    assert.equal(strippedShortcut.shortcut, "promo_1")

    assert.equal(INBOX_HANDOVER_TTL_MS, 45 * 60 * 1000)
    assert.deepEqual(PLAN_INBOX_RETENTION_DAYS, {
      free: 14,
      starter: 30,
      growth: 90,
      pro: 365,
    })

    assert.equal(
      inboxEntryKitSchema.safeParse({
        storeId: TEST_UUID_1,
        botUsername: "hangbong_shop_bot",
        deepLink: "https://t.me/hangbong_shop_bot?start=catalog",
        qrPayload: "https://t.me/hangbong_shop_bot?start=catalog",
        botConnected: true,
      }).success,
      true
    )
  })

  it("validates extended wsClientFrameSchema, wsServerFrameSchema, and telegramOutboundJobSchema", () => {
    const clientFrames = [
      {
        type: "subscribe_inbox",
        storeId: TEST_UUID_1,
        impersonationSessionId: TEST_UUID_2,
      },
      { type: "unsubscribe_inbox", storeId: TEST_UUID_1 },
    ]
    for (const frame of clientFrames) {
      assert.equal(wsClientFrameSchema.safeParse(frame).success, true)
    }

    const sampleAttachment = inboxAttachmentSchema.parse({
      id: TEST_UUID_4,
      storeId: TEST_UUID_1,
      messageId: TEST_UUID_3,
      objectKey: `private/inbox/${TEST_UUID_1}/${TEST_UUID_3}/photo.jpg`,
      mimeType: "image/jpeg",
      byteSize: 1024,
      telegramFileId: null,
      createdAt: "2026-12-02T00:00:00.000Z",
    })

    const sampleMessage = inboxMessageSchema.parse({
      id: TEST_UUID_3,
      seq: 5,
      storeId: TEST_UUID_1,
      conversationId: TEST_UUID_2,
      direction: "outbound",
      type: "text",
      body: "On the way!",
      metadata: {},
      senderUserId: TEST_UUID_4,
      providerMessageId: null,
      deliveryStatus: "pending",
      deliveryError: null,
      attachments: [sampleAttachment],
      createdAt: "2026-12-02T00:00:00.000Z",
    })

    const sampleConversation = inboxConversationItemSchema.parse({
      id: TEST_UUID_2,
      storeId: TEST_UUID_1,
      customerId: TEST_UUID_3,
      channel: "telegram",
      externalChatId: 123456789,
      status: "open",
      automationPausedAt: "2026-12-02T00:00:00.000Z",
      automationPauseExpiresAt: "2026-12-02T00:45:00.000Z",
      automationPausedBy: TEST_UUID_4,
      lastMessageSeq: 5,
      lastMessagePreview: "On the way!",
      lastMessageAt: "2026-12-02T00:00:00.000Z",
      unreadCount: 0,
      customer: {
        id: TEST_UUID_3,
        telegramUserId: 123456789,
        telegramUsername: "dara",
        firstName: "Dara",
        lastName: "Sok",
        phone: null,
        avatarUrl: null,
        languageCode: "km",
      },
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    })

    const serverFrames = [
      { type: "inbox.subscribed", storeId: TEST_UUID_1 },
      {
        type: "inbox.unsubscribed",
        storeId: TEST_UUID_1,
        reason: "revoked",
      },
      {
        type: "inbox.message.created",
        storeId: TEST_UUID_1,
        conversationId: TEST_UUID_2,
        message: sampleMessage,
      },
      {
        type: "inbox.message.status_changed",
        storeId: TEST_UUID_1,
        conversationId: TEST_UUID_2,
        messageId: TEST_UUID_3,
        deliveryStatus: "sent",
        providerMessageId: "9988",
        deliveryError: null,
      },
      {
        type: "inbox.conversation.updated",
        storeId: TEST_UUID_1,
        conversation: sampleConversation,
      },
    ]
    for (const frame of serverFrames) {
      assert.equal(wsServerFrameSchema.safeParse(frame).success, true)
    }

    const job = telegramOutboundJobSchema.parse({
      groupKey: TEST_UUID_1,
      storeId: TEST_UUID_1,
      chatId: 123456789,
      kind: "photo",
      text: "Here is your item",
      inboxMessageId: TEST_UUID_3,
      conversationId: TEST_UUID_2,
      attachmentObjectKey: `private/inbox/${TEST_UUID_1}/${TEST_UUID_3}/photo.jpg`,
    })
    assert.equal(job.inboxMessageId, TEST_UUID_3)
    assert.equal(job.conversationId, TEST_UUID_2)
  })
})

describe("inbox db serializers & migration", () => {
  it("builds normalized previews and encodes/decodes cursors", () => {
    assert.equal(buildMessagePreview("text", "  Hello   world \n "), "Hello world")
    assert.equal(buildMessagePreview("image", null), "[Image]")
    assert.equal(buildMessagePreview("payment_request", ""), "[Payment request]")
    const longText = "a".repeat(200)
    const clipped = buildMessagePreview("text", longText)
    assert.equal(clipped.length, 160)
    assert.ok(clipped.endsWith("…"))

    const ts = "2026-12-02T12:34:56.789Z"
    const cursor = encodeConversationCursor(ts, TEST_UUID_1)
    const decoded = decodeConversationCursor(cursor)
    assert.ok(decoded)
    assert.equal(decoded.ts.toISOString(), ts)
    assert.equal(decoded.id, TEST_UUID_1)

    assert.equal(decodeConversationCursor("not-valid-base64!"), null)
  })

  it("serializes inbox rows to contract DTOs", () => {
    const now = new Date("2026-12-02T01:00:00.000Z")
    const attachment = toInboxAttachment({
      id: TEST_UUID_4,
      storeId: TEST_UUID_1,
      messageId: TEST_UUID_3,
      objectKey: `private/inbox/${TEST_UUID_1}/${TEST_UUID_3}/pic.png`,
      mimeType: "image/png",
      byteSize: 2048,
      telegramFileId: "tg-file-1",
      createdAt: now,
    })
    assert.equal(attachment.createdAt, now.toISOString())

    const message = toInboxMessage(
      {
        id: TEST_UUID_3,
        seq: 11,
        storeId: TEST_UUID_1,
        conversationId: TEST_UUID_2,
        direction: "inbound",
        type: "image",
        body: "Receipt",
        metadata: { source: "telegram" },
        senderUserId: null,
        providerMessageId: "42",
        deliveryStatus: "sent",
        deliveryError: null,
        createdAt: now,
      },
      [attachment]
    )
    assert.equal(message.attachments.length, 1)
    assert.equal(message.seq, 11)

    const customerRow = {
      id: TEST_UUID_3,
      storeId: TEST_UUID_1,
      telegramUserId: 987654321,
      telegramUsername: "sokha",
      firstName: "Sokha",
      lastName: null,
      phone: "+85512345678",
      avatarUrl: null,
      languageCode: "km",
      createdAt: now,
      updatedAt: now,
    }
    const convRow = {
      id: TEST_UUID_2,
      storeId: TEST_UUID_1,
      customerId: TEST_UUID_3,
      channel: "telegram" as const,
      externalChatId: 987654321,
      status: "open" as const,
      automationPausedAt: null,
      automationPauseExpiresAt: null,
      automationPausedBy: null,
      lastMessageSeq: 11,
      lastMessagePreview: "Receipt",
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    }
    const conv = toInboxConversation(convRow, customerRow)
    assert.equal(conv.customer.telegramUsername, "sokha")
    assert.equal(conv.automationPauseExpiresAt, null)

    const expiresAt = computeHandoverPauseExpiry(now)
    assert.equal(
      expiresAt.toISOString(),
      new Date(now.getTime() + 45 * 60_000).toISOString()
    )
    const pausedConv = toInboxConversation(
      {
        ...convRow,
        automationPausedAt: now,
        automationPauseExpiresAt: expiresAt,
      },
      customerRow
    )
    assert.equal(pausedConv.automationPauseExpiresAt, expiresAt.toISOString())
    assert.equal(
      inboxConversationItemSchema.safeParse({
        ...pausedConv,
        unreadCount: 0,
      }).success,
      true
    )

    const convItem = toInboxConversationItem(convRow, customerRow, 3, 8)
    assert.equal(convItem.unreadCount, 3)
    assert.equal(convItem.lastReadSeq, 8)

    const qr = toInboxQuickReply({
      id: TEST_UUID_4,
      storeId: TEST_UUID_1,
      shortcut: "hi",
      title: "Hi",
      bodyEn: "Hello",
      bodyKm: "សួស្តី",
      createdAt: now,
      updatedAt: now,
    })
    assert.equal(inboxQuickReplySchema.safeParse(qr).success, true)
  })

  it("registers 0008_inbox idempotent migration in journal", () => {
    const testDir = dirname(fileURLToPath(import.meta.url))
    const journalPath = resolve(testDir, "../drizzle/meta/_journal.json")
    const sqlPath = resolve(testDir, "../drizzle/0008_inbox.sql")

    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string; when: number }>
    }
    const entry = journal.entries.find((e) => e.idx === 8)
    assert.ok(entry)
    assert.equal(entry.tag, "0008_inbox")
    assert.equal(entry.when, 1795930000000)

    const migrationSql = readFileSync(sqlPath, "utf8")
    assert.match(migrationSql, /CREATE TYPE "public"\."conversation_channel"/)
    assert.match(migrationSql, /CREATE TYPE "public"\."conversation_status"/)
    assert.match(migrationSql, /CREATE TYPE "public"\."message_direction"/)
    assert.match(migrationSql, /CREATE TYPE "public"\."message_type"/)
    assert.match(migrationSql, /CREATE TYPE "public"\."message_delivery_status"/)
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "conversations"/)
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "messages"/)
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "message_attachments"/)
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "conversation_reads"/)
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "quick_replies"/)
    assert.match(migrationSql, /CREATE UNIQUE INDEX IF NOT EXISTS "conversations_store_channel_chat_uidx"/)
    assert.match(migrationSql, /CREATE UNIQUE INDEX IF NOT EXISTS "messages_conv_dir_provider_uidx"/)
    assert.match(migrationSql, /CREATE UNIQUE INDEX IF NOT EXISTS "quick_replies_store_shortcut_uidx"/)
  })

  it("computes handover expiry and tier-based retention cutoffs", () => {
    const now = new Date("2026-12-03T12:00:00.000Z")
    assert.equal(
      computeHandoverPauseExpiry(now).toISOString(),
      "2026-12-03T12:45:00.000Z"
    )

    assert.equal(getInboxRetentionDaysForPlan("free"), 14)
    assert.equal(getInboxRetentionDaysForPlan("starter"), 30)
    assert.equal(getInboxRetentionDaysForPlan("growth"), 90)
    assert.equal(getInboxRetentionDaysForPlan("pro"), 365)
    assert.equal(
      getInboxRetentionDaysForPlan(null),
      DEFAULT_INBOX_RETENTION_DAYS
    )
    assert.equal(
      getInboxRetentionDaysForPlan("unknown"),
      DEFAULT_INBOX_RETENTION_DAYS
    )

    assert.equal(
      getInboxRetentionCutoff("free", now).toISOString(),
      "2026-11-19T12:00:00.000Z"
    )
    assert.equal(
      getInboxRetentionCutoff("pro", now).toISOString(),
      "2025-12-03T12:00:00.000Z"
    )
    assert.deepEqual(PRESERVED_INBOX_MESSAGE_TYPES, [
      "payment_request",
      "receipt",
    ])
  })

  it("registers 0010_inbox_handover_expiry idempotent migration in journal", () => {
    const testDir = dirname(fileURLToPath(import.meta.url))
    const journalPath = resolve(testDir, "../drizzle/meta/_journal.json")
    const sqlPath = resolve(testDir, "../drizzle/0010_inbox_handover_expiry.sql")

    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string; when: number }>
    }
    const entry = journal.entries.find((e) => e.idx === 10)
    assert.ok(entry)
    assert.equal(entry.tag, "0010_inbox_handover_expiry")
    assert.equal(entry.when, 1795950000000)

    const migrationSql = readFileSync(sqlPath, "utf8")
    assert.match(
      migrationSql,
      /ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "automation_pause_expires_at" timestamp with time zone/
    )
    assert.match(
      migrationSql,
      /CREATE INDEX IF NOT EXISTS "messages_store_created_at_idx" ON "messages" USING btree \("store_id", "created_at"\)/
    )
  })
})
