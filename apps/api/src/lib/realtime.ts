import type { NotificationItem, WsServerFrame } from "@hangbong/contracts"
import {
  getStoreInboxLatestSeq,
  getStoreInboxUnreadCount,
  getUserNotificationSummary,
  listStoreInboxRecoveryEvents,
} from "@hangbong/db"

import { invalidateUserAuthCache } from "../middleware/auth-merchant.js"
import {
  canSubscribeStoreInbox,
  canSubscribeStoreOrders,
  clearLocalStoreAccessCache,
} from "../middleware/rbac.js"

import { createRedisSubscriber, redis } from "./redis.js"
import {
  RealtimeHub,
  SSE_HEARTBEAT_INTERVAL_MS,
  SSE_RETRY_MS,
  evaluateSseHealthAlerts,
  formatRealtimePrometheusMetrics,
  publishInboxRealtimeWith,
  publishSessionRevokedWith,
  publishUserEventWith,
  publishUserNotificationsWith,
  type InboxRealtimeFrame,
  type RealtimeClient,
  type RealtimeHubStats,
  type SseAlert,
  type SseOutgoingMessage,
  type SseSink,
  type SubscriberStatus,
} from "./realtime-pure.js"
import { orderEventsChannel, type StoreOrderEvent } from "./order-events.js"

export {
  RealtimeHub,
  SSE_HEARTBEAT_INTERVAL_MS,
  SSE_RETRY_MS,
  evaluateSseHealthAlerts,
  formatRealtimePrometheusMetrics,
  type InboxRealtimeFrame,
  type RealtimeClient,
  type RealtimeHubStats,
  type SseAlert,
  type SseOutgoingMessage,
  type SseSink,
  type SubscriberStatus,
}

function defaultPublish(channel: string, payload: string): void {
  void redis.publish(channel, payload).catch(() => {})
}

export function publishRealtimeUserNotifications(items: NotificationItem[]): void {
  publishUserNotificationsWith(items, defaultPublish)
}

export function publishRealtimeUserEvent(
  userId: string,
  frame: WsServerFrame
): void {
  publishUserEventWith(userId, frame, defaultPublish)
}

export function publishRealtimeSessionRevoked(
  userId: string,
  minSessionVersion: number
): void {
  publishSessionRevokedWith(userId, minSessionVersion, defaultPublish)
}

export function publishRealtimeInboxEvent(
  storeId: string,
  frame: InboxRealtimeFrame
): void {
  void publishInboxRealtimeWith(storeId, frame, redis).catch(() => {})
}

export function publishRealtimeOrderEvent(
  storeId: string,
  event: StoreOrderEvent
): void {
  defaultPublish(orderEventsChannel(storeId), JSON.stringify(event))
}

export const realtimeHub = new RealtimeHub({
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
