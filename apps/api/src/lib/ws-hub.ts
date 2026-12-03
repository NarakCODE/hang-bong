import type { NotificationItem, WsServerFrame } from "@hangbong/contracts"

import { invalidateUserAuthCache } from "../middleware/auth-merchant.js"
import {
  canSubscribeStoreInbox,
  canSubscribeStoreOrders,
  clearLocalStoreAccessCache,
} from "../middleware/rbac.js"
import { redis } from "./redis.js"
import {
  MAX_SOCKETS_PER_USER,
  WS_AUTH_TIMEOUT_MS,
  WS_HEARTBEAT_INTERVAL_MS,
  WS_MAX_MISSED_PONGS,
  WS_READY_STATE_OPEN,
  WsHub,
  isAllowedWsOrigin,
  publishInboxEventWith,
  publishSessionRevokedWith,
  publishUserEventWith,
  publishUserNotificationsWith,
  pureStoreInboxChannel,
  userWsChannel,
  type InboxWsFrame,
  type RedisSubscriberLike,
  type WsConnection,
  type WsHubDeps,
  type WsSocketLike,
} from "./ws-hub-pure.js"

export {
  MAX_SOCKETS_PER_USER,
  WS_AUTH_TIMEOUT_MS,
  WS_HEARTBEAT_INTERVAL_MS,
  WS_MAX_MISSED_PONGS,
  WS_READY_STATE_OPEN,
  WsHub,
  isAllowedWsOrigin,
  publishInboxEventWith,
  pureStoreInboxChannel,
  userWsChannel,
  type InboxWsFrame,
  type RedisSubscriberLike,
  type WsConnection,
  type WsHubDeps,
  type WsSocketLike,
}

function defaultPublish(channel: string, payload: string): void {
  void redis.publish(channel, payload).catch(() => {})
}

export function publishUserNotifications(items: NotificationItem[]): void {
  publishUserNotificationsWith(items, defaultPublish)
}

export function publishUserEvent(userId: string, frame: WsServerFrame): void {
  publishUserEventWith(userId, frame, defaultPublish)
}

export function publishSessionRevoked(
  userId: string,
  minSessionVersion: number
): void {
  publishSessionRevokedWith(userId, minSessionVersion, defaultPublish)
}

export function publishInboxEvent(storeId: string, frame: InboxWsFrame): void {
  publishInboxEventWith(storeId, frame, defaultPublish)
}

export const wsHub = new WsHub({
  createSubscriber: () => redis.duplicate(),
  canSubscribeStoreOrders,
  canSubscribeStoreInbox,
  onStoreRbacInvalidated: clearLocalStoreAccessCache,
  onSessionRevoked: invalidateUserAuthCache,
})
