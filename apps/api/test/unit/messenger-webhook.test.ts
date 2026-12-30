import assert from "node:assert/strict"
import { after, describe, it } from "node:test"
import Fastify from "fastify"
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod"

process.env.REDIS_URL ??= "redis://127.0.0.1:6379"
process.env.JWT_SECRET ??= "test-jwt-secret-must-be-at-least-32-chars"

import {
  ERROR_CODES,
  type ChannelContext,
  type ChannelInboundJob,
} from "@hangbong/contracts"

import {
  inferContentType,
  parseByteRangeHeader,
} from "../../src/lib/media-pure.js"
import { redis } from "../../src/lib/redis.js"
import { resolveProductCardDeepLink } from "../../src/modules/inbox/chat-commerce-service.js"
import { closeQueues } from "../../src/queues.js"

import {
  computeMetaSignature,
  normalizeMessengerEvent,
  resolveWebhookChallenge,
  splitMessengerWebhookBody,
  verifyMetaSignature,
} from "../../src/modules/channels/messenger-pure.js"
import {
  registerMessengerWebhookRoutes,
  type MessengerWebhookDeps,
} from "../../src/modules/channels/messenger-webhook.js"

const APP_SECRET = "meta-test-app-secret-123456"
const VERIFY_TOKEN = "meta-verify-token-abc"

const CTX: ChannelContext = {
  storeId: "11111111-1111-4111-8111-111111111111",
  connectionId: "22222222-2222-4222-8222-222222222222",
  provider: "messenger",
  externalAccountId: "page-100",
}

function buildTestApp(deps: MessengerWebhookDeps) {
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>()
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)
  return {
    app,
    async init() {
      await registerMessengerWebhookRoutes(app, deps)
      app.post("/other-json", async (request) => ({
        body: request.body,
        hasRawBody: Boolean((request as { rawBody?: Buffer }).rawBody),
      }))
      await app.ready()
      return app
    },
  }
}

describe("messenger pure webhook helpers", () => {
  it("verifies X-Hub-Signature-256 with constant-time HMAC-SHA256", () => {
    const raw = Buffer.from(JSON.stringify({ object: "page", entry: [] }), "utf8")
    const sig = computeMetaSignature(APP_SECRET, raw)

    assert.equal(
      verifyMetaSignature({ appSecret: APP_SECRET, header: sig, rawBody: raw }),
      true
    )
    assert.equal(
      verifyMetaSignature({
        appSecret: APP_SECRET,
        header: `${sig.slice(0, -1)}${sig.endsWith("0") ? "1" : "0"}`,
        rawBody: raw,
      }),
      false
    )
    assert.equal(
      verifyMetaSignature({
        appSecret: APP_SECRET,
        header: sig,
        rawBody: Buffer.from(`${raw.toString("utf8")} `, "utf8"),
      }),
      false
    )
    assert.equal(
      verifyMetaSignature({
        appSecret: APP_SECRET,
        header: "sha1=deadbeef",
        rawBody: raw,
      }),
      false
    )
    assert.equal(
      verifyMetaSignature({
        appSecret: undefined,
        header: sig,
        rawBody: raw,
      }),
      false
    )
  })

  it("validates hub.mode and hub.verify_token for webhook challenge", () => {
    assert.equal(
      resolveWebhookChallenge({
        mode: "subscribe",
        verifyToken: VERIFY_TOKEN,
        challenge: "challenge-999",
        expectedToken: VERIFY_TOKEN,
      }),
      "challenge-999"
    )
    assert.equal(
      resolveWebhookChallenge({
        mode: "subscribe",
        verifyToken: "wrong-token",
        challenge: "challenge-999",
        expectedToken: VERIFY_TOKEN,
      }),
      null
    )
    assert.equal(
      resolveWebhookChallenge({
        mode: "unsubscribe",
        verifyToken: VERIFY_TOKEN,
        challenge: "challenge-999",
        expectedToken: VERIFY_TOKEN,
      }),
      null
    )
  })

  it("splits multi-Page batched webhook payloads and ignores non-page objects", () => {
    const { events } = splitMessengerWebhookBody({
      object: "page",
      entry: [
        {
          id: "page-100",
          time: 1_700_000_000_000,
          messaging: [
            {
              sender: { id: "psid-1" },
              recipient: { id: "page-100" },
              timestamp: 1_700_000_000_123,
              message: { mid: "mid.1", text: "Hello" },
            },
          ],
        },
        {
          id: "page-200",
          time: 1_700_000_001_000,
          messaging: [
            {
              sender: { id: "page-200" },
              recipient: { id: "psid-2" },
              timestamp: 1_700_000_001_123,
              delivery: { mids: ["mid.2"], watermark: 1_700_000_001_000 },
            },
          ],
        },
      ],
    })

    assert.equal(events.length, 2)
    assert.equal(events[0]?.pageId, "page-100")
    assert.equal(events[0]?.eventType, "message")
    assert.equal(events[1]?.pageId, "page-200")
    assert.equal(events[1]?.eventType, "delivery_receipt")

    const nonPage = splitMessengerWebhookBody({ object: "instagram", entry: [] })
    assert.equal(nonPage.events.length, 0)
  })

  it("normalizes text, image attachment, echo, delivery/read receipts, postback, and unsupported", () => {
    const now = new Date("2026-12-04T12:00:00.000Z")

    const textEvents = normalizeMessengerEvent(
      CTX,
      {
        pageId: "page-100",
        event: {
          sender: { id: "psid-1" },
          recipient: { id: "page-100" },
          timestamp: 1_700_000_000_000,
          message: { mid: "mid.text", text: "Hi there" },
        },
      },
      now
    )
    assert.equal(textEvents.length, 1)
    assert.equal(textEvents[0]?.kind, "message")
    if (textEvents[0]?.kind === "message") {
      assert.equal(textEvents[0].actor.externalUserId, "psid-1")
      assert.equal(textEvents[0].text, "Hi there")
      assert.equal(textEvents[0].externalMessageId, "mid.text")
    }

    const imageEvents = normalizeMessengerEvent(
      CTX,
      {
        pageId: "page-100",
        event: {
          sender: { id: "psid-1" },
          recipient: { id: "page-100" },
          timestamp: 1_700_000_000_000,
          message: {
            mid: "mid.img",
            attachments: [
              {
                type: "image",
                payload: { url: "https://lookaside.fbsbx.com/ig_messaging_cdn/img.jpg" },
              },
            ],
          },
        },
      },
      now
    )
    assert.equal(imageEvents.length, 1)
    assert.equal(imageEvents[0]?.kind, "message")
    if (imageEvents[0]?.kind === "message") {
      assert.equal(imageEvents[0].attachments.length, 1)
      assert.equal(imageEvents[0].attachments[0]?.kind, "image")
    }

    const echoEvents = normalizeMessengerEvent(
      CTX,
      {
        pageId: "page-100",
        event: {
          sender: { id: "page-100" },
          recipient: { id: "psid-1" },
          timestamp: 1_700_000_000_000,
          message: {
            mid: "mid.echo",
            is_echo: true,
            text: "Sent from Page Inbox",
            metadata: JSON.stringify({ hbMsgId: "msg-123", hbAux: 1 }),
          },
        },
      },
      now
    )
    assert.equal(echoEvents[0]?.kind, "echo")
    assert.deepEqual(echoEvents[0]?.providerMetadata, {
      hbMsgId: "msg-123",
      hbAux: 1,
    })

    const deliveryEvents = normalizeMessengerEvent(
      CTX,
      {
        pageId: "page-100",
        event: {
          sender: { id: "psid-1" },
          recipient: { id: "page-100" },
          delivery: { mids: ["mid.1"], watermark: 1_700_000_000_000 },
        },
      },
      now
    )
    assert.equal(deliveryEvents[0]?.kind, "delivery_receipt")

    const readEvents = normalizeMessengerEvent(
      CTX,
      {
        pageId: "page-100",
        event: {
          sender: { id: "psid-1" },
          recipient: { id: "page-100" },
          read: { watermark: 1_700_000_000_000 },
        },
      },
      now
    )
    assert.equal(readEvents[0]?.kind, "read_receipt")

    const postbackEvents = normalizeMessengerEvent(
      CTX,
      {
        pageId: "page-100",
        event: {
          sender: { id: "psid-1" },
          recipient: { id: "page-100" },
          timestamp: 1_700_000_000_000,
          postback: { title: "Get Started", payload: "GET_STARTED" },
        },
      },
      now
    )
    assert.equal(postbackEvents[0]?.kind, "postback")

    const unsupportedEvents = normalizeMessengerEvent(
      CTX,
      {
        pageId: "page-100",
        event: {
          sender: { id: "psid-1" },
          recipient: { id: "page-100" },
          timestamp: 1_700_000_000_000,
          reaction: { reaction: "love", mid: "mid.text" },
        },
      },
      now
    )
    assert.equal(unsupportedEvents[0]?.kind, "unsupported")
  })
})

describe("encapsulated Fastify messenger webhook routes", () => {
  it("returns 503 when OMNICHANNEL_MESSENGER_ENABLED=false", async () => {
    const { init } = buildTestApp({
      enabled: false,
      appSecret: APP_SECRET,
      verifyToken: VERIFY_TOKEN,
      findConnection: async () => null,
      recordEvent: async () => ({ eventId: null, inserted: false }),
      touch: async () => undefined,
      enqueue: async () => undefined,
    })
    const app = await init()
    try {
      const getRes = await app.inject({
        method: "GET",
        url: "/webhooks/messenger?hub.mode=subscribe&hub.verify_token=meta-verify-token-abc&hub.challenge=123",
      })
      assert.equal(getRes.statusCode, 503)
      assert.equal(getRes.json().error.code, ERROR_CODES.CHANNEL_UNSUPPORTED)

      const postRes = await app.inject({
        method: "POST",
        url: "/webhooks/messenger",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ object: "page", entry: [] }),
      })
      assert.equal(postRes.statusCode, 503)
    } finally {
      await app.close()
    }
  })

  it("verifies GET challenge and rejects invalid X-Hub-Signature-256 on POST", async () => {
    const { init } = buildTestApp({
      enabled: true,
      appSecret: APP_SECRET,
      verifyToken: VERIFY_TOKEN,
      findConnection: async () => null,
      recordEvent: async () => ({ eventId: null, inserted: false }),
      touch: async () => undefined,
      enqueue: async () => undefined,
    })
    const app = await init()
    try {
      const okGet = await app.inject({
        method: "GET",
        url: `/webhooks/messenger?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=chal-77`,
      })
      assert.equal(okGet.statusCode, 200)
      assert.equal(okGet.body, "chal-77")

      const badGet = await app.inject({
        method: "GET",
        url: "/webhooks/messenger?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=chal-77",
      })
      assert.equal(badGet.statusCode, 403)

      const badPost = await app.inject({
        method: "POST",
        url: "/webhooks/messenger",
        headers: {
          "content-type": "application/json",
          "x-hub-signature-256": "sha256=0000",
        },
        payload: JSON.stringify({ object: "page", entry: [] }),
      })
      assert.equal(badPost.statusCode, 401)
      assert.equal(badPost.json().error.code, ERROR_CODES.WEBHOOK_UNAUTHORIZED)
    } finally {
      await app.close()
    }
  })

  it("records durable inbound events, skips unknown Pages, and keeps sibling JSON routes untouched", async () => {
    const recorded: Array<{ connectionId: string; dedupeKey: string; eventType: string }> = []
    const enqueued: ChannelInboundJob[] = []
    const touched: string[] = []

    const { init } = buildTestApp({
      enabled: true,
      appSecret: APP_SECRET,
      verifyToken: VERIFY_TOKEN,
      findConnection: async (_provider, externalAccountId) =>
        externalAccountId === "page-100"
          ? { id: CTX.connectionId, storeId: CTX.storeId }
          : null,
      recordEvent: async (input) => {
        recorded.push({
          connectionId: input.connectionId,
          dedupeKey: input.dedupeKey,
          eventType: input.eventType,
        })
        return { eventId: `evt-${recorded.length}`, inserted: true }
      },
      touch: async (connectionId) => {
        touched.push(connectionId)
      },
      enqueue: async (job) => {
        enqueued.push(job)
      },
    })
    const app = await init()
    try {
      const payload = JSON.stringify({
        object: "page",
        entry: [
          {
            id: "page-100",
            messaging: [
              {
                sender: { id: "psid-1" },
                recipient: { id: "page-100" },
                timestamp: 1_700_000_000_000,
                message: { mid: "mid.connected", text: "Hello shop" },
              },
            ],
          },
          {
            id: "page-unknown",
            messaging: [
              {
                sender: { id: "psid-2" },
                recipient: { id: "page-unknown" },
                timestamp: 1_700_000_000_000,
                message: { mid: "mid.unknown", text: "Ignored" },
              },
            ],
          },
        ],
      })
      const sig = computeMetaSignature(APP_SECRET, payload)

      const res = await app.inject({
        method: "POST",
        url: "/webhooks/messenger",
        headers: {
          "content-type": "application/json",
          "x-hub-signature-256": sig,
        },
        payload,
      })
      assert.equal(res.statusCode, 200)
      assert.equal(res.body, "EVENT_RECEIVED")
      assert.equal(recorded.length, 1)
      assert.equal(recorded[0]?.connectionId, CTX.connectionId)
      assert.equal(enqueued.length, 1)
      assert.equal(enqueued[0]?.provider, "messenger")
      assert.deepEqual(touched, [CTX.connectionId])

      const siblingRes = await app.inject({
        method: "POST",
        url: "/other-json",
        headers: { "content-type": "application/json" },
        payload: JSON.stringify({ hello: "world" }),
      })
      assert.equal(siblingRes.statusCode, 200)
      assert.deepEqual(siblingRes.json(), {
        body: { hello: "world" },
        hasRawBody: false,
      })
    } finally {
      await app.close()
    }
  })

  it("never emits t.me/ deep links for Messenger product cards even when botUsername is set", () => {
    assert.equal(
      resolveProductCardDeepLink({
        channel: "messenger",
        botUsername: "hangbong_demo_bot",
        productId: "prod-1",
        storeSlug: "demo-shop",
        miniAppBaseUrl: "https://app.hangbong.test",
      }),
      "https://app.hangbong.test/s/demo-shop"
    )
    assert.equal(
      resolveProductCardDeepLink({
        channel: "telegram",
        botUsername: "hangbong_demo_bot",
        productId: "prod-1",
        storeSlug: "demo-shop",
        miniAppBaseUrl: "https://app.hangbong.test",
      }),
      "https://t.me/hangbong_demo_bot?start=p_prod-1"
    )
  })

  it("normalizes Instagram story mentions and story replies with provider='instagram' and routes /webhooks/instagram when Messenger is off", async () => {
    const igCtx: ChannelContext = {
      ...CTX,
      provider: "instagram",
      externalAccountId: "ig-acct-100",
    }
    const mentionEvents = normalizeMessengerEvent(igCtx, {
      provider: "instagram",
      pageId: "ig-acct-100",
      event: {
        sender: { id: "igsid-1" },
        recipient: { id: "ig-acct-100" },
        timestamp: 1_700_000_002_000,
        message: {
          mid: "ig.mid.mention",
          attachments: [
            {
              type: "story_mention",
              payload: { id: "story-1", url: "https://lookaside.fbsbx.com/story-1" },
            },
          ],
        },
      },
    })
    assert.equal(mentionEvents.length, 1)
    assert.equal(mentionEvents[0]?.provider, "instagram")
    assert.equal(mentionEvents[0]?.kind, "message")
    if (mentionEvents[0]?.kind === "message") {
      assert.equal(mentionEvents[0].text, "[Mentioned your story]")
      assert.deepEqual(mentionEvents[0].providerMetadata.storyMention, {
        id: "story-1",
        url: "https://lookaside.fbsbx.com/story-1",
      })
    }

    const replyEvents = normalizeMessengerEvent(igCtx, {
      provider: "instagram",
      pageId: "ig-acct-100",
      event: {
        sender: { id: "igsid-1" },
        recipient: { id: "ig-acct-100" },
        timestamp: 1_700_000_003_000,
        message: {
          mid: "ig.mid.reply",
          text: "How much is this?",
          reply_to: {
            story: { id: "story-2", url: "https://lookaside.fbsbx.com/story-2" },
          },
        },
      },
    })
    assert.equal(replyEvents.length, 1)
    if (replyEvents[0]?.kind === "message") {
      assert.equal(replyEvents[0].provider, "instagram")
      assert.equal(replyEvents[0].text, "How much is this?")
      assert.equal(replyEvents[0].replyToExternalMessageId, "story-2")
    }

    const enqueued: ChannelInboundJob[] = []
    const { app, init } = buildTestApp({
      enabled: false,
      instagramEnabled: true,
      appSecret: APP_SECRET,
      verifyToken: VERIFY_TOKEN,
      findConnection: async (provider, externalId) =>
        provider === "instagram" && externalId === "ig-acct-100"
          ? { id: CTX.connectionId, storeId: CTX.storeId }
          : null,
      recordEvent: async () => ({ eventId: "evt-ig-1", inserted: true }),
      touch: async () => {},
      enqueue: async (job) => {
        enqueued.push(job)
      },
    })
    await init()
    try {
      const challengeRes = await app.inject({
        method: "GET",
        url: `/webhooks/instagram?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=ig-ok`,
      })
      assert.equal(challengeRes.statusCode, 200)
      assert.equal(challengeRes.body, "ig-ok")

      const raw = JSON.stringify({
        object: "instagram",
        entry: [
          {
            id: "ig-acct-100",
            messaging: [
              {
                sender: { id: "igsid-1" },
                recipient: { id: "ig-acct-100" },
                timestamp: 1_700_000_004_000,
                message: { mid: "ig.mid.4", text: "Hi IG" },
              },
            ],
          },
        ],
      })
      const postRes = await app.inject({
        method: "POST",
        url: "/webhooks/instagram",
        headers: {
          "content-type": "application/json",
          "x-hub-signature-256": computeMetaSignature(APP_SECRET, raw),
        },
        payload: raw,
      })
      assert.equal(postRes.statusCode, 200)
      assert.equal(enqueued.length, 1)
      assert.equal(enqueued[0]?.provider, "instagram")
    } finally {
      await app.close()
    }
  })

  it("normalizes Messenger audio, sticker, template/fallback webhooks and supports audio MIME + byte Range parsing", () => {
    const now = new Date("2026-12-29T12:00:00.000Z")

    const audioEvents = normalizeMessengerEvent(
      CTX,
      {
        pageId: "page-100",
        event: {
          sender: { id: "psid-1" },
          recipient: { id: "page-100" },
          timestamp: 1_700_000_010_000,
          message: {
            mid: "mid.audio.1",
            attachments: [
              {
                type: "audio",
                payload: { url: "https://cdn.fbsbx.com/v/voice.mp4" },
              },
            ],
          },
        },
      },
      now
    )
    assert.equal(audioEvents[0]?.kind, "message")
    if (audioEvents[0]?.kind === "message") {
      assert.equal(audioEvents[0].messageKind, "audio")
      assert.equal(audioEvents[0].attachments[0]?.kind, "audio")
    }

    const stickerEcho = normalizeMessengerEvent(
      CTX,
      {
        pageId: "page-100",
        event: {
          sender: { id: "page-100" },
          recipient: { id: "psid-1" },
          timestamp: 1_700_000_011_000,
          message: {
            mid: "mid.echo.sticker",
            is_echo: true,
            attachments: [
              {
                type: "sticker",
                payload: {
                  sticker_id: 369239263222822,
                  url: "https://scontent.xx.fbcdn.net/v/like.png",
                },
              },
            ],
          },
        },
      },
      now
    )
    assert.equal(stickerEcho[0]?.kind, "echo")
    if (stickerEcho[0]?.kind === "echo") {
      assert.equal(stickerEcho[0].messageKind, "image")
      assert.equal(stickerEcho[0].providerMetadata.isSticker, true)
      assert.equal(stickerEcho[0].attachments.length, 1)
    }

    const fallbackEvent = normalizeMessengerEvent(
      CTX,
      {
        pageId: "page-100",
        event: {
          sender: { id: "psid-1" },
          recipient: { id: "page-100" },
          timestamp: 1_700_000_012_000,
          message: {
            mid: "mid.fallback",
            attachments: [
              {
                type: "fallback",
                title: "Shared Product Post",
                url: "https://www.facebook.com/post/123",
              },
            ],
          },
        },
      },
      now
    )
    assert.equal(fallbackEvent[0]?.kind, "message")
    if (fallbackEvent[0]?.kind === "message") {
      assert.deepEqual(fallbackEvent[0].providerMetadata.sharedAttachment, {
        kind: "fallback",
        title: "Shared Product Post",
        url: "https://www.facebook.com/post/123",
      })
    }

    assert.equal(inferContentType("private/inbox/s/voice.m4a"), "audio/mp4")
    assert.equal(inferContentType("private/inbox/s/voice.ogg"), "audio/ogg")
    assert.equal(inferContentType("private/inbox/s/voice.mp3"), "audio/mpeg")
    assert.equal(inferContentType("private/inbox/s/voice.webm"), "audio/webm")

    assert.equal(parseByteRangeHeader(undefined, 1000), null)
    assert.deepEqual(parseByteRangeHeader("bytes=0-99", 1000), {
      status: "ok",
      start: 0,
      end: 99,
    })
    assert.deepEqual(parseByteRangeHeader("bytes=500-", 1000), {
      status: "ok",
      start: 500,
      end: 999,
    })
    assert.deepEqual(parseByteRangeHeader("bytes=-120", 1000), {
      status: "ok",
      start: 880,
      end: 999,
    })
    assert.deepEqual(parseByteRangeHeader("bytes=0-9999", 1000), {
      status: "ok",
      start: 0,
      end: 999,
    })
    assert.deepEqual(parseByteRangeHeader("bytes=1000-1100", 1000), {
      status: "invalid",
    })
    assert.deepEqual(parseByteRangeHeader("bytes=200-100", 1000), {
      status: "invalid",
    })
    assert.deepEqual(parseByteRangeHeader("items=0-10", 1000), {
      status: "invalid",
    })
  })

  after(async () => {
    await closeQueues()
    if (redis.status !== "end") {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([
          redis.quit().catch(() => undefined),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, 1000)
            timer.unref?.()
          }),
        ])
      } finally {
        if (timer !== undefined) clearTimeout(timer)
        redis.disconnect()
      }
    }
  })
})
