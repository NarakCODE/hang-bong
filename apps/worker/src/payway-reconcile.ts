import { Worker } from "bullmq"

import {
  QUEUE_NAMES,
  formatMinor,
  hasStorePermission,
  paywayReconcileJobSchema,
  type StoreRole,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  createNotificationsForStore,
  customerChatId,
  deriveUnifiedOrderStatus,
  getStorePaywayCredentials,
  listPendingPaywayTransactions,
  markPaymentRaw,
  orderHasDigitalFulfillment,
  orderProductIdsForChannelSync,
  resolvePaywayClient,
  rollupSettlementLogsForDate,
  settlePaywayTransactionByTranId,
  staffAlertChats,
  type Order,
  type PaymentTransaction,
} from "@hangbong/db"

import { env } from "./env.js"
import {
  PAYWAY_SETTLEMENT_ROLLUP_CRON,
  PAYWAY_SWEEP_INTERVAL_MS,
  computeSettlementRollupDates,
  normalizeCheckCurrency,
  runPaywayReconcileSweep,
} from "./payway-reconcile-pure.js"
import { enqueueOutboundBulk, paywayReconcileQueue } from "./queues.js"
import { bullConnection, redis } from "./redis.js"

const PAYWAY_SWEEP_JOB_NAME = "sweep"
const PAYWAY_ROLLUP_JOB_NAME = "settlement-rollup"

export async function schedulePaywayReconcile(): Promise<void> {
  await Promise.all([
    paywayReconcileQueue.upsertJobScheduler(
      "payway-reconcile-sweep",
      { every: PAYWAY_SWEEP_INTERVAL_MS },
      { name: PAYWAY_SWEEP_JOB_NAME, data: { limit: 25 } }
    ),
    paywayReconcileQueue.upsertJobScheduler(
      "payway-settlement-rollup",
      { pattern: PAYWAY_SETTLEMENT_ROLLUP_CRON, tz: env.DAILY_OPS_TZ },
      { name: PAYWAY_ROLLUP_JOB_NAME, data: { limit: 25 } }
    ),
  ])
}

async function notifyPaywayOrderSettled(
  order: Order,
  _tx: PaymentTransaction
): Promise<void> {
  const storeId = order.storeId
  const [chatId, digital, syncProductIds, staff] = await Promise.all([
    customerChatId(order.customerId),
    orderHasDigitalFulfillment(order.id),
    orderProductIdsForChannelSync(order.id),
    staffAlertChats(storeId),
  ])

  const jobs: TelegramOutboundJob[] = []
  if (chatId !== null) {
    jobs.push({
      groupKey: storeId,
      storeId,
      chatId,
      kind: digital ? "digital_keys" : "text",
      orderId: order.id,
      text: digital ? undefined : `Payment received for ${order.orderNumber}.`,
    })
  }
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

  await enqueueOutboundBulk(jobs)
  await redis.del(`catalog:public:${storeId}`).catch(() => {})

  try {
    const inserted = await createNotificationsForStore({
      storeId,
      permission: "orders:view",
      type: "order.paid",
      severity: "success",
      title: `Payment received · ${order.orderNumber}`,
      body: `${formatMinor(order.totalMinor, order.currency)} confirmed via ABA PayWay.`,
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

export function startPaywayReconcileWorker(): Worker {
  return new Worker(
    QUEUE_NAMES.paywayReconcile,
    async (job) => {
      if (job.name === PAYWAY_ROLLUP_JOB_NAME) {
        const [yesterday, today] = computeSettlementRollupDates(
          new Date(),
          env.DAILY_OPS_TZ
        )
        const [yesterdayRes, todayRes] = await Promise.all([
          rollupSettlementLogsForDate(yesterday),
          rollupSettlementLogsForDate(today),
        ])
        return { yesterday: yesterdayRes, today: todayRes }
      }

      const data = paywayReconcileJobSchema.parse(job.data ?? {})
      return runPaywayReconcileSweep({
        limit: data.limit,
        listPending: listPendingPaywayTransactions,
        getStoreCredentials: getStorePaywayCredentials,
        checkTransaction: async (tx, creds) => {
          const client = resolvePaywayClient({
            environment: creds.environment,
            merchantId: creds.merchantId,
            apiKey: creds.apiKey,
            baseUrl: env.PAYWAY_API_BASE_URL,
            mockMode: env.PAYWAY_MOCK_MODE,
          })
          return client.checkTransaction({
            tranId: tx.tranId!,
            expectedAmountMinor: tx.amountMinor,
            expectedCurrency: normalizeCheckCurrency(tx.currency),
          })
        },
        settleByTranId: settlePaywayTransactionByTranId,
        markFailed: async (txId, raw) => {
          await markPaymentRaw(txId, raw, "failed")
        },
        onOrderSettled: notifyPaywayOrderSettled,
      })
    },
    { connection: bullConnection(), concurrency: 2 }
  )
}
