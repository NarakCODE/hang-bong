import { closeDb } from "@hangbong/db"

import { buildApp } from "./app.js"
import { env } from "./env.js"
import { isEmailConfigured } from "./lib/email.js"
import { redis } from "./lib/redis.js"
import { realtimeHub } from "./lib/realtime.js"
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
    app.log.info(
      { signal, realtimeStats: realtimeHub.getStats() },
      "shutting down"
    )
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

app.log.info(
  {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    apiPublicUrl: env.API_PUBLIC_URL,
    miniAppBaseUrl: env.MINI_APP_BASE_URL,
    corsOrigins: env.CORS_ORIGIN.split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    emailMode: env.EMAIL_MODE,
    emailConfigured: isEmailConfigured(),
    emailDevOverrideActive: Boolean(env.EMAIL_DEV_OVERRIDE),
    emailRedirectActive: Boolean(env.EMAIL_REDIRECT_TO),
    googleOAuthConfigured: Boolean(
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ),
    telegramOAuthConfigured: Boolean(
      env.TELEGRAM_CLIENT_ID && env.TELEGRAM_CLIENT_SECRET
    ),
  },
  "api startup config"
)
