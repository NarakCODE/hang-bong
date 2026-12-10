import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import http from "node:http"
import { after, before, describe, it } from "node:test"
import { eq, inArray } from "drizzle-orm"

import { defaultPaymentConfig } from "@hangbong/contracts"
import {
  claimPendingOutboxEvents,
  closeDb,
  customers,
  findOrCreateConversation,
  getDb,
  hashWebhookSecret,
  loadRootEnv,
  markOutboxEventProcessed,
  markPaymentRequestReviewRequired,
  outboxEvents,
  patchStoreConversation,
  recordOutboxEventFailure,
  storeEntitlements,
  stores,
  syncTelegramBotChannelConnection,
  users,
  verifyPaymentRequestAtomically,
} from "@hangbong/db"
import { cleanupTestStores } from "./helpers/cleanup.js"

let db: ReturnType<typeof getDb>
const runId = randomUUID().slice(0, 8)
const createdStoreIds: string[] = []
const createdUserIds: string[] = []

type ParsedSseEvent = {
  id: string | null
  event: string
  data: unknown
}

class LiveSseClient {
  readonly events: ParsedSseEvent[] = []
  private readonly controller = new AbortController()
  private readonly closedPromise: Promise<void>
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  private buffer = ""
  private waiters: Array<() => void> = []
  status = 0

  private constructor(
    private readonly url: string,
    private readonly requestHeaders: Record<string, string>
  ) {
    this.closedPromise = this.start()
  }

  static async connect(
    url: string,
    headers: Record<string, string> = {}
  ): Promise<LiveSseClient> {
    const client = new LiveSseClient(url, headers)
    const deadline = Date.now() + 5_000
    while (client.status === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 15))
    }
    if (client.status === 0) {
      throw new Error(`Timed out connecting SSE client to ${url}`)
    }
    return client
  }

  private notify(): void {
    const list = this.waiters.splice(0, this.waiters.length)
    for (const wake of list) wake()
  }

  private parseBlocks(chunk: string): void {
    this.buffer += chunk.replace(/\r\n/g, "\n")
    let sep = this.buffer.indexOf("\n\n")
    while (sep !== -1) {
      const block = this.buffer.slice(0, sep)
      this.buffer = this.buffer.slice(sep + 2)
      sep = this.buffer.indexOf("\n\n")
      if (!block.trim()) continue

      let id: string | null = null
      let event = "message"
      const dataLines: string[] = []
      let commentOnly = true

      for (const line of block.split("\n")) {
        if (line.startsWith(":")) continue
        commentOnly = false
        const colon = line.indexOf(":")
        const field = colon === -1 ? line : line.slice(0, colon)
        const val =
          colon === -1
            ? ""
            : line.slice(colon + 1).startsWith(" ")
              ? line.slice(colon + 2)
              : line.slice(colon + 1)
        if (field === "id") id = val
        else if (field === "event") event = val
        else if (field === "data") dataLines.push(val)
      }
      if (commentOnly) {
        this.notify()
        continue
      }
      const raw = dataLines.join("\n")
      let parsed: unknown = raw
      try {
        parsed = JSON.parse(raw)
      } catch {
        // Keep raw string.
      }
      this.events.push({ id, event, data: parsed })
      this.notify()
    }
  }

  private async start(): Promise<void> {
    try {
      const res = await fetch(this.url, {
        method: "GET",
        headers: {
          accept: "text/event-stream",
          ...this.requestHeaders,
        },
        signal: this.controller.signal,
      })
      this.status = res.status
      this.notify()
      if (!res.ok || !res.body) return
      const reader = res.body.getReader()
      this.reader = reader
      const decoder = new TextDecoder()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        this.parseBlocks(decoder.decode(value, { stream: true }))
      }
    } catch {
      // Expected on close/abort.
    } finally {
      this.reader = null
      this.notify()
    }
  }

  async waitForEvent(
    predicate: (ev: ParsedSseEvent) => boolean,
    timeoutMs = 10_000
  ): Promise<ParsedSseEvent> {
    const existing = this.events.find(predicate)
    if (existing) return existing
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 25)
        this.waiters.push(() => {
          clearTimeout(timer)
          resolve()
        })
      })
      const hit = this.events.find(predicate)
      if (hit) return hit
    }
    throw new Error(
      `Timed out waiting for SSE event on ${this.url}. Seen: ${JSON.stringify(this.events)}`
    )
  }

  async close(): Promise<void> {
    this.controller.abort()
    await this.reader?.cancel().catch(() => {})
    await this.closedPromise
  }
}

describe("Telegram webhook -> BullMQ delivery -> KHQR reconciliation -> SSE E2E", () => {
  let buildApp: typeof import("../src/app.js").buildApp
  let apiRedis: typeof import("../src/lib/redis.js").redis
  let sseStoreInboxStreamKey: typeof import("../src/lib/realtime-pure.js").sseStoreInboxStreamKey
  let apiOutboundQueue: typeof import("../src/queues.js").telegramOutboundQueue
  let apiChannelInboundQueue: typeof import("../src/queues.js").channelInboundQueue
  let apiChannelOutboundQueue: typeof import("../src/queues.js").channelOutboundQueue
  let dispatchPaymentOutboxEvents: typeof import("../../worker/src/khqr-poller-batch.js").dispatchPaymentOutboxEvents
  let runKhqrPollBatch: typeof import("../../worker/src/khqr-poller-batch.js").runKhqrPollBatch
  let workerQueues: typeof import("../../worker/src/queues.js")
  let publishWorkerInboxFrame: typeof import("../../worker/src/realtime-publish.js").publishWorkerInboxFrame
  let workerRedisMod: typeof import("../../worker/src/redis.js")
  let startTelegramOutboundWorker: typeof import("../../worker/src/telegram-outbound.js").startTelegramOutboundWorker

  let app: Awaited<ReturnType<typeof buildApp>>
  let baseUrl = ""
  let mockTgServer: http.Server
  let mockTgUrl = ""
  let mockBakongServer: http.Server
  let mockBakongUrl = ""
  let telegramWorker: ReturnType<typeof startTelegramOutboundWorker>

  const tgRequests: Array<{ method: string; bodyText: string }> = []
  const settledMd5s = new Set<string>()
  let tgMsgSeq = 100

  let ownerToken = ""
  let ownerId = ""
  let storeId = ""
  const webhookSecret = `wh-${runId}-secret-token`
  const botToken = `99887766:e2e-bot-token-${runId}`
  const tgChatId = 880_000_000 + Math.floor(Math.random() * 1_000_000)

  before(async () => {
    // Isolate BullMQ queues onto Redis DB 2 so local dev workers on DB 0 never compete for E2E jobs.
    loadRootEnv()
    db = getDb()
    const baseRedisUrl = process.env.REDIS_URL?.trim() || "redis://127.0.0.1:6379"
    const isolatedUrl = new URL(baseRedisUrl)
    isolatedUrl.pathname = "/2"
    process.env.REDIS_URL = isolatedUrl.toString()

    ;({ buildApp } = await import("../src/app.js"))
    ;({ redis: apiRedis } = await import("../src/lib/redis.js"))
    ;({ sseStoreInboxStreamKey } = await import("../src/lib/realtime-pure.js"))
    ;({
      telegramOutboundQueue: apiOutboundQueue,
      channelInboundQueue: apiChannelInboundQueue,
      channelOutboundQueue: apiChannelOutboundQueue,
    } = await import("../src/queues.js"))
    ;({ dispatchPaymentOutboxEvents, runKhqrPollBatch } = await import(
      "../../worker/src/khqr-poller-batch.js"
    ))
    workerQueues = await import("../../worker/src/queues.js")
    ;({ publishWorkerInboxFrame } = await import(
      "../../worker/src/realtime-publish.js"
    ))
    workerRedisMod = await import("../../worker/src/redis.js")
    ;({ startTelegramOutboundWorker } = await import(
      "../../worker/src/telegram-outbound.js"
    ))

    await apiRedis.flushdb()

    mockTgServer = http.createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on("data", (c: Buffer) => chunks.push(c))
      req.on("end", () => {
        const bodyText = Buffer.concat(chunks).toString("utf8")
        const method = (req.url ?? "/").split("/").pop() ?? "unknown"
        tgRequests.push({ method, bodyText })
        tgMsgSeq += 1
        res.writeHead(200, { "content-type": "application/json" })
        res.end(
          JSON.stringify({
            ok: true,
            result: {
              message_id: tgMsgSeq,
              date: Math.floor(Date.now() / 1000),
              chat: { id: tgChatId, type: "private" },
              ...(method === "sendPhoto"
                ? {
                    photo: [
                      {
                        file_id: `tg-file-${tgMsgSeq}`,
                        file_unique_id: `u-${tgMsgSeq}`,
                        width: 300,
                        height: 300,
                      },
                    ],
                  }
                : {}),
            },
          })
        )
      })
    })
    await new Promise<void>((resolve) =>
      mockTgServer.listen(0, "127.0.0.1", () => resolve())
    )
    const tgAddr = mockTgServer.address() as { port: number }
    mockTgUrl = `http://127.0.0.1:${tgAddr.port}`

    mockBakongServer = http.createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on("data", (c: Buffer) => chunks.push(c))
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8")
        let md5 = ""
        try {
          md5 = String((JSON.parse(raw) as { md5?: string }).md5 ?? "")
        } catch {
          md5 = ""
        }
        res.writeHead(200, { "content-type": "application/json" })
        if (req.url === "/v1/check_transaction_by_md5" && settledMd5s.has(md5)) {
          res.end(
            JSON.stringify({
              responseCode: 0,
              responseMessage: "Success",
              data: {
                hash: `bakong-tx-${md5.slice(0, 10)}`,
                currency: "USD",
                amount: 12.5,
              },
            })
          )
          return
        }
        res.end(
          JSON.stringify({
            responseCode: 1,
            responseMessage: "Transaction not found",
            data: null,
          })
        )
      })
    })
    await new Promise<void>((resolve) =>
      mockBakongServer.listen(0, "127.0.0.1", () => resolve())
    )
    const bakongAddr = mockBakongServer.address() as { port: number }
    mockBakongUrl = `http://127.0.0.1:${bakongAddr.port}`

    app = await buildApp()
    baseUrl = await app.listen({ port: 0, host: "127.0.0.1" })
    telegramWorker = startTelegramOutboundWorker({ apiRoot: mockTgUrl })

    const regRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: "10.95.1.1",
      payload: {
        email: `tg-khqr-${runId}@example.test`,
        password: "E2ePassword#1234",
        displayName: `E2E Owner ${runId}`,
      },
    })
    assert.equal(regRes.statusCode, 201)
    const regJson = regRes.json() as {
      data: { accessToken: string; user: { id: string } }
    }
    ownerToken = regJson.data.accessToken
    ownerId = regJson.data.user.id
    createdUserIds.push(ownerId)
    await db
      .update(users)
      .set({ approvalStatus: "approved" })
      .where(eq(users.id, ownerId))

    const storeRes = await app.inject({
      method: "POST",
      url: "/api/v1/stores",
      remoteAddress: "10.95.1.2",
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        name: `E2E Store ${runId}`,
        slug: `e2e-store-${runId}`,
        currency: "USD",
      },
    })
    assert.equal(storeRes.statusCode, 201)
    storeId = (storeRes.json() as { data: { id: string } }).data.id
    createdStoreIds.push(storeId)

    await db
      .update(stores)
      .set({
        status: "active",
        paymentConfigJson: {
          ...defaultPaymentConfig({ merchantName: "HangBong E2E", currency: "USD" }),
          mode: "emvco_khqr",
          tier: "tier2",
          accountKind: "individual",
          bakongAccountId: "shop@aba",
          merchantName: "HangBong E2E",
          merchantCity: "Phnom Penh",
        },
      })
      .where(eq(stores.id, storeId))

    await syncTelegramBotChannelConnection({
      storeId,
      botId: "99887766",
      botUsername: `e2e_bot_${runId}`,
      displayName: `E2E Store ${runId}`,
      botToken,
      webhookSecretHash: hashWebhookSecret(webhookSecret),
    })

    await db
      .update(storeEntitlements)
      .set({ khqrTier: "tier2" })
      .where(eq(storeEntitlements.storeId, storeId))

    const [customer] = await db
      .insert(customers)
      .values({
        storeId,
        firstName: "Dara",
        lastName: "Sok",
        languageCode: "en",
      })
      .returning()

    const conv = await findOrCreateConversation({
      storeId,
      customerId: customer!.id,
      externalChatId: tgChatId,
    })
    await patchStoreConversation({
      storeId,
      conversationId: conv.id,
      userId: ownerId,
      automationPaused: true,
    })
  })

  after(async () => {
    await telegramWorker?.close().catch(() => {})
    await Promise.allSettled([
      apiOutboundQueue?.close(),
      apiChannelInboundQueue?.close(),
      apiChannelOutboundQueue?.close(),
      workerQueues?.telegramOutboundQueue.close(),
      workerQueues?.channelInboundQueue.close(),
      workerQueues?.channelOutboundQueue.close(),
      workerQueues?.reservationQueue.close(),
      workerQueues?.khqrQueue.close(),
      workerQueues?.paywayReconcileQueue.close(),
      workerQueues?.dailyOpsQueue.close(),
    ])
    for (const sid of createdStoreIds) {
      await apiRedis?.del(sseStoreInboxStreamKey(sid)).catch(() => {})
    }
    await apiRedis?.flushdb().catch(() => {})
    if (createdStoreIds.length > 0) {
      await cleanupTestStores(db, createdStoreIds)
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds)).catch(() => {})
    }
    app?.server?.closeAllConnections?.()
    await app?.close().catch(() => {})
    await Promise.allSettled([
      mockTgServer
        ? new Promise<void>((resolve) => mockTgServer.close(() => resolve()))
        : Promise.resolve(),
      mockBakongServer
        ? new Promise<void>((resolve) => mockBakongServer.close(() => resolve()))
        : Promise.resolve(),
      workerRedisMod?.queueConnection.quit(),
      workerRedisMod?.redis.quit(),
      apiRedis?.quit(),
    ])
    await closeDb().catch(() => {})
  })

  it("delivers Telegram inbound DM, outbound BullMQ reply, and Tier-2 KHQR verification + receipt end-to-end", async () => {
    // Mint single-use direct SSE ticket and connect without Authorization header.
    const ticketRes = await fetch(`${baseUrl}/api/v1/realtime/ticket`, {
      method: "POST",
      headers: { authorization: `Bearer ${ownerToken}` },
    })
    assert.equal(ticketRes.status, 200)
    const ticketJson = (await ticketRes.json()) as {
      data: { ticket: string; expiresInSeconds: number }
    }
    assert.ok(ticketJson.data.ticket)

    const merchantSse = await LiveSseClient.connect(
      `${baseUrl}/api/v1/realtime/events?ticket=${encodeURIComponent(ticketJson.data.ticket)}&inboxStoreId=${storeId}`
    )
    assert.equal(merchantSse.status, 200)
    await merchantSse.waitForEvent((e) => e.event === "inbox.connected")

    // Single-use ticket must reject replay attempts.
    const replayRes = await fetch(
      `${baseUrl}/api/v1/realtime/events?ticket=${encodeURIComponent(ticketJson.data.ticket)}&inboxStoreId=${storeId}`
    )
    assert.equal(replayRes.status, 401)
    await replayRes.body?.cancel().catch(() => {})

    // 1. Signed Telegram inbound webhook -> PostgreSQL -> SSE inbox.message.created
    const webhookRes = await fetch(`${baseUrl}/webhooks/telegram/${storeId}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-telegram-bot-api-secret-token": webhookSecret,
      },
      body: JSON.stringify({
        update_id: 900_001,
        message: {
          message_id: 501,
          date: Math.floor(Date.now() / 1000),
          chat: { id: tgChatId, type: "private", first_name: "Dara" },
          from: { id: tgChatId, is_bot: false, first_name: "Dara", username: `dara_${runId}` },
          text: "Need KHQR invoice please",
        },
      }),
    })
    assert.equal(webhookRes.status, 200)

    const inboundEv = await merchantSse.waitForEvent(
      (e) =>
        e.event === "inbox.message.created" &&
        (e.data as { message?: { direction?: string; body?: string } }).message
          ?.direction === "inbound" &&
        (e.data as { message?: { body?: string } }).message?.body ===
          "Need KHQR invoice please"
    )
    const conversationId = (
      inboundEv.data as { conversationId: string }
    ).conversationId

    // 2. Merchant reply via REST -> BullMQ outbound worker -> mock Telegram sendMessage -> SSE status sent
    const replyText = `Sending KHQR now ${runId}`
    const replyRes = await fetch(
      `${baseUrl}/api/v1/stores/${storeId}/inbox/conversations/${conversationId}/messages`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${ownerToken}`,
          "content-type": "application/json",
          "idempotency-key": randomUUID(),
        },
        body: JSON.stringify({ type: "text", body: replyText }),
      }
    )
    assert.equal(replyRes.status, 201)
    const replyJson = (await replyRes.json()) as {
      data: { message: { id: string } }
    }

    await merchantSse.waitForEvent(
      (e) =>
        e.event === "inbox.message.status_changed" &&
        (e.data as { messageId?: string; deliveryStatus?: string }).messageId ===
          replyJson.data.message.id &&
        (e.data as { deliveryStatus?: string }).deliveryStatus === "sent"
    )
    assert.ok(
      tgRequests.some(
        (r) => r.method === "sendMessage" && r.bodyText.includes(replyText)
      )
    )

    // 3. Create Tier-2 payment request -> public /pay/:token/events SSE + mock Telegram sendPhoto
    const prRes = await fetch(
      `${baseUrl}/api/v1/stores/${storeId}/inbox/payment-requests`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${ownerToken}`,
          "content-type": "application/json",
          "idempotency-key": randomUUID(),
        },
        body: JSON.stringify({
          conversationId,
          title: "Espresso Combo",
          amountMinor: 1250,
          currency: "USD",
        }),
      }
    )
    assert.equal(prRes.status, 201)
    const prJson = (await prRes.json()) as {
      data: {
        paymentRequest: { id: string; publicToken: string; khqrMd5: string | null }
        message: { id: string }
      }
    }
    const { paymentRequest, message: prMessage } = prJson.data
    assert.ok(paymentRequest.khqrMd5)

    const paySse = await LiveSseClient.connect(
      `${baseUrl}/api/v1/pay/${paymentRequest.publicToken}/events`
    )
    assert.equal(paySse.status, 200)
    await paySse.waitForEvent(
      (e) =>
        e.event === "payment.connected" &&
        (e.data as { status?: string }).status === "pending"
    )

    await merchantSse.waitForEvent(
      (e) =>
        e.event === "inbox.message.status_changed" &&
        (e.data as { messageId?: string; deliveryStatus?: string }).messageId ===
          prMessage.id &&
        (e.data as { deliveryStatus?: string }).deliveryStatus === "sent"
    )
    assert.ok(tgRequests.some((r) => r.method === "sendPhoto"))

    // 4. Mark Bakong transaction settled and execute Tier-2 KHQR reconciliation batch
    settledMd5s.add(paymentRequest.khqrMd5!)
    const pollResult = await runKhqrPollBatch({
      token: "bakong-e2e-token",
      baseUrl: mockBakongUrl,
      limit: 25,
      listPending: async () => [],
      onSettled: async () => {},
      listPendingPaymentRequests: async () => [
        {
          id: paymentRequest.id,
          storeId,
          khqrMd5: paymentRequest.khqrMd5,
          amountMinor: 1250,
          currency: "USD",
        },
      ],
      verifyPaymentRequest: verifyPaymentRequestAtomically,
      markPaymentRequestReview: markPaymentRequestReviewRequired,
      claimOutboxEvents: claimPendingOutboxEvents,
      dispatchOutboxEvents: (events) =>
        dispatchPaymentOutboxEvents(events, {
          publishInboxFrame: async (sid, frame) => {
            await publishWorkerInboxFrame(
              sid,
              frame as import("../../worker/src/realtime-publish.js").WorkerInboxFrame
            )
          },
          enqueueTelegram: workerQueues.enqueueOutboundBulk,
          getCustomerChatId: async () => tgChatId,
          hasBotToken: async () => true,
          hasDigitalFulfillment: async () => false,
          getOrderSyncProductIds: async () => [],
          markProcessed: markOutboxEventProcessed,
          recordFailure: recordOutboxEventFailure,
        }),
    })
    assert.equal(pollResult.settled, 1)

    await Promise.all([
      merchantSse.waitForEvent(
        (e) =>
          e.event === "payment.verified" &&
          (e.data as { paymentRequest?: { id?: string } }).paymentRequest?.id ===
            paymentRequest.id
      ),
      merchantSse.waitForEvent(
        (e) =>
          e.event === "inbox.payment_request.updated" &&
          (e.data as { paymentRequest?: { status?: string } }).paymentRequest
            ?.status === "verified"
      ),
      paySse.waitForEvent(
        (e) =>
          e.event === "payment.status_changed" &&
          (e.data as { status?: string }).status === "verified"
      ),
    ])

    // Wait for live worker to deliver receipt confirmation to mock Telegram API.
    const receiptDeadline = Date.now() + 8_000
    let receiptSent = false
    while (Date.now() < receiptDeadline) {
      if (
        tgRequests.some(
          (r) =>
            r.method === "sendMessage" &&
            r.bodyText.includes("Payment verified: Espresso Combo")
        )
      ) {
        receiptSent = true
        break
      }
      await new Promise((r) => setTimeout(r, 40))
    }
    assert.equal(receiptSent, true)

    const outboxRows = await db
      .select({ processedAt: outboxEvents.processedAt })
      .from(outboxEvents)
      .where(eq(outboxEvents.aggregateId, paymentRequest.id))
    assert.ok(outboxRows.length >= 1)
    assert.ok(outboxRows.every((row) => row.processedAt !== null))

    await merchantSse.close()
    await paySse.close()
  })
})
