import { Worker } from "bullmq"

import {
  QUEUE_NAMES,
  formatMinor,
  hasStorePermission,
  khqrPollJobSchema,
  type StoreRole,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  checkTransactionByMd5,
  createNotificationsForStore,
  customerChatId,
  listPendingTier2Payments,
  markPaymentRaw,
  orderHasDigitalFulfillment,
  orderProductIdsForChannelSync,
  settleTier2Payment,
  staffAlertChats,
} from "@hangbong/db"

import { env } from "./env.js"
import { enqueueOutboundBulk, khqrQueue } from "./queues.js"
import { bullConnection, redis } from "./redis.js"

const POLL_CONCURRENCY = 5

export async function scheduleKhqrPoller(): Promise<void> {
  if (!env.BAKONG_API_TOKEN) {
    await khqrQueue.removeJobScheduler("khqr-poller").catch(() => undefined)
    return
  }
  await khqrQueue.upsertJobScheduler(
    "khqr-poller",
    { every: 20_000 },
    { name: "poll", data: { limit: 25 } }
  )
}

export function startKhqrWorker(): Worker {
  return new Worker(
    QUEUE_NAMES.khqrPoller,
    async (job) => {
      const token = env.BAKONG_API_TOKEN
      if (!token) return { skipped: true }
      const data = khqrPollJobSchema.parse(job.data ?? {})
      const payments = await listPendingTier2Payments(data.limit)
      const candidates = payments.filter(
        (payment): payment is typeof payment & { khqrMd5: string } =>
          Boolean(payment.khqrMd5)
      )
      let settled = 0
      let skipped = false
      let cursor = 0

      async function workerLoop(): Promise<void> {
        while (!skipped) {
          const index = cursor
          cursor += 1
          const payment = candidates[index]
          if (!payment) return

          const check = await checkTransactionByMd5({
            md5: payment.khqrMd5,
            expectedAmountMinor: payment.amountMinor,
            expectedCurrency: payment.currency,
            token,
            baseUrl: env.BAKONG_API_BASE_URL,
          })
          if (check.state === "skipped") {
            skipped = true
            return
          }
          if (check.state === "mismatch") {
            await markPaymentRaw(payment.id, check.raw)
            continue
          }
          if (check.state !== "settled") continue
          const result = await settleTier2Payment(payment.id, {
            externalRef: check.hash,
            raw: check.raw,
          })
          if (!result.applied) continue
          settled += 1
          await notifySettlement(payment.amountMinor, payment.currency, result)
        }
      }

      const workers = Array.from(
        { length: Math.min(POLL_CONCURRENCY, candidates.length) },
        () => workerLoop()
      )
      await Promise.all(workers)
      return skipped ? { skipped: true, settled } : { settled }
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
          status: order.status,
        })
      )
      .catch(() => {})
  }
}
