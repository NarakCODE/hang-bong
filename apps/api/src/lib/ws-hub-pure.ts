import { createHash, randomBytes } from "node:crypto"

import type {
  NotificationItem,
  PlatformRole,
  WsServerFrame,
  WsTicketResponse,
} from "@hangbong/contracts"

export const MAX_SOCKETS_PER_USER = 10
export const WS_AUTH_TIMEOUT_MS = 5_000
export const WS_HEARTBEAT_INTERVAL_MS = 25_000
export const WS_MAX_MISSED_PONGS = 2
export const WS_TICKET_TTL_SECONDS = 30
export const WS_READY_STATE_OPEN = 1

const PLATFORM_NOTIFICATION_TYPES = new Set<string>([
  "kyc.submitted",
  "system.announcement",
])

function isPlatformOnlyNotificationFrame(parsed: unknown): boolean {
  if (!parsed || typeof parsed !== "object") return false
  const frame = parsed as { type?: unknown; notification?: unknown }
  if (frame.type !== "notification.created") return false
  if (!frame.notification || typeof frame.notification !== "object") return false
  const notification = frame.notification as {
    storeId?: unknown
    type?: unknown
  }
  return (
    notification.storeId === null &&
    typeof notification.type === "string" &&
    PLATFORM_NOTIFICATION_TYPES.has(notification.type)
  )
}

export const REDEEM_WS_TICKET_LUA = `
local val = redis.call('GET', KEYS[1])
if val then
  redis.call('DEL', KEYS[1])
end
return val
`

export type WsSocketLike = {
  readyState: number
  send(data: string): void
  close(code?: number, reason?: string): void
  terminate(): void
  ping(): void
  on(event: string, listener: (...args: unknown[]) => void): unknown
  off?(event: string, listener: (...args: unknown[]) => void): unknown
  removeListener?(event: string, listener: (...args: unknown[]) => void): unknown
}

export type RedisSubscriberLike = {
  subscribe(...channels: string[]): Promise<unknown>
  unsubscribe(...channels: string[]): Promise<unknown>
  quit(): Promise<unknown>
  disconnect(): void
  on(event: string, listener: (...args: unknown[]) => void): unknown
  off?(event: string, listener: (...args: unknown[]) => void): unknown
}

export type WsConnection = {
  id: string
  socket: WsSocketLike
  userId: string
  sessionVersion: number
  includePlatform: boolean
  storeSubscriptions: Map<string, string | undefined>
  inboxSubscriptions: Map<string, string | undefined>
  missedPongs: number
  heartbeatTimer: ReturnType<typeof setInterval> | null
  closed: boolean
}

export type WsHubDeps = {
  createSubscriber: () => RedisSubscriberLike
  canSubscribeStoreOrders: (
    userId: string,
    storeId: string,
    impersonationSessionId?: string
  ) => Promise<boolean>
  canSubscribeStoreInbox?: (
    userId: string,
    storeId: string,
    impersonationSessionId?: string
  ) => Promise<boolean>
  onStoreRbacInvalidated?: (storeId: string) => void
  onSessionRevoked?: (userId: string) => void
  heartbeatIntervalMs?: number
  maxMissedPongs?: number
  maxSocketsPerUser?: number
}

export type WsTicketPayload = {
  userId: string
  sessionVersion: number
  platformRole: PlatformRole
  mfaVerified: boolean
}

export type InboxWsFrame = Extract<
  WsServerFrame,
  {
    type:
      | "inbox.message.created"
      | "inbox.message.status_changed"
      | "inbox.message.updated"
      | "inbox.conversation.updated"
      | "payment.verified"
      | "inbox.payment_request.updated"
      | "channel.connection.updated"
      | "live.comment.captured"
      | "live.session.updated"
  }
>

export function userWsChannel(userId: string): string {
  return `ws:user:${userId}`
}

export function pureOrderEventsChannel(storeId: string): string {
  return `orders:events:${storeId}`
}

export function pureStoreInboxChannel(storeId: string): string {
  return `ws:store:${storeId}:inbox`
}

export function pureStoreRbacChannel(storeId: string): string {
  return `ws:store:${storeId}:rbac`
}

export function wsTicketKey(ticket: string): string {
  const digest = createHash("sha256").update(ticket).digest("hex")
  return `ws:ticket:${digest}`
}

export function parseAllowedOrigins(corsOriginEnv: string): string[] {
  return corsOriginEnv
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter((origin) => origin.length > 0)
}

export function isAllowedWsOrigin(
  originHeader: string | undefined,
  corsOriginEnv: string,
  nodeEnv: string
): boolean {
  const allowedOrigins = parseAllowedOrigins(corsOriginEnv)

  if (!originHeader) {
    return nodeEnv !== "production"
  }
  const normalizedOrigin = originHeader.trim().replace(/\/+$/, "")
  return allowedOrigins.includes(normalizedOrigin)
}

export async function issueWsTicketWithRedis(
  auth: {
    userId: string
    sessionVersion: number
    platformRole: PlatformRole
    mfaEnabled: boolean
    amr: Array<"pwd" | "oauth" | "otp">
  },
  redisClient: {
    set(
      key: string,
      value: string,
      mode: "EX",
      seconds: number
    ): Promise<unknown>
  }
): Promise<WsTicketResponse> {
  const ticket = randomBytes(32).toString("base64url")
  const payload: WsTicketPayload = {
    userId: auth.userId,
    sessionVersion: auth.sessionVersion,
    platformRole: auth.platformRole,
    mfaVerified: auth.mfaEnabled && auth.amr.includes("otp"),
  }
  await redisClient.set(
    wsTicketKey(ticket),
    JSON.stringify(payload),
    "EX",
    WS_TICKET_TTL_SECONDS
  )
  return {
    ticket,
    expiresInSeconds: WS_TICKET_TTL_SECONDS,
  }
}

export async function redeemWsTicketWithRedis(
  ticket: string,
  redisClient: {
    eval(script: string, numKeys: number, key: string): Promise<unknown>
  }
): Promise<WsTicketPayload | null> {
  const raw = await redisClient.eval(
    REDEEM_WS_TICKET_LUA,
    1,
    wsTicketKey(ticket)
  )
  if (typeof raw !== "string" || raw.length === 0) return null
  try {
    const parsed = JSON.parse(raw) as Partial<WsTicketPayload>
    if (
      typeof parsed.userId !== "string" ||
      typeof parsed.sessionVersion !== "number" ||
      typeof parsed.platformRole !== "string" ||
      typeof parsed.mfaVerified !== "boolean"
    ) {
      return null
    }
    return parsed as WsTicketPayload
  } catch {
    return null
  }
}

export function publishUserNotificationsWith(
  items: NotificationItem[],
  publishFn: (channel: string, payload: string) => unknown
): void {
  for (const item of items) {
    const frame: WsServerFrame = {
      type: "notification.created",
      notification: item,
    }
    publishFn(userWsChannel(item.userId), JSON.stringify(frame))
  }
}

export function publishUserEventWith(
  userId: string,
  frame: WsServerFrame,
  publishFn: (channel: string, payload: string) => unknown
): void {
  publishFn(userWsChannel(userId), JSON.stringify(frame))
}

export function publishSessionRevokedWith(
  userId: string,
  minSessionVersion: number,
  publishFn: (channel: string, payload: string) => unknown
): void {
  publishFn(
    userWsChannel(userId),
    JSON.stringify({ type: "session.revoked", minSessionVersion })
  )
}

export function publishInboxEventWith(
  storeId: string,
  frame: InboxWsFrame,
  publishFn: (channel: string, payload: string) => unknown
): void {
  publishFn(pureStoreInboxChannel(storeId), JSON.stringify(frame))
}

let connectionSeq = 0

export class WsHub {
  private readonly createSubscriber: () => RedisSubscriberLike
  private readonly canSubscribe: (
    userId: string,
    storeId: string,
    impersonationSessionId?: string
  ) => Promise<boolean>
  private readonly canSubscribeInbox: (
    userId: string,
    storeId: string,
    impersonationSessionId?: string
  ) => Promise<boolean>
  private readonly onStoreRbacInvalidated?: (storeId: string) => void
  private readonly onSessionRevoked?: (userId: string) => void
  private readonly heartbeatIntervalMs: number
  private readonly maxMissedPongs: number
  private readonly maxSocketsPerUser: number

  private subscriber: RedisSubscriberLike | null = null
  private closed = false
  private readonly channelRefs = new Map<string, number>()
  private readonly subscribedChannels = new Set<string>()
  private readonly channelOps = new Map<string, Promise<void>>()
  private readonly socketsByUser = new Map<string, Set<WsConnection>>()
  private readonly socketsByStore = new Map<string, Set<WsConnection>>()
  private readonly inboxSocketsByStore = new Map<string, Set<WsConnection>>()

  private readonly handleMessage = (channel: unknown, message: unknown) => {
    if (typeof channel !== "string" || typeof message !== "string") return
    void this.onRedisMessage(channel, message)
  }

  private readonly handleReady = () => {
    if (this.closed || !this.subscriber) return
    const channelsToRestore = [...this.channelRefs.entries()]
      .filter(([, count]) => count > 0)
      .map(([channel]) => channel)
    if (channelsToRestore.length === 0) return
    void this.subscriber
      .subscribe(...channelsToRestore)
      .then(() => {
        for (const channel of channelsToRestore) {
          this.subscribedChannels.add(channel)
        }
      })
      .catch(() => {})
  }

  private readonly handleSubscriberError = () => {
    // Keep subscriber alive across transient Redis reconnects.
  }

  constructor(deps: WsHubDeps) {
    this.createSubscriber = deps.createSubscriber
    this.canSubscribe = deps.canSubscribeStoreOrders
    this.canSubscribeInbox =
      deps.canSubscribeStoreInbox ?? deps.canSubscribeStoreOrders
    this.onStoreRbacInvalidated = deps.onStoreRbacInvalidated
    this.onSessionRevoked = deps.onSessionRevoked
    this.heartbeatIntervalMs =
      deps.heartbeatIntervalMs ?? WS_HEARTBEAT_INTERVAL_MS
    this.maxMissedPongs = deps.maxMissedPongs ?? WS_MAX_MISSED_PONGS
    this.maxSocketsPerUser = deps.maxSocketsPerUser ?? MAX_SOCKETS_PER_USER
  }

  getChannelRefCount(channel: string): number {
    return this.channelRefs.get(channel) ?? 0
  }

  getUserSocketCount(userId: string): number {
    return this.socketsByUser.get(userId)?.size ?? 0
  }

  getStoreSocketCount(storeId: string): number {
    return this.socketsByStore.get(storeId)?.size ?? 0
  }

  getInboxSocketCount(storeId: string): number {
    return this.inboxSocketsByStore.get(storeId)?.size ?? 0
  }

  private getOrCreateSubscriber(): RedisSubscriberLike {
    if (this.subscriber) return this.subscriber
    const sub = this.createSubscriber()
    sub.on("message", this.handleMessage)
    sub.on("ready", this.handleReady)
    sub.on("error", this.handleSubscriberError)
    this.subscriber = sub
    return sub
  }

  private queueChannelOp(
    channel: string,
    op: () => Promise<void>
  ): Promise<void> {
    const prev = this.channelOps.get(channel) ?? Promise.resolve()
    const next = prev.then(op, op).finally(() => {
      if (this.channelOps.get(channel) === next) {
        this.channelOps.delete(channel)
      }
    })
    this.channelOps.set(channel, next)
    return next
  }

  private async retainChannel(channel: string): Promise<void> {
    if (this.closed) return
    const prev = this.channelRefs.get(channel) ?? 0
    this.channelRefs.set(channel, prev + 1)
    if (prev > 0) return

    await this.queueChannelOp(channel, async () => {
      if (
        !this.closed &&
        (this.channelRefs.get(channel) ?? 0) > 0 &&
        !this.subscribedChannels.has(channel)
      ) {
        const sub = this.getOrCreateSubscriber()
        await sub.subscribe(channel)
        this.subscribedChannels.add(channel)
      }
    })
  }

  private async releaseChannel(channel: string): Promise<void> {
    const prev = this.channelRefs.get(channel) ?? 0
    if (prev <= 1) {
      this.channelRefs.delete(channel)
    } else {
      this.channelRefs.set(channel, prev - 1)
      return
    }

    await this.queueChannelOp(channel, async () => {
      if (
        (this.channelRefs.get(channel) ?? 0) === 0 &&
        this.subscribedChannels.has(channel)
      ) {
        this.subscribedChannels.delete(channel)
        if (this.subscriber && !this.closed) {
          await this.subscriber.unsubscribe(channel).catch(() => {})
        }
      }
    })
  }

  sendFrame(socket: WsSocketLike, frame: WsServerFrame): void {
    this.sendRaw(socket, JSON.stringify(frame))
  }

  private sendRaw(socket: WsSocketLike, payload: string): void {
    if (socket.readyState !== WS_READY_STATE_OPEN) return
    try {
      socket.send(payload)
    } catch {
      // Ignore send errors on closing sockets.
    }
  }

  async registerConnection(input: {
    socket: WsSocketLike
    userId: string
    sessionVersion: number
    includePlatform?: boolean
  }): Promise<WsConnection> {
    if (this.closed) {
      input.socket.close(1001, "Server shutting down")
      throw new Error("WsHub is closed")
    }

    connectionSeq += 1
    const conn: WsConnection = {
      id: `ws-${connectionSeq}`,
      socket: input.socket,
      userId: input.userId,
      sessionVersion: input.sessionVersion,
      includePlatform: input.includePlatform ?? false,
      storeSubscriptions: new Map(),
      inboxSubscriptions: new Map(),
      missedPongs: 0,
      heartbeatTimer: null,
      closed: false,
    }

    const userChannel = userWsChannel(input.userId)
    await this.retainChannel(userChannel)

    let userSet = this.socketsByUser.get(input.userId)
    if (!userSet) {
      userSet = new Set()
      this.socketsByUser.set(input.userId, userSet)
    }

    while (userSet.size >= this.maxSocketsPerUser) {
      const oldest = userSet.values().next().value
      if (!oldest) break
      await this.unregisterConnection(oldest)
      try {
        oldest.socket.close(4008, "Too many connections")
      } catch {
        // Ignore close errors.
      }
    }

    // Re-fetch after eviction/awaits in case unregisterConnection removed the empty Set.
    userSet = this.socketsByUser.get(input.userId)
    if (!userSet) {
      userSet = new Set()
      this.socketsByUser.set(input.userId, userSet)
    }
    userSet.add(conn)

    const onPong = () => {
      conn.missedPongs = 0
    }
    input.socket.on("pong", onPong)

    if (this.heartbeatIntervalMs > 0) {
      conn.heartbeatTimer = setInterval(() => {
        if (conn.closed) return
        if (conn.missedPongs >= this.maxMissedPongs) {
          void this.unregisterConnection(conn)
          try {
            conn.socket.terminate()
          } catch {
            // Ignore terminate errors.
          }
          return
        }
        conn.missedPongs += 1
        if (conn.socket.readyState === WS_READY_STATE_OPEN) {
          try {
            conn.socket.ping()
          } catch {
            // Ignore ping errors on closing sockets.
          }
        }
      }, this.heartbeatIntervalMs)
      conn.heartbeatTimer.unref?.()
    }

    return conn
  }

  recordActivity(conn: WsConnection): void {
    conn.missedPongs = 0
  }

  private async subscribeScopedStore(input: {
    conn: WsConnection
    storeId: string
    impersonationSessionId?: string
    authorize: (
      userId: string,
      storeId: string,
      impersonationSessionId?: string
    ) => Promise<boolean>
    connMap: Map<string, string | undefined>
    socketsByStore: Map<string, Set<WsConnection>>
    eventChannel: string
    subscribedType: "store.subscribed" | "inbox.subscribed"
  }): Promise<boolean> {
    const { conn, storeId, impersonationSessionId } = input
    if (conn.closed) return false

    let allowed = false
    try {
      allowed = await input.authorize(
        conn.userId,
        storeId,
        impersonationSessionId
      )
    } catch {
      allowed = false
    }
    if (conn.closed) return false

    if (!allowed) {
      this.sendFrame(conn.socket, {
        type: "error",
        code: "FORBIDDEN",
        message: "Store access denied",
      })
      return false
    }

    if (input.connMap.has(storeId)) {
      input.connMap.set(storeId, impersonationSessionId)
      this.sendFrame(conn.socket, { type: input.subscribedType, storeId })
      return true
    }

    input.connMap.set(storeId, impersonationSessionId)
    let storeSet = input.socketsByStore.get(storeId)
    if (!storeSet) {
      storeSet = new Set()
      input.socketsByStore.set(storeId, storeSet)
    }
    storeSet.add(conn)

    await Promise.all([
      this.retainChannel(input.eventChannel),
      this.retainChannel(pureStoreRbacChannel(storeId)),
    ])

    if (conn.closed) return false
    this.sendFrame(conn.socket, { type: input.subscribedType, storeId })
    return true
  }

  private async unsubscribeScopedStore(input: {
    conn: WsConnection
    storeId: string
    reason?: string
    connMap: Map<string, string | undefined>
    socketsByStore: Map<string, Set<WsConnection>>
    eventChannel: string
    unsubscribedType: "store.unsubscribed" | "inbox.unsubscribed"
  }): Promise<void> {
    const { conn, storeId, reason } = input
    const hadSubscription = input.connMap.delete(storeId)
    const storeSet = input.socketsByStore.get(storeId)
    if (storeSet) {
      storeSet.delete(conn)
      if (storeSet.size === 0) {
        input.socketsByStore.delete(storeId)
      }
    }

    if (hadSubscription) {
      await Promise.all([
        this.releaseChannel(input.eventChannel),
        this.releaseChannel(pureStoreRbacChannel(storeId)),
      ])
    }

    if (!conn.closed) {
      this.sendFrame(conn.socket, {
        type: input.unsubscribedType,
        storeId,
        ...(reason ? { reason } : {}),
      })
    }
  }

  async subscribeStore(
    conn: WsConnection,
    storeId: string,
    impersonationSessionId?: string
  ): Promise<boolean> {
    return this.subscribeScopedStore({
      conn,
      storeId,
      impersonationSessionId,
      authorize: this.canSubscribe,
      connMap: conn.storeSubscriptions,
      socketsByStore: this.socketsByStore,
      eventChannel: pureOrderEventsChannel(storeId),
      subscribedType: "store.subscribed",
    })
  }

  async unsubscribeStore(
    conn: WsConnection,
    storeId: string,
    reason?: string
  ): Promise<void> {
    return this.unsubscribeScopedStore({
      conn,
      storeId,
      reason,
      connMap: conn.storeSubscriptions,
      socketsByStore: this.socketsByStore,
      eventChannel: pureOrderEventsChannel(storeId),
      unsubscribedType: "store.unsubscribed",
    })
  }

  async subscribeInbox(
    conn: WsConnection,
    storeId: string,
    impersonationSessionId?: string
  ): Promise<boolean> {
    return this.subscribeScopedStore({
      conn,
      storeId,
      impersonationSessionId,
      authorize: this.canSubscribeInbox,
      connMap: conn.inboxSubscriptions,
      socketsByStore: this.inboxSocketsByStore,
      eventChannel: pureStoreInboxChannel(storeId),
      subscribedType: "inbox.subscribed",
    })
  }

  async unsubscribeInbox(
    conn: WsConnection,
    storeId: string,
    reason?: string
  ): Promise<void> {
    return this.unsubscribeScopedStore({
      conn,
      storeId,
      reason,
      connMap: conn.inboxSubscriptions,
      socketsByStore: this.inboxSocketsByStore,
      eventChannel: pureStoreInboxChannel(storeId),
      unsubscribedType: "inbox.unsubscribed",
    })
  }

  async unregisterConnection(conn: WsConnection): Promise<void> {
    if (conn.closed) return
    conn.closed = true

    if (conn.heartbeatTimer) {
      clearInterval(conn.heartbeatTimer)
      conn.heartbeatTimer = null
    }

    const userSet = this.socketsByUser.get(conn.userId)
    if (userSet) {
      userSet.delete(conn)
      if (userSet.size === 0) {
        this.socketsByUser.delete(conn.userId)
      }
    }

    const storeIds = [...conn.storeSubscriptions.keys()]
    conn.storeSubscriptions.clear()
    for (const storeId of storeIds) {
      const storeSet = this.socketsByStore.get(storeId)
      if (storeSet) {
        storeSet.delete(conn)
        if (storeSet.size === 0) {
          this.socketsByStore.delete(storeId)
        }
      }
    }

    const inboxStoreIds = [...conn.inboxSubscriptions.keys()]
    conn.inboxSubscriptions.clear()
    for (const storeId of inboxStoreIds) {
      const inboxSet = this.inboxSocketsByStore.get(storeId)
      if (inboxSet) {
        inboxSet.delete(conn)
        if (inboxSet.size === 0) {
          this.inboxSocketsByStore.delete(storeId)
        }
      }
    }

    await Promise.all([
      this.releaseChannel(userWsChannel(conn.userId)),
      ...storeIds.flatMap((storeId) => [
        this.releaseChannel(pureOrderEventsChannel(storeId)),
        this.releaseChannel(pureStoreRbacChannel(storeId)),
      ]),
      ...inboxStoreIds.flatMap((storeId) => [
        this.releaseChannel(pureStoreInboxChannel(storeId)),
        this.releaseChannel(pureStoreRbacChannel(storeId)),
      ]),
    ])
  }

  async onRedisMessage(channel: string, rawMessage: string): Promise<void> {
    if (this.closed) return

    if (channel.startsWith("ws:user:")) {
      const userId = channel.slice("ws:user:".length)
      let parsed: unknown
      try {
        parsed = JSON.parse(rawMessage)
      } catch {
        return
      }

      if (
        parsed &&
        typeof parsed === "object" &&
        (parsed as { type?: unknown }).type === "session.revoked" &&
        typeof (parsed as { minSessionVersion?: unknown }).minSessionVersion ===
          "number"
      ) {
        const minVersion = (parsed as { minSessionVersion: number })
          .minSessionVersion
        this.onSessionRevoked?.(userId)
        const conns = [...(this.socketsByUser.get(userId) ?? [])]
        for (const conn of conns) {
          if (conn.sessionVersion < minVersion) {
            await this.unregisterConnection(conn)
            try {
              conn.socket.close(4001, "Session revoked")
            } catch {
              // Ignore close errors.
            }
          }
        }
        return
      }

      const platformOnly = isPlatformOnlyNotificationFrame(parsed)
      const conns = this.socketsByUser.get(userId)
      if (!conns) return
      for (const conn of conns) {
        if (platformOnly && !conn.includePlatform) continue
        this.sendRaw(conn.socket, rawMessage)
      }
      return
    }

    if (channel.startsWith("orders:events:")) {
      const storeId = channel.slice("orders:events:".length)
      let event:
        | {
            type: "created" | "updated"
            orderId: string
            orderNumber: string
            status: string
          }
        | {
            type: "delivery_updated"
            quoteVersion: number
          }
        | {
            type: "qr_updated"
          }
        | {
            type: "customers_updated"
            customerId?: string
          }
        | {
            type: "broadcasts_updated"
            broadcastId?: string
          }
        | {
            type: "billing_updated"
            planCode?: string
            status?: string
          }
      try {
        event = JSON.parse(rawMessage)
      } catch {
        return
      }
      const conns = this.socketsByStore.get(storeId)
      if (!conns || conns.size === 0) return
      const payload =
        event.type === "delivery_updated"
          ? JSON.stringify({
              type: "store.delivery_updated",
              storeId,
              quoteVersion: event.quoteVersion,
            } satisfies WsServerFrame)
          : event.type === "qr_updated"
            ? JSON.stringify({
                type: "store.qr_updated",
                storeId,
              } satisfies WsServerFrame)
            : event.type === "customers_updated"
              ? JSON.stringify({
                  type: "store.customers_updated",
                  storeId,
                  ...(event.customerId
                    ? { customerId: event.customerId }
                    : {}),
                } satisfies WsServerFrame)
              : event.type === "broadcasts_updated"
                ? JSON.stringify({
                    type: "store.broadcasts_updated",
                    storeId,
                    ...(event.broadcastId
                      ? { broadcastId: event.broadcastId }
                      : {}),
                  } satisfies WsServerFrame)
                : event.type === "billing_updated"
              ? JSON.stringify({
                  type: "store.billing_updated",
                  storeId,
                  ...(event.planCode ? { planCode: event.planCode } : {}),
                  ...(event.status ? { status: event.status } : {}),
                } satisfies WsServerFrame)
              : JSON.stringify({
                  type: "order.changed",
                  storeId,
                  event,
                } satisfies WsServerFrame)
      for (const conn of conns) {
        this.sendRaw(conn.socket, payload)
      }
      return
    }

    if (channel.startsWith("ws:store:") && channel.endsWith(":inbox")) {
      const storeId = channel.slice("ws:store:".length, -":inbox".length)
      let parsed: unknown
      try {
        parsed = JSON.parse(rawMessage)
      } catch {
        return
      }
      if (!parsed || typeof parsed !== "object") return
      const frame = parsed as { type?: unknown; storeId?: unknown; userId?: unknown }
      if (
        frame.type !== "inbox.message.created" &&
        frame.type !== "inbox.message.status_changed" &&
        frame.type !== "inbox.message.updated" &&
        frame.type !== "inbox.conversation.updated" &&
        frame.type !== "inbox.unread_count" &&
        frame.type !== "payment.verified" &&
        frame.type !== "inbox.payment_request.updated"
      ) {
        return
      }
      if (typeof frame.storeId === "string" && frame.storeId !== storeId) {
        return
      }
      const conns = this.inboxSocketsByStore.get(storeId)
      if (!conns || conns.size === 0) return
      for (const conn of conns) {
        if (
          frame.type === "inbox.unread_count" &&
          typeof frame.userId === "string" &&
          frame.userId !== conn.userId
        ) {
          continue
        }
        this.sendRaw(conn.socket, rawMessage)
      }
      return
    }

    if (channel.startsWith("ws:store:") && channel.endsWith(":rbac")) {
      const storeId = channel.slice("ws:store:".length, -":rbac".length)
      this.onStoreRbacInvalidated?.(storeId)
      await Promise.all([
        this.revalidateStoreScope({
          storeId,
          socketsByStore: this.socketsByStore,
          authorize: this.canSubscribe,
          getMap: (conn) => conn.storeSubscriptions,
          unsubscribe: (conn) =>
            this.unsubscribeStore(conn, storeId, "access_changed"),
        }),
        this.revalidateStoreScope({
          storeId,
          socketsByStore: this.inboxSocketsByStore,
          authorize: this.canSubscribeInbox,
          getMap: (conn) => conn.inboxSubscriptions,
          unsubscribe: (conn) =>
            this.unsubscribeInbox(conn, storeId, "access_changed"),
        }),
      ])
    }
  }

  private async revalidateStoreScope(input: {
    storeId: string
    socketsByStore: Map<string, Set<WsConnection>>
    authorize: (
      userId: string,
      storeId: string,
      impersonationSessionId?: string
    ) => Promise<boolean>
    getMap: (conn: WsConnection) => Map<string, string | undefined>
    unsubscribe: (conn: WsConnection) => Promise<void>
  }): Promise<void> {
    const conns = [...(input.socketsByStore.get(input.storeId) ?? [])]
    for (const conn of conns) {
      const map = input.getMap(conn)
      if (conn.closed || !map.has(input.storeId)) continue
      const impersonationSessionId = map.get(input.storeId)
      try {
        const allowed = await input.authorize(
          conn.userId,
          input.storeId,
          impersonationSessionId
        )
        if (!allowed && !conn.closed && map.has(input.storeId)) {
          await input.unsubscribe(conn)
        }
      } catch {
        // Skip transient errors during RBAC re-check.
      }
    }
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true

    const allConns: WsConnection[] = []
    for (const userSet of this.socketsByUser.values()) {
      for (const conn of userSet) {
        allConns.push(conn)
      }
    }
    for (const conn of allConns) {
      await this.unregisterConnection(conn)
      try {
        conn.socket.close(1001, "Server shutting down")
      } catch {
        // Ignore close errors.
      }
    }

    this.channelRefs.clear()
    this.subscribedChannels.clear()
    this.socketsByUser.clear()
    this.socketsByStore.clear()
    this.inboxSocketsByStore.clear()

    if (this.subscriber) {
      const sub = this.subscriber
      this.subscriber = null
      sub.off?.("message", this.handleMessage)
      sub.off?.("ready", this.handleReady)
      sub.off?.("error", this.handleSubscriberError)
      await sub.quit().catch(() => {
        sub.disconnect()
      })
    }
  }
}
