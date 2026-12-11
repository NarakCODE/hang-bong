import { redis } from "./redis.js"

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
  void redis
    .publish(orderEventsChannel(storeId), JSON.stringify(event))
    .catch(() => {})
}

export function publishStoreDeliveryUpdatedEvent(
  storeId: string,
  quoteVersion: number
): void {
  const payload: StoreDeliveryUpdatedEvent = {
    type: "delivery_updated",
    quoteVersion,
  }
  void redis
    .publish(orderEventsChannel(storeId), JSON.stringify(payload))
    .catch(() => {})
}

export function publishStoreQrUpdatedEvent(storeId: string): void {
  const payload: StoreQrUpdatedEvent = { type: "qr_updated" }
  void redis
    .publish(orderEventsChannel(storeId), JSON.stringify(payload))
    .catch(() => {})
}

export function publishStoreCustomersUpdatedEvent(
  storeId: string,
  customerId?: string
): void {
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
  const payload: StoreBillingUpdatedEvent = {
    type: "billing_updated",
    ...(info?.planCode ? { planCode: info.planCode } : {}),
    ...(info?.status ? { status: info.status } : {}),
  }
  void redis
    .publish(orderEventsChannel(storeId), JSON.stringify(payload))
    .catch(() => {})
}
