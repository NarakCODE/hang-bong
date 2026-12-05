import { Worker } from "bullmq"

import {
  QUEUE_NAMES,
  formatMinor,
  hasStorePermission,
  khqrPollJobSchema,
  type PaymentRequest,
  type StoreRole,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  claimPendingOutboxEvents,
  createNotificationsForStore,
  customerChatId,
  deriveUnifiedOrderStatus,
  listPendingTier2PaymentRequests,
  listPendingTier2Payments,
  markOutboxEventProcessed,
  markPaymentRequestReviewRequired,
  orderHasDigitalFulfillment,
  orderProductIdsForChannelSync,
  recordOutboxEventFailure,
  settleTier2Payment,
  staffAlertChats,
  storeBotTokenCiphertext,
  verifyPaymentRequestAtomically,
} from "@hangbong/db"

import { env } from "./env.js"
import {
  dispatchPaymentOutboxEvents,
  runKhqrPollBatch,
  type OutboxDispatchDeps,
} from "./khqr-poller-batch.js"
import { enqueueOutboundBulk, khqrQueue } from "./queues.js"
import { publishWorkerInboxFrame, type WorkerInboxFrame } from "./realtime-publish.js"
import { bullConnection, redis } from "./redis.js"

export async function scheduleKhqrPoller(): Promise<void> {
  if (!env.BAKONG_API_TOKEN) {
    await khqrQueue.removeJobScheduler("khqr-poller").catch(() => undefined)
    const pending = await listPendingTier2Payments(1).catch(() => [])
    const hasPendingTier2Payments = pending.length > 0
    const logFn = hasPendingTier2Payments ? console.error : console.warn
    logFn(
      JSON.stringify({
        scope: "khqr-poller",
        alert: "bakong_token_missing",
        event: "poller_disabled",
        hasPendingTier2Payments,
        message: hasPendingTier2Payments
          ? "BAKONG_API_TOKEN is missing while pending Tier-2 KHQR payments exist; automated verification is disabled"
          : "BAKONG_API_TOKEN is missing; KHQR poller scheduler disabled",
      })
    )
    return
  }
  await khqrQueue.upsertJobScheduler(
    "khqr-poller",
    { every: 20_000 },
    { name: "poll", data: { limit: 25 } }
  )
}

export const workerOutboxDeps: OutboxDispatchDeps = {
  publishInboxFrame: async (storeId, frame) => {
    await publishWorkerInboxFrame(storeId, frame as WorkerInboxFrame)
  },
  enqueueTelegram: enqueueOutboundBulk,
  getCustomerChatId: customerChatId,
  hasBotToken: async (storeId) =>
    Boolean(await storeBotTokenCiphertext(storeId)),
  hasDigitalFulfillment: orderHasDigitalFulfillment,
  getOrderSyncProductIds: orderProductIdsForChannelSync,
  markProcessed: markOutboxEventProcessed,
  recordFailure: recordOutboxEventFailure,
  onOrderPaid: async (storeId, orderId) => {
    await redis.del(`catalog:public:${storeId}`).catch(() => {})
    await redis
      .publish(
        `orders:events:${storeId}`,
        JSON.stringify({
          type: "updated",
          orderId,
          orderNumber: "",
          status: "paid",
        })
      )
      .catch(() => {})
  },
}

async function publishPaymentRequestUpdated(pr: PaymentRequest): Promise<void> {
  await workerOutboxDeps
    .publishInboxFrame(pr.storeId, {
      type: "inbox.payment_request.updated",
      storeId: pr.storeId,
      paymentRequest: pr,
    })
    .catch(() => {})
}

export function startKhqrWorker(): Worker {
  return new Worker(
    QUEUE_NAMES.khqrPoller,
    async (job) => {
      const data = khqrPollJobSchema.parse(job.data ?? {})
      return runKhqrPollBatch({
        token: env.BAKONG_API_TOKEN,
        baseUrl: env.BAKONG_API_BASE_URL,
        limit: data.limit,
        listPending: listPendingTier2Payments,
        onSettled: notifySettlement,
        listPendingPaymentRequests: listPendingTier2PaymentRequests,
        verifyPaymentRequest: verifyPaymentRequestAtomically,
        markPaymentRequestReview: markPaymentRequestReviewRequired,
        onPaymentRequestReviewRequired: publishPaymentRequestUpdated,
        claimOutboxEvents: claimPendingOutboxEvents,
        dispatchOutboxEvents: (events) =>
          dispatchPaymentOutboxEvents(events, workerOutboxDeps),
      })
    },
    { connection: bullConnection(), concurrency: 1 }
  )
}

async function notifySettlement(
  amountMinor: number,
  currency: "USD" | "KHR",
  result: Awaited<ReturnType<typeof settleTier2Payment>>
): Promise<void> {
  if (!result.storeId || !result.customerId) return
  const storeId = result.storeId
  const order = result.order

  const [chatId, digital, syncProductIds, staff] = await Promise.all([
    customerChatId(result.customerId),
    order ? orderHasDigitalFulfillment(order.id) : Promise.resolve(false),
    order ? orderProductIdsForChannelSync(order.id) : Promise.resolve([]),
    order ? staffAlertChats(storeId) : Promise.resolve([]),
  ])

  const jobs: TelegramOutboundJob[] = []
  if (chatId !== null && result.purpose === "wallet_topup") {
    jobs.push({
      groupKey: storeId,
      storeId,
      chatId,
      kind: "text",
      text: `Wallet top-up of ${formatMinor(amountMinor, currency)} was added.`,
    })
  }
  if (chatId !== null && order) {
    jobs.push({
      groupKey: storeId,
      storeId,
      chatId,
      kind: digital ? "digital_keys" : "text",
      orderId: order.id,
      text: digital
        ? undefined
        : `Payment received for ${order.orderNumber}.`,
    })
  }
  if (order) {
    for (const productId of syncProductIds) {
      jobs.push({
        groupKey: storeId,
        storeId,
        chatId: 0,
        kind: "channel_product_sync",
        productId,
      })
    }
    for (const member of staff) {
      if (!hasStorePermission(member.role as StoreRole, "orders:fulfill")) {
        continue
      }
      jobs.push({
        groupKey: storeId,
        storeId,
        chatId: member.chatId,
        kind: "text",
        text: `Paid ${order.orderNumber} · ${formatMinor(order.totalMinor, order.currency)}`,
      })
    }
  }
  await enqueueOutboundBulk(jobs)
  await redis.del(`catalog:public:${storeId}`).catch(() => {})
  if (order) {
    try {
      const inserted = await createNotificationsForStore({
        storeId,
        permission: "orders:view",
        type: "order.paid",
        severity: "success",
        title: `Payment received · ${order.orderNumber}`,
        body: `${formatMinor(order.totalMinor, order.currency)} confirmed via KHQR.`,
        href: "/dashboard/orders",
        entityType: "order",
        entityId: order.id,
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          totalMinor: order.totalMinor,
          currency: order.currency,
        },
        dedupeKey: `order:paid:${order.id}`,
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
    await redis
      .publish(
        `orders:events:${storeId}`,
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
      .catch(() => {})
  }
}
