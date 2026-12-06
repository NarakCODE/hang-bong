import { Worker } from "bullmq"

import {
  QUEUE_NAMES,
  reservationSweepJobSchema,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  createNotificationsForStore,
  customerChatId,
  deriveUnifiedOrderStatus,
  expireDuePaymentRequests,
  expireDueReservations,
  expireDueSubscriptionInvoices,
  orderProductIdsForChannelSync,
  processSubscriptionExpirationsAndReminders,
  pruneExpiredInboxMessages,
  pruneOperationalRecords,
} from "@hangbong/db"

import { enqueueOutboundBulk, reservationQueue } from "./queues.js"
import { publishWorkerInboxFrame } from "./realtime-publish.js"
import { bullConnection, redis } from "./redis.js"
import {
  INBOX_PRUNE_BATCH_SIZE,
  INBOX_PRUNE_MAX_BATCHES,
  pruneInboxMessagesInBatches,
} from "./reservation-expiry-pure.js"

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
        const [pruned, inboxPruned, expiredInvoices, subSweep] =
          await Promise.all([
            pruneOperationalRecords({ retentionDays }),
            pruneInboxMessagesInBatches(
              (opts) => pruneExpiredInboxMessages(opts),
              {
                batchSize: INBOX_PRUNE_BATCH_SIZE,
                maxBatches: INBOX_PRUNE_MAX_BATCHES,
              }
            ),
            expireDueSubscriptionInvoices(),
            processSubscriptionExpirationsAndReminders(),
          ])
        for (const storeId of subSweep.remindedStoreIds) {
          await createNotificationsForStore({
            storeId,
            permission: "settings:billing",
            type: "subscription.expiring_soon",
            severity: "warning",
            title: "Subscription renewing soon",
            body: "Your HangBong subscription expires within 7 days. Renew early to avoid interruption.",
            href: "/dashboard/billing",
            entityType: "store_subscription",
            entityId: storeId,
            dedupeKey: `sub:expiring:${storeId}:${new Date().toISOString().slice(0, 10)}`,
          }).catch(() => undefined)
        }
        for (const storeId of subSweep.expiredStoreIds) {
          await createNotificationsForStore({
            storeId,
            permission: "settings:billing",
            type: "subscription.expired",
            severity: "critical",
            title: "Subscription expired",
            body: "Your paid subscription ended and store limits reverted to the Free plan. Renew anytime in Billing.",
            href: "/dashboard/billing",
            entityType: "store_subscription",
            entityId: storeId,
            dedupeKey: `sub:expired:${storeId}:${new Date().toISOString().slice(0, 10)}`,
          }).catch(() => undefined)
        }
        const total =
          pruned.stockReservations +
          pruned.passwordResetTokens +
          pruned.adminImpersonationSessions +
          pruned.storeInvitations +
          pruned.notifications
        if (total > 0 || inboxPruned.deletedMessages > 0) {
          console.log(
            JSON.stringify({
              scope: "operational-prune",
              retentionDays,
              ...pruned,
              inboxMessages: inboxPruned.deletedMessages,
              inboxBatches: inboxPruned.batches,
              inboxAttachmentKeys: inboxPruned.deletedAttachmentKeys.length,
              inboxCapped: inboxPruned.capped,
            })
          )
        }
        return {
          ...pruned,
          inboxMessages: inboxPruned.deletedMessages,
          inboxBatches: inboxPruned.batches,
          inboxAttachmentKeys: inboxPruned.deletedAttachmentKeys.length,
          inboxCapped: inboxPruned.capped,
          expiredInvoices,
          subscriptionReminders: subSweep.remindedStoreIds.length,
          subscriptionPastDue: subSweep.pastDueStoreIds.length,
          subscriptionExpired: subSweep.expiredStoreIds.length,
        }
      }
      const data = reservationSweepJobSchema.parse(job.data ?? {})
      const [expired, expiredPaymentRequests] = await Promise.all([
        expireDueReservations(data.limit),
        expireDuePaymentRequests(data.limit),
      ])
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
        expired.map(async (order) => {
          try {
            const inserted = await createNotificationsForStore({
              storeId: order.storeId,
              permission: "orders:view",
              type: "order.expired",
              severity: "warning",
              title: `Order expired · ${order.orderNumber}`,
              body: "Reserved items were released after payment timeout.",
              href: "/dashboard/orders",
              entityType: "order",
              entityId: order.id,
              metadata: {
                orderId: order.id,
                orderNumber: order.orderNumber,
                status: deriveUnifiedOrderStatus(
                  order.paymentStatus,
                  order.fulfillmentStatus
                ),
              },
              dedupeKey: `order:expired:${order.id}`,
            })
            await Promise.all(
              inserted.map((item) =>
                redis
                  .publish(
                    `ws:user:${item.userId}`,
                    JSON.stringify({
                      type: "notification.created",
                      notification: item,
                    })
                  )
                  .catch(() => {})
              )
            )
          } catch {
            // Best-effort notification emission.
          }
        })
      )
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
                status: deriveUnifiedOrderStatus(
                  order.paymentStatus,
                  order.fulfillmentStatus
                ),
              })
            )
            .catch(() => {}),
        ])
      )
      await Promise.all(
        expiredPaymentRequests.map((pr) =>
          publishWorkerInboxFrame(pr.storeId, {
            type: "inbox.payment_request.updated",
            storeId: pr.storeId,
            paymentRequest: pr,
          }).catch(() => {})
        )
      )
      return {
        expired: expired.length,
        expiredPaymentRequests: expiredPaymentRequests.length,
      }
    },
    { connection: bullConnection(), concurrency: 1 }
  )
}
