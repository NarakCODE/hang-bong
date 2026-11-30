import { randomUUID } from "node:crypto"
import { pathToFileURL } from "node:url"
import { Worker } from "bullmq"

import { QUEUE_NAMES, dailyOpsSummaryJobSchema } from "@hangbong/contracts"
import { closeDb, getDb } from "@hangbong/db"

import {
  computePreviousDayWindow,
  formatDailyOpsFailureHtml,
  formatDailyOpsTelegramHtml,
  formatExecutedAtLabel,
  type DailyOpsSnapshot,
} from "./daily-ops-format.js"
import { env } from "./env.js"
import {
  dailyOpsQueue,
  khqrQueue,
  reservationQueue,
  telegramOutboundQueue,
} from "./queues.js"
import { bullConnection, queueConnection, redis } from "./redis.js"

interface OrderCountRow {
  status: string
  count: number
}

interface PaymentSumRow {
  status: string
  currency: string
  count: number
  total_minor: string | number
}

interface CountRow {
  count: number
}

export async function collectDailyOpsSnapshot(
  start: Date,
  end: Date,
  meta: {
    batchId: string
    serviceEnv: string
    windowLabel: string
    executedAtLabel: string
    timeZone: string
  }
): Promise<DailyOpsSnapshot> {
  const pool = getDb().$client

  const [
    orderRowsRes,
    paymentRowsRes,
    stuckTier2Res,
    telegramCounts,
    khqrCounts,
    reservationCounts,
  ] = await Promise.all([
    pool.query<OrderCountRow>(
      `SELECT status, COUNT(*)::int AS count
       FROM orders
       WHERE created_at >= $1 AND created_at < $2
       GROUP BY status`,
      [start, end]
    ),
    pool.query<PaymentSumRow>(
      `SELECT status, currency, COUNT(*)::int AS count, COALESCE(SUM(amount_minor), 0)::bigint AS total_minor
       FROM payment_transactions
       WHERE created_at >= $1 AND created_at < $2
       GROUP BY status, currency`,
      [start, end]
    ),
    pool.query<CountRow>(
      `SELECT COUNT(*)::int AS count
       FROM payment_transactions
       WHERE status = 'pending'
         AND khqr_md5 IS NOT NULL
         AND expires_at IS NOT NULL
         AND expires_at < NOW()`
    ),
    telegramOutboundQueue.getJobCounts("failed"),
    khqrQueue.getJobCounts("failed"),
    reservationQueue.getJobCounts("failed"),
  ])

  const orders = {
    paid: 0,
    awaitingVerification: 0,
    pendingPayment: 0,
    expired: 0,
    rejected: 0,
    cancelled: 0,
    other: 0,
  }
  for (const row of orderRowsRes.rows) {
    const count = Number(row.count) || 0
    switch (row.status) {
      case "paid":
      case "preparing":
      case "shipped":
      case "completed":
        orders.paid += count
        break
      case "awaiting_verification":
        orders.awaitingVerification += count
        break
      case "pending_payment":
        orders.pendingPayment += count
        break
      case "expired":
        orders.expired += count
        break
      case "rejected":
        orders.rejected += count
        break
      case "cancelled":
        orders.cancelled += count
        break
      default:
        orders.other += count
        break
    }
  }

  const payments = {
    succeededCount: 0,
    failedCount: 0,
    rejectedCount: 0,
    pendingCount: 0,
    settledUsdMinor: 0,
    settledKhrMinor: 0,
    stuckTier2Expired: Number(stuckTier2Res.rows[0]?.count ?? 0) || 0,
  }
  for (const row of paymentRowsRes.rows) {
    const count = Number(row.count) || 0
    const minor = Number(row.total_minor) || 0
    if (row.status === "succeeded") {
      payments.succeededCount += count
      if (row.currency === "USD") {
        payments.settledUsdMinor += minor
      } else if (row.currency === "KHR") {
        payments.settledKhrMinor += minor
      }
    } else if (row.status === "failed") {
      payments.failedCount += count
    } else if (row.status === "rejected") {
      payments.rejectedCount += count
    } else if (row.status === "pending") {
      payments.pendingCount += count
    }
  }

  return {
    ...meta,
    orders,
    payments,
    queues: {
      telegramFailed: telegramCounts.failed ?? 0,
      khqrFailed: khqrCounts.failed ?? 0,
      reservationFailed: reservationCounts.failed ?? 0,
    },
  }
}

export async function sendOpsTelegramAlert(
  html: string
): Promise<{ sent: boolean; status?: number }> {
  const token = env.TELEGRAM_NOTIFY_BOT_TOKEN
  const chatId = env.TELEGRAM_NOTIFY_CHAT_ID
  if (!token || !chatId) {
    return { sent: false }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10_000)
  try {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: html,
          parse_mode: "HTML",
          disable_web_page_preview: true,
        }),
        signal: controller.signal,
      }
    )
    if (!response.ok) {
      console.warn(
        JSON.stringify({
          scope: "daily-ops-summary",
          event: "telegram_alert_http_error",
          status: response.status,
        })
      )
      return { sent: false, status: response.status }
    }
    return { sent: true, status: response.status }
  } catch (error) {
    console.warn(
      JSON.stringify({
        scope: "daily-ops-summary",
        event: "telegram_alert_failed",
        error: error instanceof Error ? error.name : "Error",
      })
    )
    return { sent: false }
  } finally {
    clearTimeout(timer)
  }
}

export async function runDailyOpsSummaryOnce(
  now = new Date(),
  lookbackHours = 24
): Promise<{ batchId: string; sent: boolean }> {
  const batchId = randomUUID()
  const window = computePreviousDayWindow(now, env.DAILY_OPS_TZ, lookbackHours)

  try {
    const snapshot = await collectDailyOpsSnapshot(window.start, window.end, {
      batchId,
      serviceEnv: env.APP_ENV,
      windowLabel: window.windowLabel,
      executedAtLabel: window.executedAtLabel,
      timeZone: env.DAILY_OPS_TZ,
    })

    const html = formatDailyOpsTelegramHtml(snapshot)
    const delivery = await sendOpsTelegramAlert(html)

    console.log(
      JSON.stringify({
        scope: "daily-ops-summary",
        event: "completed",
        batchId,
        windowLabel: window.windowLabel,
        telegramSent: delivery.sent,
        orders: snapshot.orders,
        payments: snapshot.payments,
        queues: snapshot.queues,
      })
    )
    return { batchId, sent: delivery.sent }
  } catch (error) {
    const errorName = error instanceof Error ? error.name : "Error"
    console.error(
      JSON.stringify({
        scope: "daily-ops-summary",
        event: "failed",
        batchId,
        error: errorName,
      })
    )
    await sendOpsTelegramAlert(
      formatDailyOpsFailureHtml({
        batchId,
        serviceEnv: env.APP_ENV,
        errorName,
        executedAtLabel: formatExecutedAtLabel(now, env.DAILY_OPS_TZ),
        timeZone: env.DAILY_OPS_TZ,
      })
    )
    throw error
  }
}

export async function scheduleDailyOpsSummary(): Promise<void> {
  await dailyOpsQueue.upsertJobScheduler(
    "daily-ops-summary",
    {
      pattern: env.DAILY_OPS_CRON,
      tz: env.DAILY_OPS_TZ,
    },
    {
      name: "summary",
      data: { lookbackHours: 24 },
    }
  )
}

export function startDailyOpsWorker(): Worker {
  return new Worker(
    QUEUE_NAMES.dailyOpsSummary,
    async (job) => {
      const data = dailyOpsSummaryJobSchema.parse(job.data ?? {})
      return runDailyOpsSummaryOnce(new Date(), data.lookbackHours)
    },
    { connection: bullConnection(), concurrency: 1 }
  )
}

const isEntryScript =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]!).href

if (isEntryScript && process.argv.includes("--once")) {
  runDailyOpsSummaryOnce()
    .then(async () => {
      await dailyOpsQueue.close()
      await telegramOutboundQueue.close()
      await reservationQueue.close()
      await khqrQueue.close()
      await queueConnection.quit()
      await redis.quit()
      await closeDb()
      process.exit(0)
    })
    .catch(async (error) => {
      console.error(error)
      await dailyOpsQueue.close().catch(() => {})
      await telegramOutboundQueue.close().catch(() => {})
      await reservationQueue.close().catch(() => {})
      await khqrQueue.close().catch(() => {})
      await queueConnection.quit().catch(() => {})
      await redis.quit().catch(() => {})
      await closeDb().catch(() => {})
      process.exit(1)
    })
}
