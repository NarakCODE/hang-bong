import { createHash, timingSafeEqual } from "node:crypto"
import { performance } from "node:perf_hooks"

function sha256Digest(value: string): Buffer {
  return createHash("sha256").update(value).digest()
}

function isLoopbackAddress(ip: string): boolean {
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1"
}

export function isOperationalRequestAuthorized(
  request: { ip: string; headers: Record<string, unknown> },
  metricsToken: string | undefined,
  nodeEnv: string
): boolean {
  if (metricsToken) {
    const rawAuth = request.headers.authorization
    if (typeof rawAuth !== "string" || !rawAuth.startsWith("Bearer ")) {
      return false
    }
    const presented = rawAuth.slice("Bearer ".length).trim()
    if (!presented) return false
    return timingSafeEqual(sha256Digest(presented), sha256Digest(metricsToken))
  }
  if (nodeEnv !== "production") {
    return true
  }
  return isLoopbackAddress(request.ip) && !request.headers["x-forwarded-for"]
}

import type {
  InboxConversationItem,
  InboxMessage,
  NotificationItem,
  PublicPaymentStatusSseEvent,
  WsServerFrame,
} from "@hangbong/contracts"

import {
  MAX_SOCKETS_PER_USER,
  pureOrderEventsChannel,
  pureStoreInboxChannel,
  pureStoreRbacChannel,
  userWsChannel,
  type InboxWsFrame,
  type RedisSubscriberLike,
} from "./ws-hub-pure.js"

export const SSE_RETRY_MS = 3_000
export const SSE_HEARTBEAT_INTERVAL_MS = 25_000
export const SSE_MAX_CONNECTIONS_PER_USER = MAX_SOCKETS_PER_USER
export const SSE_STREAM_MAX_LEN = 1_000
export const SSE_STREAM_TTL_SECONDS = 3_600
export const SSE_REPLAY_LIMIT = 150
export const SSE_MAX_PENDING_WRITES = 256
export const SSE_MAX_REPLAY_BUFFER = 500
const MAX_SEEN_EVENT_KEYS = 500

const PUBLISH_INBOX_STREAM_LUA = `
local streamId = redis.call('XADD', KEYS[1], 'MAXLEN', '~', ARGV[1], '*', 'payload', ARGV[3])
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
local envelope = '{"id":"' .. streamId .. '","frame":' .. ARGV[3] .. '}'
redis.call('PUBLISH', KEYS[2], envelope)
redis.call('PUBLISH', KEYS[3], ARGV[3])
if KEYS[4] and KEYS[4] ~= '' and ARGV[4] and ARGV[4] ~= '' then
  redis.call('PUBLISH', KEYS[4], ARGV[4])
end
return streamId
`

const PLATFORM_NOTIFICATION_TYPES = new Set<string>([
  "kyc.submitted",
  "system.announcement",
])

export type InboxRealtimeFrame =
  | InboxWsFrame
  | Extract<WsServerFrame, { type: "inbox.unread_count" }>

export type SseOutgoingMessage = {
  id?: string
  event?: string
  data: unknown
  retry?: number
}

export type SseSink = {
  readonly isConnected: boolean
  send(message: SseOutgoingMessage): Promise<void>
  close(): void
  destroy?(): void
}

export type RedisStreamPublisherLike = {
  publish(channel: string, message: string): Promise<unknown>
  xadd?(...args: unknown[]): Promise<unknown>
  expire?(key: string, seconds: number): Promise<unknown>
  eval?(script: string, numKeys: number, ...args: string[]): Promise<unknown>
}

export type RedisStreamReaderLike = {
  xrange(
    key: string,
    start: string,
    end: string,
    ...args: unknown[]
  ): Promise<Array<[string, string[]]>>
}

export type StoreInboxRecoveryResult = {
  messages: InboxMessage[]
  conversations: InboxConversationItem[]
  unreadTotal: number
  latestSeq: number
  truncated: boolean
}

export type StoreInboxSnapshot = {
  unreadTotal: number
  latestSeq: number
}

export type RealtimeHubDeps = {
  createSubscriber: () => RedisSubscriberLike
  readStreamRange?: (
    key: string,
    start: string,
    end: string,
    count: number
  ) => Promise<Array<[string, string[]]>>
  canSubscribeStoreOrders: (
    userId: string,
    storeId: string,
    impersonationSessionId?: string
  ) => Promise<boolean>
  canSubscribeStoreInbox: (
    userId: string,
    storeId: string,
    impersonationSessionId?: string
  ) => Promise<boolean>
  getStoreInboxSnapshot: (
    storeId: string,
    userId: string
  ) => Promise<StoreInboxSnapshot>
  recoverStoreInbox: (input: {
    storeId: string
    userId: string
    afterSeq: number
    limit?: number
  }) => Promise<StoreInboxRecoveryResult>
  getUserNotificationSummary?: (
    userId: string,
    options: { includePlatform: boolean }
  ) => Promise<{ latestSeq: number; unreadCount: number }>
  onStoreRbacInvalidated?: (storeId: string) => void
  onSessionRevoked?: (userId: string) => void
  maxConnectionsPerUser?: number
}

type InboxSubscriptionState = {
  impersonationSessionId?: string
  buffering: boolean
  bufferOverflow: boolean
  buffer: Array<{ streamId?: string; frame: InboxRealtimeFrame }>
  lastSentStreamId: string | null
}

export type RealtimeClient = {
  id: string
  sink: SseSink
  userId: string | null
  sessionVersion: number
  includePlatform: boolean
  inboxSubscriptions: Map<string, InboxSubscriptionState>
  orderSubscriptions: Map<string, string | undefined>
  paySubscriptions: Set<string>
  seenEventKeys: string[]
  seenEventKeySet: Set<string>
  pendingWrites: number
  writeChain: Promise<void>
  closed: boolean
}

export function sseStoreInboxChannel(storeId: string): string {
  return `sse:store:${storeId}:inbox`
}

export function sseStoreInboxStreamKey(storeId: string): string {
  return `sse:store:${storeId}:log`
}

export function ssePublicPayChannel(publicToken: string): string {
  return `sse:pay:${publicToken}`
}

export function parseRedisStreamId(id: string): [bigint, bigint] | null {
  const match = /^(\d+)-(\d+)$/.exec(id.trim())
  if (!match) return null
  try {
    return [BigInt(match[1]!), BigInt(match[2]!)]
  } catch {
    return null
  }
}

export function compareRedisStreamIds(a: string, b: string): number {
  const pa = parseRedisStreamId(a)
  const pb = parseRedisStreamId(b)
  if (!pa || !pb) return a.localeCompare(b)
  if (pa[0] !== pb[0]) return pa[0] < pb[0] ? -1 : 1
  if (pa[1] !== pb[1]) return pa[1] < pb[1] ? -1 : 1
  return 0
}

function isPlatformOnlyNotification(parsed: unknown): boolean {
  if (!parsed || typeof parsed !== "object") return false
  const frame = parsed as { type?: unknown; notification?: unknown }
  if (frame.type !== "notification.created") return false
  if (!frame.notification || typeof frame.notification !== "object") return false
  const n = frame.notification as { storeId?: unknown; type?: unknown }
  return (
    n.storeId === null &&
    typeof n.type === "string" &&
    PLATFORM_NOTIFICATION_TYPES.has(n.type)
  )
}

function isInboxRealtimeFrame(parsed: unknown): parsed is InboxRealtimeFrame {
  if (!parsed || typeof parsed !== "object") return false
  const type = (parsed as { type?: unknown }).type
  return (
    type === "inbox.message.created" ||
    type === "inbox.message.status_changed" ||
    type === "inbox.message.updated" ||
    type === "inbox.conversation.updated" ||
    type === "inbox.unread_count" ||
    type === "payment.verified" ||
    type === "inbox.payment_request.updated" ||
    type === "channel.connection.updated" ||
    type === "live.comment.captured" ||
    type === "live.session.updated"
  )
}

export function toPublicPaymentStatusEvent(
  frame: InboxRealtimeFrame
): Extract<PublicPaymentStatusSseEvent, { type: "payment.status_changed" }> | null {
  if (
    frame.type !== "payment.verified" &&
    frame.type !== "inbox.payment_request.updated"
  ) {
    return null
  }
  const pr = frame.paymentRequest
  return {
    type: "payment.status_changed",
    publicToken: pr.publicToken,
    status: pr.status,
    verifiedAt: pr.verifiedAt,
    verificationSource: pr.verificationSource,
    providerTxRef: pr.providerTxRef,
    updatedAt: pr.updatedAt,
  }
}

export async function publishInboxRealtimeWith(
  storeId: string,
  frame: InboxRealtimeFrame,
  redisClient: RedisStreamPublisherLike
): Promise<string | null> {
  const frameJson = JSON.stringify(frame)
  const streamKey = sseStoreInboxStreamKey(storeId)
  const sseChannel = sseStoreInboxChannel(storeId)
  const wsChannel = pureStoreInboxChannel(storeId)
  const publicPayEvent = toPublicPaymentStatusEvent(frame)
  const payChannel = publicPayEvent
    ? ssePublicPayChannel(publicPayEvent.publicToken)
    : ""
  const payPayload = publicPayEvent ? JSON.stringify(publicPayEvent) : ""

  if (typeof redisClient.eval === "function") {
    try {
      const streamId = await redisClient.eval(
        PUBLISH_INBOX_STREAM_LUA,
        4,
        streamKey,
        sseChannel,
        wsChannel,
        payChannel,
        String(SSE_STREAM_MAX_LEN),
        String(SSE_STREAM_TTL_SECONDS),
        frameJson,
        payPayload
      )
      if (typeof streamId === "string" && streamId.length > 0) {
        return streamId
      }
    } catch {
      // Fall back to non-Lua pipeline below if Redis test stub omits eval.
    }
  }

  let streamId: string | null = null

  if (typeof redisClient.xadd === "function") {
    try {
      const added = await redisClient.xadd(
        streamKey,
        "MAXLEN",
        "~",
        String(SSE_STREAM_MAX_LEN),
        "*",
        "payload",
        frameJson
      )
      if (typeof added === "string" && added.length > 0) {
        streamId = added
      }
      if (typeof redisClient.expire === "function") {
        await redisClient.expire(streamKey, SSE_STREAM_TTL_SECONDS).catch(() => {})
      }
    } catch {
      streamId = null
    }
  }

  const sseEnvelope = JSON.stringify({
    ...(streamId ? { id: streamId } : {}),
    frame,
  })

  const tasks: Array<Promise<unknown>> = [
    redisClient.publish(sseChannel, sseEnvelope),
    redisClient.publish(wsChannel, frameJson),
  ]

  if (payChannel && payPayload) {
    tasks.push(redisClient.publish(payChannel, payPayload))
  }

  await Promise.allSettled(tasks)
  return streamId
}

export function publishUserNotificationsWith(
  items: NotificationItem[],
  publishFn: (channel: string, payload: string) => unknown
): void {
  for (const item of items) {
    publishFn(
      userWsChannel(item.userId),
      JSON.stringify({ type: "notification.created", notification: item })
    )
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

let sseClientSeq = 0

export type SubscriberStatus =
  | "idle"
  | "connecting"
  | "ready"
  | "reconnecting"
  | "closed"

export type RealtimeHubStats = {
  connectedClients: number
  userClients: number
  inboxSubscriptions: number
  orderSubscriptions: number
  paySubscriptions: number
  activeChannels: number
  subscriberStatus: SubscriberStatus
  eventsDelivered: number
  eventsDeduplicated: number
  slowConsumersShed: number
  replayStreamHits: number
  replayStreamEvents: number
  replayDbFallbacks: number
  replayBufferOverflows: number
  rbacRevocations: number
  sessionRevocations: number
  unreadRefreshes: number
  subscriberErrors: number
  subscriberReconnects: number
}

export type SseAlert = {
  alert:
    | "sse_subscriber_unhealthy"
    | "sse_subscriber_errors"
    | "sse_slow_consumer_shed_spike"
    | "sse_replay_overflow"
    | "sse_event_loop_saturated"
    | "sse_memory_high"
  severity: "warning" | "critical"
  message: string
  value: number
}

export function evaluateSseHealthAlerts(
  stats: RealtimeHubStats,
  options?: {
    previous?: RealtimeHubStats | null
    elu?: number
    rssMb?: number
    memoryWarnMb?: number
  }
): SseAlert[] {
  const alerts: SseAlert[] = []
  const prev = options?.previous ?? null
  const elu = options?.elu ?? performance.eventLoopUtilization().utilization
  const rssMb =
    options?.rssMb ?? process.memoryUsage().rss / (1024 * 1024)
  const memoryWarnMb = options?.memoryWarnMb ?? 400

  if (stats.connectedClients > 0 && stats.subscriberStatus !== "ready") {
    alerts.push({
      alert: "sse_subscriber_unhealthy",
      severity: "critical",
      message: `Redis SSE subscriber is ${stats.subscriberStatus} with ${stats.connectedClients} active clients`,
      value: stats.connectedClients,
    })
  }

  const subErrorDelta = prev
    ? Math.max(0, stats.subscriberErrors - prev.subscriberErrors)
    : stats.subscriberErrors
  if (subErrorDelta > 0) {
    alerts.push({
      alert: "sse_subscriber_errors",
      severity: "warning",
      message: `Redis SSE subscriber recorded ${subErrorDelta} error(s) in monitoring interval`,
      value: subErrorDelta,
    })
  }

  const shedDelta = prev
    ? Math.max(0, stats.slowConsumersShed - prev.slowConsumersShed)
    : 0
  if (shedDelta >= 10) {
    alerts.push({
      alert: "sse_slow_consumer_shed_spike",
      severity: "warning",
      message: `Shed ${shedDelta} slow SSE consumers in monitoring interval`,
      value: shedDelta,
    })
  }

  const overflowDelta = prev
    ? Math.max(0, stats.replayBufferOverflows - prev.replayBufferOverflows)
    : stats.replayBufferOverflows
  if (overflowDelta > 0) {
    alerts.push({
      alert: "sse_replay_overflow",
      severity: "warning",
      message: `Startup SSE replay buffer overflowed ${overflowDelta} time(s)`,
      value: overflowDelta,
    })
  }

  if (elu >= 0.85) {
    alerts.push({
      alert: "sse_event_loop_saturated",
      severity: elu >= 0.95 ? "critical" : "warning",
      message: `API event loop utilization high at ${(elu * 100).toFixed(1)}%`,
      value: Math.round(elu * 1000) / 10,
    })
  }

  if (rssMb >= memoryWarnMb) {
    alerts.push({
      alert: "sse_memory_high",
      severity: "warning",
      message: `API RSS memory ${rssMb.toFixed(1)} MB reached warning threshold ${memoryWarnMb} MB`,
      value: Math.round(rssMb * 10) / 10,
    })
  }

  return alerts
}

export function formatRealtimePrometheusMetrics(
  stats: RealtimeHubStats,
  options?: { memoryWarnMb?: number }
): string {
  const mem = process.memoryUsage()
  const cpu = process.cpuUsage()
  const elu = performance.eventLoopUtilization().utilization
  const subReady = stats.subscriberStatus === "ready" ? 1 : 0
  const activeAlerts = new Set(
    evaluateSseHealthAlerts(stats, {
      elu,
      rssMb: mem.rss / (1024 * 1024),
      memoryWarnMb: options?.memoryWarnMb,
    }).map((a) => a.alert)
  )
  const alertNames = [
    "sse_subscriber_unhealthy",
    "sse_subscriber_errors",
    "sse_slow_consumer_shed_spike",
    "sse_replay_overflow",
    "sse_event_loop_saturated",
    "sse_memory_high",
  ] as const
  return [
    "# HELP hangbong_sse_clients_active Number of currently connected SSE clients",
    "# TYPE hangbong_sse_clients_active gauge",
    `hangbong_sse_clients_active ${stats.connectedClients}`,
    "# HELP hangbong_sse_subscriptions_active Active SSE channel subscriptions by scope",
    "# TYPE hangbong_sse_subscriptions_active gauge",
    `hangbong_sse_subscriptions_active{scope="inbox"} ${stats.inboxSubscriptions}`,
    `hangbong_sse_subscriptions_active{scope="order"} ${stats.orderSubscriptions}`,
    `hangbong_sse_subscriptions_active{scope="pay"} ${stats.paySubscriptions}`,
    "# HELP hangbong_sse_redis_channels_active Active reference-counted Redis pub/sub channels",
    "# TYPE hangbong_sse_redis_channels_active gauge",
    `hangbong_sse_redis_channels_active ${stats.activeChannels}`,
    "# HELP hangbong_sse_redis_subscriber_ready Whether Redis pub/sub subscriber is ready (1) or not (0)",
    "# TYPE hangbong_sse_redis_subscriber_ready gauge",
    `hangbong_sse_redis_subscriber_ready ${subReady}`,
    "# HELP hangbong_sse_events_delivered_total Total SSE events delivered to clients",
    "# TYPE hangbong_sse_events_delivered_total counter",
    `hangbong_sse_events_delivered_total ${stats.eventsDelivered}`,
    "# HELP hangbong_sse_events_deduplicated_total Total duplicate SSE events dropped",
    "# TYPE hangbong_sse_events_deduplicated_total counter",
    `hangbong_sse_events_deduplicated_total ${stats.eventsDeduplicated}`,
    "# HELP hangbong_sse_slow_consumers_shed_total Slow SSE consumers disconnected on backpressure",
    "# TYPE hangbong_sse_slow_consumers_shed_total counter",
    `hangbong_sse_slow_consumers_shed_total ${stats.slowConsumersShed}`,
    "# HELP hangbong_sse_replay_total SSE reconnect recovery executions by source",
    "# TYPE hangbong_sse_replay_total counter",
    `hangbong_sse_replay_total{source="stream"} ${stats.replayStreamHits}`,
    `hangbong_sse_replay_total{source="db"} ${stats.replayDbFallbacks}`,
    `hangbong_sse_replay_total{source="overflow"} ${stats.replayBufferOverflows}`,
    "# HELP hangbong_sse_replay_stream_events_total Total events replayed from Redis Streams",
    "# TYPE hangbong_sse_replay_stream_events_total counter",
    `hangbong_sse_replay_stream_events_total ${stats.replayStreamEvents}`,
    "# HELP hangbong_sse_revocations_total Access and session revocations enforced on live SSE streams",
    "# TYPE hangbong_sse_revocations_total counter",
    `hangbong_sse_revocations_total{type="rbac"} ${stats.rbacRevocations}`,
    `hangbong_sse_revocations_total{type="session"} ${stats.sessionRevocations}`,
    "# HELP hangbong_sse_unread_refreshes_total Unread count snapshot queries executed",
    "# TYPE hangbong_sse_unread_refreshes_total counter",
    `hangbong_sse_unread_refreshes_total ${stats.unreadRefreshes}`,
    "# HELP hangbong_sse_redis_subscriber_events_total Redis subscriber errors and reconnects",
    "# TYPE hangbong_sse_redis_subscriber_events_total counter",
    `hangbong_sse_redis_subscriber_events_total{event="error"} ${stats.subscriberErrors}`,
    `hangbong_sse_redis_subscriber_events_total{event="reconnect"} ${stats.subscriberReconnects}`,
    "# HELP hangbong_process_resident_memory_bytes Resident set size in bytes",
    "# TYPE hangbong_process_resident_memory_bytes gauge",
    `hangbong_process_resident_memory_bytes ${mem.rss}`,
    "# HELP hangbong_process_heap_used_bytes V8 heap used in bytes",
    "# TYPE hangbong_process_heap_used_bytes gauge",
    `hangbong_process_heap_used_bytes ${mem.heapUsed}`,
    "# HELP hangbong_process_cpu_seconds_total Total user and system CPU time spent in seconds",
    "# TYPE hangbong_process_cpu_seconds_total counter",
    `hangbong_process_cpu_seconds_total ${((cpu.user + cpu.system) / 1_000_000).toFixed(6)}`,
    "# HELP hangbong_nodejs_eventloop_utilization Event loop utilization ratio (0..1)",
    "# TYPE hangbong_nodejs_eventloop_utilization gauge",
    `hangbong_nodejs_eventloop_utilization ${elu.toFixed(6)}`,
    "# HELP hangbong_process_uptime_seconds Process uptime in seconds",
    "# TYPE hangbong_process_uptime_seconds gauge",
    `hangbong_process_uptime_seconds ${Math.floor(process.uptime())}`,
    "# HELP hangbong_sse_alerts_active Active operational health alerts (1=firing, 0=ok)",
    "# TYPE hangbong_sse_alerts_active gauge",
    ...alertNames.map(
      (name) =>
        `hangbong_sse_alerts_active{alert="${name}"} ${activeAlerts.has(name) ? 1 : 0}`
    ),
  ].join("\n") + "\n"
}

export class RealtimeHub {
  private readonly deps: RealtimeHubDeps
  private readonly maxConnectionsPerUser: number
  private subscriber: RedisSubscriberLike | null = null
  private subscriberStatus: SubscriberStatus = "idle"
  private hasBeenReady = false
  private closed = false

  private eventsDelivered = 0
  private eventsDeduplicated = 0
  private slowConsumersShed = 0
  private replayStreamHits = 0
  private replayStreamEvents = 0
  private replayDbFallbacks = 0
  private replayBufferOverflows = 0
  private rbacRevocations = 0
  private sessionRevocations = 0
  private unreadRefreshes = 0
  private subscriberErrors = 0
  private subscriberReconnects = 0

  private readonly channelRefs = new Map<string, number>()
  private readonly subscribedChannels = new Set<string>()
  private readonly channelOps = new Map<string, Promise<void>>()

  private readonly clientsByUser = new Map<string, Set<RealtimeClient>>()
  private readonly inboxClientsByStore = new Map<string, Set<RealtimeClient>>()
  private readonly orderClientsByStore = new Map<string, Set<RealtimeClient>>()
  private readonly payClientsByToken = new Map<string, Set<RealtimeClient>>()
  private readonly pendingUnreadRefreshes = new Map<string, Promise<void>>()
  private readonly dirtyUnreadKeys = new Set<string>()

  private readonly handleMessage = (channel: unknown, rawMessage: unknown) => {
    if (typeof channel !== "string" || typeof rawMessage !== "string") return
    void this.onRedisMessage(channel, rawMessage)
  }

  private readonly handleReady = () => {
    if (this.closed || !this.subscriber) return
    this.subscriberStatus = "ready"
    if (this.hasBeenReady) {
      this.subscriberReconnects += 1
    }
    this.hasBeenReady = true
    const channels = [...this.channelRefs.entries()]
      .filter(([, count]) => count > 0)
      .map(([channel]) => channel)
    if (channels.length === 0) return
    void this.subscriber
      .subscribe(...channels)
      .then(() => {
        for (const ch of channels) this.subscribedChannels.add(ch)
      })
      .catch(() => {})
  }

  private readonly handleSubscriberError = () => {
    this.subscriberErrors += 1
    if (!this.closed) {
      this.subscriberStatus = "reconnecting"
    }
  }

  constructor(deps: RealtimeHubDeps) {
    this.deps = deps
    this.maxConnectionsPerUser =
      deps.maxConnectionsPerUser ?? SSE_MAX_CONNECTIONS_PER_USER
  }

  getChannelRefCount(channel: string): number {
    return this.channelRefs.get(channel) ?? 0
  }

  getUserClientCount(userId: string): number {
    return this.clientsByUser.get(userId)?.size ?? 0
  }

  getInboxClientCount(storeId: string): number {
    return this.inboxClientsByStore.get(storeId)?.size ?? 0
  }

  getOrderClientCount(storeId: string): number {
    return this.orderClientsByStore.get(storeId)?.size ?? 0
  }

  getPayClientCount(publicToken: string): number {
    return this.payClientsByToken.get(publicToken)?.size ?? 0
  }

  getStats(): RealtimeHubStats {
    const distinctClients = new Set<RealtimeClient>()
    for (const set of this.clientsByUser.values()) {
      for (const client of set) distinctClients.add(client)
    }
    let inboxSubscriptions = 0
    for (const set of this.inboxClientsByStore.values()) {
      inboxSubscriptions += set.size
    }
    let orderSubscriptions = 0
    for (const set of this.orderClientsByStore.values()) {
      orderSubscriptions += set.size
    }
    let paySubscriptions = 0
    for (const set of this.payClientsByToken.values()) {
      for (const client of set) distinctClients.add(client)
      paySubscriptions += set.size
    }
    return {
      connectedClients: distinctClients.size,
      userClients: [...this.clientsByUser.values()].reduce(
        (sum, set) => sum + set.size,
        0
      ),
      inboxSubscriptions,
      orderSubscriptions,
      paySubscriptions,
      activeChannels: this.channelRefs.size,
      subscriberStatus: this.subscriberStatus,
      eventsDelivered: this.eventsDelivered,
      eventsDeduplicated: this.eventsDeduplicated,
      slowConsumersShed: this.slowConsumersShed,
      replayStreamHits: this.replayStreamHits,
      replayStreamEvents: this.replayStreamEvents,
      replayDbFallbacks: this.replayDbFallbacks,
      replayBufferOverflows: this.replayBufferOverflows,
      rbacRevocations: this.rbacRevocations,
      sessionRevocations: this.sessionRevocations,
      unreadRefreshes: this.unreadRefreshes,
      subscriberErrors: this.subscriberErrors,
      subscriberReconnects: this.subscriberReconnects,
    }
  }

  private getOrCreateSubscriber(): RedisSubscriberLike {
    if (this.subscriber) return this.subscriber
    this.subscriberStatus = "connecting"
    const sub = this.deps.createSubscriber()
    sub.on("message", this.handleMessage)
    sub.on("ready", this.handleReady)
    sub.on("error", this.handleSubscriberError)
    this.subscriber = sub
    return sub
  }

  private queueChannelOp(channel: string, op: () => Promise<void>): Promise<void> {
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
        if (!this.closed && this.subscriberStatus === "connecting") {
          this.subscriberStatus = "ready"
        }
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

  private rememberSeenKey(client: RealtimeClient, key: string): boolean {
    if (client.seenEventKeySet.has(key)) return false
    client.seenEventKeySet.add(key)
    client.seenEventKeys.push(key)
    if (client.seenEventKeys.length > MAX_SEEN_EVENT_KEYS) {
      const oldest = client.seenEventKeys.shift()
      if (oldest !== undefined) client.seenEventKeySet.delete(oldest)
    }
    return true
  }

  sendEvent(client: RealtimeClient, message: SseOutgoingMessage): void {
    this.queueSend(client, message)
  }

  private queueSend(client: RealtimeClient, message: SseOutgoingMessage): void {
    if (client.closed || !client.sink.isConnected) return
    if (client.pendingWrites >= SSE_MAX_PENDING_WRITES) {
      // Shed slow consumer immediately to prevent unbounded TCP/stream buffer growth; client recovers via Last-Event-ID.
      this.slowConsumersShed += 1
      void this.unregisterClient(client).finally(() => {
        if (client.sink.destroy) {
          client.sink.destroy()
        } else {
          client.sink.close()
        }
      })
      return
    }
    client.pendingWrites += 1
    client.writeChain = client.writeChain
      .then(async () => {
        if (client.closed || !client.sink.isConnected) return
        await client.sink.send(message)
        this.eventsDelivered += 1
      })
      .catch(() => {
        void this.unregisterClient(client)
      })
      .finally(() => {
        client.pendingWrites = Math.max(0, client.pendingWrites - 1)
      })
  }

  async registerUserClient(input: {
    sink: SseSink
    userId: string
    sessionVersion: number
    includePlatform?: boolean
  }): Promise<RealtimeClient> {
    if (this.closed) {
      input.sink.close()
      throw new Error("RealtimeHub is closed")
    }

    sseClientSeq += 1
    const client: RealtimeClient = {
      id: `sse-${sseClientSeq}`,
      sink: input.sink,
      userId: input.userId,
      sessionVersion: input.sessionVersion,
      includePlatform: input.includePlatform ?? false,
      inboxSubscriptions: new Map(),
      orderSubscriptions: new Map(),
      paySubscriptions: new Set(),
      seenEventKeys: [],
      seenEventKeySet: new Set(),
      pendingWrites: 0,
      writeChain: Promise.resolve(),
      closed: false,
    }

    await this.retainChannel(userWsChannel(input.userId))

    let userSet = this.clientsByUser.get(input.userId)
    if (!userSet) {
      userSet = new Set()
      this.clientsByUser.set(input.userId, userSet)
    }
    while (userSet.size >= this.maxConnectionsPerUser) {
      const oldest = userSet.values().next().value
      if (!oldest) break
      await this.unregisterClient(oldest)
      oldest.sink.close()
    }

    userSet = this.clientsByUser.get(input.userId)
    if (!userSet) {
      userSet = new Set()
      this.clientsByUser.set(input.userId, userSet)
    }
    userSet.add(client)
    return client
  }

  async registerPublicPayClient(
    sink: SseSink,
    publicToken: string
  ): Promise<RealtimeClient> {
    if (this.closed) {
      sink.close()
      throw new Error("RealtimeHub is closed")
    }

    sseClientSeq += 1
    const client: RealtimeClient = {
      id: `sse-pay-${sseClientSeq}`,
      sink,
      userId: null,
      sessionVersion: 0,
      includePlatform: false,
      inboxSubscriptions: new Map(),
      orderSubscriptions: new Map(),
      paySubscriptions: new Set([publicToken]),
      seenEventKeys: [],
      seenEventKeySet: new Set(),
      pendingWrites: 0,
      writeChain: Promise.resolve(),
      closed: false,
    }

    let set = this.payClientsByToken.get(publicToken)
    if (!set) {
      set = new Set()
      this.payClientsByToken.set(publicToken, set)
    }
    set.add(client)

    await this.retainChannel(ssePublicPayChannel(publicToken))
    return client
  }

  async subscribeStoreOrders(
    client: RealtimeClient,
    storeId: string,
    impersonationSessionId?: string
  ): Promise<boolean> {
    if (client.closed || !client.userId) return false
    let allowed = false
    try {
      allowed = await this.deps.canSubscribeStoreOrders(
        client.userId,
        storeId,
        impersonationSessionId
      )
    } catch {
      allowed = false
    }
    if (client.closed || !allowed) return false

    const had = client.orderSubscriptions.has(storeId)
    client.orderSubscriptions.set(storeId, impersonationSessionId)
    if (!had) {
      let set = this.orderClientsByStore.get(storeId)
      if (!set) {
        set = new Set()
        this.orderClientsByStore.set(storeId, set)
      }
      set.add(client)
      await Promise.all([
        this.retainChannel(pureOrderEventsChannel(storeId)),
        this.retainChannel(pureStoreRbacChannel(storeId)),
      ])
    }
    if (!client.closed) {
      this.queueSend(client, {
        event: "store.subscribed",
        data: { type: "store.subscribed", storeId },
      })
    }
    return true
  }

  async subscribeStoreInbox(
    client: RealtimeClient,
    storeId: string,
    options?: {
      impersonationSessionId?: string
      lastEventId?: string | null
      afterSeq?: number
    }
  ): Promise<boolean> {
    if (client.closed || !client.userId) return false
    const userId = client.userId
    let allowed = false
    try {
      allowed = await this.deps.canSubscribeStoreInbox(
        userId,
        storeId,
        options?.impersonationSessionId
      )
    } catch {
      allowed = false
    }
    if (client.closed || !allowed) return false

    const subState: InboxSubscriptionState = {
      impersonationSessionId: options?.impersonationSessionId,
      buffering: true,
      bufferOverflow: false,
      buffer: [],
      lastSentStreamId: null,
    }

    const had = client.inboxSubscriptions.has(storeId)
    client.inboxSubscriptions.set(storeId, subState)
    if (!had) {
      let set = this.inboxClientsByStore.get(storeId)
      if (!set) {
        set = new Set()
        this.inboxClientsByStore.set(storeId, set)
      }
      set.add(client)
      await Promise.all([
        this.retainChannel(sseStoreInboxChannel(storeId)),
        this.retainChannel(pureStoreRbacChannel(storeId)),
      ])
    }

    if (client.closed) return false

    let snapshot: StoreInboxSnapshot | null = null
    let lastReplayedStreamId: string | null = null
    let streamRecovered = false

    const rawLastEventId = options?.lastEventId?.trim() || null
    const parsedStreamId = rawLastEventId ? parseRedisStreamId(rawLastEventId) : null

    if (parsedStreamId && rawLastEventId && this.deps.readStreamRange) {
      try {
        const streamKey = sseStoreInboxStreamKey(storeId)
        const [headEntries, missedEntries] = await Promise.all([
          this.deps.readStreamRange(streamKey, "-", "+", 1),
          this.deps.readStreamRange(
            streamKey,
            `(${rawLastEventId}`,
            "+",
            SSE_REPLAY_LIMIT + 1
          ),
        ])
        const earliestId = headEntries[0]?.[0]
        const coversWindow =
          typeof earliestId === "string" &&
          compareRedisStreamIds(earliestId, rawLastEventId) <= 0
        if (coversWindow && missedEntries.length <= SSE_REPLAY_LIMIT) {
          streamRecovered = true
          this.replayStreamHits += 1
          for (const [entryId, fields] of missedEntries) {
            const payload = extractStreamPayload(fields)
            if (!payload) continue
            let parsed: unknown
            try {
              parsed = JSON.parse(payload)
            } catch {
              continue
            }
            if (!isInboxRealtimeFrame(parsed)) continue
            if (
              this.deliverInboxFrame(client, storeId, subState, parsed, entryId)
            ) {
              this.replayStreamEvents += 1
            }
            lastReplayedStreamId = entryId
          }
        }
      } catch {
        streamRecovered = false
      }
    }

    if (!streamRecovered) {
      if (options?.afterSeq !== undefined) {
        try {
          const recovered = await this.deps.recoverStoreInbox({
            storeId,
            userId,
            afterSeq: options.afterSeq,
            limit: 100,
          })
          this.replayDbFallbacks += 1
          snapshot = {
            unreadTotal: recovered.unreadTotal,
            latestSeq: recovered.latestSeq,
          }
          for (const conv of recovered.conversations) {
            this.deliverInboxFrame(client, storeId, subState, {
              type: "inbox.conversation.updated",
              storeId,
              conversation: conv,
            })
          }
          for (const message of recovered.messages) {
            this.deliverInboxFrame(client, storeId, subState, {
              type: "inbox.message.created",
              storeId,
              conversationId: message.conversationId,
              message,
            })
          }
          if (recovered.truncated) {
            this.queueSend(client, {
              event: "inbox.resync_required",
              data: {
                type: "inbox.resync_required",
                storeId,
                reason: "history_truncated",
              },
            })
          }
        } catch {
          // Fall through to snapshot / resync below.
        }
      } else if (rawLastEventId) {
        this.queueSend(client, {
          event: "inbox.resync_required",
          data: {
            type: "inbox.resync_required",
            storeId,
            reason: "replay_window_expired",
          },
        })
      }
    }

    if (!snapshot) {
      try {
        snapshot = await this.deps.getStoreInboxSnapshot(storeId, userId)
      } catch {
        snapshot = { unreadTotal: 0, latestSeq: 0 }
      }
    }

    if (client.closed) return false

    this.queueSend(client, {
      event: "inbox.connected",
      retry: SSE_RETRY_MS,
      data: {
        type: "inbox.connected",
        storeId,
        unreadTotal: snapshot.unreadTotal,
        latestSeq: snapshot.latestSeq,
        serverTime: new Date().toISOString(),
      },
    })

    subState.buffering = false
    const buffered = subState.buffer.splice(0, subState.buffer.length)
    if (subState.bufferOverflow) {
      this.replayBufferOverflows += 1
      this.queueSend(client, {
        event: "inbox.resync_required",
        data: {
          type: "inbox.resync_required",
          storeId,
          reason: "replay_buffer_overflow",
        },
      })
    } else {
      for (const item of buffered) {
        if (
          item.streamId &&
          lastReplayedStreamId &&
          compareRedisStreamIds(item.streamId, lastReplayedStreamId) <= 0
        ) {
          continue
        }
        this.deliverInboxFrame(client, storeId, subState, item.frame, item.streamId)
      }
    }

    return true
  }

  private deliverInboxFrame(
    client: RealtimeClient,
    storeId: string,
    subState: InboxSubscriptionState,
    frame: InboxRealtimeFrame,
    streamId?: string
  ): boolean {
    if (client.closed) return false
    if (
      frame.type === "inbox.unread_count" &&
      frame.userId &&
      frame.userId !== client.userId
    ) {
      return false
    }
    if (
      streamId &&
      subState.lastSentStreamId &&
      compareRedisStreamIds(streamId, subState.lastSentStreamId) <= 0
    ) {
      this.eventsDeduplicated += 1
      return false
    }
    if (frame.type === "inbox.message.created") {
      if (!this.rememberSeenKey(client, `msg:${storeId}:${frame.message.id}`)) {
        this.eventsDeduplicated += 1
        if (streamId) subState.lastSentStreamId = streamId
        return false
      }
    }
    if (streamId) {
      subState.lastSentStreamId = streamId
    }
    this.queueSend(client, {
      ...(streamId ? { id: streamId } : {}),
      event: frame.type,
      data: frame,
    })
    return true
  }

  private scheduleUnreadRefresh(storeId: string, userId: string): void {
    const key = `${storeId}:${userId}`
    if (this.pendingUnreadRefreshes.has(key)) {
      this.dirtyUnreadKeys.add(key)
      return
    }
    const task = (async () => {
      try {
        do {
          this.dirtyUnreadKeys.delete(key)
          this.unreadRefreshes += 1
          const snapshot = await this.deps.getStoreInboxSnapshot(storeId, userId)
          if (this.closed) return
          const clients = this.inboxClientsByStore.get(storeId)
          if (!clients) continue
          const event: InboxRealtimeFrame = {
            type: "inbox.unread_count",
            storeId,
            userId,
            unreadTotal: snapshot.unreadTotal,
          }
          for (const client of clients) {
            if (client.closed || client.userId !== userId) continue
            const sub = client.inboxSubscriptions.get(storeId)
            if (!sub) continue
            if (sub.buffering) {
              if (sub.buffer.length < SSE_MAX_REPLAY_BUFFER) {
                sub.buffer.push({ frame: event })
              } else {
                sub.bufferOverflow = true
              }
            } else {
              this.deliverInboxFrame(client, storeId, sub, event)
            }
          }
        } while (this.dirtyUnreadKeys.has(key) && !this.closed)
      } catch {
        // Ignore transient DB errors during unread push.
      } finally {
        this.dirtyUnreadKeys.delete(key)
        this.pendingUnreadRefreshes.delete(key)
      }
    })()
    this.pendingUnreadRefreshes.set(key, task)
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
      if (!parsed || typeof parsed !== "object") return
      const eventType = (parsed as { type?: unknown }).type
      if (typeof eventType !== "string") return

      if (
        eventType === "session.revoked" &&
        typeof (parsed as { minSessionVersion?: unknown }).minSessionVersion ===
          "number"
      ) {
        const minVersion = (parsed as { minSessionVersion: number })
          .minSessionVersion
        this.deps.onSessionRevoked?.(userId)
        const clients = [...(this.clientsByUser.get(userId) ?? [])]
        for (const client of clients) {
          if (client.sessionVersion < minVersion) {
            this.sessionRevocations += 1
            this.queueSend(client, {
              event: "session.revoked",
              data: { type: "session.revoked", minSessionVersion: minVersion },
            })
            await client.writeChain.catch(() => {})
            await this.unregisterClient(client)
            client.sink.close()
          }
        }
        return
      }

      const platformOnly = isPlatformOnlyNotification(parsed)
      const notificationId =
        eventType === "notification.created" &&
        parsed &&
        typeof (parsed as { notification?: { id?: unknown } }).notification
          ?.id === "string"
          ? (parsed as { notification: { id: string } }).notification.id
          : null
      const clients = this.clientsByUser.get(userId)
      if (!clients) return
      for (const client of clients) {
        if (platformOnly && !client.includePlatform) continue
        if (
          notificationId &&
          !this.rememberSeenKey(client, `notif:${notificationId}`)
        ) {
          this.eventsDeduplicated += 1
          continue
        }
        this.queueSend(client, { event: eventType, data: parsed })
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
      const clients = this.orderClientsByStore.get(storeId)
      if (!clients || clients.size === 0) return
      if (event.type === "delivery_updated") {
        const frame = {
          type: "store.delivery_updated" as const,
          storeId,
          quoteVersion: event.quoteVersion,
        }
        for (const client of clients) {
          this.queueSend(client, { event: "store.delivery_updated", data: frame })
        }
        return
      }
      if (event.type === "qr_updated") {
        const frame = {
          type: "store.qr_updated" as const,
          storeId,
        }
        for (const client of clients) {
          this.queueSend(client, { event: "store.qr_updated", data: frame })
        }
        return
      }
      if (event.type === "customers_updated") {
        const frame = {
          type: "store.customers_updated" as const,
          storeId,
          ...(event.customerId ? { customerId: event.customerId } : {}),
        }
        for (const client of clients) {
          this.queueSend(client, {
            event: "store.customers_updated",
            data: frame,
          })
        }
        return
      }
      if (event.type === "broadcasts_updated") {
        const frame = {
          type: "store.broadcasts_updated" as const,
          storeId,
          ...(event.broadcastId ? { broadcastId: event.broadcastId } : {}),
        }
        for (const client of clients) {
          this.queueSend(client, {
            event: "store.broadcasts_updated",
            data: frame,
          })
        }
        return
      }
      if (event.type === "billing_updated") {
        const frame = {
          type: "store.billing_updated" as const,
          storeId,
          ...(event.planCode ? { planCode: event.planCode } : {}),
          ...(event.status ? { status: event.status } : {}),
        }
        for (const client of clients) {
          this.queueSend(client, { event: "store.billing_updated", data: frame })
        }
        return
      }
      const frame = {
        type: "order.changed" as const,
        storeId,
        event,
      }
      for (const client of clients) {
        this.queueSend(client, { event: "order.changed", data: frame })
      }
      return
    }

    if (channel.startsWith("sse:store:") && channel.endsWith(":inbox")) {
      const storeId = channel.slice("sse:store:".length, -":inbox".length)
      let parsed: unknown
      try {
        parsed = JSON.parse(rawMessage)
      } catch {
        return
      }
      if (!parsed || typeof parsed !== "object") return

      const envelope = parsed as { id?: unknown; frame?: unknown }
      const streamId =
        typeof envelope.id === "string" && envelope.id.length > 0
          ? envelope.id
          : undefined
      const rawFrame = envelope.frame ?? parsed
      if (!isInboxRealtimeFrame(rawFrame)) return
      if (rawFrame.storeId !== storeId) return

      const clients = this.inboxClientsByStore.get(storeId)
      if (!clients || clients.size === 0) return

      const inboundUserIds = new Set<string>()
      for (const client of clients) {
        const sub = client.inboxSubscriptions.get(storeId)
        if (!sub) continue
        let delivered = false
        if (sub.buffering) {
          if (sub.buffer.length < SSE_MAX_REPLAY_BUFFER) {
            sub.buffer.push({ streamId, frame: rawFrame })
          } else {
            sub.bufferOverflow = true
          }
          delivered = true
        } else {
          delivered = this.deliverInboxFrame(
            client,
            storeId,
            sub,
            rawFrame,
            streamId
          )
        }
        if (
          delivered &&
          rawFrame.type === "inbox.message.created" &&
          rawFrame.message.direction === "inbound" &&
          client.userId
        ) {
          inboundUserIds.add(client.userId)
        }
      }
      for (const userId of inboundUserIds) {
        this.scheduleUnreadRefresh(storeId, userId)
      }
      return
    }

    if (channel.startsWith("sse:pay:")) {
      const publicToken = channel.slice("sse:pay:".length)
      let parsed: unknown
      try {
        parsed = JSON.parse(rawMessage)
      } catch {
        return
      }
      const clients = this.payClientsByToken.get(publicToken)
      if (!clients || clients.size === 0) return
      const eventName =
        parsed &&
        typeof parsed === "object" &&
        typeof (parsed as { type?: unknown }).type === "string"
          ? (parsed as { type: string }).type
          : "payment.status_changed"
      for (const client of clients) {
        this.queueSend(client, { event: eventName, data: parsed })
      }
      return
    }

    if (channel.startsWith("ws:store:") && channel.endsWith(":rbac")) {
      const storeId = channel.slice("ws:store:".length, -":rbac".length)
      this.deps.onStoreRbacInvalidated?.(storeId)
      await Promise.all([
        this.revalidateStoreOrders(storeId),
        this.revalidateStoreInbox(storeId),
      ])
    }
  }

  private async revalidateStoreOrders(storeId: string): Promise<void> {
    const clients = [...(this.orderClientsByStore.get(storeId) ?? [])]
    for (const client of clients) {
      if (client.closed || !client.userId || !client.orderSubscriptions.has(storeId)) {
        continue
      }
      const imp = client.orderSubscriptions.get(storeId)
      try {
        const allowed = await this.deps.canSubscribeStoreOrders(
          client.userId,
          storeId,
          imp
        )
        if (!allowed && !client.closed && client.orderSubscriptions.has(storeId)) {
          client.orderSubscriptions.delete(storeId)
          const set = this.orderClientsByStore.get(storeId)
          if (set) {
            set.delete(client)
            if (set.size === 0) this.orderClientsByStore.delete(storeId)
          }
          await Promise.all([
            this.releaseChannel(pureOrderEventsChannel(storeId)),
            this.releaseChannel(pureStoreRbacChannel(storeId)),
          ])
          this.rbacRevocations += 1
          this.queueSend(client, {
            event: "store.unsubscribed",
            data: {
              type: "store.unsubscribed",
              storeId,
              reason: "access_changed",
            },
          })
        }
      } catch {
        // Keep subscription on transient RBAC check error.
      }
    }
  }

  private async revalidateStoreInbox(storeId: string): Promise<void> {
    const clients = [...(this.inboxClientsByStore.get(storeId) ?? [])]
    for (const client of clients) {
      if (client.closed || !client.userId) continue
      const sub = client.inboxSubscriptions.get(storeId)
      if (!sub) continue
      try {
        const allowed = await this.deps.canSubscribeStoreInbox(
          client.userId,
          storeId,
          sub.impersonationSessionId
        )
        if (!allowed && !client.closed && client.inboxSubscriptions.has(storeId)) {
          client.inboxSubscriptions.delete(storeId)
          const set = this.inboxClientsByStore.get(storeId)
          if (set) {
            set.delete(client)
            if (set.size === 0) this.inboxClientsByStore.delete(storeId)
          }
          await Promise.all([
            this.releaseChannel(sseStoreInboxChannel(storeId)),
            this.releaseChannel(pureStoreRbacChannel(storeId)),
          ])
          this.rbacRevocations += 1
          this.queueSend(client, {
            event: "inbox.access_revoked",
            data: {
              type: "inbox.access_revoked",
              storeId,
              reason: "access_changed",
            },
          })
          await client.writeChain.catch(() => {})
          if (
            client.inboxSubscriptions.size === 0 &&
            client.orderSubscriptions.size === 0
          ) {
            await this.unregisterClient(client)
            client.sink.close()
          }
        }
      } catch {
        // Keep subscription on transient RBAC check error.
      }
    }
  }

  async unregisterClient(client: RealtimeClient): Promise<void> {
    if (client.closed) return
    client.closed = true

    if (client.userId) {
      const userSet = this.clientsByUser.get(client.userId)
      if (userSet) {
        userSet.delete(client)
        if (userSet.size === 0) this.clientsByUser.delete(client.userId)
      }
    }

    const inboxStoreIds = [...client.inboxSubscriptions.keys()]
    client.inboxSubscriptions.clear()
    for (const storeId of inboxStoreIds) {
      const set = this.inboxClientsByStore.get(storeId)
      if (set) {
        set.delete(client)
        if (set.size === 0) this.inboxClientsByStore.delete(storeId)
      }
    }

    const orderStoreIds = [...client.orderSubscriptions.keys()]
    client.orderSubscriptions.clear()
    for (const storeId of orderStoreIds) {
      const set = this.orderClientsByStore.get(storeId)
      if (set) {
        set.delete(client)
        if (set.size === 0) this.orderClientsByStore.delete(storeId)
      }
    }

    const payTokens = [...client.paySubscriptions]
    client.paySubscriptions.clear()
    for (const token of payTokens) {
      const set = this.payClientsByToken.get(token)
      if (set) {
        set.delete(client)
        if (set.size === 0) this.payClientsByToken.delete(token)
      }
    }

    await Promise.all([
      ...(client.userId ? [this.releaseChannel(userWsChannel(client.userId))] : []),
      ...inboxStoreIds.flatMap((storeId) => [
        this.releaseChannel(sseStoreInboxChannel(storeId)),
        this.releaseChannel(pureStoreRbacChannel(storeId)),
      ]),
      ...orderStoreIds.flatMap((storeId) => [
        this.releaseChannel(pureOrderEventsChannel(storeId)),
        this.releaseChannel(pureStoreRbacChannel(storeId)),
      ]),
      ...payTokens.map((token) =>
        this.releaseChannel(ssePublicPayChannel(token))
      ),
    ])
  }

  async close(): Promise<void> {
    if (this.closed) return
    this.closed = true
    this.subscriberStatus = "closed"

    const all = new Set<RealtimeClient>()
    for (const set of this.clientsByUser.values()) {
      for (const c of set) all.add(c)
    }
    for (const set of this.payClientsByToken.values()) {
      for (const c of set) all.add(c)
    }
    // Close all SSE sinks immediately so HTTP server drains without per-client Redis UNSUBSCRIBE waits.
    for (const client of all) {
      client.closed = true
      client.inboxSubscriptions.clear()
      client.orderSubscriptions.clear()
      client.paySubscriptions.clear()
      try {
        client.sink.close()
      } catch {
        // Ignore sink close errors during shutdown.
      }
    }

    this.channelRefs.clear()
    this.subscribedChannels.clear()
    this.clientsByUser.clear()
    this.inboxClientsByStore.clear()
    this.orderClientsByStore.clear()
    this.payClientsByToken.clear()
    this.pendingUnreadRefreshes.clear()
    this.dirtyUnreadKeys.clear()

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

function extractStreamPayload(fields: string[]): string | null {
  for (let i = 0; i < fields.length - 1; i += 2) {
    if (fields[i] === "payload") {
      return fields[i + 1] ?? null
    }
  }
  return null
}
