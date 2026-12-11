import { createHmac } from "node:crypto"
import { Worker } from "bullmq"

import {
  QUEUE_NAMES,
  formatMinor,
  type TelegramOutboundJob,
  type WebhookDeliveryJob,
} from "@hangbong/contracts"
import {
  claimDueScheduledBroadcasts,
  claimOrderReminderSent,
  findDueUnpaidOrderReminders,
  loadWebhookDeliveryTarget,
  recordWebhookDeliveryResult,
} from "@hangbong/db"

import { env } from "./env.js"
import {
  enqueueOutbound,
  enqueueOutboundBulk,
  growthSchedulerQueue,
} from "./queues.js"
import { bullConnection, redis } from "./redis.js"

function escapeTelegramHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
}

function isDisallowedWebhookHost(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr)
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "Webhook protocol must be http or https"
    }
    const host = parsed.hostname.toLowerCase()
    if (
      host === "169.254.169.254" ||
      host.startsWith("169.254.") ||
      host === "metadata.google.internal"
    ) {
      return "Cloud metadata targets are blocked"
    }
    if (env.APP_ENV === "production") {
      if (
        host === "localhost" ||
        host === "127.0.0.1" ||
        host === "::1" ||
        host.endsWith(".local") ||
        host.endsWith(".internal") ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host)
      ) {
        return "Private network webhook hosts are blocked in production"
      }
      if (parsed.protocol !== "https:") {
        return "HTTPS is required for production webhooks"
      }
    }
    return null
  } catch {
    return "Malformed webhook URL"
  }
}

export async function runGrowthSchedulerTick(): Promise<{
  dispatchedBroadcasts: number
  sentReminders: number
}> {
  let dispatchedBroadcasts = 0
  let sentReminders = 0

  const dueBroadcasts = await claimDueScheduledBroadcasts(10)
  for (const { broadcast, recipients } of dueBroadcasts) {
    if (recipients.length === 0) continue
    const hasCta = Boolean(broadcast.ctaLabel?.trim() && broadcast.ctaUrl?.trim())
    const hasPhoto = Boolean(broadcast.attachmentObjectKey || broadcast.photoUrl)
    const replyUrlButtons = hasCta
      ? [{ text: broadcast.ctaLabel!.trim(), url: broadcast.ctaUrl!.trim() }]
      : undefined

    const jobs: TelegramOutboundJob[] = []
    for (const recipient of recipients) {
      const chatId = Number(recipient.externalUserId)
      if (!Number.isSafeInteger(chatId)) continue
      const personalized = broadcast.messageText.replaceAll(
        "{{first_name}}",
        "there"
      )
      const text = hasCta ? escapeTelegramHtml(personalized) : personalized
      jobs.push({
        groupKey: broadcast.storeId,
        storeId: broadcast.storeId,
        chatId,
        kind: hasPhoto ? "photo" : "text",
        text: hasPhoto ? text.slice(0, 1024) : text.slice(0, 4000),
        ...(broadcast.attachmentObjectKey
          ? { attachmentObjectKey: broadcast.attachmentObjectKey }
          : broadcast.photoUrl
            ? { photoUrl: broadcast.photoUrl }
            : {}),
        ...(replyUrlButtons ? { replyUrlButtons } : {}),
        broadcastId: broadcast.id,
        broadcastRecipientId: recipient.id,
      })
    }
    if (jobs.length > 0) {
      await enqueueOutboundBulk(jobs)
      dispatchedBroadcasts += 1
      await redis
        .publish(
          `orders:events:${broadcast.storeId}`,
          JSON.stringify({
            type: "broadcasts_updated",
            broadcastId: broadcast.id,
          })
        )
        .catch(() => {})
    }
  }

  const dueReminders = await findDueUnpaidOrderReminders(50)
  const webBase = env.MINI_APP_BASE_URL || "http://localhost:3000"
  for (const row of dueReminders) {
    const chatId = Number(row.telegramChatId)
    if (!Number.isSafeInteger(chatId)) continue
    const claimed = await claimOrderReminderSent(row.orderId)
    if (!claimed) continue

    const customerName =
      [row.customerFirstName, row.customerLastName]
        .filter((part): part is string => Boolean(part?.trim()))
        .join(" ") || "there"
    const formattedTotal = formatMinor(row.totalMinor, row.currency)
    const body = row.config.messageTemplate
      .replaceAll("{{name}}", customerName)
      .replaceAll("{{orderNumber}}", row.orderNumber)
      .replaceAll("{{total}}", formattedTotal)
      .replaceAll("{{storeName}}", row.storeName)

    const trackUrl = `${webBase}/track/${encodeURIComponent(row.trackingToken)}`
    await enqueueOutbound({
      groupKey: row.storeId,
      storeId: row.storeId,
      chatId,
      kind: "text",
      text: escapeTelegramHtml(body).slice(0, 3900),
      orderId: row.orderId,
      replyUrlButtons: [{ text: "View Order & Pay", url: trackUrl }],
    })
    sentReminders += 1
  }

  return { dispatchedBroadcasts, sentReminders }
}

export async function scheduleGrowthJobs(): Promise<void> {
  await growthSchedulerQueue.upsertJobScheduler(
    "growth-scheduler-tick",
    { every: 60_000 },
    { name: "growth-tick", data: { limit: 50 } }
  )
}

export function createGrowthSchedulerWorker(): Worker {
  return new Worker(
    QUEUE_NAMES.growthScheduler,
    async () => runGrowthSchedulerTick(),
    { connection: bullConnection(), concurrency: 1 }
  )
}

export function createWebhookDeliveryWorker(): Worker<WebhookDeliveryJob> {
  return new Worker<WebhookDeliveryJob>(
    QUEUE_NAMES.webhookDelivery,
    async (job) => {
      const target = await loadWebhookDeliveryTarget(job.data.deliveryId)
      if (!target || !target.webhook.enabled) {
        return { skipped: true }
      }
      const blockedReason = isDisallowedWebhookHost(target.webhook.url)
      if (blockedReason) {
        await recordWebhookDeliveryResult({
          deliveryId: target.delivery.id,
          webhookId: target.webhook.id,
          ok: false,
          attempts: job.attemptsMade + 1,
          responseStatus: null,
          errorMessage: blockedReason,
        })
        return { blocked: true }
      }

      const envelope = JSON.stringify({
        id: target.delivery.id,
        event: target.delivery.eventType,
        storeId: target.delivery.storeId,
        createdAt: target.delivery.createdAt.toISOString(),
        data: target.delivery.payloadJson,
      })
      const sig = createHmac("sha256", target.webhook.signingSecret)
        .update(envelope, "utf8")
        .digest("hex")

      try {
        const response = await fetch(target.webhook.url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-hangbong-event": target.delivery.eventType,
            "x-hangbong-delivery": target.delivery.id,
            "x-hangbong-signature": `sha256=${sig}`,
          },
          body: envelope,
          signal: AbortSignal.timeout(10_000),
          redirect: "error",
        })
        if (!response.ok) {
          await recordWebhookDeliveryResult({
            deliveryId: target.delivery.id,
            webhookId: target.webhook.id,
            ok: false,
            attempts: job.attemptsMade + 1,
            responseStatus: response.status,
            errorMessage: `HTTP ${response.status}`,
          })
          throw new Error(`Webhook HTTP ${response.status}`)
        }
        await recordWebhookDeliveryResult({
          deliveryId: target.delivery.id,
          webhookId: target.webhook.id,
          ok: true,
          attempts: job.attemptsMade + 1,
          responseStatus: response.status,
          errorMessage: null,
        })
        return { delivered: true, status: response.status }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Webhook delivery failed"
        await recordWebhookDeliveryResult({
          deliveryId: target.delivery.id,
          webhookId: target.webhook.id,
          ok: false,
          attempts: job.attemptsMade + 1,
          responseStatus: null,
          errorMessage: message,
        })
        throw error
      }
    },
    { connection: bullConnection(), concurrency: 5 }
  )
}
