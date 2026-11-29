import { Queue } from "bullmq"

import { QUEUE_NAMES, type TelegramOutboundJob } from "@hangbong/contracts"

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
