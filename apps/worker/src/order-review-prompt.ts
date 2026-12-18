import { Worker } from "bullmq"

import {
  QUEUE_NAMES,
  orderReviewPromptJobSchema,
  resolveReviewConfig,
  type OrderReviewPromptJob,
} from "@hangbong/contracts"
import {
  claimCustomerReviewPrompt,
  claimOrderNotificationDelivery,
  findCustomerChannelContact,
  loadOrderReviewPromptTarget,
} from "@hangbong/db"

import { enqueueOutbound } from "./queues.js"
import { bullConnection } from "./redis.js"

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
}

function resolveLocale(
  storeLang: string | undefined,
  customerLang: string | null | undefined
): "en" | "km" {
  if (storeLang === "km") return "km"
  if (storeLang === "en") return "en"
  const norm = customerLang?.toLowerCase().trim() ?? ""
  return norm === "km" || norm.startsWith("km-") ? "km" : "en"
}

export async function processOrderReviewPrompt(
  raw: OrderReviewPromptJob
): Promise<{ sent: boolean; reason?: string }> {
  const data = orderReviewPromptJobSchema.parse(raw)
  const [{ order, store, customer }, tgContact] = await Promise.all([
    loadOrderReviewPromptTarget(data),
    findCustomerChannelContact(data.storeId, data.customerId, "telegram"),
  ])

  if (!order || !store || !customer || store.status !== "active") {
    return { sent: false, reason: "inactive_or_missing" }
  }
  if (
    order.fulfillmentStatus !== "completed" ||
    order.paymentStatus === "refunded" ||
    order.paymentStatus === "rejected"
  ) {
    return { sent: false, reason: "order_not_eligible" }
  }

  const review = resolveReviewConfig(store.botUiConfigJson)
  if (!review.googleMapsReviewUrl) {
    return { sent: false, reason: "review_url_unset" }
  }

  const chatId = tgContact ? Number(tgContact.externalUserId) : Number.NaN
  if (!Number.isSafeInteger(chatId)) {
    return { sent: false, reason: "no_telegram_chat" }
  }

  const claimedOrder = await claimOrderNotificationDelivery({
    storeId: store.id,
    orderId: order.id,
    statusKey: "review_prompt",
    channel: "telegram",
    recipient: String(chatId),
  })
  if (!claimedOrder) {
    return { sent: false, reason: "already_sent_for_order" }
  }

  const claimedCooldown = await claimCustomerReviewPrompt({
    storeId: store.id,
    customerId: customer.id,
    cooldownDays: review.cooldownDays,
  })
  if (!claimedCooldown) {
    return { sent: false, reason: "cooldown_active" }
  }

  const locale = resolveLocale(
    store.botUiConfigJson?.language,
    customer.languageCode
  )
  const storeName = escapeHtml(store.name)
  const orderNo = escapeHtml(order.orderNumber)
  const text =
    locale === "km"
      ? `<b>⭐ អរគុណសម្រាប់ការកម្មង់នៅ ${storeName}!</b>\nសង្ឃឹមថាអ្នកពេញចិត្តនឹងការកម្មង់ <code>#${orderNo}</code>។ ការវាយតម្លៃខ្លីៗលើ Google Maps ជួយលើកទឹកចិត្តក្រុមការងារយើងខ្លាំងណាស់!`
      : `<b>⭐ Thank you for ordering from ${storeName}!</b>\nWe hope you loved order <code>#${orderNo}</code>. A quick Google Maps review helps our team a lot!`

  await enqueueOutbound({
    groupKey: store.id,
    storeId: store.id,
    chatId,
    kind: "text",
    parseMode: "HTML",
    orderId: order.id,
    text,
    replyUrlButtons: [
      {
        text: locale === "km" ? "⭐ វាយតម្លៃឥឡូវនេះ" : "⭐ Write a Review",
        url: review.googleMapsReviewUrl,
        style: "primary",
      },
    ],
  })

  return { sent: true }
}

export function startOrderReviewPromptWorker(): Worker<OrderReviewPromptJob> {
  return new Worker<OrderReviewPromptJob>(
    QUEUE_NAMES.orderReviewPrompt,
    async (job) => {
      await processOrderReviewPrompt(job.data)
    },
    { connection: bullConnection(), concurrency: 5 }
  )
}
