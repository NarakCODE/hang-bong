import { Worker } from "bullmq"

import {
  QUEUE_NAMES,
  subscriptionLifecycleJobSchema,
} from "@hangbong/contracts"
import {
  claimSubscriptionAlertDelivery,
  completeSubscriptionAlertDelivery,
  createNotificationForUsers,
  createResendEmailTransport,
  markSubscriptionLastReminded,
  resolveStoreSubscriptionAlertContext,
  runSubscriptionLifecycleSweep,
  type EmailTransport,
} from "@hangbong/db"

import { env } from "./env.js"
import { enqueueOutbound, subscriptionLifecycleQueue } from "./queues.js"
import { bullConnection, redis } from "./redis.js"
import {
  dispatchSubscriptionAlertWith,
  runSubscriptionLifecycleJobWith,
  type SubscriptionAlertDispatchDeps,
  type SubscriptionAlertDispatchResult,
  type SubscriptionAlertDispatchTarget,
  type SubscriptionLifecycleJobDeps,
  type SubscriptionLifecycleJobResult,
} from "./subscription-lifecycle-pure.js"

const defaultEmailTransport: EmailTransport = createResendEmailTransport({
  nodeEnv: env.NODE_ENV,
  emailMode: env.EMAIL_MODE,
  resendApiKey: env.RESEND_API_KEY,
  emailFrom: env.EMAIL_FROM,
  emailReplyTo: env.EMAIL_REPLY_TO,
  emailDevOverride: env.EMAIL_DEV_OVERRIDE,
  emailRedirectTo: env.EMAIL_REDIRECT_TO,
})

function buildDefaultDispatchDeps(): SubscriptionAlertDispatchDeps {
  return {
    appBaseUrl: env.MINI_APP_BASE_URL,
    timeZone: env.SUBSCRIPTION_ALERT_TZ,
    emailTransport: defaultEmailTransport,
    resolveContext: resolveStoreSubscriptionAlertContext,
    claimDelivery: claimSubscriptionAlertDelivery,
    completeDelivery: completeSubscriptionAlertDelivery,
    createNotificationForUsers,
    publishUserNotification: async (item) => {
      await redis
        .publish(
          `ws:user:${item.userId}`,
          JSON.stringify({ type: "notification.created", notification: item })
        )
        .catch(() => {})
    },
    enqueueTelegram: enqueueOutbound,
  }
}

export async function dispatchSubscriptionAlert(
  target: SubscriptionAlertDispatchTarget,
  overrides?: Partial<SubscriptionAlertDispatchDeps>
): Promise<SubscriptionAlertDispatchResult> {
  return dispatchSubscriptionAlertWith(target, {
    ...buildDefaultDispatchDeps(),
    ...overrides,
  })
}

export async function runSubscriptionLifecycleJob(
  options?: { limit?: number; now?: Date },
  overrides?: Partial<SubscriptionLifecycleJobDeps>
): Promise<SubscriptionLifecycleJobResult> {
  return runSubscriptionLifecycleJobWith(options ?? {}, {
    ...buildDefaultDispatchDeps(),
    windowStartHour: env.SUBSCRIPTION_ALERT_WINDOW_START_HOUR,
    windowEndHour: env.SUBSCRIPTION_ALERT_WINDOW_END_HOUR,
    runSweep: runSubscriptionLifecycleSweep,
    markLastReminded: markSubscriptionLastReminded,
    logError: (payload) => console.error(JSON.stringify(payload)),
    ...overrides,
  })
}

export async function scheduleSubscriptionLifecycle(): Promise<void> {
  await subscriptionLifecycleQueue.upsertJobScheduler(
    "subscription-lifecycle-hourly",
    {
      pattern: env.SUBSCRIPTION_ALERT_CRON,
      tz: env.SUBSCRIPTION_ALERT_TZ,
    },
    {
      name: "sweep",
      data: { limit: 100 },
      opts: {
        removeOnComplete: { count: 24 },
        removeOnFail: { count: 50 },
      },
    }
  )
}

export function startSubscriptionLifecycleWorker(): Worker {
  return new Worker(
    QUEUE_NAMES.subscriptionLifecycle,
    async (job) => {
      const data = subscriptionLifecycleJobSchema.parse(job.data ?? {})
      return runSubscriptionLifecycleJob({ limit: data.limit })
    },
    { connection: bullConnection(), concurrency: 1 }
  )
}
