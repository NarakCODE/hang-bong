import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { GrammyError } from "grammy"
import type { Update } from "grammy/types"

import {
  ERROR_CODES,
  channelConnectionDtoSchema,
  normalizedChannelEventSchema,
  sendResultSchema,
  type ChannelContext,
  type OutboundMessagePayload,
} from "@hangbong/contracts"

import { decideTelegramWebhookLane } from "../../src/bot/update-guard-pure.js"
import { AppError } from "../../src/lib/errors.js"
import { createChannelRegistry } from "../../src/modules/channels/registry.js"
import { TelegramChannelAdapter } from "../../src/modules/channels/telegram-adapter.js"
import { buildChannelOutboundJobId } from "../../src/modules/channels/telegram-adapter-pure.js"

const STORE_ID = "11111111-1111-4111-8111-111111111111"
const CONNECTION_ID = "22222222-2222-4222-8222-222222222222"
const CONV_ID = "33333333-3333-4333-8333-333333333333"
const MSG_ID = "44444444-4444-4444-8444-444444444444"

const CTX: ChannelContext = {
  storeId: STORE_ID,
  connectionId: CONNECTION_ID,
  provider: "telegram",
  externalAccountId: "987654321",
}

function makeGrammyError(
  code: number,
  description: string,
  retryAfter?: number
): GrammyError {
  return new GrammyError(
    description,
    {
      ok: false,
      error_code: code,
      description,
      ...(retryAfter !== undefined ? { parameters: { retry_after: retryAfter } } : {}),
    },
    "sendMessage",
    {}
  )
}

describe("channel registry and Telegram adapter", () => {
  it("registers telegram and deterministically rejects unsupported providers", () => {
    const registry = createChannelRegistry({
      telegramAdapter: new TelegramChannelAdapter({
        resolveToken: async () => null,
      }),
      messengerEnabled: false,
      instagramEnabled: false,
    })

    assert.deepEqual(registry.listProviders(), ["telegram"])
    assert.equal(registry.has("telegram"), true)
    assert.equal(registry.has("messenger"), false)

    for (const unsupported of ["messenger", "instagram", "whatsapp"] as const) {
      assert.throws(
        () => registry.get(unsupported),
        (err: unknown) =>
          err instanceof AppError &&
          err.code === ERROR_CODES.CHANNEL_UNSUPPORTED &&
          err.statusCode === 400
      )
    }
  })

  it("reports Telegram capabilities accurately", async () => {
    const adapter = new TelegramChannelAdapter({
      resolveToken: async () => null,
    })
    const caps = await adapter.capabilities(CTX)
    assert.equal(caps.requiresMessagingWindow, false)
    assert.equal(caps.supportsNativeStorefront, true)
    assert.equal(caps.supportsProductCard, true)
    assert.equal(caps.supportsDeliveryReceipt, false)
    assert.ok(caps.supportedMessageKinds.includes("text"))
    assert.ok(caps.supportedMessageKinds.includes("image"))
  })

  it("normalizes Telegram text, photo, callback_query, and unsupported updates without secrets", async () => {
    const adapter = new TelegramChannelAdapter({
      resolveToken: async () => null,
    })

    const textUpdate: Update = {
      update_id: 5001,
      message: {
        message_id: 42,
        date: 1_700_000_000,
        chat: { id: 777001, type: "private", first_name: "Sokha" },
        from: {
          id: 777001,
          is_bot: false,
          first_name: "Sokha",
          last_name: "Chan",
          username: "sokha_c",
          language_code: "km",
        },
        text: "Hello store",
      },
    }
    const textEvents = await adapter.normalizeEvent(CTX, textUpdate)
    assert.equal(textEvents.length, 1)
    const parsedText = normalizedChannelEventSchema.parse(textEvents[0])
    assert.equal(parsedText.kind, "message")
    if (parsedText.kind === "message") {
      assert.equal(parsedText.dedupeKey, "tg:upd:5001")
      assert.equal(parsedText.externalThreadId, "777001")
      assert.equal(parsedText.externalMessageId, "42")
      assert.equal(parsedText.messageKind, "text")
      assert.equal(parsedText.text, "Hello store")
      assert.equal(parsedText.actor.username, "sokha_c")
      assert.equal(parsedText.providerEventAt, "2023-11-14T22:13:20.000Z")
    }

    const photoUpdate: Update = {
      update_id: 5002,
      message: {
        message_id: 43,
        date: 1_700_000_010,
        chat: { id: 777001, type: "private", first_name: "Sokha" },
        from: { id: 777001, is_bot: false, first_name: "Sokha" },
        caption: "My receipt",
        photo: [
          {
            file_id: "small_id",
            file_unique_id: "u1",
            width: 90,
            height: 90,
            file_size: 1000,
          },
          {
            file_id: "large_id",
            file_unique_id: "u2",
            width: 800,
            height: 800,
            file_size: 55_000,
          },
        ],
      },
    }
    const photoEvents = await adapter.normalizeEvent(CTX, photoUpdate)
    const parsedPhoto = normalizedChannelEventSchema.parse(photoEvents[0])
    assert.equal(parsedPhoto.kind, "message")
    if (parsedPhoto.kind === "message") {
      assert.equal(parsedPhoto.messageKind, "image")
      assert.equal(parsedPhoto.text, "My receipt")
      assert.equal(parsedPhoto.attachments[0]?.externalMediaId, "large_id")
    }

    const unsupportedUpdate = {
      update_id: 5003,
      my_chat_member: {},
    }
    const unsupportedEvents = await adapter.normalizeEvent(CTX, unsupportedUpdate)
    const parsedUnsupported = normalizedChannelEventSchema.parse(
      unsupportedEvents[0]
    )
    assert.equal(parsedUnsupported.kind, "unsupported")
    if (parsedUnsupported.kind === "unsupported") {
      assert.equal(parsedUnsupported.rawEventType, "my_chat_member")
    }
  })

  it("maps send outcomes cleanly and never leaks token into SendResult", async () => {
    const fakeSecret = "987654321:SUPER_SECRET_BOT_TOKEN_DO_NOT_LEAK"
    const payload: OutboundMessagePayload = {
      messageId: MSG_ID,
      conversationId: CONV_ID,
      storeId: STORE_ID,
      connectionId: CONNECTION_ID,
      externalThreadId: "777001",
      kind: "text",
      body: "Order ready",
      attachments: [],
      replyToProviderMessageId: null,
      metadata: {},
    }

    const okAdapter = new TelegramChannelAdapter({
      resolveToken: async () => ({ accessToken: fakeSecret }),
      transport: async () => ({ providerMessageId: "999" }),
    })
    const okResult = sendResultSchema.parse(await okAdapter.send(CTX, payload))
    assert.equal(okResult.ok, true)
    assert.equal(okResult.status, "sent")
    assert.equal(okResult.providerMessageId, "999")
    assert.equal(JSON.stringify(okResult).includes(fakeSecret), false)

    const rateLimitAdapter = new TelegramChannelAdapter({
      resolveToken: async () => ({ accessToken: fakeSecret }),
      transport: async () => {
        throw makeGrammyError(429, "Too Many Requests: retry after 12", 12)
      },
    })
    const rateResult = sendResultSchema.parse(
      await rateLimitAdapter.send(CTX, payload)
    )
    assert.equal(rateResult.ok, false)
    assert.equal(rateResult.error?.category, "rate_limited")
    assert.equal(rateResult.error?.retryAfterSeconds, 12)

    const revokedAdapter = new TelegramChannelAdapter({
      resolveToken: async () => ({ accessToken: fakeSecret }),
      transport: async () => {
        throw makeGrammyError(401, "Unauthorized")
      },
    })
    const revokedResult = sendResultSchema.parse(
      await revokedAdapter.send(CTX, payload)
    )
    assert.equal(revokedResult.error?.requiresReauth, true)
    assert.equal(revokedResult.error?.code, "TOKEN_REVOKED")

    const blockedAdapter = new TelegramChannelAdapter({
      resolveToken: async () => ({ accessToken: fakeSecret }),
      transport: async () => {
        throw makeGrammyError(403, "Forbidden: bot was blocked by the user")
      },
    })
    const blockedResult = sendResultSchema.parse(
      await blockedAdapter.send(CTX, payload)
    )
    assert.equal(blockedResult.status, "blocked")

    const timeoutAdapter = new TelegramChannelAdapter({
      resolveToken: async () => ({ accessToken: fakeSecret }),
      transport: async () => {
        const err = new Error("Request timed out")
        err.name = "TimeoutError"
        throw err
      },
    })
    const timeoutResult = sendResultSchema.parse(
      await timeoutAdapter.send(CTX, payload)
    )
    assert.equal(timeoutResult.status, "unknown")
    assert.equal(timeoutResult.error?.category, "ambiguous_outcome")
    assert.equal(timeoutResult.error?.retryable, false)
  })

  it("validates secret-free ChannelConnectionDto schema", () => {
    const dto = channelConnectionDtoSchema.parse({
      id: CONNECTION_ID,
      storeId: STORE_ID,
      provider: "telegram",
      externalAccountId: "987654321",
      displayName: "My Store",
      handle: "mystore_bot",
      status: "active",
      capabilitiesVersion: 1,
      capabilities: {
        supportedMessageKinds: ["text", "image"],
        supportsProductCard: true,
        supportsDeliveryReceipt: false,
        supportsReadReceipt: false,
        supportsTyping: true,
        supportsHistorySync: false,
        supportsNativeStorefront: true,
        requiresMessagingWindow: false,
      },
      metadata: {},
      lastWebhookAt: null,
      lastSyncAt: null,
      lastErrorCode: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    assert.equal(dto.provider, "telegram")
  })

  it("builds distinct BullMQ jobIds for initial dispatch vs manual retries", () => {
    const outboxId = "55555555-5555-4555-8555-555555555555"
    const initial = buildChannelOutboundJobId(outboxId)
    const retryA = buildChannelOutboundJobId(outboxId, "nonce-1")
    const retryB = buildChannelOutboundJobId(outboxId, "nonce-2")
    assert.equal(initial, `outbox:${outboxId}`)
    assert.equal(retryA, `outbox:${outboxId}:retry:nonce-1`)
    assert.notEqual(retryA, initial)
    assert.notEqual(retryA, retryB)
  })
})

describe("hybrid Telegram webhook lane routing and rollback flag", () => {
  const callbackUpdate: Update = {
    update_id: 1,
    callback_query: {
      id: "cb1",
      from: { id: 100, is_bot: false, first_name: "A" },
      chat_instance: "c1",
      data: "m:catalog",
      message: {
        message_id: 10,
        date: 1_700_000_000,
        chat: { id: 100, type: "private", first_name: "A" },
        text: "Catalog",
      },
    },
  }
  const commandUpdate: Update = {
    update_id: 2,
    message: {
      message_id: 11,
      date: 1_700_000_000,
      chat: { id: 100, type: "private", first_name: "A" },
      from: { id: 100, is_bot: false, first_name: "A" },
      text: "/start",
    },
  }
  const textMessageUpdate: Update = {
    update_id: 3,
    message: {
      message_id: 12,
      date: 1_700_000_000,
      chat: { id: 100, type: "private", first_name: "A" },
      from: { id: 100, is_bot: false, first_name: "A" },
      text: "Do you have size M?",
    },
  }
  const photoMessageUpdate: Update = {
    update_id: 4,
    message: {
      message_id: 13,
      date: 1_700_000_000,
      chat: { id: 100, type: "private", first_name: "A" },
      from: { id: 100, is_bot: false, first_name: "A" },
      photo: [
        { file_id: "p1", file_unique_id: "u1", width: 100, height: 100 },
      ],
    },
  }

  it("keeps callbacks and commands on interactive_fast lane even when durable inbound is enabled", () => {
    assert.equal(
      decideTelegramWebhookLane({
        update: callbackUpdate,
        durableInboundEnabled: true,
      }),
      "interactive_fast"
    )
    assert.equal(
      decideTelegramWebhookLane({
        update: commandUpdate,
        durableInboundEnabled: true,
      }),
      "interactive_fast"
    )
    assert.equal(
      decideTelegramWebhookLane({
        update: textMessageUpdate,
        durableInboundEnabled: true,
      }),
      "durable_inbox"
    )
    assert.equal(
      decideTelegramWebhookLane({
        update: photoMessageUpdate,
        durableInboundEnabled: true,
      }),
      "durable_inbox"
    )
  })

  it("reverts all updates to interactive_fast when durableInboundEnabled=false", () => {
    for (const update of [
      callbackUpdate,
      commandUpdate,
      textMessageUpdate,
      photoMessageUpdate,
    ]) {
      assert.equal(
        decideTelegramWebhookLane({
          update,
          durableInboundEnabled: false,
        }),
        "interactive_fast"
      )
    }
  })
})
