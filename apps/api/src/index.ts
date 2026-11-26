import { closeDb } from "@hangbong/db"

import { buildApp } from "./app.js"
import { env } from "./env.js"
import { redis } from "./lib/redis.js"
import { telegramOutboundQueue } from "./queues.js"

const app = await buildApp()

async function shutdown(signal: string): Promise<void> {
  app.log.info({ signal }, "shutting down")
  await app.close()
  await telegramOutboundQueue.close()
  await redis.quit()
  await closeDb()
}

process.on("SIGINT", () => {
  void shutdown("SIGINT").then(() => process.exit(0))
})
process.on("SIGTERM", () => {
  void shutdown("SIGTERM").then(() => process.exit(0))
})

await app.listen({ port: env.PORT, host: "0.0.0.0" })
