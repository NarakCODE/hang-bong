import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm"
import QRCode from "qrcode"

import {
  ERROR_CODES,
  defaultGrowthConfig,
  formatMinor,
  storeGrowthConfigSchema,
  storePrintConfigSchema,
  type Currency,
  type MarkOrdersPrintedBody,
  type MarkOrdersPrintedResult,
  type OrderDocumentContext,
  type OrderDocumentsBatchContextBody,
  type OrderDocumentsBatchContextResult,
  type SendOrderDocumentBody,
  type SendOrderDocumentResult,
  type StorePrintConfig,
  type UpdateStorePrintConfigBody,
} from "@hangbong/contracts"
import {
  computeMessagingWindowState,
  conversations,
  getActiveTelegramConnection,
  getDb,
  getStoreChannelConnection,
  getStoreChannelConnections,
  getStoreConversation,
  orders,
  paymentTransactions,
  resolveOrderPaymentToken,
  stores,
} from "@hangbong/db"

import { env } from "../../env.js"
import { AppError } from "../../lib/errors.js"
import { sendInboxMessage, uploadInboxAttachment } from "../inbox/service.js"
import { normalizeStorePrintConfig } from "./printing-pure.js"

export { normalizeStorePrintConfig }

const db = getDb()

async function generateQrSvg(payload: string): Promise<string> {
  return QRCode.toString(payload, {
    type: "svg",
    margin: 1,
    errorCorrectionLevel: "M",
    color: {
      dark: "#000000",
      light: "#FFFFFF",
    },
  })
}

function buildPublicTrackingUrl(trackingToken: string): string {
  const base = env.MINI_APP_BASE_URL.replace(/\/$/, "")
  return `${base}/track/${encodeURIComponent(trackingToken)}`
}

function buildPublicPaymentUrl(paymentToken: string): string {
  const base = env.MINI_APP_BASE_URL.replace(/\/$/, "")
  return `${base}/pay/${encodeURIComponent(paymentToken)}`
}

export async function getStorePrintSettings(
  storeId: string
): Promise<StorePrintConfig> {
  const [store] = await db
    .select({
      printConfigJson: stores.printConfigJson,
      growthConfigJson: stores.growthConfigJson,
    })
    .from(stores)
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .limit(1)
  if (!store) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  return normalizeStorePrintConfig(
    store.printConfigJson,
    store.growthConfigJson?.autoPrint80mmOnPaid
  )
}

export async function updateStorePrintSettings(
  storeId: string,
  patch: UpdateStorePrintConfigBody
): Promise<StorePrintConfig> {
  const [store] = await db
    .select({
      printConfigJson: stores.printConfigJson,
      growthConfigJson: stores.growthConfigJson,
    })
    .from(stores)
    .where(and(eq(stores.id, storeId), isNull(stores.deletedAt)))
    .limit(1)
  if (!store) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  const current = normalizeStorePrintConfig(
    store.printConfigJson,
    store.growthConfigJson?.autoPrint80mmOnPaid
  )
  const merged = storePrintConfigSchema.parse({
    ...current,
    ...patch,
  })

  const updateValues: {
    printConfigJson: StorePrintConfig
    growthConfigJson?: ReturnType<typeof defaultGrowthConfig>
    updatedAt: Date
  } = {
    printConfigJson: merged,
    updatedAt: new Date(),
  }

  if (patch.autoPrint80mmOnPaid !== undefined) {
    const parsedGrowth = storeGrowthConfigSchema.safeParse(
      store.growthConfigJson ?? {}
    )
    const currentGrowth = parsedGrowth.success
      ? parsedGrowth.data
      : defaultGrowthConfig()
    updateValues.growthConfigJson = storeGrowthConfigSchema.parse({
      ...currentGrowth,
      autoPrint80mmOnPaid: merged.autoPrint80mmOnPaid,
    })
  }

  await db.update(stores).set(updateValues).where(eq(stores.id, storeId))
  return merged
}

export async function markOrdersPrinted(
  storeId: string,
  actorUserId: string | undefined,
  body: MarkOrdersPrintedBody
): Promise<MarkOrdersPrintedResult> {
  const uniqueIds = Array.from(new Set(body.orderIds))
  const now = new Date()
  const isParcelLabel = body.documentType === "parcel_label"
  const isReceipt = body.documentType === "receipt"

  const updatedRows = await db
    .update(orders)
    .set({
      printCount: sql`${orders.printCount} + 1`,
      printedAt: now,
      lastPrintedByUserId: actorUserId ?? null,
      ...(isParcelLabel
        ? {
            parcelLabelPrintCount: sql`${orders.parcelLabelPrintCount} + 1`,
            parcelLabelPrintedAt: now,
          }
        : {}),
      ...(isReceipt
        ? {
            receiptPrintCount: sql`${orders.receiptPrintCount} + 1`,
            receiptPrintedAt: now,
          }
        : {}),
      updatedAt: now,
    })
    .where(and(eq(orders.storeId, storeId), inArray(orders.id, uniqueIds)))
    .returning({
      id: orders.id,
      printCount: orders.printCount,
      printedAt: orders.printedAt,
      parcelLabelPrintCount: orders.parcelLabelPrintCount,
      parcelLabelPrintedAt: orders.parcelLabelPrintedAt,
      receiptPrintCount: orders.receiptPrintCount,
      receiptPrintedAt: orders.receiptPrintedAt,
    })

  return {
    updatedCount: updatedRows.length,
    orders: updatedRows.map((row) => ({
      id: row.id,
      printCount: row.printCount,
      printedAt: (row.printedAt ?? now).toISOString(),
      parcelLabelPrintCount: row.parcelLabelPrintCount,
      parcelLabelPrintedAt: row.parcelLabelPrintedAt?.toISOString() ?? null,
      receiptPrintCount: row.receiptPrintCount,
      receiptPrintedAt: row.receiptPrintedAt?.toISOString() ?? null,
    })),
  }
}

async function resolveLatestOpenCustomerConversation(
  storeId: string,
  customerId: string
): Promise<{
  id: string
  channel: "telegram" | "messenger" | "instagram" | "whatsapp"
  connectionId: string | null
  externalThreadId: string
  policyWindowExpiresAt: Date | null
} | null> {
  const [row] = await db
    .select({
      id: conversations.id,
      channel: conversations.channel,
      connectionId: conversations.connectionId,
      externalThreadId: conversations.externalThreadId,
      policyWindowExpiresAt: conversations.policyWindowExpiresAt,
    })
    .from(conversations)
    .where(
      and(
        eq(conversations.storeId, storeId),
        eq(conversations.customerId, customerId),
        eq(conversations.status, "open")
      )
    )
    .orderBy(desc(conversations.lastMessageAt), desc(conversations.createdAt))
    .limit(1)
  return row ?? null
}

export async function getOrderDocumentContext(
  storeId: string,
  orderId: string
): Promise<OrderDocumentContext> {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.storeId, storeId)))
    .limit(1)
  if (!order) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order not found")
  }

  const [paymentToken, primaryTxRows, activeConv] = await Promise.all([
    resolveOrderPaymentToken(storeId, order.id),
    db
      .select()
      .from(paymentTransactions)
      .where(
        and(
          eq(paymentTransactions.storeId, storeId),
          eq(paymentTransactions.orderId, order.id),
          eq(paymentTransactions.purpose, "order")
        )
      )
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(1),
    resolveLatestOpenCustomerConversation(storeId, order.customerId),
  ])

  const primaryTx = primaryTxRows[0] ?? null
  const trackingUrl = order.trackingToken
    ? buildPublicTrackingUrl(order.trackingToken)
    : null
  const paymentUrl = paymentToken ? buildPublicPaymentUrl(paymentToken) : null

  let paymentQrSource: OrderDocumentContext["paymentQrSource"] = "none"
  let paymentQrPayload: string | null = null
  if (paymentUrl) {
    paymentQrSource = "payment_link"
    paymentQrPayload = paymentUrl
  } else if (primaryTx?.khqrString) {
    paymentQrSource = "khqr_string"
    paymentQrPayload = primaryTx.khqrString
  } else if (order.qrImageUrl || primaryTx?.khqrImageUrl) {
    paymentQrSource = "static_qr"
  }

  const [trackingQrSvg, paymentQrSvg] = await Promise.all([
    trackingUrl ? generateQrSvg(trackingUrl) : Promise.resolve(null),
    paymentQrPayload ? generateQrSvg(paymentQrPayload) : Promise.resolve(null),
  ])

  let canSendToChat = false
  let chatUnavailableReason: string | null = null

  if (!activeConv) {
    chatUnavailableReason = "No active customer chat thread found for this order"
  } else if (
    activeConv.channel === "telegram" &&
    !env.OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED
  ) {
    const activeTelegram = await getActiveTelegramConnection(storeId)
    const chatId = Number(activeConv.externalThreadId)
    if (!activeTelegram) {
      chatUnavailableReason = "Connect a Telegram bot to send documents to chat"
    } else if (!Number.isSafeInteger(chatId)) {
      chatUnavailableReason = "Customer chat does not have a valid Telegram target"
    } else {
      canSendToChat = true
    }
  } else {
    const connection = activeConv.connectionId
      ? await getStoreChannelConnection(storeId, activeConv.connectionId)
      : (await getStoreChannelConnections(storeId, activeConv.channel))[0] ??
        null
    if (!connection || connection.status === "disconnected") {
      chatUnavailableReason = "Channel connection is disconnected"
    } else if (connection.status === "reauth_required") {
      chatUnavailableReason = "Channel connection requires re-authentication"
    } else {
      const windowState = computeMessagingWindowState(
        activeConv.channel,
        activeConv.policyWindowExpiresAt?.toISOString() ?? null
      )
      if (!windowState.canSend) {
        chatUnavailableReason =
          windowState.blockReason ?? "Messaging window is closed"
      } else {
        canSendToChat = true
      }
    }
  }

  return {
    orderId: order.id,
    trackingUrl,
    trackingQrSvg,
    paymentUrl,
    paymentQrSvg,
    paymentQrSource,
    paymentReference:
      order.paymentReference ??
      primaryTx?.externalRef ??
      primaryTx?.tranId ??
      null,
    settledAt:
      order.paidAt?.toISOString() ?? primaryTx?.settledAt?.toISOString() ?? null,
    activeConversationId: activeConv?.id ?? null,
    activeConversationChannel: activeConv?.channel ?? null,
    canSendToChat,
    chatUnavailableReason,
  }
}

export async function getOrdersBatchDocumentContext(
  storeId: string,
  body: OrderDocumentsBatchContextBody
): Promise<OrderDocumentsBatchContextResult> {
  const uniqueIds = Array.from(new Set(body.orderIds))
  const rows = await db
    .select({
      id: orders.id,
      trackingToken: orders.trackingToken,
    })
    .from(orders)
    .where(and(eq(orders.storeId, storeId), inArray(orders.id, uniqueIds)))

  const items = await Promise.all(
    rows.map(async (row) => {
      const trackingUrl = row.trackingToken
        ? buildPublicTrackingUrl(row.trackingToken)
        : null
      const trackingQrSvg = trackingUrl
        ? await generateQrSvg(trackingUrl)
        : null
      return {
        orderId: row.id,
        trackingUrl,
        trackingQrSvg,
      }
    })
  )

  return { items }
}

function stripBase64DataUrlPrefix(raw: string): string {
  const commaIdx = raw.indexOf(",")
  if (raw.startsWith("data:") && commaIdx !== -1) {
    return raw.slice(commaIdx + 1)
  }
  return raw
}

export async function sendOrderDocumentToChat(
  storeId: string,
  orderId: string,
  actorUserId: string,
  body: SendOrderDocumentBody
): Promise<SendOrderDocumentResult> {
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.storeId, storeId)))
    .limit(1)
  if (!order) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order not found")
  }

  let targetConversationId: string
  if (body.conversationId) {
    const conv = await getStoreConversation({
      storeId,
      conversationId: body.conversationId,
    })
    if (!conv || conv.customerId !== order.customerId) {
      throw new AppError(
        ERROR_CODES.NOT_FOUND,
        404,
        "Conversation not found for this order customer"
      )
    }
    targetConversationId = conv.id
  } else {
    const activeConv = await resolveLatestOpenCustomerConversation(
      storeId,
      order.customerId
    )
    if (!activeConv) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "No active customer chat thread found for this order"
      )
    }
    targetConversationId = activeConv.id
  }

  const cleanBase64 = stripBase64DataUrlPrefix(body.imageBase64)
  const attachment = await uploadInboxAttachment(storeId, {
    imageBase64: cleanBase64,
    contentType: body.contentType,
  })

  const totalFormatted = formatMinor(
    order.totalMinor,
    order.currency as Currency
  )
  const defaultCaption =
    body.documentType === "receipt"
      ? `Receipt · ${order.orderNumber} (${totalFormatted})`
      : `Invoice · ${order.orderNumber} (${totalFormatted})`
  const caption = body.caption?.trim() || defaultCaption

  const sent = await sendInboxMessage(
    storeId,
    targetConversationId,
    actorUserId,
    {
      type: "image",
      body: caption,
      attachmentIds: [attachment.id],
    }
  )

  return {
    conversationId: sent.conversation.id,
    messageId: sent.message.id,
    channel: sent.conversation.channel,
  }
}
