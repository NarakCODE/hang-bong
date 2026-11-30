import { createServer, type Server } from "node:http"
import type { Worker } from "bullmq"

import { closeDb, pingDb } from "@hangbong/db"

import { env } from "./env.js"
import {
  scheduleDailyOpsSummary,
  startDailyOpsWorker,
} from "./daily-ops-summary.js"
import { scheduleKhqrPoller, startKhqrWorker } from "./khqr-poller.js"
import {
  dailyOpsQueue,
  khqrQueue,
  reservationQueue,
  telegramOutboundQueue,
} from "./queues.js"
import { queueConnection, redis } from "./redis.js"
import {
  scheduleOperationalPrune,
  scheduleReservationSweep,
  startReservationWorker,
} from "./reservation-expiry.js"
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
const reservationWorker = startReservationWorker()
const khqrWorker = env.BAKONG_API_TOKEN ? startKhqrWorker() : null
const dailyOpsWorker = startDailyOpsWorker()

attachWorkerErrorLog(telegramWorker, "telegram-outbound")
attachWorkerErrorLog(reservationWorker, "reservation-expiry")
attachWorkerErrorLog(dailyOpsWorker, "daily-ops-summary")
if (khqrWorker) {
  attachWorkerErrorLog(khqrWorker, "khqr-poller")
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
}

telegramWorker.on("failed", (job, error) => {
  logJobFailure(job, error)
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

await scheduleReservationSweep()
await scheduleOperationalPrune()
await scheduleKhqrPoller()
await scheduleDailyOpsSummary()

let shuttingDown = false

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
    khqrPolling: Boolean(env.BAKONG_API_TOKEN),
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
    await telegramWorker.close()
    await reservationWorker.close()
    if (khqrWorker) await khqrWorker.close()
    await dailyOpsWorker.close()
    await telegramOutboundQueue.close()
    await reservationQueue.close()
    await khqrQueue.close()
    await dailyOpsQueue.close()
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
