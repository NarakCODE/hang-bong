import { closeDb } from "@hangbong/db"

import { buildApp } from "./app.js"
import { env } from "./env.js"
import { redis } from "./lib/redis.js"
import { telegramOutboundQueue } from "./queues.js"

const app = await buildApp()

let shuttingDown = false

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  const forceTimer = setTimeout(() => {
    app.log.error({ signal }, "graceful shutdown timed out; forcing exit")
    process.exit(1)
  }, 30_000)
  forceTimer.unref()

  try {
    app.log.info({ signal }, "shutting down")
    await app.close()
    await telegramOutboundQueue.close()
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
        app.log.error({ err: error, signal }, "shutdown failed")
        process.exit(1)
      })
  })
}

await app.listen({ port: env.PORT, host: "0.0.0.0" })
