import { Worker } from "bullmq"

import {
  QUEUE_NAMES,
  reservationSweepJobSchema,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  customerChatId,
  expireDueReservations,
  orderProductIdsForChannelSync,
  pruneOperationalRecords,
} from "@hangbong/db"

import { enqueueOutboundBulk, reservationQueue } from "./queues.js"
import { bullConnection, redis } from "./redis.js"

const OPERATIONAL_PRUNE_JOB_NAME = "prune"
const OPERATIONAL_PRUNE_INTERVAL_MS = 24 * 60 * 60 * 1000
const DEFAULT_RETENTION_DAYS = 30

export async function scheduleReservationSweep(): Promise<void> {
  await reservationQueue.upsertJobScheduler(
    "reservation-expiry",
    { every: 60_000 },
    { name: "sweep", data: { limit: 50 } }
  )
}

export async function scheduleOperationalPrune(): Promise<void> {
  await reservationQueue.upsertJobScheduler(
    "operational-prune",
    { every: OPERATIONAL_PRUNE_INTERVAL_MS },
    {
      name: OPERATIONAL_PRUNE_JOB_NAME,
      data: { retentionDays: DEFAULT_RETENTION_DAYS },
      opts: {
        removeOnComplete: { count: 10 },
        removeOnFail: { count: 20 },
      },
    }
  )
}

export function startReservationWorker(): Worker {
  return new Worker(
    QUEUE_NAMES.reservationExpiry,
    async (job) => {
      if (job.name === OPERATIONAL_PRUNE_JOB_NAME) {
        const rawRetention = (
          job.data as { retentionDays?: unknown } | undefined
        )?.retentionDays
        const retentionDays =
          typeof rawRetention === "number" &&
          Number.isInteger(rawRetention) &&
          rawRetention >= 1
            ? rawRetention
            : DEFAULT_RETENTION_DAYS
        const pruned = await pruneOperationalRecords({ retentionDays })
        const total =
          pruned.stockReservations +
          pruned.passwordResetTokens +
          pruned.adminImpersonationSessions +
          pruned.storeInvitations
        if (total > 0) {
          console.log(
            JSON.stringify({
              scope: "operational-prune",
              retentionDays,
              ...pruned,
            })
          )
        }
        return pruned
      }
      const data = reservationSweepJobSchema.parse(job.data ?? {})
      const expired = await expireDueReservations(data.limit)
      const jobs: TelegramOutboundJob[] = []
      for (const order of expired) {
        try {
          const [syncProductIds, chatId] = await Promise.all([
            orderProductIdsForChannelSync(order.id),
            customerChatId(order.customerId),
          ])
          for (const productId of syncProductIds) {
            jobs.push({
              groupKey: order.storeId,
              storeId: order.storeId,
              chatId: 0,
              kind: "channel_product_sync",
              productId,
            })
          }
          if (chatId !== null) {
            jobs.push({
              groupKey: order.storeId,
              storeId: order.storeId,
              chatId,
              kind: "text",
              text: `Order ${order.orderNumber} expired. The reserved items were released.`,
            })
          }
        } catch (error) {
          console.error(
            JSON.stringify({
              scope: "reservation-expiry",
              orderId: order.id,
              name: error instanceof Error ? error.name : "Error",
              message: error instanceof Error ? error.message : "Unknown error",
            })
          )
        }
      }
      await enqueueOutboundBulk(jobs)
      await Promise.all(
        expired.flatMap((order) => [
          redis.del(`catalog:public:${order.storeId}`).catch(() => {}),
          redis
            .publish(
              `orders:events:${order.storeId}`,
              JSON.stringify({
                type: "updated",
                orderId: order.id,
                orderNumber: order.orderNumber,
                status: order.status,
              })
            )
            .catch(() => {}),
        ])
      )
      return { expired: expired.length }
    },
    { connection: bullConnection(), concurrency: 1 }
  )
}
