import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { describe, it } from "node:test"
import Fastify from "fastify"
import { fastifySSE } from "@fastify/sse"
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod"

import {
  ERROR_CODES,
  type InboxConversationItem,
  type InboxMessage,
  type PaymentRequest,
} from "@hangbong/contracts"

import { AppError } from "../../src/lib/errors.js"
import { registerErrorHandler } from "../../src/middleware/error-handler.js"
import { registerRealtimeRoutesWithDeps } from "../../src/modules/realtime/routes-pure.js"
import {
  RealtimeHub,
  SSE_MAX_PENDING_WRITES,
  SSE_MAX_REPLAY_BUFFER,
  SSE_RETRY_MS,
  evaluateSseHealthAlerts,
  formatRealtimePrometheusMetrics,
  isOperationalRequestAuthorized,
  publishInboxRealtimeWith,
  ssePublicPayChannel,
  sseStoreInboxChannel,
  sseStoreInboxStreamKey,
  type SseOutgoingMessage,
  type SseSink,
} from "../../src/lib/realtime-pure.js"
import { pureStoreRbacChannel } from "../../src/lib/ws-hub-pure.js"

class FakeSubscriber extends EventEmitter {
  subscribed: string[] = []
  unsubscribed: string[] = []
  quitCalled = false

  async subscribe(...channels: string[]) {
    this.subscribed.push(...channels)
    return channels.length
  }

  async unsubscribe(...channels: string[]) {
    this.unsubscribed.push(...channels)
    return channels.length
  }

  async quit() {
    this.quitCalled = true
    return "OK"
  }

  disconnect() {}
}

class FakeSseSink implements SseSink {
  isConnected = true
  sent: SseOutgoingMessage[] = []
  closed = false

  async send(message: SseOutgoingMessage): Promise<void> {
    if (!this.isConnected) throw new Error("closed")
    this.sent.push(message)
  }

  close(): void {
    this.isConnected = false
    this.closed = true
  }
}

function makeMessage(seq: number, overrides: Partial<InboxMessage> = {}): InboxMessage {
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    seq,
    storeId: "11111111-1111-4111-8111-111111111111",
    conversationId: "22222222-2222-4222-8222-222222222222",
    direction: "inbound",
    type: "text",
    body: `Hello ${seq}`,
    metadata: {},
    senderUserId: null,
    providerMessageId: `tg-${seq}`,
    deliveryStatus: "sent",
    deliveryError: null,
    attachments: [],
    createdAt: "2026-12-03T10:00:00.000Z",
    ...overrides,
  }
}

function makeConversation(storeId: string): InboxConversationItem {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    storeId,
    customerId: "33333333-3333-4333-8333-333333333333",
    channel: "telegram",
    connectionId: "11111111-1111-4111-8111-111111111111",
    contactId: "33333333-3333-4333-8333-333333333333",
    externalThreadId: "999001",
    status: "open",
    automationPausedAt: null,
    automationPausedBy: null,
    lastMessageSeq: 1,
    lastMessagePreview: "Hello",
    lastMessageAt: "2026-12-03T10:00:00.000Z",
    customer: {
      id: "33333333-3333-4333-8333-333333333333",
      telegramUserId: 999001,
      telegramUsername: "sokha",
      firstName: "Sokha",
      lastName: null,
      phone: null,
      avatarUrl: null,
      languageCode: "km",
    },
    createdAt: "2026-12-03T10:00:00.000Z",
    updatedAt: "2026-12-03T10:00:00.000Z",
    unreadCount: 1,
  }
}

function makePaymentRequest(storeId: string): PaymentRequest {
  const now = "2026-12-03T10:00:00.000Z"
  return {
    id: "44444444-4444-4444-8444-444444444444",
    storeId,
    conversationId: "22222222-2222-4222-8222-222222222222",
    customerId: "33333333-3333-4333-8333-333333333333",
    orderId: null,
    createdByUserId: null,
    publicToken: "pay_tok_sse_123",
    status: "verified",
    amountMinor: 1500,
    currency: "USD",
    title: "Latte order",
    note: null,
    khqrTier: "tier2",
    recipientBakongAccountId: "shop@aba",
    recipientMerchantName: "RoastCo",
    recipientMerchantCity: "Phnom Penh",
    khqrString: null,
    khqrMd5: null,
    khqrImageUrl: null,
    verificationSource: "provider_verified",
    providerTxRef: "tx-abc",
    providerRaw: null,
    slipAttachmentId: null,
    verifiedByUserId: null,
    verifiedAt: now,
    auditNote: null,
    receiptMessageId: null,
    expiresAt: now,
    createdAt: now,
    updatedAt: now,
  }
}

describe("realtime SSE hub", () => {
  it("enforces tenant isolation, user-scoped unread counts, payment status push, and RBAC revocation", async () => {
    const sub = new FakeSubscriber()
    const storeA = "11111111-1111-4111-8111-111111111111"
    const storeB = "99999999-9999-4999-8999-999999999999"
    let allowStoreA = true

    const hub = new RealtimeHub({
      createSubscriber: () => sub,
      canSubscribeStoreOrders: async () => true,
      canSubscribeStoreInbox: async (_userId, storeId) =>
        storeId === storeA ? allowStoreA : true,
      getStoreInboxSnapshot: async () => ({ unreadTotal: 2, latestSeq: 5 }),
      recoverStoreInbox: async () => ({
        messages: [],
        conversations: [],
        unreadTotal: 2,
        latestSeq: 5,
        truncated: false,
      }),
    })

    const sinkA1 = new FakeSseSink()
    const sinkA2 = new FakeSseSink()
    const sinkB = new FakeSseSink()
    const sinkPay = new FakeSseSink()

    const cA1 = await hub.registerUserClient({
      sink: sinkA1,
      userId: "user-1",
      sessionVersion: 1,
    })
    const cA2 = await hub.registerUserClient({
      sink: sinkA2,
      userId: "user-2",
      sessionVersion: 1,
    })
    const cB = await hub.registerUserClient({
      sink: sinkB,
      userId: "user-3",
      sessionVersion: 1,
    })
    const payClient = await hub.registerPublicPayClient(sinkPay, "pay_tok_sse_123")

    assert.equal(await hub.subscribeStoreInbox(cA1, storeA), true)
    assert.equal(await hub.subscribeStoreInbox(cA2, storeA), true)
    assert.equal(await hub.subscribeStoreInbox(cB, storeB), true)

    await cA1.writeChain
    assert.equal(sinkA1.sent[0]?.event, "inbox.connected")
    assert.equal(sinkA1.sent[0]?.retry, SSE_RETRY_MS)

    // Broadcast via Redis helper into fake Redis stream + pubsub
    const published: Array<{ channel: string; payload: string }> = []
    let streamSeq = 0
    const streamId = await publishInboxRealtimeWith(
      storeA,
      {
        type: "inbox.message.created",
        storeId: storeA,
        conversationId: "22222222-2222-4222-8222-222222222222",
        message: makeMessage(6, { storeId: storeA }),
      },
      {
        xadd: async () => `1700000000000-${++streamSeq}`,
        expire: async () => 1,
        publish: async (channel, payload) => {
          published.push({ channel, payload })
          return 1
        },
      }
    )
    assert.equal(streamId, "1700000000000-1")

    const sseMsg = published.find((p) => p.channel === sseStoreInboxChannel(storeA))!
    const sinkBBefore = sinkB.sent.length
    sub.emit("message", sseMsg.channel, sseMsg.payload)
    await new Promise((r) => setTimeout(r, 15))
    await Promise.all([cA1.writeChain, cA2.writeChain])

    // Both storeA users got message + authoritative unread_count; storeB got nothing
    assert.equal(
      sinkA1.sent.some((m) => m.event === "inbox.message.created" && m.id === streamId),
      true
    )
    assert.equal(
      sinkA1.sent.some((m) => m.event === "inbox.unread_count"),
      true
    )
    assert.equal(
      sinkA2.sent.some((m) => m.event === "inbox.message.created"),
      true
    )
    assert.equal(sinkB.sent.length, sinkBBefore)

    // Duplicate delivery of same message id is dropped cleanly
    const countBeforeDup = sinkA1.sent.length
    sub.emit("message", sseMsg.channel, sseMsg.payload)
    await new Promise((r) => setTimeout(r, 10))
    await cA1.writeChain
    assert.equal(sinkA1.sent.length, countBeforeDup)

    // User-scoped unread_count for user-1 does NOT leak to user-2
    const user2Before = sinkA2.sent.length
    sub.emit(
      "message",
      sseStoreInboxChannel(storeA),
      JSON.stringify({
        id: "1700000000001-0",
        frame: {
          type: "inbox.unread_count",
          storeId: storeA,
          userId: "user-1",
          unreadTotal: 0,
          conversationId: "22222222-2222-4222-8222-222222222222",
          conversationUnreadCount: 0,
          lastReadSeq: 6,
        },
      })
    )
    await new Promise((r) => setTimeout(r, 10))
    await Promise.all([cA1.writeChain, cA2.writeChain])
    assert.equal(
      (sinkA1.sent.at(-1)?.data as { unreadTotal?: number }).unreadTotal,
      0
    )
    assert.equal(sinkA2.sent.length, user2Before)

    // Payment verified publishes both store inbox event and public pay SSE event
    published.length = 0
    await publishInboxRealtimeWith(
      storeA,
      {
        type: "payment.verified",
        storeId: storeA,
        conversationId: "22222222-2222-4222-8222-222222222222",
        paymentRequest: makePaymentRequest(storeA),
      },
      {
        xadd: async () => "1700000000002-0",
        expire: async () => 1,
        publish: async (channel, payload) => {
          published.push({ channel, payload })
          return 1
        },
      }
    )
    const payPub = published.find(
      (p) => p.channel === ssePublicPayChannel("pay_tok_sse_123")
    )!
    sub.emit("message", payPub.channel, payPub.payload)
    await new Promise((r) => setTimeout(r, 10))
    await payClient.writeChain
    await cA1.writeChain
    assert.equal(sinkPay.sent.at(-1)?.event, "payment.status_changed")

    // RBAC revocation closes storeA inbox connections and releases channels
    allowStoreA = false
    sub.emit(
      "message",
      pureStoreRbacChannel(storeA),
      JSON.stringify({ storeId: storeA })
    )
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(sinkA1.sent.at(-1)?.event, "inbox.access_revoked")
    assert.equal(sinkA1.closed, true)
    assert.equal(hub.getInboxClientCount(storeA), 0)
    assert.equal(hub.getChannelRefCount(sseStoreInboxChannel(storeA)), 0)

    await hub.close()
    assert.equal(sub.quitCalled, true)
  })

  it("recovers missed events via Redis Stream Last-Event-ID and falls back to DB when stream window expired", async () => {
    const sub = new FakeSubscriber()
    const storeId = "11111111-1111-4111-8111-111111111111"
    const streamEntries: Array<[string, string[]]> = [
      [
        "1700000000010-0",
        [
          "payload",
          JSON.stringify({
            type: "inbox.message.created",
            storeId,
            conversationId: "22222222-2222-4222-8222-222222222222",
            message: makeMessage(10, { storeId }),
          }),
        ],
      ],
      [
        "1700000000020-0",
        [
          "payload",
          JSON.stringify({
            type: "inbox.message.status_changed",
            storeId,
            conversationId: "22222222-2222-4222-8222-222222222222",
            messageId: makeMessage(10, { storeId }).id,
            deliveryStatus: "sent",
            providerMessageId: "tg-10",
            deliveryError: null,
          }),
        ],
      ],
    ]

    let dbRecoveryCalls = 0
    const hub = new RealtimeHub({
      createSubscriber: () => sub,
      readStreamRange: async (key, start) => {
        assert.equal(key, sseStoreInboxStreamKey(storeId))
        if (start === "-") return [streamEntries[0]!]
        if (start === "(1700000000010-0") return [streamEntries[1]!]
        return []
      },
      canSubscribeStoreOrders: async () => true,
      canSubscribeStoreInbox: async () => true,
      getStoreInboxSnapshot: async () => ({ unreadTotal: 1, latestSeq: 12 }),
      recoverStoreInbox: async ({ afterSeq }) => {
        dbRecoveryCalls += 1
        return {
          messages: [makeMessage(afterSeq + 1, { storeId })],
          conversations: [makeConversation(storeId)],
          unreadTotal: 1,
          latestSeq: afterSeq + 1,
          truncated: false,
        }
      },
    })

    // Case 1: Redis stream covers Last-Event-ID -> replays missed status_changed without DB recovery
    const sink1 = new FakeSseSink()
    const client1 = await hub.registerUserClient({
      sink: sink1,
      userId: "u1",
      sessionVersion: 1,
    })
    await hub.subscribeStoreInbox(client1, storeId, {
      lastEventId: "1700000000010-0",
      afterSeq: 10,
    })
    await client1.writeChain
    assert.equal(dbRecoveryCalls, 0)
    assert.equal(sink1.sent[0]?.event, "inbox.message.status_changed")
    assert.equal(sink1.sent[0]?.id, "1700000000020-0")
    assert.equal(sink1.sent[1]?.event, "inbox.connected")

    // Case 2: Stream trimmed past Last-Event-ID -> falls back to DB recovery via afterSeq
    const sink2 = new FakeSseSink()
    const client2 = await hub.registerUserClient({
      sink: sink2,
      userId: "u1",
      sessionVersion: 1,
    })
    await hub.subscribeStoreInbox(client2, storeId, {
      lastEventId: "1700000000001-0",
      afterSeq: 11,
    })
    await client2.writeChain
    assert.equal(dbRecoveryCalls, 1)
    assert.equal(
      sink2.sent.some((m) => m.event === "inbox.conversation.updated"),
      true
    )
    assert.equal(
      sink2.sent.some(
        (m) =>
          m.event === "inbox.message.created" &&
          (m.data as { message: InboxMessage }).message.seq === 12
      ),
      true
    )

    await hub.close()
  })

  it("streams properly formatted SSE responses and heartbeats via @fastify/sse over HTTP", async () => {
    const sub = new FakeSubscriber()
    const storeId = "11111111-1111-4111-8111-111111111111"
    const hub = new RealtimeHub({
      createSubscriber: () => sub,
      canSubscribeStoreOrders: async () => true,
      canSubscribeStoreInbox: async () => true,
      getStoreInboxSnapshot: async () => ({ unreadTotal: 3, latestSeq: 42 }),
      recoverStoreInbox: async () => ({
        messages: [],
        conversations: [],
        unreadTotal: 3,
        latestSeq: 42,
        truncated: false,
      }),
    })

    const app = Fastify()
    await app.register(fastifySSE, { heartbeatInterval: 40 })
    app.get("/test/inbox/:storeId/events", { sse: "only" }, async (req, reply) => {
      reply.sse.keepAlive()
      reply.sse.sendHeaders()
      const sink: SseSink = {
        get isConnected() {
          return reply.sse.isConnected
        },
        send: (msg) => reply.sse.send(msg),
        close: () => reply.sse.close(),
      }
      const client = await hub.registerUserClient({
        sink,
        userId: "user-http",
        sessionVersion: 1,
      })
      reply.sse.onClose(() => {
        void hub.unregisterClient(client)
      })
      await hub.subscribeStoreInbox(client, (req.params as { storeId: string }).storeId, {
        lastEventId: reply.sse.lastEventId,
      })
    })

    const address = await app.listen({ port: 0, host: "127.0.0.1" })
    const ac = new AbortController()
    const res = await fetch(`${address}/test/inbox/${storeId}/events`, {
      headers: { accept: "text/event-stream" },
      signal: ac.signal,
    })

    assert.equal(res.status, 200)
    assert.match(res.headers.get("content-type") ?? "", /text\/event-stream/)

    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let collected = ""
    while (!collected.includes("inbox.connected") || !collected.includes(": heartbeat")) {
      const { value, done } = await reader.read()
      if (done) break
      collected += decoder.decode(value, { stream: true })
    }
    assert.match(collected, /event: inbox\.connected/)
    assert.match(collected, /retry: 3000/)
    assert.match(collected, /"unreadTotal":3/)
    assert.match(collected, /: heartbeat/)

    ac.abort()
    await reader.cancel().catch(() => {})
    await new Promise((r) => setTimeout(r, 20))
    assert.equal(hub.getInboxClientCount(storeId), 0)

    await hub.close()
    await app.close()
  })

  it("enforces auth, tenant isolation, 404 public payment check, and SSE Accept negotiation on Fastify realtime routes", async () => {
    const sub = new FakeSubscriber()
    const allowedStore = "11111111-1111-4111-8111-111111111111"
    const forbiddenStore = "99999999-9999-4999-8999-999999999999"
    const hub = new RealtimeHub({
      createSubscriber: () => sub,
      canSubscribeStoreOrders: async () => true,
      canSubscribeStoreInbox: async (_u, storeId) => storeId === allowedStore,
      getStoreInboxSnapshot: async () => ({ unreadTotal: 0, latestSeq: 0 }),
      recoverStoreInbox: async () => ({
        messages: [],
        conversations: [],
        unreadTotal: 0,
        latestSeq: 0,
        truncated: false,
      }),
    })

    const app = Fastify().withTypeProvider<ZodTypeProvider>()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    await app.register(fastifySSE, { heartbeatInterval: 0 })
    registerErrorHandler(app)

    const requireTestAuth = async (req: {
      headers: Record<string, unknown>
      auth?: {
        userId: string
        email: string | null
        displayName: string
        platformRole: "user"
        mfaEnabled: boolean
        amr: Array<"pwd">
        sessionVersion: number
      }
    }) => {
      if (req.headers.authorization !== "Bearer valid-token") {
        throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
      }
      req.auth = {
        userId: "user-1",
        email: "u@example.com",
        displayName: "User",
        platformRole: "user",
        mfaEnabled: false,
        amr: ["pwd"],
        sessionVersion: 1,
      }
    }

    await registerRealtimeRoutesWithDeps(app, {
      hub,
      requireUser: requireTestAuth as never,
      requireUserOrTicket: requireTestAuth as never,
      requireStoreInboxAccess: async (req) => {
        const storeId = (req.params as { storeId?: string }).storeId
        if (storeId !== allowedStore) {
          throw new AppError(ERROR_CODES.FORBIDDEN, 403, "Store access denied")
        }
      },
      canSubscribeStoreOrders: async () => true,
      canSubscribeStoreInbox: async (_u, storeId) => storeId === allowedStore,
      isPlatformNotificationEligible: () => false,
      issueTicket: async () => ({ ticket: "t1", expiresInSeconds: 30 }),
      getUserNotificationSummary: async () => ({ latestSeq: 0, unreadCount: 0 }),
      listMissedNotifications: async () => [],
      getPublicPaymentSnapshot: async () => null,
    })

    const unauthInbox = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${allowedStore}/inbox/events`,
      headers: { accept: "text/event-stream" },
    })
    assert.equal(unauthInbox.statusCode, 401)

    const unauthRealtime = await app.inject({
      method: "GET",
      url: "/api/v1/realtime/events",
      headers: { accept: "text/event-stream" },
    })
    assert.equal(unauthRealtime.statusCode, 401)

    const forbiddenInbox = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${forbiddenStore}/inbox/events`,
      headers: {
        accept: "text/event-stream",
        authorization: "Bearer valid-token",
      },
    })
    assert.equal(forbiddenInbox.statusCode, 403)

    const notAcceptable = await app.inject({
      method: "GET",
      url: `/api/v1/stores/${allowedStore}/inbox/events`,
      headers: {
        accept: "application/json",
        authorization: "Bearer valid-token",
      },
    })
    assert.equal(notAcceptable.statusCode, 406)

    const missingPay = await app.inject({
      method: "GET",
      url: "/api/v1/pay/missing_token_123/events",
      headers: { accept: "text/event-stream" },
    })
    assert.equal(missingPay.statusCode, 404)

    await hub.close()
    await app.close()
  })

  it("sheds stalled slow consumers on backpressure and coalesces concurrent unread refreshes", async () => {
    const sub = new FakeSubscriber()
    const storeId = "11111111-1111-4111-8111-111111111111"
    let unreadCalls = 0
    let unreadValue = 0

    const hub = new RealtimeHub({
      createSubscriber: () => sub,
      canSubscribeStoreOrders: async () => true,
      canSubscribeStoreInbox: async () => true,
      getStoreInboxSnapshot: async () => {
        unreadCalls += 1
        await new Promise((r) => setTimeout(r, 15))
        return { unreadTotal: unreadValue, latestSeq: unreadValue }
      },
      recoverStoreInbox: async () => ({
        messages: [],
        conversations: [],
        unreadTotal: 0,
        latestSeq: 0,
        truncated: false,
      }),
    })

    // 1. Slow consumer backpressure shedding
    let releaseFirstWrite!: () => void
    let slowConnected = true
    const slowSink: SseSink = {
      get isConnected() {
        return slowConnected
      },
      send: async () => {
        await new Promise<void>((resolve) => {
          releaseFirstWrite = resolve
        })
      },
      close() {
        slowConnected = false
      },
    }
    const slowClient = await hub.registerUserClient({
      sink: slowSink,
      userId: "slow-u",
      sessionVersion: 1,
    })
    await hub.subscribeStoreInbox(slowClient, storeId)

    for (let i = 0; i <= SSE_MAX_PENDING_WRITES + 2; i += 1) {
      hub.sendEvent(slowClient, {
        event: "inbox.conversation.updated",
        data: { seq: i },
      })
    }
    await new Promise((r) => setTimeout(r, 20))
    assert.equal(slowClient.closed, true)
    assert.equal(slowSink.isConnected, false)
    assert.equal(hub.getInboxClientCount(storeId), 0)
    releaseFirstWrite?.()

    // 2. Concurrent inbound messages coalesce unread refresh with trailing dirty pass
    const fastSink = new FakeSseSink()
    const fastClient = await hub.registerUserClient({
      sink: fastSink,
      userId: "fast-u",
      sessionVersion: 1,
    })
    await hub.subscribeStoreInbox(fastClient, storeId)
    await fastClient.writeChain
    const callsBeforeBurst = unreadCalls

    for (let i = 1; i <= 5; i += 1) {
      unreadValue = i
      sub.emit(
        "message",
        sseStoreInboxChannel(storeId),
        JSON.stringify({
          id: `170000000100${i}-0`,
          frame: {
            type: "inbox.message.created",
            storeId,
            conversationId: "22222222-2222-4222-8222-222222222222",
            message: makeMessage(100 + i, { storeId }),
          },
        })
      )
    }

    await new Promise((r) => setTimeout(r, 60))
    await fastClient.writeChain
    // Should coalesce 5 bursts into <= 2 DB queries and end at unreadTotal=5
    assert.ok(unreadCalls - callsBeforeBurst <= 2)
    const unreadEvents = fastSink.sent.filter((m) => m.event === "inbox.unread_count")
    assert.equal(
      (unreadEvents.at(-1)?.data as { unreadTotal?: number })?.unreadTotal,
      5
    )
    assert.ok(SSE_MAX_REPLAY_BUFFER >= 100)

    await hub.close()
  })

  it("exposes realtime stats, Prometheus metrics, and drains HTTP SSE clients via preClose", async () => {
    const sub = new FakeSubscriber()
    const storeId = "11111111-1111-4111-8111-111111111111"
    const hub = new RealtimeHub({
      createSubscriber: () => sub,
      canSubscribeStoreOrders: async () => true,
      canSubscribeStoreInbox: async () => true,
      getStoreInboxSnapshot: async () => ({ unreadTotal: 1, latestSeq: 1 }),
      recoverStoreInbox: async () => ({
        messages: [],
        conversations: [],
        unreadTotal: 1,
        latestSeq: 1,
        truncated: false,
      }),
    })

    const app = Fastify()
    await app.register(fastifySSE, { heartbeatInterval: 0 })
    app.addHook("preClose", async () => {
      await hub.close()
    })
    app.get("/test/sse/:storeId", { sse: "only" }, async (req, reply) => {
      reply.sse.keepAlive()
      reply.sse.sendHeaders()
      const sink: SseSink = {
        get isConnected() {
          return reply.sse.isConnected
        },
        send: (msg) => reply.sse.send(msg),
        close: () => reply.sse.close(),
      }
      const client = await hub.registerUserClient({
        sink,
        userId: "user-obs",
        sessionVersion: 1,
      })
      reply.sse.onClose(() => {
        void hub.unregisterClient(client)
      })
      await hub.subscribeStoreInbox(client, (req.params as { storeId: string }).storeId)
    })

    const address = await app.listen({ port: 0, host: "127.0.0.1" })
    const res = await fetch(`${address}/test/sse/${storeId}`, {
      headers: { accept: "text/event-stream" },
    })
    assert.equal(res.status, 200)
    const reader = res.body!.getReader()
    const first = await reader.read()
    assert.equal(first.done, false)

    const statsBeforeClose = hub.getStats()
    assert.equal(statsBeforeClose.connectedClients, 1)
    assert.equal(statsBeforeClose.inboxSubscriptions, 1)
    assert.equal(statsBeforeClose.subscriberStatus, "ready")
    assert.ok(statsBeforeClose.eventsDelivered >= 1)

    const metricsText = formatRealtimePrometheusMetrics(statsBeforeClose)
    assert.match(metricsText, /hangbong_sse_clients_active 1/)
    assert.match(metricsText, /hangbong_sse_redis_subscriber_ready 1/)
    assert.match(metricsText, /hangbong_sse_events_delivered_total /)

    const closed = await Promise.race([
      app.close().then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 1500)),
    ])
    assert.equal(closed, true)
    await reader.cancel().catch(() => {})
    const statsAfterClose = hub.getStats()
    assert.equal(statsAfterClose.connectedClients, 0)
    assert.equal(statsAfterClose.subscriberStatus, "closed")
  })

  it("evaluates SSE health alerts and restricts operational endpoints in production", () => {
    const baseStats = {
      connectedClients: 12,
      userClients: 8,
      inboxSubscriptions: 12,
      orderSubscriptions: 0,
      paySubscriptions: 2,
      activeChannels: 4,
      subscriberStatus: "reconnecting" as const,
      eventsDelivered: 95,
      eventsDeduplicated: 0,
      slowConsumersShed: 15,
      replayStreamHits: 1,
      replayStreamEvents: 2,
      replayDbFallbacks: 0,
      replayBufferOverflows: 1,
      rbacRevocations: 0,
      sessionRevocations: 0,
      unreadRefreshes: 3,
      subscriberErrors: 2,
      subscriberReconnects: 1,
    }
    const previousStats = {
      ...baseStats,
      subscriberErrors: 0,
      slowConsumersShed: 2,
      replayBufferOverflows: 0,
    }
    const alerts = evaluateSseHealthAlerts(baseStats, {
      previous: previousStats,
      elu: 0.91,
      rssMb: 512,
      memoryWarnMb: 400,
    })
    assert.deepEqual(
      alerts.map((a) => a.alert).sort(),
      [
        "sse_event_loop_saturated",
        "sse_memory_high",
        "sse_replay_overflow",
        "sse_slow_consumer_shed_spike",
        "sse_subscriber_errors",
        "sse_subscriber_unhealthy",
      ]
    )
    assert.equal(
      alerts.find((a) => a.alert === "sse_subscriber_unhealthy")?.severity,
      "critical"
    )
    assert.equal(
      alerts.find((a) => a.alert === "sse_event_loop_saturated")?.severity,
      "warning"
    )

    assert.equal(
      isOperationalRequestAuthorized(
        { ip: "127.0.0.1", headers: {} },
        undefined,
        "production"
      ),
      true
    )
    assert.equal(
      isOperationalRequestAuthorized(
        { ip: "127.0.0.1", headers: { "x-forwarded-for": "203.0.113.5" } },
        undefined,
        "production"
      ),
      false
    )
    assert.equal(
      isOperationalRequestAuthorized(
        { ip: "198.51.100.10", headers: {} },
        undefined,
        "production"
      ),
      false
    )
    assert.equal(
      isOperationalRequestAuthorized(
        { ip: "198.51.100.10", headers: {} },
        undefined,
        "development"
      ),
      true
    )
    assert.equal(
      isOperationalRequestAuthorized(
        { ip: "127.0.0.1", headers: { authorization: "Bearer wrong-token" } },
        "secret-metrics-token",
        "production"
      ),
      false
    )
    assert.equal(
      isOperationalRequestAuthorized(
        {
          ip: "198.51.100.10",
          headers: { authorization: "Bearer secret-metrics-token" },
        },
        "secret-metrics-token",
        "production"
      ),
      true
    )
  })
})
