import { createServer, type Server } from "node:http"
import type { Worker } from "bullmq"

import { closeDb, countStuckOutboxEvents, pingDb } from "@hangbong/db"

import { env } from "./env.js"
import {
  logChannelInboundFailure,
  scheduleChannelInboundRecovery,
  startChannelInboundWorker,
} from "./channel-inbound.js"
import {
  logChannelOutboundFailure,
  scheduleChannelOutboxRecovery,
  startChannelOutboundWorker,
} from "./channel-outbound.js"
import {
  scheduleDailyOpsSummary,
  startDailyOpsWorker,
} from "./daily-ops-summary.js"
import {
  createGrowthSchedulerWorker,
  createWebhookDeliveryWorker,
  scheduleGrowthJobs,
} from "./growth-scheduler.js"
import { startOutboxDispatcherLoop } from "./outbox-dispatcher.js"
import {
  scheduleKhqrPoller,
  startKhqrWorker,
} from "./khqr-poller.js"
import {
  schedulePaywayReconcile,
  startPaywayReconcileWorker,
} from "./payway-reconcile.js"
import {
  channelInboundQueue,
  channelOutboundQueue,
  dailyOpsQueue,
  growthSchedulerQueue,
  khqrQueue,
  orderReviewPromptQueue,
  paywayReconcileQueue,
  reservationQueue,
  subscriptionLifecycleQueue,
  telegramOutboundQueue,
  webhookDeliveryQueue,
} from "./queues.js"
import { startOrderReviewPromptWorker } from "./order-review-prompt.js"
import { queueConnection, redis } from "./redis.js"
import {
  scheduleOperationalPrune,
  scheduleReservationSweep,
  startReservationWorker,
} from "./reservation-expiry.js"
import {
  scheduleSubscriptionLifecycle,
  startSubscriptionLifecycleWorker,
} from "./subscription-lifecycle.js"
import {
  logJobFailure,
  startTelegramOutboundWorker,
} from "./telegram-outbound.js"

function attachWorkerErrorLog(worker: Worker, scope: string): void {
  worker.on("error", (error) => {
    console.error(
      JSON.stringify({
        scope,
        event: "worker-error",
        name: error.name,
        message: error.message,
      })
    )
  })
}

const telegramWorker = startTelegramOutboundWorker()
const channelOutboundWorker = startChannelOutboundWorker()
const channelInboundWorker = startChannelInboundWorker()
const reservationWorker = startReservationWorker()
const khqrWorker = startKhqrWorker()
const paywayReconcileWorker = startPaywayReconcileWorker()
const dailyOpsWorker = startDailyOpsWorker()
const growthSchedulerWorker = createGrowthSchedulerWorker()
const webhookDeliveryWorker = createWebhookDeliveryWorker()
const subscriptionLifecycleWorker = startSubscriptionLifecycleWorker()
const orderReviewPromptWorker = startOrderReviewPromptWorker()

attachWorkerErrorLog(telegramWorker, "telegram-outbound")
attachWorkerErrorLog(channelOutboundWorker, "channel-outbound")
attachWorkerErrorLog(channelInboundWorker, "channel-inbound")
attachWorkerErrorLog(reservationWorker, "reservation-expiry")
attachWorkerErrorLog(khqrWorker, "khqr-poller")
attachWorkerErrorLog(paywayReconcileWorker, "payway-reconcile")
attachWorkerErrorLog(dailyOpsWorker, "daily-ops-summary")
attachWorkerErrorLog(growthSchedulerWorker, "growth-scheduler")
attachWorkerErrorLog(webhookDeliveryWorker, "webhook-delivery")
attachWorkerErrorLog(subscriptionLifecycleWorker, "subscription-lifecycle")
attachWorkerErrorLog(orderReviewPromptWorker, "order-review-prompt")
khqrWorker.on("failed", (job, error) => {
  console.error(
    JSON.stringify({
      scope: "khqr-poller",
      jobId: job?.id ?? null,
      name: error.name,
      message: error.message,
    })
  )
})
paywayReconcileWorker.on("failed", (job, error) => {
  console.error(
    JSON.stringify({
      scope: "payway-reconcile",
      jobId: job?.id ?? null,
      name: error.name,
      message: error.message,
    })
  )
})

telegramWorker.on("failed", (job, error) => {
  logJobFailure(job, error)
})
channelOutboundWorker.on("failed", (job, error) => {
  logChannelOutboundFailure(job, error)
})
channelInboundWorker.on("failed", (job, error) => {
  logChannelInboundFailure(job, error)
})
reservationWorker.on("failed", (job, error) => {
  console.error(
    JSON.stringify({
      scope: "reservation-expiry",
      jobId: job?.id ?? null,
      name: error.name,
      message: error.message,
    })
  )
})
dailyOpsWorker.on("failed", (job, error) => {
  console.error(
    JSON.stringify({
      scope: "daily-ops-summary",
      jobId: job?.id ?? null,
      name: error.name,
      message: error.message,
    })
  )
})
subscriptionLifecycleWorker.on("failed", (job, error) => {
  console.error(
    JSON.stringify({
      scope: "subscription-lifecycle",
      jobId: job?.id ?? null,
      name: error.name,
      message: error.message,
    })
  )
})

await scheduleReservationSweep()
await scheduleOperationalPrune()
await scheduleKhqrPoller()
await schedulePaywayReconcile()
await scheduleDailyOpsSummary()
await scheduleGrowthJobs()
await scheduleChannelOutboxRecovery()
await scheduleChannelInboundRecovery()
await scheduleSubscriptionLifecycle()

const outboxMonitorTimer = setInterval(() => {
  if (shuttingDown) return
  void countStuckOutboxEvents(3, 2)
    .then((count: number) => {
      if (count > 0) {
        console.warn(
          JSON.stringify({
            scope: "worker-monitor",
            severity: "warning",
            alert: "outbox_backlog",
            count,
          })
        )
      }
    })
    .catch((error: unknown) => {
      console.error(
        JSON.stringify({
          scope: "worker-monitor",
          event: "outbox_check_failed",
          message: error instanceof Error ? error.message : "Unknown error",
        })
      )
    })
}, 60_000)
outboxMonitorTimer.unref()

let shuttingDown = false
const outboxDispatcher = startOutboxDispatcherLoop(() => shuttingDown)

async function probeDependency<T>(promise: Promise<T>, label: string): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timeout`)), 3000)
      }),
    ])
    return "ok"
  } catch {
    return "error"
  } finally {
    if (timer) clearTimeout(timer)
  }
}

const health: Server = createServer((request, response) => {
  if (request.url === "/health") {
    response.writeHead(200, { "content-type": "application/json" })
    response.end(
      JSON.stringify({ data: { ok: true, service: "hangbong-worker" } })
    )
    return
  }
  if (request.url === "/ready") {
    if (shuttingDown) {
      response.writeHead(503, { "content-type": "application/json" })
      response.end(
        JSON.stringify({
          data: { ok: false, service: "hangbong-worker", reason: "shutting_down" },
        })
      )
      return
    }
    void Promise.all([
      probeDependency(pingDb(), "db"),
      probeDependency(
        redis.ping().then((res) => {
          if (res !== "PONG") throw new Error("unexpected ping")
        }),
        "redis"
      ),
    ]).then(([db, redisStatus]) => {
      const ok = db === "ok" && redisStatus === "ok"
      response.writeHead(ok ? 200 : 503, { "content-type": "application/json" })
      response.end(
        JSON.stringify({
          data: {
            ok,
            service: "hangbong-worker",
            checks: { db, redis: redisStatus },
            process: {
              uptimeSeconds: Math.floor(process.uptime()),
              rssBytes: process.memoryUsage().rss,
              heapUsedBytes: process.memoryUsage().heapUsed,
            },
          },
        })
      )
    })
    return
  }
  response.writeHead(404)
  response.end()
})

await new Promise<void>((resolve) => {
  health.listen(env.WORKER_HEALTH_PORT, "0.0.0.0", () => resolve())
})

console.log(
  JSON.stringify({
    scope: "worker",
    event: "listening",
    port: env.WORKER_HEALTH_PORT,
    paywayReconcile: true,
    dailyOpsAlerts: Boolean(
      env.TELEGRAM_NOTIFY_BOT_TOKEN && env.TELEGRAM_NOTIFY_CHAT_ID
    ),
  })
)

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  const forceTimer = setTimeout(() => {
    console.error(
      JSON.stringify({ scope: "worker", event: "shutdown_timeout", signal })
    )
    process.exit(1)
  }, 45_000)
  forceTimer.unref()

  try {
    console.log(JSON.stringify({ scope: "worker", event: "shutdown", signal }))
    clearInterval(outboxMonitorTimer)
    await outboxDispatcher.stop()
    await telegramWorker.close()
    await channelOutboundWorker.close()
    await channelInboundWorker.close()
    await reservationWorker.close()
    await khqrWorker.close()
    await paywayReconcileWorker.close()
    await dailyOpsWorker.close()
    await growthSchedulerWorker.close()
    await webhookDeliveryWorker.close()
    await subscriptionLifecycleWorker.close()
    await orderReviewPromptWorker.close()
    await telegramOutboundQueue.close()
    await channelOutboundQueue.close()
    await channelInboundQueue.close()
    await reservationQueue.close()
    await khqrQueue.close()
    await paywayReconcileQueue.close()
    await dailyOpsQueue.close()
    await growthSchedulerQueue.close()
    await webhookDeliveryQueue.close()
    await subscriptionLifecycleQueue.close()
    await orderReviewPromptQueue.close()
    await new Promise<void>((resolve, reject) => {
      health.close((error) => (error ? reject(error) : resolve()))
    })
    await queueConnection.quit()
    await redis.quit()
    await closeDb()
  } finally {
    clearTimeout(forceTimer)
  }
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void shutdown(signal)
      .then(() => process.exit(0))
      .catch((error) => {
        console.error(
          JSON.stringify({
            scope: "worker",
            event: "shutdown-error",
            signal,
            message: error instanceof Error ? error.message : "Unknown error",
          })
        )
        process.exit(1)
      })
  })
}
