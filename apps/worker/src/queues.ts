import { Queue } from "bullmq"

import { QUEUE_NAMES, type TelegramOutboundJob } from "@hangbong/contracts"

import { bullConnection } from "./redis.js"

export const telegramOutboundQueue = new Queue<TelegramOutboundJob>(
  QUEUE_NAMES.telegramOutbound,
  {
    connection: bullConnection(),
    defaultJobOptions: {
      attempts: 8,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    },
  }
)

export const reservationQueue = new Queue(QUEUE_NAMES.reservationExpiry, {
  connection: bullConnection(),
})

export const khqrQueue = new Queue(QUEUE_NAMES.khqrPoller, {
  connection: bullConnection(),
})

export async function enqueueOutbound(job: TelegramOutboundJob): Promise<void> {
  await telegramOutboundQueue.add(job.kind, {
    ...job,
    groupKey: job.storeId,
  })
}
