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
import { sniffAudioMimeType, sniffImageMimeType } from "../src/media.js"
import { fetchSafeMetaAudio } from "../src/media-fetch.js"
import {
  fetchMetaCustomerProfile,
  fetchMetaMessageById,
} from "../src/meta-graph-inbound.js"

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

  it("holds live stock, merges buyer carts, waitlists OOS, prioritizes post rules, and surfaces unmatched comments", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111"
    const connId = "22222222-2222-4222-8222-222222222222"
    const sessionId = "55555555-5555-4555-8555-555555555555"
    const draftId = "66666666-6666-4666-8666-666666666666"
    const fbCtx: ChannelContext = {
      storeId,
      connectionId: connId,
      provider: "messenger",
      externalAccountId: "page-100",
    }

    const fetchCalls: Array<{ url: string; body: string }> = []
    const publishedFrames: Array<Record<string, unknown>> = []
    const notifications: Array<Record<string, unknown>> = []
    const unmatchedRecords: Array<Record<string, unknown>> = []
    const captureInputs: Array<Record<string, unknown>> = []

    const mergedCartItems: Array<{
      variantId: string
      title: string
      qty: number
      unitPriceMinor: number
      lineTotalMinor: number
      liveCode: string | null
    }> = []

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
      publishFrame: async (_storeId, frame) => {
        publishedFrames.push(frame as unknown as Record<string, unknown>)
      },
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
              publicReplyTemplate: "Got {{itemsSummary}}! Check DM.",
              sendPrivateDm: true,
              replyTemplate: "Held {{itemsSummary}} for you!",
              replyToKeywordComments: true,
              replyToAllComments: false,
              surfaceUnmatchedComments: true,
              defaultReplyTemplate: "Thanks!",
            },
            securityAlerts: { notifyOnLogin: false },
            keywordRules: [
              {
                id: "store-price",
                enabled: true,
                matchType: "contains",
                keywords: ["តម្លៃ", "price"],
                replyText: "Store-wide price reply",
                productId: null,
                attachStorefrontButton: false,
                externalPostId: null,
              },
              {
                id: "post-price",
                enabled: true,
                matchType: "contains",
                keywords: ["តម្លៃ", "price"],
                replyText: "Live special price $9!",
                productId: null,
                attachStorefrontButton: true,
                externalPostId: "vid-live-1",
              },
            ],
          },
        }),
        findActiveSession: async (_storeId, opts) => ({
          id: sessionId,
          storeId,
          title: "Flash Live",
          platform: "facebook",
          externalVideoId: opts?.externalVideoId ?? "vid-live-1",
          status: "active",
          reservationTtlMinutes: 20,
          startedAt: new Date().toISOString(),
          endedAt: null,
          createdBy: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }),
        captureLiveComment: async (input) => {
          captureInputs.push(input as unknown as Record<string, unknown>)
          const code = input.parsedItems[0]!.code.toUpperCase()
          const qty = input.parsedItems[0]!.quantity
          if (code === "C03") {
            const waitItem = {
              code: "C03",
              productId: "33333333-3333-4333-8333-333333333333",
              productName: "Sold Out Bag",
              variantId: "77777777-7777-4777-8777-777777777777",
              variantTitle: "Black",
              requestedQty: qty,
              reservedQty: 0,
              waitlistedQty: qty,
              unitPriceMinor: 1500,
              currency: "USD" as const,
              status: "waitlisted" as const,
            }
            return {
              deduplicated: false,
              matchedAnyCode: true,
              capture: {
                id: "cap-wait",
                storeId,
                liveSessionId: input.liveSessionId ?? null,
                provider: input.provider,
                externalPostId: input.externalPostId ?? null,
                externalCommentId: input.externalCommentId,
                externalUserId: input.externalUserId,
                buyerName: input.buyerName,
                commentText: input.commentText,
                status: "waitlisted" as const,
                matchedItems: [waitItem],
                orderDraftId: null,
                phoneHidden: Boolean(input.phoneHidden),
                repliedAt: null,
                replyText: null,
                createdAt: new Date().toISOString(),
              },
              cart: null,
              reservedItems: [],
              waitlistedItems: [waitItem],
            }
          }

          const variantId =
            code === "A01"
              ? "44444444-4444-4444-8444-444444444444"
              : "88888888-8888-4888-8888-888888888888"
          const priceMinor = code === "A01" ? 250 : 400
          const productName = code === "A01" ? "Coffee" : "Cake"
          mergedCartItems.push({
            variantId,
            title: `${productName} (Default)`,
            qty,
            unitPriceMinor: priceMinor,
            lineTotalMinor: priceMinor * qty,
            liveCode: code,
          })
          const reservedItem = {
            code,
            productId: "33333333-3333-4333-8333-333333333333",
            productName,
            variantId,
            variantTitle: "Default",
            requestedQty: qty,
            reservedQty: qty,
            waitlistedQty: 0,
            unitPriceMinor: priceMinor,
            currency: "USD" as const,
            status: "reserved" as const,
          }
          const totalMinor = mergedCartItems.reduce(
            (s, i) => s + i.lineTotalMinor,
            0
          )
          return {
            deduplicated: false,
            matchedAnyCode: true,
            capture: {
              id: `cap-${code}`,
              storeId,
              liveSessionId: input.liveSessionId ?? null,
              provider: input.provider,
              externalPostId: input.externalPostId ?? null,
              externalCommentId: input.externalCommentId,
              externalUserId: input.externalUserId,
              buyerName: input.buyerName,
              commentText: input.commentText,
              status: "captured" as const,
              matchedItems: [reservedItem],
              orderDraftId: draftId,
              phoneHidden: Boolean(input.phoneHidden),
              repliedAt: null,
              replyText: null,
              createdAt: new Date().toISOString(),
            },
            cart: {
              draftId,
              storeId,
              liveSessionId: input.liveSessionId ?? null,
              customerId: "99999999-9999-4999-8999-999999999999",
              externalUserId: input.externalUserId,
              buyerName: input.buyerName,
              status: "draft" as const,
              currency: "USD" as const,
              items: [...mergedCartItems],
              subtotalMinor: totalMinor,
              totalMinor,
              holdExpiresAt: new Date().toISOString(),
              checkoutUrl: `/s/demo-shop?live=${sessionId}&draft=${draftId}`,
              confirmedOrderId: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            reservedItems: [reservedItem],
            waitlistedItems: [],
          }
        },
        recordUnmatchedComment: async (input) => {
          unmatchedRecords.push(input as unknown as Record<string, unknown>)
          return {
            deduplicated: false,
            capture: {
              id: `cap-unmatched-${unmatchedRecords.length}`,
              storeId,
              liveSessionId: input.liveSessionId ?? null,
              provider: input.provider,
              externalPostId: input.externalPostId ?? null,
              externalCommentId: input.externalCommentId,
              externalUserId: input.externalUserId,
              buyerName: input.buyerName,
              commentText: input.commentText,
              status: input.status ?? "unmatched",
              matchedItems: [],
              orderDraftId: null,
              phoneHidden: Boolean(input.phoneHidden),
              repliedAt: input.repliedAt ? input.repliedAt.toISOString() : null,
              replyText: input.replyText ?? null,
              createdAt: new Date().toISOString(),
            },
          }
        },
        markCaptureReplied: async () => null,
        createNotification: async (input) => {
          notifications.push(input as unknown as Record<string, unknown>)
          return 1
        },
      },
    }

    // 1. Live video comment 1 reserves A01 x1
    await processNormalizedMessengerEvents(
      "evt-live-1",
      normalizeMessengerInboundPayload(
        fbCtx,
        {
          change: {
            field: "live_videos",
            value: {
              verb: "add",
              comment_id: "lc-1",
              video_id: "vid-live-1",
              from: { id: "buyer-1", name: "Dara" },
              message: "A01 x1",
            },
          },
        },
        "live:1"
      ),
      deps
    )
    assert.equal(captureInputs[0]?.externalPostId, "vid-live-1")
    assert.equal(captureInputs[0]?.ttlMinutes, 20)
    assert.match(fetchCalls[1]!.body, /live=A01%3A1&draft=66666666-6666-4666-8666-666666666666/)

    // 2. Live video comment 2 from same buyer merges B02 x2 into same draft
    fetchCalls.length = 0
    await processNormalizedMessengerEvents(
      "evt-live-2",
      normalizeMessengerInboundPayload(
        fbCtx,
        {
          change: {
            field: "live_videos",
            value: {
              verb: "add",
              comment_id: "lc-2",
              video_id: "vid-live-1",
              from: { id: "buyer-1", name: "Dara" },
              message: "B02 x2",
            },
          },
        },
        "live:2"
      ),
      deps
    )
    assert.match(
      fetchCalls[1]!.body,
      /live=A01%3A1%2CB02%3A2&draft=66666666-6666-4666-8666-666666666666/
    )

    // 3. Out-of-stock live comment waitlists politely instead of checkout link
    fetchCalls.length = 0
    await processNormalizedMessengerEvents(
      "evt-live-3",
      normalizeMessengerInboundPayload(
        fbCtx,
        {
          change: {
            field: "live_videos",
            value: {
              verb: "add",
              comment_id: "lc-3",
              video_id: "vid-live-1",
              from: { id: "buyer-2", name: "Malis" },
              message: "C03 x1",
            },
          },
        },
        "live:3"
      ),
      deps
    )
    assert.match(fetchCalls[0]!.body, /waitlist/i)
    assert.doesNotMatch(fetchCalls[0]!.body, /draft=/)

    // 4. Post-scoped keyword rule beats store-wide rule and records keyword_replied
    fetchCalls.length = 0
    await processNormalizedMessengerEvents(
      "evt-live-kw",
      normalizeMessengerInboundPayload(
        fbCtx,
        {
          change: {
            field: "live_videos",
            value: {
              verb: "add",
              comment_id: "lc-4",
              video_id: "vid-live-1",
              from: { id: "buyer-3", name: "Sok" },
              message: "តម្លៃប៉ុន្មាន?",
            },
          },
        },
        "live:4"
      ),
      deps
    )
    assert.match(fetchCalls[0]!.body, /Live special price \$9!/)
    assert.equal(unmatchedRecords[0]?.status, "keyword_replied")

    // 5. Unmatched comment is surfaced to Live & Comment queue + emits SSE + notification
    await processNormalizedMessengerEvents(
      "evt-live-unmatched",
      normalizeMessengerInboundPayload(
        fbCtx,
        {
          change: {
            field: "feed",
            value: {
              item: "comment",
              verb: "add",
              comment_id: "fc-5",
              post_id: "post-1",
              from: { id: "buyer-4", name: "Nita" },
              message: "Can you deliver to Siem Reap tomorrow morning?",
            },
          },
        },
        "live:5"
      ),
      deps
    )
    assert.equal(unmatchedRecords[1]?.status, "unmatched")
    assert.equal(publishedFrames.length, 5)
    assert.ok(
      publishedFrames.every((f) => f.type === "live.comment.captured")
    )
    assert.equal(notifications.length, 4)
  })

  it("sniffs audio containers (MP4/M4A, OGG, MP3, WAV, WebM, AAC) and GIFs safely", async () => {
    const mp4Voice = Buffer.from([
      0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20,
      0x00, 0x00, 0x00, 0x00,
    ])
    const oggAudio = Buffer.concat([Buffer.from("OggS"), Buffer.alloc(16)])
    const mp3Id3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(16)])
    const wavAudio = Buffer.concat([
      Buffer.from("RIFF"),
      Buffer.alloc(4),
      Buffer.from("WAVE"),
      Buffer.alloc(8),
    ])
    const webmAudio = Buffer.concat([
      Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
      Buffer.alloc(16),
    ])
    const aacAdts = Buffer.concat([
      Buffer.from([0xff, 0xf1, 0x50, 0x80]),
      Buffer.alloc(16),
    ])
    const gifBytes = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(16)])

    assert.deepEqual(sniffAudioMimeType(mp4Voice), {
      mimeType: "audio/mp4",
      ext: "m4a",
    })
    assert.deepEqual(sniffAudioMimeType(oggAudio), {
      mimeType: "audio/ogg",
      ext: "ogg",
    })
    assert.deepEqual(sniffAudioMimeType(mp3Id3), {
      mimeType: "audio/mpeg",
      ext: "mp3",
    })
    assert.deepEqual(sniffAudioMimeType(wavAudio), {
      mimeType: "audio/wav",
      ext: "wav",
    })
    assert.deepEqual(sniffAudioMimeType(webmAudio), {
      mimeType: "audio/webm",
      ext: "webm",
    })
    assert.deepEqual(sniffAudioMimeType(aacAdts), {
      mimeType: "audio/aac",
      ext: "aac",
    })
    assert.equal(sniffAudioMimeType(Buffer.from("not audio at all")), null)
    assert.deepEqual(sniffImageMimeType(gifBytes), {
      mimeType: "image/gif",
      ext: "gif",
    })

    const downloaded = await fetchSafeMetaAudio(
      "https://cdn.fbsbx.com/v/t59.3654-21/audioclip-123.mp4",
      {
        lookupAll: async () => [{ address: "157.240.1.1" }],
        fetchImpl: async () =>
          new Response(mp4Voice, {
            status: 200,
            headers: { "content-type": "audio/mp4" },
          }),
      }
    )
    assert.equal(downloaded.mimeType, "audio/mp4")
    assert.equal(downloaded.ext, "m4a")
    assert.equal(downloaded.bytes.length, mp4Voice.length)

    await assert.rejects(
      () =>
        fetchSafeMetaAudio("https://cdn.fbsbx.com/v/bad.bin", {
          lookupAll: async () => [{ address: "157.240.1.1" }],
          fetchImpl: async () =>
            new Response(Buffer.from("plain text not audio"), { status: 200 }),
        }),
      UnrecoverableError
    )
  })

  it("downloads Messenger inbound voice messages, echo images/audio, resolves profiles, and hydrates blank echoes", async () => {
    const messengerCtx: ChannelContext = {
      storeId: CTX.storeId,
      connectionId: CTX.connectionId,
      provider: "messenger",
      externalAccountId: "page-100",
    }

    const inboundCalls: Array<Parameters<MessengerInboundDeps["recordInbound"]>[0]> = []
    const echoCalls: Array<Parameters<MessengerInboundDeps["recordEcho"]>[0]> = []
    const audioDownloads: string[] = []
    const imageDownloads: string[] = []

    const makeFakeResult = (
      type: "text" | "image" | "audio",
      body: string | null,
      attachments: Array<{ objectKey: string; mimeType: string; byteSize: number }> = []
    ) => ({
      inserted: true,
      conversation: {
        id: "conv-1",
        storeId: CTX.storeId,
        customerId: "cust-1",
        channel: "messenger" as const,
        externalChatId: null,
        connectionId: CTX.connectionId,
        contactId: "contact-1",
        externalThreadId: "29196254366744239",
        lastInboundAt: null,
        policyWindowExpiresAt: null,
        connectionStatus: "active" as const,
        capabilities: {
          canSendText: true,
          canSendImage: true,
          canSendProductCard: true,
          canSendPaymentRequest: true,
          canSendReceipt: true,
          canReact: false,
          canReplyQuote: false,
          has24hWindow: true,
        },
        messagingWindow: {
          state: "open" as const,
          expiresAt: null,
          remainingSeconds: null,
        },
        status: "open" as const,
        archivedAt: null,
        automationPausedAt: null,
        automationPauseExpiresAt: null,
        automationPausedBy: null,
        lastMessageSeq: 1,
        lastMessagePreview: body ?? "[Voice message]",
        lastMessageAt: new Date().toISOString(),
        customer: {
          id: "cust-1",
          telegramUserId: null,
          telegramUsername: null,
          externalUserId: "29196254366744239",
          handle: null,
          firstName: "Sokha",
          lastName: "Chan",
          phone: null,
          avatarUrl: "/media/stores/1/customers/avatar.jpg",
          languageCode: null,
        },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      message: {
        id: "msg-1",
        seq: 1,
        storeId: CTX.storeId,
        conversationId: "conv-1",
        connectionId: CTX.connectionId,
        direction: "inbound" as const,
        type,
        body,
        metadata: {},
        senderUserId: null,
        providerMessageId: "mid.1",
        deliveryStatus: "sent" as const,
        deliveryError: null,
        normalizedErrorCode: null,
        providerSentAt: null,
        providerDeliveredAt: null,
        providerReadAt: null,
        attachments: attachments.map((a, idx) => ({
          id: `att-${idx}`,
          storeId: CTX.storeId,
          messageId: "msg-1",
          objectKey: a.objectKey,
          mimeType: a.mimeType,
          byteSize: a.byteSize,
          telegramFileId: null,
          providerMediaId: null,
          processingState: "ready" as const,
          createdAt: new Date().toISOString(),
        })),
        createdAt: new Date().toISOString(),
      },
    })

    const deps: MessengerInboundDeps = {
      downloadImage: async ({ url }) => {
        imageDownloads.push(url)
        return {
          objectKey: `private/inbox/${CTX.storeId}/img.jpg`,
          mimeType: "image/jpeg",
          byteSize: 2048,
        }
      },
      downloadAudio: async ({ url }) => {
        audioDownloads.push(url)
        if (url.includes("expired")) {
          throw new UnrecoverableError("Meta media unavailable (410)")
        }
        return {
          objectKey: `private/inbox/${CTX.storeId}/voice.m4a`,
          mimeType: "audio/mp4",
          byteSize: 8192,
        }
      },
      resolveProfile: async () => ({
        displayName: "Sokha Chan",
        firstName: "Sokha",
        lastName: "Chan",
        avatarUrl: "/media/stores/1/customers/avatar.jpg",
      }),
      hydrateMessage: async ({ messageId }) => {
        if (messageId === "mid.echo.blank") {
          return {
            text: "Hydrated reply from Meta Business Suite",
            attachments: [],
            stickerUrl: null,
            sharedAttachment: null,
            customerName: "Sokha Chan",
            customerExternalUserId: "29196254366744239",
          }
        }
        return null
      },
      recordInbound: async (input) => {
        inboundCalls.push(input)
        return makeFakeResult(
          (input.type ?? "text") as "text" | "image" | "audio",
          input.body ?? null,
          input.attachments ?? []
        )
      },
      recordEcho: async (input) => {
        echoCalls.push(input)
        return makeFakeResult(
          (input.type ?? "text") as "text" | "image" | "audio",
          input.body ?? null,
          input.attachments ?? []
        )
      },
      applyReceipt: async () => 0,
      markProcessed: async () => true,
      publishFrame: async () => {},
    }

    // 1. Customer sends inbound Messenger voice message
    await processNormalizedMessengerEvents(
      "evt-voice-1",
      normalizeMessengerInboundPayload(
        messengerCtx,
        {
          pageId: "page-100",
          event: {
            sender: { id: "29196254366744239" },
            recipient: { id: "page-100" },
            timestamp: 1_700_000_100_000,
            message: {
              mid: "mid.voice.1",
              attachments: [
                {
                  type: "audio",
                  payload: {
                    url: "https://cdn.fbsbx.com/v/t59.3654-21/audioclip-1.mp4",
                  },
                },
              ],
            },
          },
        },
        "voice:1"
      ),
      deps
    )
    assert.equal(inboundCalls.length, 1)
    assert.equal(inboundCalls[0]?.type, "audio")
    assert.equal(inboundCalls[0]?.attachments?.length, 1)
    assert.equal(inboundCalls[0]?.attachments?.[0]?.mimeType, "audio/mp4")
    assert.equal(inboundCalls[0]?.actor?.displayName, "Sokha Chan")
    assert.equal(inboundCalls[0]?.actor?.firstName, "Sokha")
    assert.equal(inboundCalls[0]?.actor?.avatarUrl, "/media/stores/1/customers/avatar.jpg")

    // 2. Expired inbound voice attachment persists gracefully instead of throwing UnrecoverableError
    await processNormalizedMessengerEvents(
      "evt-voice-expired",
      normalizeMessengerInboundPayload(
        messengerCtx,
        {
          pageId: "page-100",
          event: {
            sender: { id: "29196254366744239" },
            recipient: { id: "page-100" },
            timestamp: 1_700_000_101_000,
            message: {
              mid: "mid.voice.expired",
              attachments: [
                {
                  type: "audio",
                  payload: {
                    url: "https://cdn.fbsbx.com/v/expired.mp4",
                  },
                },
              ],
            },
          },
        },
        "voice:expired"
      ),
      deps
    )
    assert.equal(inboundCalls.length, 2)
    assert.equal(inboundCalls[1]?.type, "audio")
    assert.equal(inboundCalls[1]?.attachments?.length, 0)
    assert.equal(inboundCalls[1]?.metadata?.attachmentDownloadFailed, true)

    // 3. Outbound Messenger echo with image downloads and attaches the photo + resolves recipient profile
    await processNormalizedMessengerEvents(
      "evt-echo-img",
      normalizeMessengerInboundPayload(
        messengerCtx,
        {
          pageId: "page-100",
          event: {
            sender: { id: "page-100" },
            recipient: { id: "29196254366744239" },
            timestamp: 1_700_000_102_000,
            message: {
              mid: "mid.echo.img",
              is_echo: true,
              attachments: [
                {
                  type: "image",
                  payload: {
                    url: "https://scontent.xx.fbcdn.net/v/photo.jpg",
                  },
                },
              ],
            },
          },
        },
        "echo:img"
      ),
      deps
    )
    assert.equal(echoCalls.length, 1)
    assert.equal(echoCalls[0]?.type, "image")
    assert.equal(echoCalls[0]?.attachments?.length, 1)
    assert.equal(echoCalls[0]?.actor?.displayName, "Sokha Chan")
    assert.equal(imageDownloads.length, 1)

    // 4. Outbound Messenger echo with voice note downloads audio
    await processNormalizedMessengerEvents(
      "evt-echo-audio",
      normalizeMessengerInboundPayload(
        messengerCtx,
        {
          pageId: "page-100",
          event: {
            sender: { id: "page-100" },
            recipient: { id: "29196254366744239" },
            timestamp: 1_700_000_103_000,
            message: {
              mid: "mid.echo.audio",
              is_echo: true,
              attachments: [
                {
                  type: "audio",
                  payload: {
                    url: "https://cdn.fbsbx.com/v/echo-voice.mp4",
                  },
                },
              ],
            },
          },
        },
        "echo:audio"
      ),
      deps
    )
    assert.equal(echoCalls.length, 2)
    assert.equal(echoCalls[1]?.type, "audio")
    assert.equal(echoCalls[1]?.attachments?.length, 1)
    assert.equal(audioDownloads.length, 3)

    // 5. Blank outbound echo (missing text & attachments in webhook) hydrates via Graph API
    await processNormalizedMessengerEvents(
      "evt-echo-blank",
      normalizeMessengerInboundPayload(
        messengerCtx,
        {
          pageId: "page-100",
          event: {
            sender: { id: "page-100" },
            recipient: { id: "29196254366744239" },
            timestamp: 1_700_000_104_000,
            message: {
              mid: "mid.echo.blank",
              is_echo: true,
            },
          },
        },
        "echo:blank"
      ),
      deps
    )
    assert.equal(echoCalls.length, 3)
    assert.equal(echoCalls[2]?.body, "Hydrated reply from Meta Business Suite")
    assert.equal(echoCalls[2]?.metadata?.hydratedFromGraph, true)

    // 6. Post-Aug-2026 Messenger sticker attachment downloads as image with isSticker metadata
    const stickerEvents = normalizeMessengerInboundPayload(
      messengerCtx,
      {
        pageId: "page-100",
        event: {
          sender: { id: "29196254366744239" },
          recipient: { id: "page-100" },
          timestamp: 1_700_000_105_000,
          message: {
            mid: "mid.sticker.1",
            attachments: [
              {
                type: "sticker",
                payload: {
                  sticker_id: 369239263222822,
                  url: "https://scontent.xx.fbcdn.net/v/sticker.png",
                },
              },
            ],
          },
        },
      },
      "sticker:1"
    )
    assert.equal(stickerEvents[0]?.kind, "message")
    if (stickerEvents[0]?.kind === "message") {
      assert.equal(stickerEvents[0].messageKind, "image")
      assert.equal(stickerEvents[0].providerMetadata.isSticker, true)
      assert.equal(stickerEvents[0].attachments[0]?.sourceUrl, "https://scontent.xx.fbcdn.net/v/sticker.png")
    }
  })

  it("fetches Messenger profiles with conversations fallback and hydrates messages via Graph API", async () => {
    const requestedUrls: string[] = []
    const profileFromConversations = await fetchMetaCustomerProfile({
      provider: "messenger",
      externalUserId: "29196254366744239",
      pageId: "page-100",
      accessToken: "page-token-secret",
      graphVersion: "v22.0",
      fetchImpl: async (url) => {
        const u = String(url)
        requestedUrls.push(u)
        if (u.includes("/page-100/conversations")) {
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: "t_123",
                  participants: {
                    data: [
                      { id: "page-100", name: "My Shop" },
                      { id: "29196254366744239", name: "Dara Sok" },
                    ],
                  },
                },
              ],
            }),
            { status: 200 }
          )
        }
        return new Response(
          JSON.stringify({ error: { message: "No user profile permission" } }),
          { status: 403 }
        )
      },
    })
    assert.equal(profileFromConversations?.displayName, "Dara Sok")
    assert.equal(profileFromConversations?.firstName, "Dara")
    assert.equal(profileFromConversations?.lastName, "Sok")
    assert.ok(requestedUrls.some((u) => u.includes("/page-100/conversations")))

    const hydrated = await fetchMetaMessageById({
      provider: "messenger",
      messageId: "m_abc123",
      pageId: "page-100",
      accessToken: "page-token-secret",
      graphVersion: "v22.0",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            id: "m_abc123",
            from: { id: "29196254366744239", name: "Dara Sok" },
            to: { data: [{ id: "page-100", name: "My Shop" }] },
            attachments: {
              data: [
                {
                  id: "att_voice_1",
                  mime_type: "video/mp4",
                  name: "audioclip-1700000000.mp4",
                  size: 12345,
                  file_url: "https://cdn.fbsbx.com/v/audioclip-1700000000.mp4",
                },
              ],
            },
          }),
          { status: 200 }
        ),
    })
    assert.equal(hydrated?.customerName, "Dara Sok")
    assert.equal(hydrated?.attachments.length, 1)
    assert.equal(hydrated?.attachments[0]?.kind, "audio")
    assert.equal(
      hydrated?.attachments[0]?.sourceUrl,
      "https://cdn.fbsbx.com/v/audioclip-1700000000.mp4"
    )
  })
})
