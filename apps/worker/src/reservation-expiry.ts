import { Worker } from "bullmq"

import { QUEUE_NAMES, reservationSweepJobSchema } from "@hangbong/contracts"
import {
  customerChatId,
  expireDueReservations,
  orderProductIdsForChannelSync,
} from "@hangbong/db"

import { enqueueOutbound, reservationQueue } from "./queues.js"
import { bullConnection } from "./redis.js"

export async function scheduleReservationSweep(): Promise<void> {
  await reservationQueue.upsertJobScheduler(
    "reservation-expiry",
    { every: 60_000 },
    { name: "sweep", data: { limit: 50 } }
  )
}

export function startReservationWorker(): Worker {
  return new Worker(
    QUEUE_NAMES.reservationExpiry,
    async (job) => {
      const data = reservationSweepJobSchema.parse(job.data ?? {})
      const expired = await expireDueReservations(data.limit)
      for (const order of expired) {
        try {
          const syncProductIds = await orderProductIdsForChannelSync(order.id)
          for (const productId of syncProductIds) {
            await enqueueOutbound({
              groupKey: order.storeId,
              storeId: order.storeId,
              chatId: 0,
              kind: "channel_product_sync",
              productId,
            })
          }
          const chatId = await customerChatId(order.customerId)
          if (chatId === null) continue
          await enqueueOutbound({
            groupKey: order.storeId,
            storeId: order.storeId,
            chatId,
            kind: "text",
            text: `Order ${order.orderNumber} expired. The reserved items were released.`,
          })
        } catch (error) {
          console.error(
            JSON.stringify({
              scope: "reservation-expiry",
              orderId: order.id,
              message: error instanceof Error ? error.name : "Error",
            })
          )
        }
      }
      return { expired: expired.length }
    },
    { connection: bullConnection(), concurrency: 1 }
  )
}
