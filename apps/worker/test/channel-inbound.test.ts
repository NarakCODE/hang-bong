import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { UnrecoverableError } from "bullmq"
import { GrammyError } from "grammy"
import type { Update } from "grammy/types"

import { normalizedChannelEventSchema, type ChannelContext } from "@hangbong/contracts"

import { normalizeMessengerInboundPayload } from "../src/messenger-inbound-pure.js"
import {
  processNormalizedMessengerEvents,
  type MessengerInboundDeps,
} from "../src/messenger-inbound-processor.js"

import {
  computeInboundBackoffSeconds,
  downloadAndValidateTelegramPhoto,
  isPrivateTelegramMessageEvent,
  normalizeTelegramInboundUpdate,
} from "../src/channel-inbound-pure.js"
import { sniffImageMimeType } from "../src/media.js"

const CTX: ChannelContext = {
  storeId: "11111111-1111-4111-8111-111111111111",
  connectionId: "22222222-2222-4222-8222-222222222222",
  provider: "telegram",
  externalAccountId: "99887766",
}

describe("worker channel-inbound pure helpers", () => {
  it("normalizes private text and photo updates and filters non-private chats", () => {
    const privateText: Update = {
      update_id: 901,
      message: {
        message_id: 11,
        date: 1_700_000_000,
        chat: { id: 555111, type: "private", first_name: "Dara" },
        from: { id: 555111, is_bot: false, first_name: "Dara", username: "dara" },
        text: "Is this available?",
      },
    }
    const textEvents = normalizeTelegramInboundUpdate(CTX, privateText)
    assert.equal(textEvents.length, 1)
    const parsed = normalizedChannelEventSchema.parse(textEvents[0])
    assert.equal(isPrivateTelegramMessageEvent(parsed), true)

    const groupText: Update = {
      update_id: 902,
      message: {
        message_id: 12,
        date: 1_700_000_010,
        chat: { id: -10012345, type: "supergroup", title: "Group" },
        from: { id: 555111, is_bot: false, first_name: "Dara" },
        text: "Group noise",
      },
    }
    const groupEvents = normalizeTelegramInboundUpdate(CTX, groupText)
    assert.equal(isPrivateTelegramMessageEvent(groupEvents[0]!), false)

    const privatePhoto: Update = {
      update_id: 903,
      message: {
        message_id: 13,
        date: 1_700_000_020,
        chat: { id: 555111, type: "private", first_name: "Dara" },
        from: { id: 555111, is_bot: false, first_name: "Dara" },
        photo: [
          { file_id: "thumb", file_unique_id: "t1", width: 90, height: 90 },
          { file_id: "full", file_unique_id: "f1", width: 1280, height: 960 },
        ],
      },
    }
    const photoEvents = normalizeTelegramInboundUpdate(CTX, privatePhoto)
    const parsedPhoto = normalizedChannelEventSchema.parse(photoEvents[0])
    assert.equal(isPrivateTelegramMessageEvent(parsedPhoto), true)
    if (parsedPhoto.kind === "message") {
      assert.equal(parsedPhoto.attachments[0]?.externalMediaId, "full")
    }
  })

  it("computes bounded inbound backoff seconds", () => {
    assert.equal(computeInboundBackoffSeconds(1, () => 0.5), 5)
    assert.equal(computeInboundBackoffSeconds(3, () => 0.5), 20)
    assert.ok(computeInboundBackoffSeconds(12, () => 1) <= 375)
  })

  it("sniffs JPEG, PNG, and WebP magic bytes safely", () => {
    assert.deepEqual(
      sniffImageMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])),
      { mimeType: "image/jpeg", ext: "jpg" }
    )
    assert.deepEqual(
      sniffImageMimeType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])),
      { mimeType: "image/png", ext: "png" }
    )
    assert.deepEqual(
      sniffImageMimeType(Buffer.from("RIFF0000WEBP", "ascii")),
      { mimeType: "image/webp", ext: "webp" }
    )
    assert.equal(sniffImageMimeType(Buffer.from("plain text")), null)
    assert.equal(sniffImageMimeType(Buffer.from([0xff, 0xd8])), null)
  })

  it("throws retryable Error on transient photo download failures and UnrecoverableError on non-image/permanent failures", async () => {
    const storeId = CTX.storeId
    const jpegBytes = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0,
    ])
    const uploaded: Array<{ key: string; mime: string }> = []

    const ok = await downloadAndValidateTelegramPhoto(
      { storeId, fileId: "file-ok" },
      {
        getFile: async () => ({ file_path: "photos/ok.jpg" }),
        fetchFile: async () => ({
          ok: true,
          status: 200,
          arrayBuffer: async () => jpegBytes.buffer.slice(jpegBytes.byteOffset, jpegBytes.byteOffset + jpegBytes.byteLength),
        }),
        sniffImage: sniffImageMimeType,
        uploadPrivate: async (key, _bytes, mime) => {
          uploaded.push({ key, mime })
          return key
        },
        idFactory: () => "uuid-1",
      }
    )
    assert.equal(ok.objectKey, `private/inbox/${storeId}/uuid-1.jpg`)
    assert.equal(ok.mimeType, "image/jpeg")
    assert.equal(uploaded.length, 1)

    await assert.rejects(
      () =>
        downloadAndValidateTelegramPhoto(
          { storeId, fileId: "file-503" },
          {
            getFile: async () => ({ file_path: "photos/a.jpg" }),
            fetchFile: async () => ({
              ok: false,
              status: 503,
              arrayBuffer: async () => new ArrayBuffer(0),
            }),
            sniffImage: sniffImageMimeType,
            uploadPrivate: async (key) => key,
          }
        ),
      (err: unknown) => err instanceof Error && !(err instanceof UnrecoverableError)
    )

    await assert.rejects(
      () =>
        downloadAndValidateTelegramPhoto(
          { storeId, fileId: "file-400" },
          {
            getFile: async () => {
              throw new GrammyError(
                "Bad Request: invalid file_id",
                { ok: false, error_code: 400, description: "Bad Request: invalid file_id" },
                "getFile",
                {}
              )
            },
            fetchFile: async () => ({
              ok: true,
              status: 200,
              arrayBuffer: async () => new ArrayBuffer(0),
            }),
            sniffImage: sniffImageMimeType,
            uploadPrivate: async (key) => key,
          }
        ),
      (err: unknown) => err instanceof UnrecoverableError
    )

    const htmlBytes = Buffer.from("<html>not an image</html>", "utf8")
    await assert.rejects(
      () =>
        downloadAndValidateTelegramPhoto(
          { storeId, fileId: "file-html" },
          {
            getFile: async () => ({ file_path: "photos/bad.html" }),
            fetchFile: async () => ({
              ok: true,
              status: 200,
              arrayBuffer: async () => htmlBytes.buffer.slice(htmlBytes.byteOffset, htmlBytes.byteOffset + htmlBytes.byteLength),
            }),
            sniffImage: sniffImageMimeType,
            uploadPrivate: async (key) => key,
          }
        ),
      (err: unknown) => err instanceof UnrecoverableError
    )
  })

  it("handles Messenger postbacks, suppresses hbAux=1 echoes, and reconciles hbMsgId echoes", async () => {
    const messengerCtx: ChannelContext = {
      storeId: "11111111-1111-4111-8111-111111111111",
      connectionId: "22222222-2222-4222-8222-222222222222",
      provider: "messenger",
      externalAccountId: "page-100",
    }

    const inboundCalls: Array<Record<string, unknown>> = []
    const echoCalls: Array<Record<string, unknown>> = []
    const publishedFrames: Array<Record<string, unknown>> = []
    const processedIds: string[] = []

    const deps: MessengerInboundDeps = {
      downloadImage: async () => {
        throw new Error("unexpected download")
      },
      recordInbound: async (input) => {
        inboundCalls.push(input as unknown as Record<string, unknown>)
        return {
          conversation: { id: "conv-1" } as never,
          message: { id: "msg-in-1", body: input.body ?? null } as never,
          inserted: true,
        }
      },
      recordEcho: async (input) => {
        echoCalls.push(input as unknown as Record<string, unknown>)
        return {
          conversation: { id: "conv-1" } as never,
          message: {
            id: input.reconcileMessageId ?? "msg-echo-1",
            deliveryStatus: "sent",
            providerMessageId: input.providerMessageId,
          } as never,
          inserted: false,
          reconciled: Boolean(input.reconcileMessageId),
        }
      },
      applyReceipt: async () => [],
      markProcessed: async (id) => {
        processedIds.push(id)
      },
      publishFrame: async (_storeId, frame) => {
        publishedFrames.push(frame as unknown as Record<string, unknown>)
      },
    }

    // 1. Postback opens 24h window via recordChannelInboundMessage
    await processNormalizedMessengerEvents(
      "evt-postback",
      normalizeMessengerInboundPayload(
        messengerCtx,
        {
          pageId: "page-100",
          event: {
            sender: { id: "psid-1" },
            recipient: { id: "page-100" },
            timestamp: 1_700_000_000_000,
            postback: { title: "Get Started", payload: "GET_STARTED" },
          },
        },
        "postback:1"
      ),
      deps
    )
    assert.equal(inboundCalls.length, 1)
    assert.equal(inboundCalls[0]?.body, "Get Started")
    assert.deepEqual(inboundCalls[0]?.metadata, {
      postbackPayload: "GET_STARTED",
      postbackTitle: "Get Started",
    })
    assert.equal(publishedFrames[0]?.type, "inbox.message.created")
    assert.equal(publishedFrames[1]?.type, "inbox.conversation.updated")

    // 2. Companion echo (hbAux: 1) is suppressed
    await processNormalizedMessengerEvents(
      "evt-echo-aux",
      normalizeMessengerInboundPayload(
        messengerCtx,
        {
          pageId: "page-100",
          event: {
            sender: { id: "page-100" },
            recipient: { id: "psid-1" },
            timestamp: 1_700_000_001_000,
            message: {
              mid: "mid.aux",
              is_echo: true,
              text: "caption",
              metadata: JSON.stringify({ hbMsgId: "msg-out-1", hbAux: 1 }),
            },
          },
        },
        "echo:aux"
      ),
      deps
    )
    assert.equal(echoCalls.length, 0)

    // 3. Primary echo (hbMsgId) reconciles outbound message and emits status_changed
    publishedFrames.length = 0
    await processNormalizedMessengerEvents(
      "evt-echo-primary",
      normalizeMessengerInboundPayload(
        messengerCtx,
        {
          pageId: "page-100",
          event: {
            sender: { id: "page-100" },
            recipient: { id: "psid-1" },
            timestamp: 1_700_000_002_000,
            message: {
              mid: "mid.primary",
              is_echo: true,
              text: "hello",
              metadata: JSON.stringify({ hbMsgId: "msg-out-1" }),
            },
          },
        },
        "echo:primary"
      ),
      deps
    )
    assert.equal(echoCalls.length, 1)
    assert.equal(echoCalls[0]?.reconcileMessageId, "msg-out-1")
    assert.equal(publishedFrames.length, 1)
    assert.equal(publishedFrames[0]?.type, "inbox.message.status_changed")
    assert.equal(publishedFrames[0]?.messageId, "msg-out-1")
    assert.deepEqual(processedIds, ["evt-postback", "evt-echo-aux", "evt-echo-primary"])
  })

  it("auto-replies to Facebook and Instagram post comments without self-reply loops", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111"
    const connId = "22222222-2222-4222-8222-222222222222"
    const fbCtx: ChannelContext = {
      storeId,
      connectionId: connId,
      provider: "messenger",
      externalAccountId: "page-100",
    }
    const igCtx: ChannelContext = {
      ...fbCtx,
      provider: "instagram",
    }

    const fetchCalls: Array<{ url: string; body: string }> = []
    const notifCalls: Array<Record<string, unknown>> = []
    const deps: MessengerInboundDeps = {
      downloadImage: async () => {
        throw new Error("unexpected download")
      },
      recordInbound: async () => {
        throw new Error("unexpected inbound")
      },
      recordEcho: async () => {
        throw new Error("unexpected echo")
      },
      applyReceipt: async () => [],
      markProcessed: async () => {},
      publishFrame: async () => {},
      commentDeps: {
        accessToken: "meta-token",
        pageId: "page-100",
        fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
          fetchCalls.push({ url: String(url), body: String(init?.body ?? "") })
          return new Response("{}", { status: 200 })
        }) as typeof fetch,
        loadSettings: async () => ({
          id: storeId,
          slug: "demo-shop",
          growthConfigJson: {
            autoPrint80mmOnPaid: false,
            unpaidReminder: {
              enabled: false,
              delayMinutes: 30,
              messageTemplate: "Pay soon",
            },
            liveCommentCapture: {
              enabled: true,
              autoHidePhoneComments: true,
              autoReplyOnComment: true,
              publicReplyTemplate: "Got {{itemsSummary}}! Check inbox.",
              sendPrivateDm: true,
              replyTemplate: "Order {{itemsSummary}}",
              replyToKeywordComments: true,
              replyToAllComments: true,
              defaultReplyTemplate: "Thanks for commenting!",
            },
            securityAlerts: { notifyOnLogin: false },
            keywordRules: [
              {
                id: "rule-price",
                enabled: true,
                matchType: "contains",
                keywords: ["price"],
                replyText: "Starts at $5.",
                productId: null,
                attachStorefrontButton: true,
              },
            ],
          },
        }),
        findVariants: async () => [
          {
            productId: "33333333-3333-4333-8333-333333333333",
            productName: "Coffee",
            variantId: "44444444-4444-4444-8444-444444444444",
            variantTitle: "Iced",
            liveCode: "A01",
            sku: "SKU-A01",
            priceMinor: 250,
            currency: "USD",
          },
        ],
        createNotification: async (input) => {
          notifCalls.push(input as unknown as Record<string, unknown>)
          return 1
        },
      },
    }

    // 1. Self comment from Page is skipped completely
    await processNormalizedMessengerEvents(
      "evt-self",
      normalizeMessengerInboundPayload(
        fbCtx,
        {
          change: {
            field: "feed",
            value: {
              comment_id: "c-self",
              post_id: "p-1",
              from: { id: "page-100", name: "Demo Shop" },
              message: "price?",
            },
          },
        },
        "comment:self"
      ),
      deps
    )
    assert.equal(fetchCalls.length, 0)

    // 2. Order comment with phone hides comment, posts public reply + private DM + notification
    await processNormalizedMessengerEvents(
      "evt-order",
      normalizeMessengerInboundPayload(
        fbCtx,
        {
          change: {
            field: "feed",
            value: {
              comment_id: "c-order",
              post_id: "p-1",
              from: { id: "user-1", name: "Dara" },
              message: "A01 x2 012345678",
            },
          },
        },
        "comment:order"
      ),
      deps
    )
    assert.equal(fetchCalls.length, 3)
    assert.match(fetchCalls[0]!.url, /\/c-order$/)
    assert.match(fetchCalls[0]!.body, /is_hidden=true/)
    assert.match(fetchCalls[1]!.url, /\/c-order\/comments$/)
    assert.match(fetchCalls[1]!.body, /Coffee \(A01\) x2/)
    assert.match(fetchCalls[2]!.url, /\/page-100\/messages$/)
    assert.match(fetchCalls[2]!.body, /comment_id.*c-order/)
    assert.equal(notifCalls.length, 1)

    // 3. Keyword comment replies publicly + DM with storefront URL
    fetchCalls.length = 0
    await processNormalizedMessengerEvents(
      "evt-kw",
      normalizeMessengerInboundPayload(
        fbCtx,
        {
          change: {
            field: "feed",
            value: {
              comment_id: "c-kw",
              post_id: "p-1",
              from: { id: "user-2", name: "Sokha" },
              message: "What is the price?",
            },
          },
        },
        "comment:kw"
      ),
      deps
    )
    assert.equal(fetchCalls.length, 2)
    assert.match(fetchCalls[0]!.url, /\/c-kw\/comments$/)
    assert.match(fetchCalls[0]!.body, /Starts at \$5\./)
    assert.match(fetchCalls[0]!.body, /\/s\/demo-shop/)

    // 4. Reply thread comment skipped by replyToAllComments, while top-level IG uses /replies
    fetchCalls.length = 0
    await processNormalizedMessengerEvents(
      "evt-reply-skip",
      normalizeMessengerInboundPayload(
        fbCtx,
        {
          change: {
            field: "feed",
            value: {
              comment_id: "c-reply",
              post_id: "p-1",
              parent_id: "c-root",
              from: { id: "user-3", name: "Vanna" },
              message: "nice!",
            },
          },
        },
        "comment:reply"
      ),
      deps
    )
    assert.equal(fetchCalls.length, 0)

    await processNormalizedMessengerEvents(
      "evt-ig-fallback",
      normalizeMessengerInboundPayload(
        igCtx,
        {
          change: {
            field: "comments",
            value: {
              id: "ig-c-1",
              media: { id: "ig-m-1" },
              from: { id: "ig-u-1", username: "sophy" },
              text: "hello there",
            },
          },
        },
        "comment:ig"
      ),
      deps
    )
    assert.equal(fetchCalls.length, 2)
    assert.match(fetchCalls[0]!.url, /\/ig-c-1\/replies$/)
    assert.match(fetchCalls[0]!.body, /Thanks for commenting!/)

    fetchCalls.length = 0
    await processNormalizedMessengerEvents(
      "evt-ig-phone-hide",
      normalizeMessengerInboundPayload(
        igCtx,
        {
          change: {
            field: "comments",
            value: {
              id: "ig-c-phone",
              media: { id: "ig-m-1" },
              from: { id: "ig-u-2", username: "dara" },
              text: "012345678",
            },
          },
        },
        "comment:ig:phone"
      ),
      deps
    )
    assert.match(fetchCalls[0]!.url, /\/ig-c-phone$/)
    assert.match(fetchCalls[0]!.body, /hide=true/)
    assert.doesNotMatch(fetchCalls[0]!.body, /is_hidden=true/)

    const storyEvents = normalizeMessengerInboundPayload(
      igCtx,
      {
        event: {
          sender: { id: "igsid-story" },
          recipient: { id: "ig-1" },
          timestamp: 1_700_000_000_000,
          message: {
            mid: "ig.mid.story",
            attachments: [
              {
                type: "story_mention",
                payload: { id: "st-1", url: "https://lookaside.fbsbx.com/st-1" },
              },
            ],
          },
        },
      },
      "ig:story:1"
    )
    assert.equal(storyEvents.length, 1)
    assert.equal(storyEvents[0]?.provider, "instagram")
    if (storyEvents[0]?.kind === "message") {
      assert.equal(storyEvents[0].text, "[Mentioned your story]")
      assert.deepEqual(storyEvents[0].providerMetadata.storyMention, {
        id: "st-1",
        url: "https://lookaside.fbsbx.com/st-1",
      })
    }
  })
})
