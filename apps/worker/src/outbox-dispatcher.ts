import { randomUUID } from "node:crypto"

import {
  claimPendingOutboxEvents,
  markOutboxEventProcessed,
  recordOutboxEventFailure,
  type OutboxEventDto,
} from "@hangbong/db"

import {
  dispatchPaymentOutboxEvents,
  type OutboxDispatchDeps,
} from "./khqr-poller-batch.js"
import { workerOutboxDeps } from "./khqr-poller.js"
import {
  publishWorkerInboxFrame,
  type WorkerInboxFrame,
} from "./realtime-publish.js"
import { redis } from "./redis.js"

const DEFAULT_BATCH_SIZE = 25
const DEFAULT_LEASE_MS = 30_000
const DEFAULT_POLL_INTERVAL_MS = 2_000

const INBOX_FRAME_EVENT_TYPES = new Set<string>([
  "inbox.message.created",
  "inbox.message.status_changed",
  "inbox.conversation.updated",
  "inbox.unread_count",
  "inbox.payment_request.updated",
  "channel.connection.updated",
])

export async function runOutboxDispatchBatch(options?: {
  workerId?: string
  limit?: number
  leaseMs?: number
  deps?: OutboxDispatchDeps
}): Promise<{ claimed: number; processed: number; failed: number }> {
  const workerId = options?.workerId ?? `outbox-${randomUUID()}`
  const events = await claimPendingOutboxEvents(
    options?.limit ?? DEFAULT_BATCH_SIZE,
    workerId,
    options?.leaseMs ?? DEFAULT_LEASE_MS
  )
  if (events.length === 0) {
    return { claimed: 0, processed: 0, failed: 0 }
  }

  const paymentEvents: OutboxEventDto[] = []
  const genericEvents: OutboxEventDto[] = []
  for (const event of events) {
    const payload = event.payload as { paymentRequest?: unknown }
    if (
      event.eventType === "payment.verified" ||
      payload.paymentRequest !== undefined
    ) {
      paymentEvents.push(event)
    } else {
      genericEvents.push(event)
    }
  }

  let processed = 0
  let failed = 0

  if (paymentEvents.length > 0) {
    const res = await dispatchPaymentOutboxEvents(
      paymentEvents,
      options?.deps ?? workerOutboxDeps
    )
    processed += res.processed
    failed += res.failed
  }

  for (const event of genericEvents) {
    try {
      if (INBOX_FRAME_EVENT_TYPES.has(event.eventType)) {
        await publishWorkerInboxFrame(
          event.storeId,
          event.payload as WorkerInboxFrame
        )
      } else if (event.eventType.startsWith("order.")) {
        await redis
          .publish(
            `orders:events:${event.storeId}`,
            JSON.stringify(event.payload)
          )
          .catch(() => {})
      }
      const finalized = await markOutboxEventProcessed(
        event.id,
        event.claimGeneration
      )
      if (finalized.applied) {
        processed += 1
      }
    } catch (error) {
      failed += 1
      const message =
        error instanceof Error ? error.message : "Outbox dispatch failed"
      await recordOutboxEventFailure(
        event.id,
        message,
        event.claimGeneration
      ).catch(() => {})
    }
  }

  return { claimed: events.length, processed, failed }
}

export function startOutboxDispatcherLoop(
  isShuttingDown: () => boolean,
  intervalMs = DEFAULT_POLL_INTERVAL_MS
): { stop: () => Promise<void> } {
  const workerId = `worker-outbox-${randomUUID()}`
  let inFlight: Promise<unknown> | null = null

  const timer = setInterval(() => {
    if (isShuttingDown() || inFlight) return
    inFlight = runOutboxDispatchBatch({ workerId })
      .catch((error: unknown) => {
        console.error(
          JSON.stringify({
            scope: "outbox-dispatcher",
            event: "batch_failed",
            message: error instanceof Error ? error.message : "Unknown error",
          })
        )
      })
      .finally(() => {
        inFlight = null
      })
  }, intervalMs)
  timer.unref()

  return {
    stop: async () => {
      clearInterval(timer)
      if (inFlight) {
        await inFlight.catch(() => {})
      }
    },
  }
}
