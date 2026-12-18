import { Queue } from "bullmq"

import {
  QUEUE_NAMES,
  type ChannelInboundJob,
  type ChannelOutboundJob,
  type OrderReviewPromptJob,
  type TelegramOutboundJob,
  type WebhookDeliveryJob,
} from "@hangbong/contracts"

import { buildChannelOutboundJobId } from "./modules/channels/telegram-adapter-pure.js"
import { bullConnection } from "./lib/redis.js"

export const telegramOutboundQueue = new Queue<TelegramOutboundJob>(
  QUEUE_NAMES.telegramOutbound,
  {
    connection: bullConnection(),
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
    connection: bullConnection(),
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
    connection: bullConnection(),
    defaultJobOptions: {
      attempts: 8,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: { count: 200, age: 3600 },
      removeOnFail: { count: 500, age: 86400 },
    },
  }
)

export const webhookDeliveryQueue = new Queue<WebhookDeliveryJob>(
  QUEUE_NAMES.webhookDelivery,
  {
    connection: bullConnection(),
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 3000 },
      removeOnComplete: { count: 200, age: 3600 },
      removeOnFail: { count: 500, age: 86400 },
    },
  }
)

export const orderReviewPromptQueue = new Queue<OrderReviewPromptJob>(
  QUEUE_NAMES.orderReviewPrompt,
  {
    connection: bullConnection(),
    defaultJobOptions: {
      attempts: 4,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: { count: 200, age: 86400 },
      removeOnFail: { count: 500, age: 86400 },
    },
  }
)

export async function enqueueChannelInbound(
  job: ChannelInboundJob
): Promise<void> {
  await channelInboundQueue.add("inbound", job, {
    jobId: `inbound:${job.inboundEventId}`,
  })
}

export async function enqueueChannelOutbound(
  job: ChannelOutboundJob,
  options?: { retryNonce?: string }
): Promise<void> {
  await channelOutboundQueue.add("dispatch", job, {
    jobId: buildChannelOutboundJobId(job.outboxId, options?.retryNonce),
  })
}

export async function enqueueTelegram(job: TelegramOutboundJob): Promise<void> {
  await telegramOutboundQueue.add(job.kind, {
    ...job,
    groupKey: job.storeId,
  })
}

export async function enqueueTelegramBulk(
  jobs: readonly TelegramOutboundJob[]
): Promise<void> {
  if (jobs.length === 0) return
  if (jobs.length === 1) {
    await enqueueTelegram(jobs[0]!)
    return
  }
  await telegramOutboundQueue.addBulk(
    jobs.map((job) => ({
      name: job.kind,
      data: { ...job, groupKey: job.storeId },
    }))
  )
}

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

export async function enqueueOrderReviewPrompt(
  job: OrderReviewPromptJob,
  delayMinutes: number
): Promise<void> {
  const delayMs = Math.max(1, Math.min(10_080, Math.round(delayMinutes))) * 60_000
  await orderReviewPromptQueue.add("review_prompt", job, {
    jobId: `order-review:${job.orderId}`,
    delay: delayMs,
  })
}

async function closeQueueSafely(queue: {
  waitUntilReady(): Promise<unknown>
  close(): Promise<void>
}): Promise<void> {
  const ready = queue.waitUntilReady().catch(() => undefined)
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    ready,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, 2000)
      timer.unref?.()
    }),
  ])
  if (timer !== undefined) clearTimeout(timer)
  await queue.close().catch(() => undefined)
  await ready
}

export async function closeQueues(): Promise<void> {
  await Promise.allSettled([
    closeQueueSafely(telegramOutboundQueue),
    closeQueueSafely(channelInboundQueue),
    closeQueueSafely(channelOutboundQueue),
    closeQueueSafely(webhookDeliveryQueue),
    closeQueueSafely(orderReviewPromptQueue),
  ])
}
