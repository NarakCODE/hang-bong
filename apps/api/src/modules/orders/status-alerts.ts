import { eq } from "drizzle-orm"

import {
  formatMinor,
  resolveReviewConfig,
  type Currency,
} from "@hangbong/contracts"
import {
  claimOrderNotificationDelivery,
  customers,
  findCustomerChannelContact,
  getDb,
  orderItems,
  stores,
  type Order,
} from "@hangbong/db"

import { env } from "../../env.js"
import { enqueueOrderReviewPrompt, enqueueTelegram } from "../../queues.js"
import {
  buildOrderStatusAlertMessage,
  resolveOrderAlertLocale,
  type OrderStatusAlertKey,
} from "./status-alerts-pure.js"

export {
  buildOrderStatusAlertMessage,
  resolveOrderAlertLocale,
  type OrderStatusAlertKey,
}

const db = getDb()

export async function sendDeduplicatedOrderStatusAlert(input: {
  order: Order
  status: OrderStatusAlertKey
  reason?: string | null
}): Promise<{ sent: boolean; reviewQueued: boolean }> {
  const { order, status } = input
  const [[store], [customer], tgContact, itemRows] = await Promise.all([
    db
      .select({
        name: stores.name,
        supportHandle: stores.supportHandle,
        botUiConfigJson: stores.botUiConfigJson,
      })
      .from(stores)
      .where(eq(stores.id, order.storeId))
      .limit(1),
    db
      .select({ languageCode: customers.languageCode })
      .from(customers)
      .where(eq(customers.id, order.customerId))
      .limit(1),
    findCustomerChannelContact(order.storeId, order.customerId, "telegram"),
    db
      .select({ fulfillmentType: orderItems.fulfillmentType })
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id)),
  ])
  if (!store) return { sent: false, reviewQueued: false }
  const isDigitalOnly =
    itemRows.length > 0 &&
    itemRows.every((row) => row.fulfillmentType !== "physical")

  const tgChatId = tgContact ? Number(tgContact.externalUserId) : Number.NaN
  let sent = false

  if (Number.isSafeInteger(tgChatId)) {
    const claimed = await claimOrderNotificationDelivery({
      storeId: order.storeId,
      orderId: order.id,
      statusKey: status,
      channel: "telegram",
      recipient: String(tgChatId),
    })
    if (claimed) {
      const locale = resolveOrderAlertLocale(
        store.botUiConfigJson?.language,
        customer?.languageCode
      )
      const text = buildOrderStatusAlertMessage({
        orderNumber: order.orderNumber,
        status,
        fulfillmentMode: order.fulfillmentMode,
        isDigitalOnly,
        storeName: store.name,
        totalLabel: formatMinor(order.totalMinor, order.currency as Currency),
        trackingNumber: order.trackingNumber,
        reason: input.reason,
        supportHandle: store.supportHandle,
        locale,
      })
      const trackUrl =
        order.trackingUrl?.trim() ||
        `${env.MINI_APP_BASE_URL}/track/${encodeURIComponent(order.trackingToken)}`
      const includeTrackBtn =
        status === "preparing" ||
        status === "shipped" ||
        status === "ready_for_pickup"
      await enqueueTelegram({
        groupKey: order.storeId,
        storeId: order.storeId,
        chatId: tgChatId,
        kind: "text",
        parseMode: "HTML",
        orderId: order.id,
        text,
        ...(includeTrackBtn
          ? {
              replyUrlButtons: [
                {
                  text: locale === "km" ? "📍 តាមដានការកម្មង់" : "📍 Track Order",
                  url: trackUrl,
                },
              ],
            }
          : {}),
      }).catch(() => undefined)
      sent = true
    }
  }

  let reviewQueued = false
  if (status === "completed") {
    const review = resolveReviewConfig(store.botUiConfigJson)
    if (review.googleMapsReviewUrl && Number.isSafeInteger(tgChatId)) {
      await enqueueOrderReviewPrompt(
        {
          storeId: order.storeId,
          orderId: order.id,
          customerId: order.customerId,
        },
        review.delayMinutes
      ).catch(() => undefined)
      reviewQueued = true
    }
  }

  return { sent, reviewQueued }
}
