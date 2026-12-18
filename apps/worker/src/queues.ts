import { Queue } from "bullmq"

import {
  QUEUE_NAMES,
  type ChannelInboundJob,
  type ChannelOutboundJob,
  type OrderReviewPromptJob,
  type SubscriptionLifecycleJob,
  type TelegramOutboundJob,
  type WebhookDeliveryJob,
} from "@hangbong/contracts"

import { queueConnection } from "./redis.js"

export const telegramOutboundQueue = new Queue<TelegramOutboundJob>(
  QUEUE_NAMES.telegramOutbound,
  {
    connection: queueConnection,
    defaultJobOptions: {
      attempts: 8,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: { count: 100, age: 3600 },
      removeOnFail: { count: 500, age: 86400 },
    },
  }
)

export const channelInboundQueue = new Queue<ChannelInboundJob>(
  QUEUE_NAMES.channelInbound,
  {
    connection: queueConnection,
    defaultJobOptions: {
      attempts: 8,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: { count: 200, age: 3600 },
      removeOnFail: { count: 500, age: 86400 },
    },
  }
)

export const channelOutboundQueue = new Queue<ChannelOutboundJob>(
  QUEUE_NAMES.channelOutbound,
  {
    connection: queueConnection,
    defaultJobOptions: {
      attempts: 8,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: { count: 200, age: 3600 },
      removeOnFail: { count: 500, age: 86400 },
    },
  }
)

export const reservationQueue = new Queue(QUEUE_NAMES.reservationExpiry, {
  connection: queueConnection,
  defaultJobOptions: {
    removeOnComplete: { count: 20 },
    removeOnFail: { count: 50 },
  },
})

export const khqrQueue = new Queue(QUEUE_NAMES.khqrPoller, {
  connection: queueConnection,
  defaultJobOptions: {
    removeOnComplete: { count: 20 },
    removeOnFail: { count: 50 },
  },
})

export const paywayReconcileQueue = new Queue(QUEUE_NAMES.paywayReconcile, {
  connection: queueConnection,
  defaultJobOptions: {
    removeOnComplete: { count: 20 },
    removeOnFail: { count: 50 },
  },
})

export const dailyOpsQueue = new Queue(QUEUE_NAMES.dailyOpsSummary, {
  connection: queueConnection,
  defaultJobOptions: {
    removeOnComplete: { count: 20 },
    removeOnFail: { count: 50 },
  },
})

export const growthSchedulerQueue = new Queue(QUEUE_NAMES.growthScheduler, {
  connection: queueConnection,
  defaultJobOptions: {
    removeOnComplete: { count: 20 },
    removeOnFail: { count: 50 },
  },
})

export const webhookDeliveryQueue = new Queue<WebhookDeliveryJob>(
  QUEUE_NAMES.webhookDelivery,
  {
    connection: queueConnection,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 3000 },
      removeOnComplete: { count: 200, age: 3600 },
      removeOnFail: { count: 500, age: 86400 },
    },
  }
)

export const subscriptionLifecycleQueue = new Queue<SubscriptionLifecycleJob>(
  QUEUE_NAMES.subscriptionLifecycle,
  {
    connection: queueConnection,
    defaultJobOptions: {
      removeOnComplete: { count: 24 },
      removeOnFail: { count: 50 },
    },
  }
)

export const orderReviewPromptQueue = new Queue<OrderReviewPromptJob>(
  QUEUE_NAMES.orderReviewPrompt,
  {
    connection: queueConnection,
    defaultJobOptions: {
      attempts: 4,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: { count: 200, age: 86400 },
      removeOnFail: { count: 500, age: 86400 },
    },
  }
)

export async function enqueueWebhookDeliveryBulk(
  jobs: readonly WebhookDeliveryJob[]
): Promise<void> {
  if (jobs.length === 0) return
  await webhookDeliveryQueue.addBulk(
    jobs.map((job) => ({
      name: "deliver",
      data: job,
      opts: { jobId: `wh:${job.deliveryId}` },
    }))
  )
}

export async function enqueueOutbound(job: TelegramOutboundJob): Promise<void> {
  await telegramOutboundQueue.add(job.kind, {
    ...job,
    groupKey: job.storeId,
  })
}

export async function enqueueOutboundBulk(
  jobs: readonly TelegramOutboundJob[]
): Promise<void> {
  if (jobs.length === 0) return
  if (jobs.length === 1) {
    await enqueueOutbound(jobs[0]!)
    return
  }
  await telegramOutboundQueue.addBulk(
    jobs.map((job) => ({
      name: job.kind,
      data: { ...job, groupKey: job.storeId },
    }))
  )
}
