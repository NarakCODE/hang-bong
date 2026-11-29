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

export async function subscribeStoreOrderEvents(
  storeId: string,
  onEvent: (event: StoreOrderEvent) => void
): Promise<() => Promise<void>> {
  const subscriber = redis.duplicate()
  const channel = orderEventsChannel(storeId)
  const handleMessage = (msgChannel: string, message: string) => {
    if (msgChannel !== channel) return
    try {
      onEvent(JSON.parse(message) as StoreOrderEvent)
    } catch {
      // Ignore malformed pub/sub payloads.
    }
  }
  subscriber.on("message", handleMessage)
  subscriber.on("error", () => {})
  await subscriber.subscribe(channel)
  return async () => {
    subscriber.off("message", handleMessage)
    await subscriber.unsubscribe(channel).catch(() => {})
    await subscriber.quit().catch(() => {
      subscriber.disconnect()
    })
  }
}
