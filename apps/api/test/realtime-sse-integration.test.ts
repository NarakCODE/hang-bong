import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import http from "node:http"
import { after, before, describe, it } from "node:test"
import Fastify from "fastify"
import { fastifySSE } from "@fastify/sse"
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod"
import { and, eq, inArray } from "drizzle-orm"

import {
  MAX_OUTBOX_ATTEMPTS,
  claimPendingOutboxEvents,
  closeDb,
  createPaymentRequest,
  customers,
  getDb,
  getStoreInboxLatestSeq,
  getStoreInboxUnreadCount,
  getUserNotificationSummary,
  listStoreInboxRecoveryEvents,
  listUserNotifications,
  markOutboxEventProcessed,
  outboxEvents,
  paymentRequests,
  platformAuditLogs,
  recordInboundMessage,
  recordOutboxEventFailure,
  storeMembers,
  stores,
  syncTelegramBotChannelConnection,
  users,
  verifyPaymentRequestAtomically,
} from "@hangbong/db"

import { buildApp } from "../src/app.js"
import { signJwt } from "../src/lib/jwt.js"
import { runStagingSseAcceptance } from "../scripts/sse-staging-acceptance.js"
import { createRedisSubscriber, redis } from "../src/lib/redis.js"
import {
  RealtimeHub,
  publishInboxRealtimeWith,
  sseStoreInboxChannel,
  sseStoreInboxStreamKey,
} from "../src/lib/realtime-pure.js"
import { realtimeHub } from "../src/lib/realtime.js"
import { invalidateUserAuthCache, requireUser, requireUserOrTicket } from "../src/middleware/auth-merchant.js"
import { registerErrorHandler } from "../src/middleware/error-handler.js"
import {
  canSubscribeStoreInbox,
  canSubscribeStoreOrders,
  clearLocalStoreAccessCache,
  invalidateStoreAccess,
  requireStoreAccess,
} from "../src/middleware/rbac.js"
import {
  isPlatformNotificationEligible,
  issueWsTicket,
} from "../src/modules/notifications/service.js"
import { registerRealtimeRoutesWithDeps } from "../src/modules/realtime/routes-pure.js"
import {
  channelInboundQueue,
  channelOutboundQueue,
  telegramOutboundQueue,
} from "../src/queues.js"
import { cleanupTestStores } from "./helpers/cleanup.js"
import {
  dispatchPaymentOutboxEvents,
  type OutboxDispatchDeps,
} from "../../worker/src/khqr-poller-batch.js"
import {
  publishWorkerInboxFrame,
  type WorkerInboxFrame,
} from "../../worker/src/realtime-publish.js"
import {
  queueConnection as workerQueueConnection,
  redis as workerRedis,
} from "../../worker/src/redis.js"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const createdUserIds: string[] = []
const createdStoreIds: string[] = []
let ipCounter = 0

function nextRemoteAddress(): string {
  ipCounter += 1
  return `10.99.${Math.floor(ipCounter / 250) % 250}.${(ipCounter % 250) + 1}`
}

type ParsedSseEvent = {
  id: string | null
  event: string
  retry: number | null
  data: unknown
}

class LiveSseClient {
  readonly events: ParsedSseEvent[] = []
  readonly rawChunks: string[] = []
  private readonly controller = new AbortController()
  private readonly closedPromise: Promise<void>
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null
  private buffer = ""
  private waiters: Array<() => void> = []
  status = 0
  headers: Headers | null = null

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
    await client.waitUntilConnected()
    return client
  }

  private notifyWaiters(): void {
    const list = this.waiters.splice(0, this.waiters.length)
    for (const wake of list) wake()
  }

  private async waitUntilConnected(): Promise<void> {
    const deadline = Date.now() + 5000
    while (this.status === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 10))
    }
    if (this.status === 0) {
      throw new Error(`Timed out connecting SSE client to ${this.url}`)
    }
  }

  private parseBlocks(chunk: string): void {
    this.buffer += chunk.replace(/\r\n/g, "\n")
    let sepIndex = this.buffer.indexOf("\n\n")
    while (sepIndex !== -1) {
      const block = this.buffer.slice(0, sepIndex)
      this.buffer = this.buffer.slice(sepIndex + 2)
      sepIndex = this.buffer.indexOf("\n\n")
      if (!block.trim()) continue

      let id: string | null = null
      let event = "message"
      let retry: number | null = null
      const dataLines: string[] = []
      let commentOnly = true

      for (const line of block.split("\n")) {
        if (line.startsWith(":")) continue
        commentOnly = false
        const colon = line.indexOf(":")
        const field = colon === -1 ? line : line.slice(0, colon)
        const value =
          colon === -1
            ? ""
            : line.slice(colon + 1).startsWith(" ")
              ? line.slice(colon + 2)
              : line.slice(colon + 1)

        if (field === "id") id = value
        else if (field === "event") event = value
        else if (field === "retry") {
          const parsed = Number(value)
          if (Number.isFinite(parsed)) retry = parsed
        } else if (field === "data") {
          dataLines.push(value)
        }
      }

      if (commentOnly) {
        this.notifyWaiters()
        continue
      }

      const rawData = dataLines.join("\n")
      let parsedData: unknown = rawData
      try {
        parsedData = JSON.parse(rawData)
      } catch {
        // Keep string payload.
      }
      this.events.push({ id, event, retry, data: parsedData })
      this.onEvent?.(this.events[this.events.length - 1]!)
      this.notifyWaiters()
    }
  }

  onEvent?: (ev: ParsedSseEvent) => void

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
      this.headers = res.headers
      if (!res.ok || !res.body) {
        this.notifyWaiters()
        return
      }
      const reader = res.body.getReader()
      this.reader = reader
      const decoder = new TextDecoder()
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        const text = decoder.decode(value, { stream: true })
        this.rawChunks.push(text)
        this.parseBlocks(text)
      }
    } catch {
      // Expected on abort/close.
    } finally {
      this.reader = null
      this.notifyWaiters()
    }
  }

  async waitForEvent(
    predicate: (ev: ParsedSseEvent) => boolean,
    timeoutMs = 5000
  ): Promise<ParsedSseEvent> {
    const existing = this.events.find(predicate)
    if (existing) return existing
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 40)
        this.waiters.push(() => {
          clearTimeout(timer)
          resolve()
        })
      })
      const hit = this.events.find(predicate)
      if (hit) return hit
    }
    throw new Error(
      `Timed out waiting for SSE event on ${this.url}. Seen events: ${this.events
        .map((e) => e.event)
        .join(", ")}`
    )
  }

  async waitForRawText(pattern: RegExp, timeoutMs = 3000): Promise<void> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (pattern.test(this.rawChunks.join(""))) return
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 40)
        this.waiters.push(() => {
          clearTimeout(timer)
          resolve()
        })
      })
    }
    throw new Error(`Timed out waiting for raw SSE pattern ${pattern}`)
  }

  async close(): Promise<void> {
    this.controller.abort()
    await this.reader?.cancel().catch(() => {})
    await this.closedPromise
  }
}

describe("Fastify SSE production-readiness integration (live Redis + PostgreSQL)", () => {
  let appA: Awaited<ReturnType<typeof buildApp>>
  let baseUrlA = ""
  let appB: ReturnType<typeof Fastify>
  let hubB: RealtimeHub
  let baseUrlB = ""

  let ownerAToken = ""
  let ownerAId = ""
  let staffAToken = ""
  let staffAId = ""
  let ownerBToken = ""
  let storeAId = ""
  let storeBId = ""
  let customerAId = ""
  let convAId = ""
  const loadUsers: Array<{ id: string; token: string }> = []

  async function registerUser(label: string) {
    const res = await appA.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextRemoteAddress(),
      payload: {
        email: `sse-${runId}-${label}@example.test`,
        password: "SseAudit#12345",
        displayName: `SSE ${label}`,
      },
    })
    assert.equal(res.statusCode, 201)
    const body = res.json() as {
      data: { accessToken: string; user: { id: string } }
    }
    createdUserIds.push(body.data.user.id)
    await db
      .update(users)
      .set({ approvalStatus: "approved" })
      .where(eq(users.id, body.data.user.id))
    return { id: body.data.user.id, token: body.data.accessToken }
  }

  before(async () => {
    appA = await buildApp()
    baseUrlA = await appA.listen({ port: 0, host: "127.0.0.1" })

    // Second independent instance simulating horizontal scaling across pods
    hubB = new RealtimeHub({
      createSubscriber: createRedisSubscriber,
      readStreamRange: (key, start, end, count) =>
        redis.xrange(key, start, end, "COUNT", String(count)),
      canSubscribeStoreOrders,
      canSubscribeStoreInbox,
      getStoreInboxSnapshot: async (storeId, userId) => {
        const [unreadTotal, latestSeq] = await Promise.all([
          getStoreInboxUnreadCount(storeId, userId),
          getStoreInboxLatestSeq(storeId),
        ])
        return { unreadTotal, latestSeq }
      },
      recoverStoreInbox: listStoreInboxRecoveryEvents,
      getUserNotificationSummary,
      onStoreRbacInvalidated: clearLocalStoreAccessCache,
      onSessionRevoked: invalidateUserAuthCache,
    })
    appB = Fastify().withTypeProvider<ZodTypeProvider>()
    appB.setValidatorCompiler(validatorCompiler)
    appB.setSerializerCompiler(serializerCompiler)
    await appB.register(fastifySSE, { heartbeatInterval: 100 })
    registerErrorHandler(appB as never)
    await registerRealtimeRoutesWithDeps(appB as never, {
      hub: hubB,
      requireUser,
      requireUserOrTicket,
      requireStoreInboxAccess: requireStoreAccess("inbox:view", { isWrite: false }),
      canSubscribeStoreOrders,
      canSubscribeStoreInbox,
      isPlatformNotificationEligible,
      issueTicket: (auth) => issueWsTicket(auth),
      getUserNotificationSummary,
      listMissedNotifications: async (userId, afterSeq, options) => {
        const res = await listUserNotifications(
          userId,
          { afterSeq, limit: 100 },
          options
        )
        return res.data
      },
      getPublicPaymentSnapshot: async (token) => {
        const [row] = await db
          .select({
            publicToken: paymentRequests.publicToken,
            status: paymentRequests.status,
            verifiedAt: paymentRequests.verifiedAt,
            verificationSource: paymentRequests.verificationSource,
            providerTxRef: paymentRequests.providerTxRef,
          })
          .from(paymentRequests)
          .where(eq(paymentRequests.publicToken, token))
          .limit(1)
        if (!row) return null
        return {
          publicToken: row.publicToken,
          status: row.status,
          verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
          verificationSource: row.verificationSource,
          providerTxRef: row.providerTxRef,
        }
      },
    })
    baseUrlB = await appB.listen({ port: 0, host: "127.0.0.1" })

    const ownerA = await registerUser("ownerA")
    ownerAId = ownerA.id
    ownerAToken = ownerA.token

    const staffA = await registerUser("staffA")
    staffAId = staffA.id
    staffAToken = staffA.token

    const ownerB = await registerUser("ownerB")
    ownerBToken = ownerB.token

    const storeARes = await appA.inject({
      method: "POST",
      url: "/api/v1/stores",
      remoteAddress: nextRemoteAddress(),
      headers: { authorization: `Bearer ${ownerAToken}` },
      payload: {
        name: `SSE Store A ${runId}`,
        slug: `sse-a-${runId}`,
        currency: "USD",
      },
    })
    assert.equal(storeARes.statusCode, 201)
    storeAId = (storeARes.json() as { data: { id: string } }).data.id
    createdStoreIds.push(storeAId)

    const storeBRes = await appA.inject({
      method: "POST",
      url: "/api/v1/stores",
      remoteAddress: nextRemoteAddress(),
      headers: { authorization: `Bearer ${ownerBToken}` },
      payload: {
        name: `SSE Store B ${runId}`,
        slug: `sse-b-${runId}`,
        currency: "USD",
      },
    })
    assert.equal(storeBRes.statusCode, 201)
    storeBId = (storeBRes.json() as { data: { id: string } }).data.id
    createdStoreIds.push(storeBId)

    // Activate storeA with mock encrypted bot token & add staffA + loadUsers
    await db
      .update(stores)
      .set({
        status: "active",
      })
      .where(eq(stores.id, storeAId))

    await syncTelegramBotChannelConnection({
      storeId: storeAId,
      botId: `9900${Math.floor(Math.random() * 100000)}`,
      botUsername: `sse_bot_${runId}`,
      displayName: `SSE Store A ${runId}`,
      botToken: `12345678:test-token-${runId}`,
    })

    await db.insert(storeMembers).values({
      storeId: storeAId,
      userId: staffAId,
      role: "cashier",
    })

    for (let i = 0; i < 10; i += 1) {
      const lu = await registerUser(`load-${i}`)
      loadUsers.push(lu)
      await db.insert(storeMembers).values({
        storeId: storeAId,
        userId: lu.id,
        role: "cashier",
      })
    }

    const [cust] = await db
      .insert(customers)
      .values({
        storeId: storeAId,
        firstName: "Dara",
        lastName: "Chan",
        languageCode: "en",
      })
      .returning()
    customerAId = cust!.id
  })

  after(async () => {
    for (const sid of createdStoreIds) {
      await redis.del(sseStoreInboxStreamKey(sid)).catch(() => {})
    }
    if (createdStoreIds.length > 0) {
      await cleanupTestStores(db, createdStoreIds)
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds)).catch(() => {})
    }
    appA?.server?.closeAllConnections?.()
    appB?.server?.closeAllConnections?.()
    await Promise.allSettled([
      appA?.close(),
      appB?.close(),
      hubB?.close(),
      telegramOutboundQueue.close(),
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
    ])
    await Promise.allSettled([
      redis.quit(),
      workerRedis.quit(),
      workerQueueConnection.quit(),
    ])
    await closeDb().catch(() => {})
  })

  it("validates authentication, tenant isolation, user-scoped unread isolation, and dynamic RBAC revocation across instances", async () => {
    // 1. Unauthenticated rejected with 401
    const unauthRes = await fetch(
      `${baseUrlA}/api/v1/stores/${storeAId}/inbox/events`,
      { headers: { accept: "text/event-stream" } }
    )
    assert.equal(unauthRes.status, 401)
    await unauthRes.body?.cancel().catch(() => {})

    // 2. Tenant isolation: ownerB cannot connect to storeA SSE
    const crossTenantInbox = await fetch(
      `${baseUrlA}/api/v1/stores/${storeAId}/inbox/events`,
      {
        headers: {
          accept: "text/event-stream",
          authorization: `Bearer ${ownerBToken}`,
        },
      }
    )
    assert.equal(crossTenantInbox.status, 403)
    await crossTenantInbox.body?.cancel().catch(() => {})

    const crossTenantRealtime = await fetch(
      `${baseUrlA}/api/v1/realtime/events?inboxStoreId=${storeAId}`,
      {
        headers: {
          accept: "text/event-stream",
          authorization: `Bearer ${ownerBToken}`,
        },
      }
    )
    assert.equal(crossTenantRealtime.status, 403)
    await crossTenantRealtime.body?.cancel().catch(() => {})

    // 3. Multi-instance isolation: ownerA on Instance A, staffA on Instance B, ownerB on Instance B
    const clientA = await LiveSseClient.connect(
      `${baseUrlA}/api/v1/stores/${storeAId}/inbox/events`,
      { authorization: `Bearer ${ownerAToken}` }
    )
    const clientStaff = await LiveSseClient.connect(
      `${baseUrlB}/api/v1/stores/${storeAId}/inbox/events`,
      { authorization: `Bearer ${staffAToken}` }
    )
    const clientB = await LiveSseClient.connect(
      `${baseUrlB}/api/v1/stores/${storeBId}/inbox/events`,
      { authorization: `Bearer ${ownerBToken}` }
    )

    await Promise.all([
      clientA.waitForEvent((e) => e.event === "inbox.connected"),
      clientStaff.waitForEvent((e) => e.event === "inbox.connected"),
      clientB.waitForEvent((e) => e.event === "inbox.connected"),
    ])

    // Record inbound Telegram DM for storeA
    const inbound = await recordInboundMessage({
      storeId: storeAId,
      customerId: customerAId,
      externalChatId: 900_000_001,
      type: "text",
      body: "Hello from Telegram DM!",
      providerMessageId: `tg-inbound-${runId}-1`,
    })
    convAId = inbound.conversation.id
    await publishInboxRealtimeWith(
      storeAId,
      {
        type: "inbox.message.created",
        storeId: storeAId,
        conversationId: convAId,
        message: inbound.message,
      },
      redis
    )
    await publishInboxRealtimeWith(
      storeAId,
      {
        type: "inbox.conversation.updated",
        storeId: storeAId,
        conversation: inbound.conversation,
      },
      redis
    )

    const [evA, evStaff] = await Promise.all([
      clientA.waitForEvent((e) => e.event === "inbox.message.created"),
      clientStaff.waitForEvent((e) => e.event === "inbox.message.created"),
    ])
    assert.ok(evA.id)
    assert.equal(evA.id, evStaff.id)
    assert.equal(
      (evStaff.data as { message: { body: string } }).message.body,
      "Hello from Telegram DM!"
    )

    // Unread count pushed on inbound DM; ownerB stays isolated
    await clientA.waitForEvent((e) => e.event === "inbox.unread_count")
    assert.equal(
      clientB.events.some((e) => e.event === "inbox.message.created"),
      false
    )

    // User-scoped mark read: ownerA marks read -> ownerA gets unreadTotal=0; staffA does NOT
    const staffEventsBeforeRead = clientStaff.events.length
    const markReadRes = await appA.inject({
      method: "POST",
      url: `/api/v1/stores/${storeAId}/inbox/conversations/${convAId}/read`,
      headers: { authorization: `Bearer ${ownerAToken}` },
      payload: { lastReadSeq: inbound.message.seq },
    })
    assert.equal(markReadRes.statusCode, 200)

    await clientA.waitForEvent(
      (e) =>
        e.event === "inbox.unread_count" &&
        (e.data as { unreadTotal: number }).unreadTotal === 0
    )
    await new Promise((r) => setTimeout(r, 40))
    assert.equal(
      clientStaff.events
        .slice(staffEventsBeforeRead)
        .some(
          (e) =>
            e.event === "inbox.unread_count" &&
            (e.data as { userId?: string }).userId === ownerAId
        ),
      false
    )

    // Dynamic RBAC revocation closes staffA on Instance B
    await db
      .delete(storeMembers)
      .where(and(eq(storeMembers.storeId, storeAId), eq(storeMembers.userId, staffAId)))
    await invalidateStoreAccess(storeAId)

    await clientStaff.waitForEvent((e) => e.event === "inbox.access_revoked")
    await clientStaff.close()
    await clientA.close()
    await clientB.close()
  })

  it("delivers outbound messages, status updates, payment changes, heartbeats, and Last-Event-ID + DB fallback replay across instances", async () => {
    // 1. Verify heartbeat arrives on Instance B (heartbeatInterval: 100ms)
    const hbClient = await LiveSseClient.connect(
      `${baseUrlB}/api/v1/stores/${storeAId}/inbox/events`,
      { authorization: `Bearer ${ownerAToken}` }
    )
    await hbClient.waitForEvent((e) => e.event === "inbox.connected")
    await hbClient.waitForRawText(/: heartbeat/, 1500)
    await hbClient.close()

    // 2. Connect inbox SSE + public payment SSE on Instance B, mutate via Instance A REST APIs
    const pr = await createPaymentRequest({
      storeId: storeAId,
      conversationId: convAId,
      customerId: customerAId,
      createdByUserId: ownerAId,
      publicToken: `pay_live_${runId}`,
      amountMinor: 1500,
      currency: "USD",
      title: "Live SSE Latte",
      khqrTier: "tier1",
      recipientBakongAccountId: "shop@aba",
      recipientMerchantName: "RoastCo",
      recipientMerchantCity: "Phnom Penh",
      expiresAt: new Date(Date.now() + 15 * 60_000),
    })

    const inboxClient = await LiveSseClient.connect(
      `${baseUrlB}/api/v1/stores/${storeAId}/inbox/events`,
      { authorization: `Bearer ${ownerAToken}` }
    )
    const payClient = await LiveSseClient.connect(
      `${baseUrlB}/api/v1/pay/${pr.publicToken}/events`
    )
    const [connectedEv, payConnectedEv] = await Promise.all([
      inboxClient.waitForEvent((e) => e.event === "inbox.connected"),
      payClient.waitForEvent((e) => e.event === "payment.connected"),
    ])
    assert.equal(connectedEv.retry, 3000)
    assert.equal(
      (payConnectedEv.data as { status: string }).status,
      "pending"
    )

    // Outbound message via preserved REST POST on Instance A
    const clientMessageId = randomUUID()
    const sendRes = await appA.inject({
      method: "POST",
      url: `/api/v1/stores/${storeAId}/inbox/conversations/${convAId}/messages`,
      headers: {
        authorization: `Bearer ${ownerAToken}`,
        "idempotency-key": clientMessageId,
      },
      payload: {
        type: "text",
        body: "Brewing your latte now!",
        clientMessageId,
      },
    })
    assert.equal(sendRes.statusCode, 201)
    const sentMsg = (sendRes.json() as { data: { message: { id: string; seq: number } } })
      .data.message

    const createdOnB = await inboxClient.waitForEvent(
      (e) =>
        e.event === "inbox.message.created" &&
        (e.data as { message: { id: string } }).message.id === sentMsg.id
    )
    assert.ok(createdOnB.id)
    assert.equal(
      (createdOnB.data as { message: { metadata: { clientMessageId?: string } } })
        .message.metadata.clientMessageId,
      clientMessageId
    )

    // Preserved REST GET /messages still returns message
    const listMsgsRes = await appA.inject({
      method: "GET",
      url: `/api/v1/stores/${storeAId}/inbox/conversations/${convAId}/messages?limit=10`,
      headers: { authorization: `Bearer ${ownerAToken}` },
    })
    assert.equal(listMsgsRes.statusCode, 200)

    // Payment confirmation on Instance A broadcasts to BOTH Instance B inbox SSE and public /pay/:token SSE
    const confirmRes = await appA.inject({
      method: "POST",
      url: `/api/v1/stores/${storeAId}/inbox/payment-requests/${pr.id}/confirm-staff`,
      headers: {
        authorization: `Bearer ${ownerAToken}`,
        "idempotency-key": `confirm-${runId}-1`,
      },
      payload: { auditNote: "Verified live transfer" },
    })
    assert.equal(confirmRes.statusCode, 200)

    const [verifiedInboxEv, payStatusEv] = await Promise.all([
      inboxClient.waitForEvent((e) => e.event === "payment.verified"),
      payClient.waitForEvent((e) => e.event === "payment.status_changed"),
    ])
    assert.equal(
      (verifiedInboxEv.data as { paymentRequest: { id: string } }).paymentRequest
        .id,
      pr.id
    )
    assert.equal(
      (payStatusEv.data as { status: string }).status,
      "verified"
    )

    // 3. Disconnection + Redis Stream Last-Event-ID replay
    const lastStreamId =
      inboxClient.events
        .slice()
        .reverse()
        .find((e) => e.id !== null)?.id ?? null
    assert.ok(lastStreamId)
    await inboxClient.close()
    await payClient.close()

    // Publish 2 missed events while disconnected
    const missedMsg = await recordInboundMessage({
      storeId: storeAId,
      customerId: customerAId,
      externalChatId: 900_000_001,
      type: "text",
      body: "Missed while offline #1",
      providerMessageId: `tg-missed-${runId}-1`,
    })
    await publishInboxRealtimeWith(
      storeAId,
      {
        type: "inbox.message.created",
        storeId: storeAId,
        conversationId: convAId,
        message: missedMsg.message,
      },
      redis
    )
    await publishWorkerInboxFrame(storeAId, {
      type: "inbox.message.status_changed",
      storeId: storeAId,
      conversationId: convAId,
      messageId: sentMsg.id,
      deliveryStatus: "sent",
      providerMessageId: "tg-delivered-99",
      deliveryError: null,
    })

    // Reconnect on Instance A with Last-Event-ID -> replays both missed events
    const reconnectedA = await LiveSseClient.connect(
      `${baseUrlA}/api/v1/stores/${storeAId}/inbox/events`,
      {
        authorization: `Bearer ${ownerAToken}`,
        "last-event-id": lastStreamId!,
      }
    )
    await reconnectedA.waitForEvent(
      (e) =>
        e.event === "inbox.message.created" &&
        (e.data as { message: { id: string } }).message.id === missedMsg.message.id
    )
    await reconnectedA.waitForEvent(
      (e) =>
        e.event === "inbox.message.status_changed" &&
        (e.data as { messageId: string; deliveryStatus: string }).messageId ===
          sentMsg.id
    )
    await reconnectedA.close()

    // 4. Redis stream trimmed/deleted -> DB fallback recovery via ?afterSeq
    await redis.del(sseStoreInboxStreamKey(storeAId))
    const dbMissed = await recordInboundMessage({
      storeId: storeAId,
      customerId: customerAId,
      externalChatId: 900_000_001,
      type: "text",
      body: "Missed after Redis trim (DB recovery)",
      providerMessageId: `tg-db-rec-${runId}-1`,
    })

    const dbRecoveredClient = await LiveSseClient.connect(
      `${baseUrlA}/api/v1/stores/${storeAId}/inbox/events?afterSeq=${missedMsg.message.seq}`,
      {
        authorization: `Bearer ${ownerAToken}`,
        "last-event-id": lastStreamId!,
      }
    )
    const dbRecoveredEv = await dbRecoveredClient.waitForEvent(
      (e) =>
        e.event === "inbox.message.created" &&
        (e.data as { message: { id: string } }).message.id === dbMissed.message.id
    )
    assert.equal(
      (dbRecoveredEv.data as { message: { body: string } }).message.body,
      "Missed after Redis trim (DB recovery)"
    )
    await dbRecoveredClient.close()
  })

  it("handles worker failure and outbox recovery, plus API fallback check when worker is offline", async () => {
    // Case A: Worker fails first outbox dispatch, then recovers and delivers to live SSE
    const prRecover = await createPaymentRequest({
      storeId: storeAId,
      conversationId: convAId,
      customerId: customerAId,
      createdByUserId: ownerAId,
      publicToken: `pay_rec_${runId}`,
      amountMinor: 2200,
      currency: "USD",
      title: "Worker Recovery Order",
      khqrTier: "tier2",
      khqrMd5: `md5rec${runId}`,
      recipientBakongAccountId: "shop@aba",
      recipientMerchantName: "RoastCo",
      recipientMerchantCity: "Phnom Penh",
      expiresAt: new Date(Date.now() + 15 * 60_000),
    })

    const verified = await verifyPaymentRequestAtomically({
      storeId: storeAId,
      paymentRequestId: prRecover.id,
      source: "provider_verified",
      providerTxRef: `bakong-tx-${runId}`,
    })
    assert.equal(verified.applied, true)
    assert.equal(verified.outboxEvents.length, 1)
    const outboxId = verified.outboxEvents[0]!.id

    // Simulate worker crash before completing dispatch, then fast-forward backoff for immediate recovery sweep
    await recordOutboxEventFailure(outboxId, "simulated worker crash before SSE publish")
    await db
      .update(outboxEvents)
      .set({ nextAttemptAt: new Date(Date.now() - 1000) })
      .where(eq(outboxEvents.id, outboxId))

    // Connect SSE clients after crash, then simulate worker recovery sweep
    const inboxClient = await LiveSseClient.connect(
      `${baseUrlB}/api/v1/stores/${storeAId}/inbox/events`,
      { authorization: `Bearer ${ownerAToken}` }
    )
    const payClient = await LiveSseClient.connect(
      `${baseUrlB}/api/v1/pay/${prRecover.publicToken}/events`
    )
    try {
      await Promise.all([
        inboxClient.waitForEvent((e) => e.event === "inbox.connected"),
        payClient.waitForEvent((e) => e.event === "payment.connected"),
      ])

      const claimed = await claimPendingOutboxEvents(25)
      assert.ok(claimed.some((e) => e.id === outboxId))

      const recoveryDeps: OutboxDispatchDeps = {
        publishInboxFrame: async (storeId, frame) => {
          await publishWorkerInboxFrame(storeId, frame as WorkerInboxFrame)
        },
        enqueueTelegram: async () => {},
        getCustomerChatId: async () => 900_000_001,
        hasBotToken: async () => false,
        hasDigitalFulfillment: async () => false,
        getOrderSyncProductIds: async () => [],
        markProcessed: markOutboxEventProcessed,
        recordFailure: recordOutboxEventFailure,
      }
      const dispatched = await dispatchPaymentOutboxEvents(
        claimed.filter((e) => e.id === outboxId),
        recoveryDeps
      )
      assert.equal(dispatched.processed, 1)

      await Promise.all([
        inboxClient.waitForEvent(
          (e) =>
            e.event === "payment.verified" &&
            (e.data as { paymentRequest: { id: string } }).paymentRequest.id ===
              prRecover.id
        ),
        payClient.waitForEvent(
          (e) =>
            e.event === "payment.status_changed" &&
            (e.data as { status: string }).status === "verified"
        ),
      ])

      const [outboxRow] = await db
        .select({ processedAt: outboxEvents.processedAt })
        .from(outboxEvents)
        .where(eq(outboxEvents.id, outboxId))
        .limit(1)
      assert.ok(outboxRow?.processedAt)
    } finally {
      await Promise.allSettled([inboxClient.close(), payClient.close()])
    }

    // Case B: Worker offline + SSE disconnected -> public POST /api/v1/pay/:token/check remains reliable
    const prDirect = await createPaymentRequest({
      storeId: storeAId,
      conversationId: convAId,
      customerId: customerAId,
      createdByUserId: ownerAId,
      publicToken: `pay_off_${runId}`,
      amountMinor: 900,
      currency: "USD",
      title: "Offline Check Fallback",
      khqrTier: "tier1",
      recipientBakongAccountId: "shop@aba",
      recipientMerchantName: "RoastCo",
      recipientMerchantCity: "Phnom Penh",
      expiresAt: new Date(Date.now() + 15 * 60_000),
    })

    const checkRes = await appA.inject({
      method: "POST",
      url: `/api/v1/pay/${prDirect.publicToken}/check`,
      remoteAddress: nextRemoteAddress(),
    })
    assert.equal(checkRes.statusCode, 200)
    assert.equal(
      (checkRes.json() as { data: { status: string } }).data.status,
      "pending"
    )
  })

  it("handles 50 concurrent SSE connections across 2 Fastify instances with burst delivery, zero drops, and clean teardown", async () => {
    // 10 users x 5 connections each = 50 concurrent SSE clients (25 on Instance A, 25 on Instance B)
    const clients: LiveSseClient[] = []
    const connectStart = performance.now()
    const connectPromises: Array<Promise<LiveSseClient>> = []

    for (let i = 0; i < 50; i += 1) {
      const user = loadUsers[i % loadUsers.length]!
      const base = i % 2 === 0 ? baseUrlA : baseUrlB
      connectPromises.push(
        LiveSseClient.connect(`${base}/api/v1/stores/${storeAId}/inbox/events`, {
          authorization: `Bearer ${user.token}`,
        })
      )
    }

    const connected = await Promise.all(connectPromises)
    clients.push(...connected)
    await Promise.all(
      clients.map((c) => c.waitForEvent((e) => e.event === "inbox.connected"))
    )
    const connectElapsedMs = Math.round(performance.now() - connectStart)

    assert.equal(realtimeHub.getInboxClientCount(storeAId), 25)
    assert.equal(hubB.getInboxClientCount(storeAId), 25)

    // Broadcast 100 sequential status events -> 5,000 deliveries across both instances
    const burstCount = 100
    const sentAtByTag = new Map<string, number>()
    const deliveryLatenciesMs: number[] = []
    for (const c of clients) {
      c.onEvent = (ev) => {
        if (ev.event !== "inbox.message.status_changed") return
        const tag = (ev.data as { providerMessageId?: string })?.providerMessageId
        if (!tag || !tag.startsWith("load-")) return
        const sentAt = sentAtByTag.get(tag)
        if (sentAt !== undefined) {
          deliveryLatenciesMs.push(performance.now() - sentAt)
        }
      }
    }

    const burstStart = performance.now()
    for (let i = 1; i <= burstCount; i += 1) {
      const msgId = `00000000-0000-4000-9000-${String(i).padStart(12, "0")}`
      const tag = `load-${i}`
      sentAtByTag.set(tag, performance.now())
      await publishInboxRealtimeWith(
        storeAId,
        {
          type: "inbox.message.status_changed",
          storeId: storeAId,
          conversationId: convAId,
          messageId: msgId,
          deliveryStatus: "sent",
          providerMessageId: tag,
          deliveryError: null,
        },
        redis
      )
    }

    // Ensure all 50 clients received all 100 burst events (5,000 total)
    const lastId = `00000000-0000-4000-9000-${String(burstCount).padStart(12, "0")}`
    await Promise.all(
      clients.map((c) =>
        c.waitForEvent(
          (e) =>
            e.event === "inbox.message.status_changed" &&
            (e.data as { messageId: string }).messageId === lastId,
          10000
        )
      )
    )
    const burstElapsedMs = Math.round(performance.now() - burstStart)

    let totalDelivered = 0
    for (const c of clients) {
      const received = c.events.filter(
        (e) =>
          e.event === "inbox.message.status_changed" &&
          (e.data as { providerMessageId?: string }).providerMessageId?.startsWith(
            "load-"
          )
      )
      assert.equal(received.length, burstCount)
      totalDelivered += received.length
    }
    assert.equal(totalDelivered, 50 * burstCount)
    assert.equal(deliveryLatenciesMs.length, 50 * burstCount)

    deliveryLatenciesMs.sort((a, b) => a - b)
    const pct = (p: number) =>
      Math.round(
        deliveryLatenciesMs[
          Math.min(
            deliveryLatenciesMs.length - 1,
            Math.floor((p / 100) * deliveryLatenciesMs.length)
          )
        ]! * 100
      ) / 100

    // Clean teardown verifies zero leaked clients or Redis channel refs
    await Promise.all(clients.map((c) => c.close()))
    await new Promise((r) => setTimeout(r, 80))

    assert.equal(realtimeHub.getInboxClientCount(storeAId), 0)
    assert.equal(hubB.getInboxClientCount(storeAId), 0)
    assert.equal(realtimeHub.getChannelRefCount(sseStoreInboxChannel(storeAId)), 0)
    assert.equal(hubB.getChannelRefCount(sseStoreInboxChannel(storeAId)), 0)

    console.log(
      JSON.stringify({
        scope: "sse-load-test",
        concurrentConnections: 50,
        instances: 2,
        connectElapsedMs,
        burstEvents: burstCount,
        totalDeliveries: totalDelivered,
        burstElapsedMs,
        latencyMs: {
          p50: pct(50),
          p95: pct(95),
          p99: pct(99),
          max: Math.round(deliveryLatenciesMs.at(-1)! * 100) / 100,
        },
        postCloseClientsA: realtimeHub.getInboxClientCount(storeAId),
        postCloseClientsB: hubB.getInboxClientCount(storeAId),
        postCloseChannelRefA: realtimeHub.getChannelRefCount(
          sseStoreInboxChannel(storeAId)
        ),
        postCloseChannelRefB: hubB.getChannelRefCount(
          sseStoreInboxChannel(storeAId)
        ),
      })
    )
  })

  it("enforces admin RBAC and audits dead-letter outbox inspection and requeue", async () => {
    const adminRes = await appA.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      remoteAddress: nextRemoteAddress(),
      payload: {
        email: `sse-${runId}-platform-admin-dlq@example.test`,
        password: "SseAudit#12345",
        displayName: "SSE Admin DLQ",
      },
    })
    assert.equal(adminRes.statusCode, 201)
    const adminUserId = (adminRes.json() as { data: { user: { id: string } } }).data
      .user.id
    await db
      .update(users)
      .set({
        platformRole: "platform_admin",
        approvalStatus: "approved",
        mfaEnabled: true,
      })
      .where(eq(users.id, adminUserId))
    await invalidateUserAuthCache(adminUserId)
    const adminToken = signJwt(
      {
        sub: adminUserId,
        email: `sse-${runId}-platform-admin-dlq@example.test`,
        platformRole: "platform_admin",
        mfaEnabled: true,
        amr: ["pwd", "otp"],
        typ: "access",
        sv: 1,
      },
      600
    )

    const [dlqRowA, dlqRowB] = await db
      .insert(outboxEvents)
      .values([
        {
          storeId: storeAId,
          eventType: "payment.verified",
          aggregateType: "payment_request",
          aggregateId: randomUUID(),
          dedupeKey: `dlq-test-a-${runId}`,
          payload: { paymentRequest: { id: randomUUID() } },
          attempts: MAX_OUTBOX_ATTEMPTS,
          lastError: "Upstream 502",
        },
        {
          storeId: storeBId,
          eventType: "payment.verified",
          aggregateType: "payment_request",
          aggregateId: randomUUID(),
          dedupeKey: `dlq-test-b-${runId}`,
          payload: { paymentRequest: { id: randomUUID() } },
          attempts: MAX_OUTBOX_ATTEMPTS,
          lastError: "Upstream timeout",
        },
      ])
      .returning()
    assert.ok(dlqRowA && dlqRowB)

    const deniedList = await appA.inject({
      method: "GET",
      url: "/api/v1/admin/outbox/dead-letter",
      headers: { authorization: `Bearer ${ownerAToken}` },
    })
    assert.equal(deniedList.statusCode, 403)

    const deniedRequeue = await appA.inject({
      method: "POST",
      url: "/api/v1/admin/outbox/requeue",
      headers: { authorization: `Bearer ${ownerAToken}` },
      payload: { ids: [dlqRowA.id] },
    })
    assert.equal(deniedRequeue.statusCode, 403)

    const listed = await appA.inject({
      method: "GET",
      url: `/api/v1/admin/outbox/dead-letter?storeId=${storeAId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    })
    assert.equal(listed.statusCode, 200)
    const listBody = listed.json() as { data: Array<{ id: string; attempts: number }> }
    assert.ok(
      listBody.data.some(
        (row) => row.id === dlqRowA.id && row.attempts === MAX_OUTBOX_ATTEMPTS
      )
    )
    assert.equal(
      listBody.data.some((row) => row.id === dlqRowB.id),
      false
    )

    const requeued = await appA.inject({
      method: "POST",
      url: "/api/v1/admin/outbox/requeue",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { ids: [dlqRowA.id, dlqRowB.id] },
    })
    assert.equal(requeued.statusCode, 200)
    const requeueBody = requeued.json() as {
      data: {
        count: number
        events: Array<{ id: string; attempts: number; lastError: string | null }>
      }
    }
    assert.equal(requeueBody.data.count, 2)
    for (const ev of requeueBody.data.events) {
      assert.equal(ev.attempts, 0)
      assert.equal(ev.lastError, null)
    }

    const [auditRow] = await db
      .select()
      .from(platformAuditLogs)
      .where(
        and(
          eq(platformAuditLogs.actorUserId, adminUserId),
          eq(platformAuditLogs.action, "outbox.dead_letter.requeue"),
          eq(platformAuditLogs.targetId, "batch")
        )
      )
      .limit(1)
    assert.ok(auditRow)

    const claimed = await claimPendingOutboxEvents(50)
    assert.ok(claimed.some((row) => row.id === dlqRowA.id))
    assert.ok(claimed.some((row) => row.id === dlqRowB.id))
    await markOutboxEventProcessed(dlqRowA.id)
    await markOutboxEventProcessed(dlqRowB.id)
  })

  it("executes runStagingSseAcceptance against live Fastify and Next-style proxy", async () => {
    const payRow = await createPaymentRequest({
      storeId: storeAId,
      conversationId: convAId,
      customerId: customerAId,
      createdByUserId: ownerAId,
      amountMinor: 1250,
      currency: "USD",
      title: "Staging Acceptance Test Payment",
      khqrTier: "tier1",
      recipientBakongAccountId: "merchant@aba",
      recipientMerchantName: "SSE Store A",
      recipientMerchantCity: "Phnom Penh",
      expiresAt: new Date(Date.now() + 30 * 60_000),
    })

    const proxyServer = http.createServer(async (req, res) => {
      const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1")
      const cookieMatch = /(?:^|;\s*)hb_session=([^;]+)/.exec(
        String(req.headers.cookie ?? "")
      )
      const sessionToken = cookieMatch ? decodeURIComponent(cookieMatch[1]!) : ""

      if (req.method === "POST" && reqUrl.pathname === "/api/realtime/ticket") {
        if (!sessionToken) {
          res.writeHead(401, { "content-type": "application/json" })
          res.end(JSON.stringify({ error: "Sign in required" }))
          return
        }
        const upstream = await fetch(`${baseUrlA}/api/v1/realtime/ticket`, {
          method: "POST",
          headers: { authorization: `Bearer ${sessionToken}` },
        })
        const payload = (await upstream.json()) as {
          data: { ticket: string; expiresInSeconds: number }
        }
        res.writeHead(upstream.status, { "content-type": "application/json" })
        res.end(
          JSON.stringify({
            ticket: payload.data.ticket,
            expiresInSeconds: payload.data.expiresInSeconds,
            streamOrigin: baseUrlA,
          })
        )
        return
      }

      if (
        req.method === "GET" &&
        (reqUrl.pathname === "/api/realtime/events" ||
          reqUrl.pathname.startsWith("/api/pay/"))
      ) {
        const upstreamPath =
          reqUrl.pathname === "/api/realtime/events"
            ? `/api/v1/realtime/events${reqUrl.search}`
            : `/api/v1${reqUrl.pathname.replace(/^\/api/, "")}`
        const ac = new AbortController()
        req.on("close", () => ac.abort())
        try {
          const upstream = await fetch(`${baseUrlA}${upstreamPath}`, {
            headers: {
              accept: "text/event-stream",
              ...(sessionToken ? { authorization: `Bearer ${sessionToken}` } : {}),
            },
            signal: ac.signal,
          })
          res.writeHead(upstream.status, {
            "content-type": "text/event-stream; charset=utf-8",
            "cache-control": "no-cache, no-transform",
            "x-accel-buffering": "no",
          })
          if (upstream.body) {
            for await (const chunk of upstream.body) {
              if (!res.writableEnded) res.write(chunk)
            }
          }
        } catch {
          // Expected when test client closes stream.
        } finally {
          if (!res.writableEnded) res.end()
        }
        return
      }

      res.writeHead(404).end()
    })

    const proxyPort = await new Promise<number>((resolve) => {
      proxyServer.listen(0, "127.0.0.1", () => {
        const addr = proxyServer.address()
        resolve(typeof addr === "object" && addr ? addr.port : 0)
      })
    })
    const proxyUrl = `http://127.0.0.1:${proxyPort}`

    try {
      const report = await runStagingSseAcceptance({
        apiUrl: baseUrlA,
        webUrl: proxyUrl,
        corsOrigin: "http://localhost:3000",
        tokens: [ownerAToken],
        storeId: storeAId,
        payToken: payRow.publicToken,
        expectRestrictedMetrics: false,
        soakSeconds: 1,
        connections: 4,
        reconnectIntervalSeconds: 0,
      })
      assert.equal(report.operationalChecks.readyOk, true)
      assert.equal(report.corsAndAuth.allowOriginMatched, true)
      assert.equal(report.ticketAndFallback.ticketReplayStatus, 401)
      assert.equal(report.ticketAndFallback.webProxyFallbackVerified, true)
      assert.equal(report.ticketAndFallback.payDirectConnected, true)
      assert.equal(report.ticketAndFallback.payProxyConnected, true)
      assert.equal(report.soak.connections, 4)
      assert.equal(report.soak.unexpectedDrops, 0)
    } finally {
      proxyServer.closeAllConnections?.()
      await new Promise<void>((resolve) => proxyServer.close(() => resolve()))
    }
  })
})
