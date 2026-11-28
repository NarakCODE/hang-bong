import { Worker } from "bullmq"

import {
  QUEUE_NAMES,
  formatMinor,
  hasStorePermission,
  khqrPollJobSchema,
  type StoreRole,
} from "@hangbong/contracts"
import {
  checkTransactionByMd5,
  customerChatId,
  listPendingTier2Payments,
  markPaymentRaw,
  orderHasDigitalFulfillment,
  orderProductIdsForChannelSync,
  settleTier2Payment,
  staffAlertChats,
} from "@hangbong/db"

import { env } from "./env.js"
import { enqueueOutbound, khqrQueue } from "./queues.js"
import { bullConnection } from "./redis.js"

export async function scheduleKhqrPoller(): Promise<void> {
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
      if (!env.BAKONG_API_TOKEN) return { skipped: true }
      const data = khqrPollJobSchema.parse(job.data ?? {})
      const payments = await listPendingTier2Payments(data.limit)
      let settled = 0
      for (const payment of payments) {
        if (!payment.khqrMd5) continue
        const check = await checkTransactionByMd5({
          md5: payment.khqrMd5,
          expectedAmountMinor: payment.amountMinor,
          expectedCurrency: payment.currency,
          token: env.BAKONG_API_TOKEN,
          baseUrl: env.BAKONG_API_BASE_URL,
        })
        if (check.state === "skipped") return { skipped: true, settled }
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
      return { settled }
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
  const chatId = await customerChatId(result.customerId)
  if (chatId !== null && result.purpose === "wallet_topup") {
    await enqueueOutbound({
      groupKey: result.storeId,
      storeId: result.storeId,
      chatId,
      kind: "text",
      text: `Wallet top-up of ${formatMinor(amountMinor, currency)} was added.`,
    })
  }
  if (chatId !== null && result.order) {
    const digital = await orderHasDigitalFulfillment(result.order.id)
    await enqueueOutbound({
      groupKey: result.storeId,
      storeId: result.storeId,
      chatId,
      kind: digital ? "digital_keys" : "text",
      orderId: result.order.id,
      text: digital
        ? undefined
        : `Payment received for ${result.order.orderNumber}.`,
    })
  }
  if (!result.order) return
  const syncProductIds = await orderProductIdsForChannelSync(result.order.id)
  for (const productId of syncProductIds) {
    await enqueueOutbound({
      groupKey: result.storeId,
      storeId: result.storeId,
      chatId: 0,
      kind: "channel_product_sync",
      productId,
    })
  }
  const staff = await staffAlertChats(result.storeId)
  for (const member of staff) {
    if (!hasStorePermission(member.role as StoreRole, "orders:fulfill"))
      continue
    await enqueueOutbound({
      groupKey: result.storeId,
      storeId: result.storeId,
      chatId: member.chatId,
      kind: "text",
      text: `Paid ${result.order.orderNumber} · ${formatMinor(result.order.totalMinor, result.order.currency)}`,
    })
  }
}
