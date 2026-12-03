import { randomUUID } from "node:crypto"
import { and, desc, eq, sql } from "drizzle-orm"
import sharp from "sharp"

import {
  ERROR_CODES,
  buildProductDeepLink,
  type ConversationListQuery,
  type InboxAttachment,
  type InboxConversation,
  type InboxConversationItem,
  type InboxConversationListMeta,
  type InboxEntryKit,
  type InboxMessage,
  type InboxMessageListMeta,
  type InboxQuickReply,
  type MarkConversationReadBody,
  type MessageListQuery,
  type PatchConversationBody,
  type QuickReplyBody,
  type QuickReplyPatch,
  type SendInboxMessageBody,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  InboxError,
  createMessageAttachment,
  createOutboundMessage,
  createQuickReply,
  deleteQuickReply,
  getDb,
  getStoreAttachment,
  getStoreConversation,
  getStoreInboxUnreadCount,
  listConversationMessages,
  listQuickReplies,
  listStoreConversations,
  markConversationRead,
  messages,
  orders,
  patchStoreConversation,
  quickReplies,
  resetMessageForRetry,
  toInboxQuickReply,
  updateMessageDeliveryStatus,
} from "@hangbong/db"

import { AppError, pgErrorCode } from "../../lib/errors.js"
import { readMedia, uploadPrivateMedia } from "../../lib/media.js"
import { publishInboxEvent } from "../../lib/ws-hub.js"
import { enqueueTelegram } from "../../queues.js"
import { publicCatalog } from "../catalog/service.js"
import { loadStore } from "../stores/service.js"

import {
  isReservedInboxSlashCommand,
  isStoreInboxAttachmentKey,
  normalizeEntryKitBotUsername,
  normalizeQuickReplyShortcut,
} from "./handover-pure.js"

const db = getDb()
const MAX_INLINE_PHOTO_BASE64_LENGTH = 8_000_000

function mapInboxError(error: unknown): never {
  if (error instanceof InboxError) {
    if (error.code === "NOT_FOUND") {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, error.message, error.details)
    }
    if (error.code === "BAD_REQUEST") {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        error.message,
        error.details
      )
    }
    if (error.code === "CONFLICT") {
      throw new AppError(ERROR_CODES.CONFLICT, 409, error.message, error.details)
    }
    throw new AppError(ERROR_CODES.INTERNAL, 500, error.message, error.details)
  }
  throw error
}

async function buildOutboundInboxJob(
  storeId: string,
  chatId: number,
  message: InboxMessage
): Promise<TelegramOutboundJob> {
  const firstAttachment = message.attachments[0]
  if (firstAttachment) {
    if (!isStoreInboxAttachmentKey(storeId, firstAttachment.objectKey)) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Invalid attachment key for store"
      )
    }
    const media = await readMedia(firstAttachment.objectKey)
    const base64 = media ? media.body.toString("base64") : undefined
    return {
      groupKey: storeId,
      storeId,
      chatId,
      kind: "photo",
      text: message.body ?? undefined,
      inboxMessageId: message.id,
      conversationId: message.conversationId,
      attachmentObjectKey: firstAttachment.objectKey,
      ...(base64 && base64.length <= MAX_INLINE_PHOTO_BASE64_LENGTH
        ? { photoBase64: base64 }
        : {}),
    }
  }

  return {
    groupKey: storeId,
    storeId,
    chatId,
    kind: "text",
    text: message.body ?? undefined,
    inboxMessageId: message.id,
    conversationId: message.conversationId,
  }
}

export async function listInboxConversations(
  storeId: string,
  userId: string,
  query: ConversationListQuery
): Promise<{ data: InboxConversationItem[]; meta: InboxConversationListMeta }> {
  try {
    return await listStoreConversations({ storeId, userId, query })
  } catch (error) {
    mapInboxError(error)
  }
}

export async function getInboxConversationDetail(
  storeId: string,
  conversationId: string,
  userId: string
): Promise<{
  conversation: InboxConversationItem
  customerOrders: Array<{
    id: string
    orderNumber: string
    status: string
    paymentMethod: string
    totalMinor: number
    currency: string
    createdAt: string
  }>
  customerStats: {
    totalOrders: number
    paidOrders: number
    totalSpentMinor: number
  }
}> {
  const conversation = await getStoreConversation({
    storeId,
    conversationId,
    userId,
  })
  if (!conversation) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }

  const [orderRows, [statsRow]] = await Promise.all([
    db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        status: orders.status,
        paymentMethod: orders.paymentMethod,
        totalMinor: orders.totalMinor,
        currency: orders.currency,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(
        and(
          eq(orders.storeId, storeId),
          eq(orders.customerId, conversation.customerId)
        )
      )
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(20),
    db
      .select({
        totalOrders: sql<number>`count(*)::int`,
        paidOrders: sql<number>`count(*) filter (where ${orders.status} in ('paid', 'preparing', 'shipped', 'completed'))::int`,
        totalSpentMinor: sql<string>`coalesce(sum(${orders.totalMinor}) filter (where ${orders.status} in ('paid', 'preparing', 'shipped', 'completed')), 0)::bigint`,
      })
      .from(orders)
      .where(
        and(
          eq(orders.storeId, storeId),
          eq(orders.customerId, conversation.customerId)
        )
      ),
  ])

  return {
    conversation,
    customerOrders: orderRows.map((row) => ({
      id: row.id,
      orderNumber: row.orderNumber,
      status: row.status,
      paymentMethod: row.paymentMethod,
      totalMinor: row.totalMinor,
      currency: row.currency,
      createdAt: row.createdAt.toISOString(),
    })),
    customerStats: {
      totalOrders: statsRow?.totalOrders ?? 0,
      paidOrders: statsRow?.paidOrders ?? 0,
      totalSpentMinor: Number(statsRow?.totalSpentMinor ?? 0),
    },
  }
}

export async function listInboxMessages(
  storeId: string,
  conversationId: string,
  query: MessageListQuery
): Promise<{ data: InboxMessage[]; meta: InboxMessageListMeta }> {
  const result = await listConversationMessages({
    storeId,
    conversationId,
    query,
  })
  if (!result) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }
  return result
}

export async function sendInboxMessage(
  storeId: string,
  conversationId: string,
  senderUserId: string,
  body: SendInboxMessageBody
): Promise<{ conversation: InboxConversation; message: InboxMessage }> {
  const { store } = await loadStore(storeId)
  if (!store.botTokenEncrypted) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Connect a Telegram bot before sending inbox messages"
    )
  }

  let created: { conversation: InboxConversation; message: InboxMessage }
  try {
    created = await createOutboundMessage({
      storeId,
      conversationId,
      senderUserId,
      type: body.type,
      body: body.body ?? null,
      metadata: body.clientMessageId
        ? { clientMessageId: body.clientMessageId }
        : {},
      attachmentIds: body.attachmentIds,
    })
  } catch (error) {
    mapInboxError(error)
  }

  const job = await buildOutboundInboxJob(
    storeId,
    created.conversation.externalChatId,
    created.message
  )

  try {
    await enqueueTelegram(job)
  } catch (error) {
    const failed = await updateMessageDeliveryStatus({
      storeId,
      messageId: created.message.id,
      deliveryStatus: "failed",
      deliveryError: "Failed to queue message for delivery",
    }).catch(() => null)
    if (failed) {
      publishInboxEvent(storeId, {
        type: "inbox.message.status_changed",
        storeId,
        conversationId: created.conversation.id,
        messageId: failed.id,
        deliveryStatus: failed.deliveryStatus,
        providerMessageId: failed.providerMessageId,
        deliveryError: failed.deliveryError,
      })
    }
    throw error
  }

  publishInboxEvent(storeId, {
    type: "inbox.message.created",
    storeId,
    conversationId: created.conversation.id,
    message: created.message,
  })
  publishInboxEvent(storeId, {
    type: "inbox.conversation.updated",
    storeId,
    conversation: created.conversation,
  })

  return created
}

export async function retryInboxMessage(
  storeId: string,
  conversationId: string,
  messageId: string
): Promise<InboxMessage> {
  const { store } = await loadStore(storeId)
  if (!store.botTokenEncrypted) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Connect a Telegram bot before retrying inbox messages"
    )
  }

  const conversation = await getStoreConversation({ storeId, conversationId })
  if (!conversation) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }

  const retried = await resetMessageForRetry({
    storeId,
    conversationId,
    messageId,
  })
  if (!retried) {
    const [existing] = await db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.id, messageId),
          eq(messages.conversationId, conversationId),
          eq(messages.storeId, storeId)
        )
      )
      .limit(1)
    if (existing) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "Only failed outbound messages can be retried"
      )
    }
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Message not found")
  }

  const job = await buildOutboundInboxJob(
    storeId,
    conversation.externalChatId,
    retried
  )

  try {
    await enqueueTelegram(job)
  } catch (error) {
    const failed = await updateMessageDeliveryStatus({
      storeId,
      messageId: retried.id,
      deliveryStatus: "failed",
      deliveryError: "Failed to queue message for retry",
    }).catch(() => null)
    if (failed) {
      publishInboxEvent(storeId, {
        type: "inbox.message.status_changed",
        storeId,
        conversationId,
        messageId: failed.id,
        deliveryStatus: failed.deliveryStatus,
        providerMessageId: failed.providerMessageId,
        deliveryError: failed.deliveryError,
      })
    }
    throw error
  }

  publishInboxEvent(storeId, {
    type: "inbox.message.status_changed",
    storeId,
    conversationId,
    messageId: retried.id,
    deliveryStatus: retried.deliveryStatus,
    providerMessageId: retried.providerMessageId,
    deliveryError: retried.deliveryError,
  })

  return retried
}

export async function patchInboxConversation(
  storeId: string,
  conversationId: string,
  userId: string,
  body: PatchConversationBody
): Promise<InboxConversationItem> {
  const updated = await patchStoreConversation({
    storeId,
    conversationId,
    userId,
    status: body.status,
    automationPaused: body.automationPaused,
  })
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }

  const { unreadCount: _actorUnread, ...broadcastConversation } = updated
  publishInboxEvent(storeId, {
    type: "inbox.conversation.updated",
    storeId,
    conversation: broadcastConversation,
  })

  return updated
}

export async function markInboxConversationRead(
  storeId: string,
  conversationId: string,
  userId: string,
  body: MarkConversationReadBody
): Promise<{
  conversationId: string
  lastReadSeq: number
  unreadTotal: number
}> {
  const result = await markConversationRead({
    storeId,
    conversationId,
    userId,
    lastReadSeq: body.lastReadSeq,
  })
  if (!result) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }

  const unreadTotal = await getStoreInboxUnreadCount(storeId, userId)
  publishInboxEvent(storeId, {
    type: "inbox.unread_count",
    storeId,
    userId,
    unreadTotal,
    conversationId: result.conversationId,
    conversationUnreadCount: 0,
    lastReadSeq: result.lastReadSeq,
  })
  return {
    conversationId: result.conversationId,
    lastReadSeq: result.lastReadSeq,
    unreadTotal,
  }
}

export async function uploadInboxAttachment(
  storeId: string,
  body: {
    imageBase64: string
    contentType?: "image/jpeg" | "image/png" | "image/webp"
  }
): Promise<InboxAttachment> {
  const buffer = Buffer.from(body.imageBase64, "base64")
  if (buffer.length < 32) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Image file is empty"
    )
  }
  if (buffer.length > 5_000_000) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Image must be 5 MB or smaller"
    )
  }

  let keepPng = body.contentType === "image/png"
  try {
    const metadata = await sharp(buffer, {
      limitInputPixels: 40_000_000,
    }).metadata()
    if (!metadata.width || !metadata.height) {
      throw new Error("Missing dimensions")
    }
    if (metadata.hasAlpha) {
      keepPng = true
    }
  } catch {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Unsupported or corrupted image file"
    )
  }

  const pipeline = sharp(buffer, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
  const normalized = keepPng
    ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
    : await pipeline.jpeg({ quality: 86, mozjpeg: true }).toBuffer()

  const ext = keepPng ? "png" : "jpg"
  const outContentType = keepPng ? "image/png" : "image/jpeg"
  const attachmentId = randomUUID()
  const objectKey = await uploadPrivateMedia(
    `private/inbox/${storeId}/${attachmentId}.${ext}`,
    normalized,
    outContentType
  )

  return createMessageAttachment({
    storeId,
    objectKey,
    mimeType: outContentType,
    byteSize: normalized.length,
  })
}

export async function readInboxAttachment(
  storeId: string,
  attachmentId: string
): Promise<{
  attachment: InboxAttachment
  body: Buffer
  contentType: string
}> {
  const attachment = await getStoreAttachment(storeId, attachmentId)
  if (!attachment || !isStoreInboxAttachmentKey(storeId, attachment.objectKey)) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Attachment not found")
  }

  const media = await readMedia(attachment.objectKey)
  if (!media) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Attachment file not found")
  }

  return {
    attachment,
    body: media.body,
    contentType: attachment.mimeType || media.contentType,
  }
}

export async function listInboxQuickReplies(
  storeId: string
): Promise<InboxQuickReply[]> {
  return listQuickReplies(storeId)
}

export async function createInboxQuickReply(
  storeId: string,
  body: QuickReplyBody
): Promise<InboxQuickReply> {
  const shortcut = normalizeQuickReplyShortcut(body.shortcut)
  if (isReservedInboxSlashCommand(shortcut)) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Shortcut cannot use reserved slash commands (khqr, item, order, km, en)"
    )
  }
  try {
    return await createQuickReply({
      storeId,
      shortcut,
      title: body.title,
      bodyEn: body.bodyEn,
      bodyKm: body.bodyKm,
    })
  } catch (error) {
    if (pgErrorCode(error) === "23505") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "A quick reply with this shortcut already exists"
      )
    }
    throw error
  }
}

export async function updateInboxQuickReply(
  storeId: string,
  quickReplyId: string,
  body: QuickReplyPatch
): Promise<InboxQuickReply> {
  try {
    const patch: Partial<typeof quickReplies.$inferInsert> = {
      updatedAt: new Date(),
    }
    if (body.shortcut !== undefined) {
      const shortcut = normalizeQuickReplyShortcut(body.shortcut)
      if (isReservedInboxSlashCommand(shortcut)) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          400,
          "Shortcut cannot use reserved slash commands (khqr, item, order, km, en)"
        )
      }
      patch.shortcut = shortcut
    }
    if (body.title !== undefined) patch.title = body.title
    if (body.bodyEn !== undefined) patch.bodyEn = body.bodyEn
    if (body.bodyKm !== undefined) patch.bodyKm = body.bodyKm

    const [row] = await db
      .update(quickReplies)
      .set(patch)
      .where(
        and(
          eq(quickReplies.id, quickReplyId),
          eq(quickReplies.storeId, storeId)
        )
      )
      .returning()

    if (!row) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Quick reply not found")
    }
    return toInboxQuickReply(row)
  } catch (error) {
    if (pgErrorCode(error) === "23505") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "A quick reply with this shortcut already exists"
      )
    }
    throw error
  }
}

export async function deleteInboxQuickReply(
  storeId: string,
  quickReplyId: string
): Promise<{ deleted: true }> {
  const deleted = await deleteQuickReply(storeId, quickReplyId)
  if (!deleted) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Quick reply not found")
  }
  return { deleted: true }
}

export {
  cancelInboxOrderDraft,
  checkInboxPaymentRequest,
  checkPublicPaymentRequest,
  confirmInboxOrderDraft,
  confirmPaymentRequestStaff,
  createInboxOrderDraft,
  createInboxPaymentRequest,
  dispatchOutboxEventsForPayment,
  getPublicPaymentRequest,
  initiatePublicPaywayCheckout,
  listConversationOrderDraftsForInbox,
  listInboxPaymentRequests,
  searchInboxProducts,
  sendInboxProductCard,
  updateInboxOrderDraft,
} from "./chat-commerce-service.js"

export async function getInboxEntryKit(storeId: string): Promise<
  InboxEntryKit & {
    productLinks: Array<{
      id: string
      name: string
      nameKm: string
      deepLink: string
    }>
  }
> {
  const [{ store }, catalog] = await Promise.all([
    loadStore(storeId),
    publicCatalog(storeId),
  ])

  const botUsername = normalizeEntryKitBotUsername(store.botUsername)
  const botConnected = Boolean(store.botTokenEncrypted && botUsername)
  const deepLink = botUsername ? `https://t.me/${botUsername}` : null

  return {
    storeId: store.id,
    botUsername,
    deepLink,
    qrPayload: deepLink,
    botConnected,
    productLinks: botUsername
      ? catalog.products.map((product) => ({
          id: product.id,
          name: product.name,
          nameKm: product.nameKm ?? "",
          deepLink: buildProductDeepLink(botUsername, product.id),
        }))
      : [],
  }
}
