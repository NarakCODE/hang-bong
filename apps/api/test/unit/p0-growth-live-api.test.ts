import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  createLiveCaptureBodySchema,
  createLiveSessionBodySchema,
  recordPlannedPostVisitBodySchema,
  replyLiveCaptureBodySchema,
  type LiveBuyerMergedCartDto,
  type LiveCommentCaptureDto,
  type LiveSessionDto,
} from "@hangbong/contracts"

import {
  RealtimeHub,
  sseStoreInboxChannel,
  type SseOutgoingMessage,
} from "../../src/lib/realtime-pure.js"
import { buildLiveCheckoutUrl } from "../../src/modules/live/pure.js"

describe("P0 live selling & post tracking API unit helpers", () => {
  it("builds live checkout URLs containing merged live codes and draftId", () => {
    const cart: LiveBuyerMergedCartDto = {
      draftId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      storeId: "11111111-1111-4111-8111-111111111111",
      liveSessionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      customerId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      externalUserId: "fb-user-1",
      buyerName: "Dara",
      status: "draft",
      currency: "USD",
      items: [
        {
          variantId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          title: "Iced Coffee (Large)",
          qty: 2,
          unitPriceMinor: 300,
          lineTotalMinor: 600,
          liveCode: "A01",
        },
        {
          variantId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          title: "Matcha Latte (Regular)",
          qty: 1,
          unitPriceMinor: 400,
          lineTotalMinor: 400,
          liveCode: "B02",
        },
      ],
      subtotalMinor: 1000,
      totalMinor: 1000,
      holdExpiresAt: new Date().toISOString(),
      checkoutUrl: null,
      confirmedOrderId: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    const url = buildLiveCheckoutUrl({
      miniAppBaseUrl: "https://shop.hangbong.com",
      storeSlug: "demo-shop",
      liveSessionId: cart.liveSessionId,
      draftId: cart.draftId,
      cart,
    })

    const parsed = new URL(url)
    assert.equal(parsed.pathname, "/s/demo-shop")
    assert.equal(parsed.searchParams.get("live"), "A01:2,B02:1")
    assert.equal(parsed.searchParams.get("draft"), cart.draftId)
  })

  it("validates public post-visit and live session request bodies", () => {
    const visit = recordPlannedPostVisitBodySchema.parse({
      token: "aaaa1111aaaa1111",
      visitorKey: "visitor-abc",
    })
    assert.equal(visit.token, "aaaa1111aaaa1111")

    const session = createLiveSessionBodySchema.parse({
      title: "Evening Flash Live",
      platform: "facebook",
      externalVideoId: "vid_123",
      reservationTtlMinutes: 20,
    })
    assert.equal(session.reservationTtlMinutes, 20)

    const capture = createLiveCaptureBodySchema.parse({
      buyerName: "Sokha",
      commentText: "A01 x2 012345678",
    })
    assert.equal(capture.provider, "manual")

    const reply = replyLiveCaptureBodySchema.parse({
      replyText: "Reserved for you!",
    })
    assert.equal(reply.includeCheckoutLink, true)
    assert.equal(reply.sendPrivateDm, true)
  })

  it("forwards live.comment.captured and live.session.updated frames over store inbox SSE", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111"
    const userId = "22222222-2222-4222-8222-222222222222"
    const sessionId = "33333333-3333-4333-8333-333333333333"
    const listeners = new Map<string, (...args: unknown[]) => void>()

    const hub = new RealtimeHub({
      createSubscriber: () => ({
        subscribe: async () => 1,
        unsubscribe: async () => 1,
        quit: async () => "OK",
        disconnect: () => {},
        on: (event, fn) => {
          listeners.set(event, fn)
        },
      }),
      canSubscribeStoreOrders: async () => true,
      canSubscribeStoreInbox: async () => true,
      getStoreInboxSnapshot: async () => ({ unreadTotal: 0, latestSeq: 0 }),
      recoverStoreInbox: async () => ({
        messages: [],
        conversations: [],
        unreadTotal: 0,
        latestSeq: 0,
        truncated: false,
      }),
    })

    const sent: SseOutgoingMessage[] = []
    const client = await hub.registerUserClient({
      sink: {
        isConnected: true,
        send: async (msg) => {
          sent.push(msg)
        },
        close: () => {},
      },
      userId,
      sessionVersion: 1,
      includePlatform: false,
    })

    await hub.subscribeStoreInbox(client, storeId)

    const session: LiveSessionDto = {
      id: sessionId,
      storeId,
      title: "Tonight Live",
      platform: "facebook",
      externalVideoId: "vid-1",
      status: "active",
      reservationTtlMinutes: 15,
      startedAt: new Date().toISOString(),
      endedAt: null,
      createdBy: userId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }

    const capture: LiveCommentCaptureDto = {
      id: "44444444-4444-4444-8444-444444444444",
      storeId,
      liveSessionId: sessionId,
      provider: "messenger",
      externalPostId: "vid-1",
      externalCommentId: "c-1",
      externalUserId: "u-1",
      buyerName: "Dara",
      commentText: "A01 x2",
      status: "captured",
      matchedItems: [],
      orderDraftId: null,
      phoneHidden: false,
      repliedAt: null,
      replyText: null,
      createdAt: new Date().toISOString(),
    }

    await hub.onRedisMessage(
      sseStoreInboxChannel(storeId),
      JSON.stringify({
        id: "1700000000000-0",
        frame: {
          type: "live.session.updated",
          storeId,
          session,
        },
      })
    )
    await hub.onRedisMessage(
      sseStoreInboxChannel(storeId),
      JSON.stringify({
        id: "1700000000001-0",
        frame: {
          type: "live.comment.captured",
          storeId,
          liveSessionId: sessionId,
          capture,
          cart: null,
        },
      })
    )
    await client.writeChain

    const events = sent.map((m) => m.event)
    assert.ok(events.includes("live.session.updated"))
    assert.ok(events.includes("live.comment.captured"))

    await hub.close()
  })
})
