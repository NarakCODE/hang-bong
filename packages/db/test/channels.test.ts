import assert from "node:assert/strict"
import { createCipheriv, randomBytes } from "node:crypto"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

import {
  CHANNEL_PROVIDERS,
  CONNECTION_STATUSES,
  ERROR_CODES,
  MESSAGE_KINDS,
  OUTBOUND_STATUSES,
  PLAN_MAX_CONNECTIONS_PER_PROVIDER,
  QUEUE_NAMES,
  WRITE_STORE_PERMISSIONS,
  channelConnectionDtoSchema,
  channelEntitlementSummarySchema,
  channelInboundJobSchema,
  channelOutboundJobSchema,
  conversationListQuerySchema,
  getDefaultChannelCapabilities,
  hasStorePermission,
  inboxConversationSchema,
  messengerConnectResponseSchema,
  messengerPageOptionSchema,
  messengerSelectPageBodySchema,
  normalizedChannelEventSchema,
  realtimeSseEventSchema,
  resolveMaxConnectionsPerProvider,
  sendResultSchema,
} from "@hangbong/contracts"

import {
  canTransitionDeliveryStatus,
  computeMessagingWindowState,
  decryptSecret,
  deriveLegacyTelegramConnectionStatus,
  encryptSecret,
  encryptSecretWithVersion,
  evaluateBackfillParityReport,
  extractCiphertextKeyVersion,
  getActiveEncryptionKeyVersion,
  sanitizeChannelMetadata,
  toChannelConnectionDto,
} from "../src/index.js"
import { parseBackfillCliArgs } from "../src/backfill-telegram-channels.js"

const UUID_1 = "11111111-1111-4111-8111-111111111111"
const UUID_2 = "22222222-2222-4222-8222-222222222222"
const UUID_3 = "33333333-3333-4333-8333-333333333333"
const UUID_4 = "44444444-4444-4444-8444-444444444444"

describe("omnichannel contracts & RBAC", () => {
  it("exposes expected provider, connection, message kind, and outbound status enums", () => {
    assert.deepEqual(CHANNEL_PROVIDERS, [
      "telegram",
      "messenger",
      "instagram",
      "whatsapp",
    ])
    assert.deepEqual(CONNECTION_STATUSES, [
      "pending",
      "active",
      "degraded",
      "reauth_required",
      "disconnected",
    ])
    assert.deepEqual(MESSAGE_KINDS, [
      "text",
      "image",
      "audio",
      "video",
      "file",
      "interactive",
      "unsupported",
    ])
    assert.deepEqual(OUTBOUND_STATUSES, [
      "pending",
      "sending",
      "sent",
      "delivered",
      "read",
      "failed",
      "unknown",
      "blocked",
    ])
    assert.equal(QUEUE_NAMES.channelInbound, "channel-inbound")
    assert.equal(QUEUE_NAMES.channelOutbound, "channel-outbound")
    assert.equal(ERROR_CODES.CHANNEL_WINDOW_CLOSED, "CHANNEL_WINDOW_CLOSED")
    assert.equal(ERROR_CODES.CHANNEL_REAUTH_REQUIRED, "CHANNEL_REAUTH_REQUIRED")
  })

  it("grants settings:channels to owner only and marks it as write permission", () => {
    assert.equal(hasStorePermission("owner", "settings:channels"), true)
    assert.equal(hasStorePermission("manager", "settings:channels"), false)
    assert.equal(hasStorePermission("cashier", "settings:channels"), false)
    assert.equal(WRITE_STORE_PERMISSIONS.has("settings:channels"), true)
  })

  it("validates normalized events, sendResult, job schemas, and conversation filter", () => {
    const nowIso = "2026-12-04T10:00:00.000Z"
    const inboundMsg = normalizedChannelEventSchema.parse({
      kind: "message",
      provider: "messenger",
      storeId: UUID_1,
      connectionId: UUID_2,
      dedupeKey: "mid.abc123",
      providerEventAt: "2026-12-04T09:59:58.000Z",
      receivedAt: nowIso,
      externalThreadId: "psid-9988",
      externalMessageId: "mid.abc123",
      replyToExternalMessageId: null,
      actor: {
        externalUserId: "psid-9988",
        username: null,
        displayName: "Sophea",
        firstName: "Sophea",
        lastName: null,
        avatarUrl: null,
        locale: "km_KH",
      },
      messageKind: "text",
      text: "សួស្តី",
      attachments: [],
    })
    assert.equal(inboundMsg.kind, "message")

    const receipt = normalizedChannelEventSchema.parse({
      kind: "read_receipt",
      provider: "messenger",
      storeId: UUID_1,
      connectionId: UUID_2,
      dedupeKey: "read:psid-9988:1733306400",
      providerEventAt: nowIso,
      receivedAt: nowIso,
      externalThreadId: "psid-9988",
      externalMessageIds: ["mid.1"],
      watermarkAt: nowIso,
    })
    assert.equal(receipt.kind, "read_receipt")

    const sendRes = sendResultSchema.parse({
      ok: false,
      status: "unknown",
      providerMessageId: null,
      acceptedAt: null,
      error: {
        category: "ambiguous_outcome",
        code: "CHANNEL_TIMEOUT",
        message: "Timed out awaiting provider response",
        retryable: false,
        retryAfterSeconds: null,
        providerCode: "ETIMEDOUT",
        requiresReauth: false,
      },
    })
    assert.equal(sendRes.status, "unknown")

    const inboundJob = channelInboundJobSchema.parse({
      inboundEventId: UUID_1,
      storeId: UUID_2,
      connectionId: UUID_3,
      provider: "telegram",
    })
    assert.equal(inboundJob.provider, "telegram")

    const outboundJob = channelOutboundJobSchema.parse({
      outboxId: UUID_1,
      messageId: UUID_2,
      storeId: UUID_3,
      connectionId: UUID_4,
      conversationId: UUID_1,
      provider: "messenger",
    })
    assert.equal(outboundJob.provider, "messenger")

    const convQuery = conversationListQuerySchema.parse({
      provider: "messenger",
      connectionId: UUID_2,
    })
    assert.equal(convQuery.provider, "messenger")
    assert.equal(convQuery.connectionId, UUID_2)

    const messengerCaps = getDefaultChannelCapabilities("messenger")
    assert.equal(messengerCaps.requiresMessagingWindow, true)
    assert.equal(messengerCaps.supportsNativeStorefront, false)
    assert.equal(
      getDefaultChannelCapabilities("telegram").requiresMessagingWindow,
      false
    )

    assert.equal(
      inboxConversationSchema.safeParse({
        id: UUID_1,
        storeId: UUID_2,
        customerId: UUID_3,
        channel: "messenger",
        externalChatId: null,
        connectionId: UUID_4,
        contactId: UUID_3,
        externalThreadId: "psid-9988",
        status: "open",
        automationPausedAt: null,
        automationPausedBy: null,
        lastMessageSeq: 1,
        lastMessagePreview: "Hi",
        lastMessageAt: nowIso,
        customer: {
          id: UUID_3,
          telegramUserId: null,
          telegramUsername: null,
          externalUserId: "psid-9988",
          handle: null,
          firstName: "Sophea",
          lastName: null,
          phone: null,
          avatarUrl: null,
          languageCode: "km",
        },
        createdAt: nowIso,
        updatedAt: nowIso,
      }).success,
      true
    )
  })

  it("strips secret fields when projecting ChannelConnectionDto and validates SSE event", () => {
    const now = new Date("2026-12-04T12:00:00.000Z")
    const sanitizedMeta = sanitizeChannelMetadata({
      pageCategory: "Retail",
      accessToken: "secret-should-strip",
      webhookSecret: "also-strip",
      nestedSafe: true,
    })
    assert.deepEqual(sanitizedMeta, {
      pageCategory: "Retail",
      nestedSafe: true,
    })

    const dto = toChannelConnectionDto({
      id: UUID_1,
      storeId: UUID_2,
      provider: "messenger",
      externalAccountId: "1234567890",
      displayName: "RoastCo Page",
      handle: "roastco",
      status: "active",
      capabilitiesVersion: 1,
      webhookSecretHash: "sha256-hash-must-not-leak",
      metadataJson: { pageCategory: "Coffee", encryptedToken: "strip-me" },
      lastWebhookAt: now,
      lastSyncAt: null,
      lastErrorCode: null,
      lastErrorAt: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    })

    assert.equal(channelConnectionDtoSchema.safeParse(dto).success, true)
    assert.equal("webhookSecretHash" in dto, false)
    assert.deepEqual(dto.metadata, { pageCategory: "Coffee" })

    assert.equal(
      realtimeSseEventSchema.safeParse({
        type: "channel.connection.updated",
        storeId: UUID_2,
        connection: dto,
      }).success,
      true
    )
  })
})

describe("crypto key versioning & backward compatibility", () => {
  it("decrypts legacy v1 ciphertexts and supports v2 key rotation", () => {
    const prevKey = process.env.MASTER_ENCRYPTION_KEY
    const prevV1 = process.env.MASTER_ENCRYPTION_KEY_V1
    const prevV2 = process.env.MASTER_ENCRYPTION_KEY_V2
    const prevVer = process.env.MASTER_ENCRYPTION_KEY_VERSION

    const key1 = randomBytes(32)
    const key2 = randomBytes(32)

    try {
      process.env.MASTER_ENCRYPTION_KEY = key1.toString("hex")
      delete process.env.MASTER_ENCRYPTION_KEY_V1
      process.env.MASTER_ENCRYPTION_KEY_V2 = key2.toString("base64")
      process.env.MASTER_ENCRYPTION_KEY_VERSION = "1"

      // Legacy unprefixed ciphertext (AES-256-GCM raw iv|tag|data base64)
      const iv = randomBytes(12)
      const cipher = createCipheriv("aes-256-gcm", key1, iv)
      const encrypted = Buffer.concat([
        cipher.update("legacy-bot-token", "utf8"),
        cipher.final(),
      ])
      const legacyCiphertext = Buffer.concat([
        iv,
        cipher.getAuthTag(),
        encrypted,
      ]).toString("base64")

      assert.equal(extractCiphertextKeyVersion(legacyCiphertext), 1)
      assert.equal(decryptSecret(legacyCiphertext), "legacy-bot-token")

      // v2 key encryption
      process.env.MASTER_ENCRYPTION_KEY_VERSION = "2"
      assert.equal(getActiveEncryptionKeyVersion(), 2)
      const v2 = encryptSecretWithVersion("page-access-token")
      assert.equal(v2.keyVersion, 2)
      assert.ok(v2.ciphertext.startsWith("v2:2:"))
      assert.equal(extractCiphertextKeyVersion(v2.ciphertext), 2)
      assert.equal(decryptSecret(v2.ciphertext), "page-access-token")

      // Legacy ciphertext still decrypts while active version is 2
      assert.equal(decryptSecret(legacyCiphertext), "legacy-bot-token")

      // Legacy encryptSecret MUST continue emitting unprefixed v1 base64 for rollback safety
      const legacyCompatCt = encryptSecret("another-secret")
      assert.equal(legacyCompatCt.startsWith("v2:"), false)
      assert.equal(extractCiphertextKeyVersion(legacyCompatCt), 1)
      assert.equal(decryptSecret(legacyCompatCt), "another-secret")
    } finally {
      if (prevKey === undefined) delete process.env.MASTER_ENCRYPTION_KEY
      else process.env.MASTER_ENCRYPTION_KEY = prevKey
      if (prevV1 === undefined) delete process.env.MASTER_ENCRYPTION_KEY_V1
      else process.env.MASTER_ENCRYPTION_KEY_V1 = prevV1
      if (prevV2 === undefined) delete process.env.MASTER_ENCRYPTION_KEY_V2
      else process.env.MASTER_ENCRYPTION_KEY_V2 = prevV2
      if (prevVer === undefined) delete process.env.MASTER_ENCRYPTION_KEY_VERSION
      else process.env.MASTER_ENCRYPTION_KEY_VERSION = prevVer
    }
  })
})

describe("delivery status monotonicity, messaging window & backfill helpers", () => {
  it("prevents out-of-order delivery status regressions", () => {
    assert.equal(canTransitionDeliveryStatus("pending", "sending"), true)
    assert.equal(canTransitionDeliveryStatus("sending", "sent"), true)
    assert.equal(canTransitionDeliveryStatus("sent", "delivered"), true)
    assert.equal(canTransitionDeliveryStatus("delivered", "read"), true)
    assert.equal(canTransitionDeliveryStatus("sent", "read"), true)

    // Regressions blocked
    assert.equal(canTransitionDeliveryStatus("delivered", "sent"), false)
    assert.equal(canTransitionDeliveryStatus("read", "delivered"), false)
    assert.equal(canTransitionDeliveryStatus("read", "failed"), false)
    assert.equal(canTransitionDeliveryStatus("sent", "pending"), false)
    assert.equal(canTransitionDeliveryStatus("sent", "failed"), false)

    // Recovery / reconciliation allowed
    assert.equal(canTransitionDeliveryStatus("failed", "pending"), true)
    assert.equal(canTransitionDeliveryStatus("unknown", "pending"), true)
    assert.equal(canTransitionDeliveryStatus("unknown", "delivered"), true)
  })

  it("computes provider-aware messaging window states", () => {
    const now = new Date("2026-12-04T12:00:00.000Z")
    assert.equal(computeMessagingWindowState("telegram", null, now).canSend, true)

    const unknownWin = computeMessagingWindowState("messenger", null, now)
    assert.equal(unknownWin.status, "unknown")
    assert.equal(unknownWin.canSend, false)
    assert.equal(unknownWin.blockCode, "CHANNEL_WINDOW_CLOSED")

    const closedWin = computeMessagingWindowState(
      "messenger",
      new Date("2026-12-04T11:59:00.000Z"),
      now
    )
    assert.equal(closedWin.status, "closed")
    assert.equal(closedWin.canSend, false)

    const closingSoon = computeMessagingWindowState(
      "messenger",
      new Date("2026-12-04T13:30:00.000Z"),
      now
    )
    assert.equal(closingSoon.status, "closing_soon")
    assert.equal(closingSoon.canSend, true)

    const openWin = computeMessagingWindowState(
      "messenger",
      new Date("2026-12-05T10:00:00.000Z"),
      now
    )
    assert.equal(openWin.status, "open")
    assert.equal(openWin.canSend, true)
  })

  it("derives legacy connection statuses and evaluates backfill parity", () => {
    assert.equal(
      deriveLegacyTelegramConnectionStatus({
        botTokenEncrypted: "enc",
        webhookSecretHash: "hash",
        deletedAt: null,
      }),
      "active"
    )
    assert.equal(
      deriveLegacyTelegramConnectionStatus({
        botTokenEncrypted: "enc",
        webhookSecretHash: null,
        deletedAt: null,
      }),
      "pending"
    )
    assert.equal(
      deriveLegacyTelegramConnectionStatus({
        botTokenEncrypted: "enc",
        webhookSecretHash: "hash",
        deletedAt: new Date(),
      }),
      "disconnected"
    )

    const cleanParity = evaluateBackfillParityReport(
      {
        legacyStoresWithBot: 5,
        telegramConnections: 5,
        legacyStoresWithToken: 4,
        activeTelegramCredentials: 4,
        legacyTelegramCustomers: 42,
        telegramContacts: 42,
        legacyTelegramConversations: 30,
        backfilledTelegramConversations: 30,
      },
      {
        ambiguousStoresWithoutBotId: 0,
        conversationsMissingConnection: 0,
        conversationsMissingContact: 0,
        conversationsMissingThreadId: 0,
        messagesMissingConnection: 0,
        orphanOrderCustomers: 0,
        orphanOrderDraftCustomers: 0,
        orphanPaymentRequestLinks: 0,
        orphanPaymentTxCustomers: 0,
      }
    )
    assert.equal(cleanParity.ok, true)

    const brokenParity = evaluateBackfillParityReport(
      cleanParity.counts,
      { ...cleanParity.anomalies, conversationsMissingConnection: 1 }
    )
    assert.equal(brokenParity.ok, false)
  })

  it("registers 0015_omnichannel_foundation idempotent migration in journal", () => {
    const testDir = dirname(fileURLToPath(import.meta.url))
    const journalPath = resolve(testDir, "../drizzle/meta/_journal.json")
    const sqlPath = resolve(
      testDir,
      "../drizzle/0015_omnichannel_foundation.sql"
    )

    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string; when: number }>
    }
    const entry = journal.entries.find((e) => e.idx === 15)
    assert.ok(entry)
    assert.equal(entry.tag, "0015_omnichannel_foundation")
    assert.ok(entry.when > 1795990000000)

    const migrationSql = readFileSync(sqlPath, "utf8")
    assert.match(migrationSql, /CREATE TYPE "public"\."channel_provider"/)
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "channel_connections"/)
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "channel_credentials"/)
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "channel_contacts"/)
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "inbound_events"/)
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS "message_outbox"/)
    assert.match(
      migrationSql,
      /CREATE UNIQUE INDEX IF NOT EXISTS "messages_conv_outbound_client_key_uidx"/
    )
    assert.match(
      migrationSql,
      /CREATE UNIQUE INDEX IF NOT EXISTS "conversations_store_channel_chat_uidx" ON "conversations" USING btree \("store_id", "channel", "external_chat_id"\) WHERE "conversations"\."external_chat_id" IS NOT NULL;/
    )
    assert.match(migrationSql, /ON DELETE SET NULL \("connection_id"\)/)
    assert.match(migrationSql, /ON DELETE SET NULL \("contact_id"\)/)

    const inboxTsPath = resolve(testDir, "../src/inbox.ts")
    const inboxTs = readFileSync(inboxTsPath, "utf8")
    assert.equal(inboxTs.includes("isNull(conversations.connectionId)"), false)
  })

  it("parses backfill CLI flags and bounds batchSize", () => {
    assert.deepEqual(parseBackfillCliArgs([]), {
      dryRun: false,
      verifyOnly: false,
      batchSize: 500,
    })
    assert.deepEqual(
      parseBackfillCliArgs(["--dry-run", "--batch-size=250"]),
      {
        dryRun: true,
        verifyOnly: false,
        batchSize: 250,
      }
    )
    assert.deepEqual(
      parseBackfillCliArgs(["--verify-only", "--batch-size", "1000"]),
      {
        dryRun: false,
        verifyOnly: true,
        batchSize: 1000,
      }
    )
    assert.throws(() => parseBackfillCliArgs(["--batch-size=0"]))
    assert.throws(() => parseBackfillCliArgs(["--batch-size=2001"]))
    assert.throws(() => parseBackfillCliArgs(["--unknown-flag"]))
  })

  it("validates Messenger onboarding schemas and entitlement connection caps", () => {
    assert.deepEqual(PLAN_MAX_CONNECTIONS_PER_PROVIDER, {
      free: 1,
      starter: 2,
      growth: 5,
      pro: 20,
    })
    assert.equal(resolveMaxConnectionsPerProvider("free"), 1)
    assert.equal(resolveMaxConnectionsPerProvider("starter"), 2)
    assert.equal(resolveMaxConnectionsPerProvider("growth"), 5)
    assert.equal(resolveMaxConnectionsPerProvider("pro"), 20)
    assert.equal(resolveMaxConnectionsPerProvider(null), 1)
    assert.equal(
      resolveMaxConnectionsPerProvider("free", { maxConnectionsPerProvider: 4 }),
      4
    )

    assert.equal(
      messengerConnectResponseSchema.safeParse({
        authorizationUrl: "https://www.facebook.com/v21.0/dialog/oauth?state=abc",
        state: "state-token-1234",
      }).success,
      true
    )

    const pageOption = messengerPageOptionSchema.parse({
      pageId: "100200300400",
      name: "HangBong Demo Page",
      category: "Shopping & Retail",
      pictureUrl: "https://graph.facebook.com/100200300400/picture",
      alreadyConnectedToStoreId: null,
    })
    assert.equal("accessToken" in pageOption, false)

    assert.equal(
      messengerSelectPageBodySchema.safeParse({
        selectionToken: "selection-token-1234567890",
        pageId: "100200300400",
      }).success,
      true
    )

    assert.equal(
      channelEntitlementSummarySchema.safeParse({
        plan: "growth",
        maxConnectionsPerProvider: 5,
        activeCountsByProvider: {
          telegram: 1,
          messenger: 2,
          instagram: 0,
          whatsapp: 0,
        },
      }).success,
      true
    )
  })
})
