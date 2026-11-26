import { createServer, type Server } from "node:http"

import { closeDb } from "@hangbong/db"

import { env } from "./env.js"
import { scheduleKhqrPoller, startKhqrWorker } from "./khqr-poller.js"
import { khqrQueue, reservationQueue, telegramOutboundQueue } from "./queues.js"
import { redis } from "./redis.js"
import {
  scheduleReservationSweep,
  startReservationWorker,
} from "./reservation-expiry.js"
import {
  logJobFailure,
  startTelegramOutboundWorker,
} from "./telegram-outbound.js"

const telegramWorker = startTelegramOutboundWorker()
const reservationWorker = startReservationWorker()
const khqrWorker = startKhqrWorker()

telegramWorker.on("failed", (job, error) => {
  logJobFailure(job, error)
})

await scheduleReservationSweep()
await scheduleKhqrPoller()

const health: Server = createServer((request, response) => {
  if (request.url === "/health") {
    response.writeHead(200, { "content-type": "application/json" })
    response.end(
      JSON.stringify({ data: { ok: true, service: "hangbong-worker" } })
    )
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
  })
)

async function shutdown(signal: string): Promise<void> {
  console.log(JSON.stringify({ scope: "worker", event: "shutdown", signal }))
  await telegramWorker.close()
  await reservationWorker.close()
  await khqrWorker.close()
  await telegramOutboundQueue.close()
  await reservationQueue.close()
  await khqrQueue.close()
  await new Promise<void>((resolve, reject) => {
    health.close((error) => (error ? reject(error) : resolve()))
  })
  await redis.quit()
  await closeDb()
}

process.on("SIGINT", () => {
  void shutdown("SIGINT").then(() => process.exit(0))
})
process.on("SIGTERM", () => {
  void shutdown("SIGTERM").then(() => process.exit(0))
})
