import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { describe, it } from "node:test"

import {
  MAX_SOCKETS_PER_USER,
  WS_READY_STATE_OPEN,
  WsHub,
  isAllowedWsOrigin,
  issueWsTicketWithRedis,
  pureOrderEventsChannel,
  pureStoreInboxChannel,
  pureStoreRbacChannel,
  publishInboxEventWith,
  redeemWsTicketWithRedis,
  userWsChannel,
  type RedisSubscriberLike,
  type WsSocketLike,
} from "../../src/lib/ws-hub-pure.js"

class FakeSocket extends EventEmitter implements WsSocketLike {
  readyState = WS_READY_STATE_OPEN
  sent: string[] = []
  closedWith: Array<{ code?: number; reason?: string }> = []
  terminated = false
  pings = 0

  send(data: string): void {
    this.sent.push(data)
  }

  close(code?: number, reason?: string): void {
    this.readyState = 3
    this.closedWith.push({ code, reason })
    this.emit("close", code, reason)
  }

  terminate(): void {
    this.readyState = 3
    this.terminated = true
  }

  ping(): void {
    this.pings += 1
  }
}

class FakeSubscriber extends EventEmitter implements RedisSubscriberLike {
  subscribed: string[] = []
  unsubscribed: string[] = []
  quitCount = 0

  async subscribe(...channels: string[]): Promise<number> {
    this.subscribed.push(...channels)
    return this.subscribed.length
  }

  async unsubscribe(...channels: string[]): Promise<number> {
    this.unsubscribed.push(...channels)
    return 0
  }

  async quit(): Promise<string> {
    this.quitCount += 1
    return "OK"
  }

  disconnect(): void {}
}

describe("ws-hub", () => {
  it("validates allowed origins for production and non-production", () => {
    const allowlist = "https://app.hangbong.com, https://admin.hangbong.com"

    assert.equal(
      isAllowedWsOrigin("https://app.hangbong.com", allowlist, "production"),
      true
    )
    assert.equal(
      isAllowedWsOrigin("https://admin.hangbong.com", allowlist, "production"),
      true
    )
    assert.equal(isAllowedWsOrigin(undefined, allowlist, "production"), false)
    assert.equal(
      isAllowedWsOrigin("https://evil.example.com", allowlist, "production"),
      false
    )

    assert.equal(
      isAllowedWsOrigin(undefined, "http://localhost:3000", "development"),
      true
    )
    assert.equal(
      isAllowedWsOrigin(
        "http://localhost:3000",
        "http://localhost:3000",
        "development"
      ),
      true
    )
    assert.equal(
      isAllowedWsOrigin(
        "https://evil.example.com",
        "http://localhost:3000",
        "development"
      ),
      false
    )
  })

  it("issues and atomically redeems single-use WS tickets", async () => {
    const store = new Map<string, string>()
    const fakeRedis = {
      async set(key: string, value: string, _mode: "EX", _seconds: number) {
        store.set(key, value)
        return "OK"
      },
      async eval(_script: string, _numKeys: number, key: string) {
        const val = store.get(key) ?? null
        if (val !== null) {
          store.delete(key)
        }
        return val
      },
    }

    const issued = await issueWsTicketWithRedis(
      {
        userId: "user-1",
        sessionVersion: 3,
        platformRole: "platform_admin",
        mfaEnabled: true,
        amr: ["pwd", "otp"],
      },
      fakeRedis
    )

    assert.equal(issued.expiresInSeconds, 30)
    assert.ok(issued.ticket.length >= 32)
    assert.equal(store.size, 1)

    const firstRedeem = await redeemWsTicketWithRedis(issued.ticket, fakeRedis)
    assert.deepEqual(firstRedeem, {
      userId: "user-1",
      sessionVersion: 3,
      platformRole: "platform_admin",
      mfaVerified: true,
    })
    assert.equal(store.size, 0)

    const secondRedeem = await redeemWsTicketWithRedis(issued.ticket, fakeRedis)
    assert.equal(secondRedeem, null)
  })

  it("ref-counts user and store Redis channel subscriptions and enforces max sockets", async () => {
    const sub = new FakeSubscriber()
    let subscriberCreations = 0
    let allowStore = true
    const invalidatedStores: string[] = []

    const hub = new WsHub({
      createSubscriber: () => {
        subscriberCreations += 1
        return sub
      },
      canSubscribeStoreOrders: async () => allowStore,
      onStoreRbacInvalidated: (storeId) => invalidatedStores.push(storeId),
      heartbeatIntervalMs: 0,
    })

    const s1 = new FakeSocket()
    const s2 = new FakeSocket()
    const c1 = await hub.registerConnection({
      socket: s1,
      userId: "u-1",
      sessionVersion: 1,
    })
    const c2 = await hub.registerConnection({
      socket: s2,
      userId: "u-1",
      sessionVersion: 1,
    })

    assert.equal(subscriberCreations, 1)
    assert.equal(hub.getChannelRefCount(userWsChannel("u-1")), 2)
    assert.deepEqual(sub.subscribed, [userWsChannel("u-1")])

    const storeId = "11111111-1111-4111-8111-111111111111"
    assert.equal(await hub.subscribeStore(c1, storeId), true)
    assert.equal(await hub.subscribeStore(c2, storeId), true)
    assert.equal(hub.getStoreSocketCount(storeId), 2)
    assert.equal(hub.getChannelRefCount(pureOrderEventsChannel(storeId)), 2)
    assert.equal(hub.getChannelRefCount(pureStoreRbacChannel(storeId)), 2)
    assert.deepEqual(sub.subscribed, [
      userWsChannel("u-1"),
      pureOrderEventsChannel(storeId),
      pureStoreRbacChannel(storeId),
    ])

    sub.emit(
      "message",
      pureOrderEventsChannel(storeId),
      JSON.stringify({
        type: "created",
        orderId: "ord-1",
        orderNumber: "HB-000001",
        status: "pending_payment",
      })
    )
    await new Promise((r) => setTimeout(r, 0))
    assert.equal(
      JSON.parse(s1.sent.at(-1)!).type,
      "order.changed"
    )
    assert.equal(
      JSON.parse(s2.sent.at(-1)!).event.orderNumber,
      "HB-000001"
    )

    allowStore = false
    sub.emit(
      "message",
      pureStoreRbacChannel(storeId),
      JSON.stringify({ storeId })
    )
    await new Promise((r) => setTimeout(r, 10))
    assert.deepEqual(invalidatedStores, [storeId])
    assert.equal(hub.getStoreSocketCount(storeId), 0)
    assert.equal(hub.getChannelRefCount(pureOrderEventsChannel(storeId)), 0)
    assert.equal(hub.getChannelRefCount(pureStoreRbacChannel(storeId)), 0)
    assert.deepEqual(JSON.parse(s1.sent.at(-1)!), {
      type: "store.unsubscribed",
      storeId,
      reason: "access_changed",
    })

    await hub.unregisterConnection(c1)
    assert.equal(hub.getChannelRefCount(userWsChannel("u-1")), 1)
    assert.equal(sub.unsubscribed.includes(userWsChannel("u-1")), false)

    await hub.unregisterConnection(c2)
    assert.equal(hub.getChannelRefCount(userWsChannel("u-1")), 0)
    assert.equal(sub.unsubscribed.includes(userWsChannel("u-1")), true)

    const sockets: FakeSocket[] = []
    for (let i = 0; i <= MAX_SOCKETS_PER_USER; i += 1) {
      const sock = new FakeSocket()
      sockets.push(sock)
      await hub.registerConnection({
        socket: sock,
        userId: "u-limit",
        sessionVersion: 1,
      })
    }
    assert.equal(hub.getUserSocketCount("u-limit"), MAX_SOCKETS_PER_USER)
    assert.equal(sockets[0]!.closedWith[0]?.code, 4008)

    await hub.close()
    assert.equal(sub.quitCount, 1)
  })

  it("closes stale sockets on session.revoked while keeping newer sessions open", async () => {
    const sub = new FakeSubscriber()
    const revokedUsers: string[] = []
    const hub = new WsHub({
      createSubscriber: () => sub,
      canSubscribeStoreOrders: async () => true,
      onSessionRevoked: (userId) => revokedUsers.push(userId),
      heartbeatIntervalMs: 0,
    })

    const oldSocket = new FakeSocket()
    const newSocket = new FakeSocket()

    await hub.registerConnection({
      socket: oldSocket,
      userId: "u-revoked",
      sessionVersion: 1,
    })
    await hub.registerConnection({
      socket: newSocket,
      userId: "u-revoked",
      sessionVersion: 2,
    })

    assert.equal(hub.getUserSocketCount("u-revoked"), 2)

    sub.emit(
      "message",
      userWsChannel("u-revoked"),
      JSON.stringify({ type: "session.revoked", minSessionVersion: 2 })
    )
    await new Promise((r) => setTimeout(r, 10))

    assert.deepEqual(revokedUsers, ["u-revoked"])
    assert.equal(oldSocket.closedWith.length, 1)
    assert.equal(oldSocket.closedWith[0]?.code, 4001)
    assert.equal(newSocket.closedWith.length, 0)
    assert.equal(hub.getUserSocketCount("u-revoked"), 1)

    await hub.close()
  })

  it("gates live platform notifications behind includePlatform and preserves userSet when maxSocketsPerUser=1", async () => {
    const sub = new FakeSubscriber()
    const hub = new WsHub({
      createSubscriber: () => sub,
      canSubscribeStoreOrders: async () => true,
      heartbeatIntervalMs: 0,
    })

    const noMfaSocket = new FakeSocket()
    const mfaSocket = new FakeSocket()

    await hub.registerConnection({
      socket: noMfaSocket,
      userId: "u-staff",
      sessionVersion: 1,
      includePlatform: false,
    })
    await hub.registerConnection({
      socket: mfaSocket,
      userId: "u-staff",
      sessionVersion: 1,
      includePlatform: true,
    })

    const platformFrame = JSON.stringify({
      type: "notification.created",
      notification: {
        id: "22222222-2222-4222-8222-222222222222",
        seq: 1,
        userId: "u-staff",
        storeId: null,
        type: "kyc.submitted",
        severity: "info",
        title: "KYC submitted",
        body: "Store submitted KYC",
        href: "/admin/kyc",
        entityType: "kyc_submission",
        entityId: "sub-1",
        metadata: {},
        readAt: null,
        createdAt: new Date().toISOString(),
      },
    })
    sub.emit("message", userWsChannel("u-staff"), platformFrame)
    await new Promise((r) => setTimeout(r, 10))

    assert.equal(noMfaSocket.sent.length, 0)
    assert.equal(mfaSocket.sent.length, 1)

    const storeFrame = JSON.stringify({
      type: "notification.created",
      notification: {
        id: "33333333-3333-4333-8333-333333333333",
        seq: 2,
        userId: "u-staff",
        storeId: "11111111-1111-4111-8111-111111111111",
        type: "order.created",
        severity: "info",
        title: "New order",
        body: "Order created",
        href: "/dashboard/orders",
        entityType: "order",
        entityId: "ord-1",
        metadata: {},
        readAt: null,
        createdAt: new Date().toISOString(),
      },
    })
    sub.emit("message", userWsChannel("u-staff"), storeFrame)
    await new Promise((r) => setTimeout(r, 10))

    assert.equal(noMfaSocket.sent.length, 1)
    assert.equal(mfaSocket.sent.length, 2)

    await hub.close()

    const singleSub = new FakeSubscriber()
    const singleHub = new WsHub({
      createSubscriber: () => singleSub,
      canSubscribeStoreOrders: async () => true,
      heartbeatIntervalMs: 0,
      maxSocketsPerUser: 1,
    })
    const first = new FakeSocket()
    const second = new FakeSocket()

    await singleHub.registerConnection({
      socket: first,
      userId: "u-single",
      sessionVersion: 1,
    })
    await singleHub.registerConnection({
      socket: second,
      userId: "u-single",
      sessionVersion: 1,
    })
    assert.equal(first.closedWith[0]?.code, 4008)
    assert.equal(singleHub.getUserSocketCount("u-single"), 1)

    singleSub.emit("message", userWsChannel("u-single"), storeFrame)
    await new Promise((r) => setTimeout(r, 10))
    assert.equal(second.sent.length, 1)

    await singleHub.close()
  })

  it("authorizes inbox subscriptions, delivers store-isolated inbox events, and preserves shared :rbac ref counts", async () => {
    const sub = new FakeSubscriber()
    const storeA = "11111111-1111-4111-8111-111111111111"
    const storeB = "22222222-2222-4222-8222-222222222222"
    let allowOrdersA = true
    let allowInboxA = false

    const hub = new WsHub({
      createSubscriber: () => sub,
      canSubscribeStoreOrders: async (_userId, storeId) =>
        storeId === storeA ? allowOrdersA : true,
      canSubscribeStoreInbox: async (_userId, storeId) =>
        storeId === storeA ? allowInboxA : true,
      heartbeatIntervalMs: 0,
    })

    const sockA = new FakeSocket()
    const sockB = new FakeSocket()
    const ordersOnlySock = new FakeSocket()

    const connA = await hub.registerConnection({
      socket: sockA,
      userId: "u-a",
      sessionVersion: 1,
    })
    const connB = await hub.registerConnection({
      socket: sockB,
      userId: "u-b",
      sessionVersion: 1,
    })
    const connOrdersOnly = await hub.registerConnection({
      socket: ordersOnlySock,
      userId: "u-orders",
      sessionVersion: 1,
    })

    // Denied inbox subscription
    assert.equal(await hub.subscribeInbox(connA, storeA), false)
    assert.deepEqual(JSON.parse(sockA.sent.at(-1)!), {
      type: "error",
      code: "FORBIDDEN",
      message: "Store access denied",
    })
    assert.equal(hub.getInboxSocketCount(storeA), 0)
    assert.equal(hub.getChannelRefCount(pureStoreInboxChannel(storeA)), 0)

    // Allowed inbox + orders subscription on same socket
    allowInboxA = true
    assert.equal(await hub.subscribeStore(connA, storeA), true)
    assert.equal(await hub.subscribeInbox(connA, storeA), true)
    assert.equal(await hub.subscribeInbox(connB, storeB), true)
    assert.equal(await hub.subscribeStore(connOrdersOnly, storeA), true)

    assert.deepEqual(JSON.parse(sockA.sent.at(-1)!), {
      type: "inbox.subscribed",
      storeId: storeA,
    })
    assert.equal(hub.getInboxSocketCount(storeA), 1)
    assert.equal(hub.getChannelRefCount(pureStoreInboxChannel(storeA)), 1)
    // connA has orders + inbox on storeA (2) + connOrdersOnly has orders on storeA (1) = 3
    assert.equal(hub.getChannelRefCount(pureStoreRbacChannel(storeA)), 3)

    // Unsubscribing inbox drops inbox channel but keeps :rbac alive for orders
    await hub.unsubscribeInbox(connA, storeA)
    assert.equal(hub.getChannelRefCount(pureStoreInboxChannel(storeA)), 0)
    assert.equal(hub.getChannelRefCount(pureStoreRbacChannel(storeA)), 2)
    assert.deepEqual(JSON.parse(sockA.sent.at(-1)!), {
      type: "inbox.unsubscribed",
      storeId: storeA,
    })

    // Re-subscribe inbox and publish an inbox event
    assert.equal(await hub.subscribeInbox(connA, storeA), true)
    const published: Array<{ channel: string; payload: string }> = []
    publishInboxEventWith(
      storeA,
      {
        type: "inbox.message.created",
        storeId: storeA,
        conversationId: "33333333-3333-4333-8333-333333333333",
        message: {
          id: "44444444-4444-4444-8444-444444444444",
          seq: 1,
          storeId: storeA,
          conversationId: "33333333-3333-4333-8333-333333333333",
          direction: "inbound",
          type: "text",
          body: "Hello",
          metadata: {},
          senderUserId: null,
          providerMessageId: "99",
          deliveryStatus: "sent",
          deliveryError: null,
          attachments: [],
          createdAt: new Date().toISOString(),
        },
      },
      (channel, payload) => published.push({ channel, payload })
    )
    assert.equal(published.length, 1)
    assert.equal(published[0]!.channel, pureStoreInboxChannel(storeA))

    const sockBBefore = sockB.sent.length
    const ordersOnlyBefore = ordersOnlySock.sent.length
    sub.emit("message", published[0]!.channel, published[0]!.payload)
    await new Promise((r) => setTimeout(r, 10))

    assert.equal(JSON.parse(sockA.sent.at(-1)!).type, "inbox.message.created")
    assert.equal(sockB.sent.length, sockBBefore)
    assert.equal(ordersOnlySock.sent.length, ordersOnlyBefore)

    // Revoking inbox access unsubscribes inbox without dropping subscribeStore
    allowInboxA = false
    sub.emit(
      "message",
      pureStoreRbacChannel(storeA),
      JSON.stringify({ storeId: storeA })
    )
    await new Promise((r) => setTimeout(r, 10))

    assert.deepEqual(JSON.parse(sockA.sent.at(-1)!), {
      type: "inbox.unsubscribed",
      storeId: storeA,
      reason: "access_changed",
    })
    assert.equal(hub.getInboxSocketCount(storeA), 0)
    assert.equal(hub.getStoreSocketCount(storeA), 2)
    assert.equal(hub.getChannelRefCount(pureStoreRbacChannel(storeA)), 2)

    // Revoking orders access drops remaining store subscriptions and :rbac ref count
    allowOrdersA = false
    sub.emit(
      "message",
      pureStoreRbacChannel(storeA),
      JSON.stringify({ storeId: storeA })
    )
    await new Promise((r) => setTimeout(r, 10))
    assert.equal(hub.getStoreSocketCount(storeA), 0)
    assert.equal(hub.getChannelRefCount(pureStoreRbacChannel(storeA)), 0)

    await hub.close()
  })
})
