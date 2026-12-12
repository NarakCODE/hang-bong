import { redis } from "./redis.js"
import { emitStoreSyncAction } from "./sync-stream.js"

export type StoreOrderEvent = {
  type: "created" | "updated"
  orderId: string
  orderNumber: string
  status: string
}

export type StoreDeliveryUpdatedEvent = {
  type: "delivery_updated"
  quoteVersion: number
}

export type StoreQrUpdatedEvent = {
  type: "qr_updated"
}

export type StoreCustomersUpdatedEvent = {
  type: "customers_updated"
  customerId?: string
}

export type StoreBroadcastsUpdatedEvent = {
  type: "broadcasts_updated"
  broadcastId?: string
}

export type StoreBillingUpdatedEvent = {
  type: "billing_updated"
  planCode?: string
  status?: string
}

export function orderEventsChannel(storeId: string): string {
  return `orders:events:${storeId}`
}

export function publishStoreOrderEvent(
  storeId: string,
  event: StoreOrderEvent
): void {
  emitStoreSyncAction({
    storeId,
    entityType: "order",
    entityId: event.orderId,
    op: "upsert",
  })
  void redis
    .publish(orderEventsChannel(storeId), JSON.stringify(event))
    .catch(() => {})
}

export function publishStoreDeliveryUpdatedEvent(
  storeId: string,
  quoteVersion: number
): void {
  emitStoreSyncAction({
    storeId,
    entityType: "delivery",
    entityId: storeId,
    op: "upsert",
  })
  const payload: StoreDeliveryUpdatedEvent = {
    type: "delivery_updated",
    quoteVersion,
  }
  void redis
    .publish(orderEventsChannel(storeId), JSON.stringify(payload))
    .catch(() => {})
}

export function publishStoreQrUpdatedEvent(storeId: string): void {
  emitStoreSyncAction({
    storeId,
    entityType: "qr",
    entityId: storeId,
    op: "upsert",
  })
  const payload: StoreQrUpdatedEvent = { type: "qr_updated" }
  void redis
    .publish(orderEventsChannel(storeId), JSON.stringify(payload))
    .catch(() => {})
}

export function publishStoreCustomersUpdatedEvent(
  storeId: string,
  customerId?: string
): void {
  emitStoreSyncAction({
    storeId,
    entityType: "customer",
    entityId: customerId ?? storeId,
    op: "upsert",
  })
  const payload: StoreCustomersUpdatedEvent = {
    type: "customers_updated",
    ...(customerId ? { customerId } : {}),
  }
  void redis
    .publish(orderEventsChannel(storeId), JSON.stringify(payload))
    .catch(() => {})
}

export function publishStoreBroadcastsUpdatedEvent(
  storeId: string,
  broadcastId?: string
): void {
  emitStoreSyncAction({
    storeId,
    entityType: "broadcast",
    entityId: broadcastId ?? storeId,
    op: "upsert",
  })
  const payload: StoreBroadcastsUpdatedEvent = {
    type: "broadcasts_updated",
    ...(broadcastId ? { broadcastId } : {}),
  }
  void redis
    .publish(orderEventsChannel(storeId), JSON.stringify(payload))
    .catch(() => {})
}

export function publishStoreBillingUpdatedEvent(
  storeId: string,
  info?: { planCode?: string; status?: string }
): void {
  emitStoreSyncAction({
    storeId,
    entityType: "billing",
    entityId: storeId,
    op: "upsert",
  })
  const payload: StoreBillingUpdatedEvent = {
    type: "billing_updated",
    ...(info?.planCode ? { planCode: info.planCode } : {}),
    ...(info?.status ? { status: info.status } : {}),
  }
  void redis
    .publish(orderEventsChannel(storeId), JSON.stringify(payload))
    .catch(() => {})
}
