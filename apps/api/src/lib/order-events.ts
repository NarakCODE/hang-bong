import { redis } from "./redis.js"

export type StoreOrderEvent = {
  type: "created" | "updated"
  orderId: string
  orderNumber: string
  status: string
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
