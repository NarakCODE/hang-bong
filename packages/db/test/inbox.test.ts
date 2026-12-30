import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

import { PgDialect } from "drizzle-orm/pg-core"

import {
  CONVERSATION_CHANNELS,
  CONVERSATION_STATUSES,
  INBOX_HANDOVER_TTL_MS,
  MESSAGE_DELIVERY_STATUSES,
  MESSAGE_DIRECTIONS,
  MESSAGE_SENDER_TYPES,
  MESSAGE_TYPES,
  PLAN_INBOX_RETENTION_DAYS,
  RESERVED_INBOX_SLASH_COMMANDS,
  WRITE_STORE_PERMISSIONS,
  conversationListQuerySchema,
  hasStorePermission,
  inboxAttachmentSchema,
  inboxConversationItemSchema,
  inboxEntryKitSchema,
  inboxMessageAiMetadataSchema,
  inboxMessageSchema,
  inboxQuickReplySchema,
  markConversationReadBodySchema,
  messageListQuerySchema,
  messageSenderTypeSchema,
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
  buildOutboundConversationPausePatch,
  buildStoreAiRepliesSinceCondition,
  computeHandoverPauseExpiry,
  countStoreAiRepliesSince,
  decodeConversationCursor,
  encodeConversationCursor,
  getInboxRetentionCutoff,
  getInboxRetentionDaysForPlan,
  toInboxAttachment,
  toInboxConversation,
  toInboxConversationCustomer,
  toInboxConversationItem,
  toInboxMessage,
  toInboxQuickReply,
  type CreateOutboundMessageInput,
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
    assert.deepEqual(MESSAGE_SENDER_TYPES, ["human", "ai", "system"])
    assert.equal(messageSenderTypeSchema.parse("ai"), "ai")
    assert.equal(messageSenderTypeSchema.safeParse("bot").success, false)
    assert.deepEqual(
      inboxMessageAiMetadataSchema.parse({
        senderType: "ai",
        model: "gemini-3.5-flash-lite",
        needsHuman: false,
        matchedProductIds: [TEST_UUID_1],
      }),
      {
        senderType: "ai",
        model: "gemini-3.5-flash-lite",
        needsHuman: false,
        matchedProductIds: [TEST_UUID_1],
      }
    )
    assert.equal(
      inboxMessageAiMetadataSchema.safeParse({
        senderType: "human",
        model: "gemini-3.5-flash-lite",
        needsHuman: false,
      }).success,
      false
    )
    assert.deepEqual(MESSAGE_TYPES, [
      "text",
      "image",
      "audio",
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
      connectionId: TEST_UUID_1,
      contactId: TEST_UUID_3,
      externalThreadId: "123456789",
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
      firstName: "Sokha",
      lastName: null,
      phone: "+85512345678",
      defaultAddress: null,
      defaultLocationJson: null,
      lastReviewPromptedAt: null,
      notes: null,
      avatarUrl: null,
      languageCode: "km",
      profileCustomized: false,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    const contactRow = {
      externalUserId: "987654321",
      username: "sokha",
    }
    const convRow = {
      id: TEST_UUID_2,
      storeId: TEST_UUID_1,
      customerId: TEST_UUID_3,
      channel: "telegram" as const,
      connectionId: TEST_UUID_1,
      contactId: TEST_UUID_3,
      externalThreadId: "987654321",
      status: "open" as const,
      archivedAt: null,
      automationPausedAt: null,
      automationPauseExpiresAt: null,
      automationPausedBy: null,
      lastMessageSeq: 11,
      lastMessagePreview: "Receipt",
      lastMessageAt: now,
      lastInboundAt: now,
      policyWindowExpiresAt: null,
      createdAt: now,
      updatedAt: now,
    }
    const conv = toInboxConversation(convRow, customerRow, { contact: contactRow })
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
      customerRow,
      { contact: contactRow }
    )
    assert.equal(pausedConv.automationPauseExpiresAt, expiresAt.toISOString())
    assert.equal(
      inboxConversationItemSchema.safeParse({
        ...pausedConv,
        unreadCount: 0,
      }).success,
      true
    )

    const convItem = toInboxConversationItem(
      convRow,
      customerRow,
      3,
      8,
      contactRow
    )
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

  it("registers inbox tables and indexes in v2.0 0000_init", () => {
    const testDir = dirname(fileURLToPath(import.meta.url))
    const journalPath = resolve(testDir, "../drizzle/meta/_journal.json")
    const sqlPath = resolve(testDir, "../drizzle/0000_init.sql")

    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string; when: number }>
    }
    const entry = journal.entries.find((e) => e.idx === 0)
    assert.ok(entry)
    assert.equal(entry.tag, "0000_init")

    const migrationSql = readFileSync(sqlPath, "utf8")
    assert.match(migrationSql, /CREATE TYPE "public"\."channel_provider"/)
    assert.match(migrationSql, /CREATE TYPE "public"\."conversation_status"/)
    assert.match(migrationSql, /CREATE TYPE "public"\."message_direction"/)
    assert.match(migrationSql, /CREATE TYPE "public"\."message_type"/)
    assert.match(migrationSql, /CREATE TYPE "public"\."message_delivery_status"/)
    assert.match(migrationSql, /CREATE TABLE "conversations"/)
    assert.match(migrationSql, /CREATE TABLE "messages"/)
    assert.match(migrationSql, /CREATE TABLE "message_attachments"/)
    assert.match(migrationSql, /CREATE TABLE "conversation_reads"/)
    assert.match(migrationSql, /CREATE TABLE "quick_replies"/)
    assert.match(migrationSql, /CREATE UNIQUE INDEX "conversations_conn_thread_uidx"/)
    assert.match(migrationSql, /CREATE UNIQUE INDEX "messages_conv_dir_provider_uidx"/)
    assert.match(migrationSql, /CREATE UNIQUE INDEX "quick_replies_store_shortcut_uidx"/)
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

  it("preserves handover expiry column and store_created_at index in v2.0 0000_init", () => {
    const testDir = dirname(fileURLToPath(import.meta.url))
    const sqlPath = resolve(testDir, "../drizzle/0000_init.sql")
    const migrationSql = readFileSync(sqlPath, "utf8")
    assert.match(
      migrationSql,
      /"automation_pause_expires_at" timestamp with time zone/
    )
    assert.match(
      migrationSql,
      /CREATE INDEX "messages_store_created_at_idx" ON "messages" USING btree \("store_id","created_at"\)/
    )
  })

  it("computes outbound handover pause patches and supports AI reply non-pausing sends", () => {
    const now = new Date("2026-12-06T12:00:00.000Z")
    const skipped = buildOutboundConversationPausePatch({
      automationPausedAt: null,
      automationPauseExpiresAt: null,
      senderUserId: null,
      pauseAutomation: false,
      now,
    })
    assert.deepEqual(skipped, {})

    const started = buildOutboundConversationPausePatch({
      automationPausedAt: null,
      automationPauseExpiresAt: null,
      senderUserId: TEST_UUID_4,
      now,
    })
    assert.deepEqual(started, {
      automationPausedAt: now,
      automationPausedBy: TEST_UUID_4,
      automationPauseExpiresAt: computeHandoverPauseExpiry(now),
    })

    const existingPauseAt = new Date("2026-12-06T11:30:00.000Z")
    const extended = buildOutboundConversationPausePatch({
      automationPausedAt: existingPauseAt,
      automationPauseExpiresAt: new Date("2026-12-06T12:15:00.000Z"),
      senderUserId: TEST_UUID_4,
      pauseAutomation: true,
      now,
    })
    assert.deepEqual(extended, {
      automationPauseExpiresAt: computeHandoverPauseExpiry(now),
    })

    const expiredRestart = buildOutboundConversationPausePatch({
      automationPausedAt: existingPauseAt,
      automationPauseExpiresAt: new Date("2026-12-06T11:59:00.000Z"),
      senderUserId: null,
      now,
    })
    assert.deepEqual(expiredRestart, {
      automationPausedAt: now,
      automationPausedBy: null,
      automationPauseExpiresAt: computeHandoverPauseExpiry(now),
    })

    const aiInput: CreateOutboundMessageInput = {
      storeId: TEST_UUID_1,
      conversationId: TEST_UUID_2,
      senderUserId: null,
      pauseAutomation: false,
      deliveryStatus: "sent",
      body: "Hello from AI",
      metadata: {
        senderType: "ai",
        model: "gemini-3.5-flash-lite",
        needsHuman: false,
        matchedProductIds: [TEST_UUID_3],
      },
    }
    assert.equal(aiInput.senderUserId, null)
    assert.equal(aiInput.pauseAutomation, false)
    assert.equal(aiInput.deliveryStatus, "sent")
  })

  it("builds countStoreAiRepliesSince SQL condition and reads scalar count", async () => {
    const since = new Date("2026-12-06T00:00:00.000Z")
    const dialect = new PgDialect()
    const query = dialect.sqlToQuery(
      buildStoreAiRepliesSinceCondition(TEST_UUID_1, since)
    )

    assert.match(query.sql, /"messages"\."store_id" = \$1/)
    assert.match(query.sql, /"messages"\."direction" = \$2/)
    assert.match(query.sql, /"messages"\."created_at" >= \$3/)
    assert.match(query.sql, /"messages"\."metadata"->>'senderType' = 'ai'/)
    assert.deepEqual(query.params, [TEST_UUID_1, "outbound", since.toISOString()])

    const fakeDb = {
      select: () => ({
        from: () => ({
          where: async () => [{ count: 7 }],
        }),
      }),
    } as unknown as Parameters<typeof countStoreAiRepliesSince>[2]

    assert.equal(await countStoreAiRepliesSince(TEST_UUID_1, since, fakeDb), 7)
  })

  it("supports audio preview labels, contact displayName fallback, and migration 0023", () => {
    assert.equal(buildMessagePreview("audio", null), "[Voice message]")
    assert.equal(buildMessagePreview("audio", "  "), "[Voice message]")

    const now = new Date("2026-12-29T12:00:00.000Z")
    const customerWithoutName = {
      id: TEST_UUID_3,
      storeId: TEST_UUID_1,
      firstName: null,
      lastName: null,
      phone: null,
      avatarUrl: null,
      languageCode: null,
      profileCustomized: false,
      notes: null,
      archivedAt: null,
      defaultAddress: null,
      defaultLocationJson: null,
      lastReviewPromptedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    const projected = toInboxConversationCustomer(customerWithoutName, {
      externalUserId: "29196254366744239",
      username: null,
      displayName: "Sokha Meas",
    })
    assert.equal(projected.firstName, "Sokha Meas")
    assert.equal(projected.externalUserId, "29196254366744239")

    const testDir = dirname(fileURLToPath(import.meta.url))
    const journalPath = resolve(testDir, "../drizzle/meta/_journal.json")
    const sqlPath = resolve(testDir, "../drizzle/0023_audio_message_type.sql")
    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string }>
    }
    assert.ok(
      journal.entries.some((e) => e.idx === 23 && e.tag === "0023_audio_message_type")
    )
    const migrationSql = readFileSync(sqlPath, "utf8")
    assert.match(
      migrationSql,
      /ALTER TYPE "public"\."message_type" ADD VALUE IF NOT EXISTS 'audio'/
    )
  })
})
