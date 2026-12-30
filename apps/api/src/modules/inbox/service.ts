import { randomUUID } from "node:crypto"
import { and, desc, eq, sql } from "drizzle-orm"
import { Api, GrammyError } from "grammy"
import sharp from "sharp"

import {
  ERROR_CODES,
  buildProductDeepLink,
  type ConversationListQuery,
  type DraftAiReplyResponse,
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
  type SetMessageReactionBody,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  InboxError,
  createMessageAttachment,
  createOutboundMessage,
  createOutboundMessageWithOutbox,
  createQuickReply,
  decryptSecret,
  deleteQuickReply,
  deriveUnifiedOrderStatus,
  getActiveTelegramConnection,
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
  resetMessageForRetryWithOutbox,
  toInboxQuickReply,
  updateMessageDeliveryStatus,
  updateMessageReactionsByMessageId,
} from "@hangbong/db"

import { env } from "../../env.js"
import {
  AiReplyGenerationError,
  AiReplyNotConfiguredError,
  generateGroundedAiReply,
  type AiGroundedGenerationDeps,
} from "../../lib/ai-reply.js"
import { AppError, pgErrorCode } from "../../lib/errors.js"
import { readMedia, uploadPrivateMedia } from "../../lib/media.js"
import { publishInboxEvent } from "../../lib/ws-hub.js"
import { enqueueTelegram } from "../../queues.js"
import { loadOrderSourcePosts, type OrderSourcePostSummary } from "../orders/service.js"
import { publicCatalog } from "../catalog/service.js"
import {
  resolveAuthorizedOutboundConnection,
  safeEnqueueChannelOutbound,
} from "../channels/service.js"
import {
  presentInboxConversationAvatar,
  triggerMissingTelegramAvatarSyncs,
} from "../customers/avatar-sync.js"
import {
  triggerMissingMetaMessageHydrations,
  triggerMissingMetaProfileSyncs,
} from "../customers/meta-profile-sync.js"
import { loadStore } from "../stores/service.js"

import {
  isReservedInboxSlashCommand,
  isStoreInboxAttachmentKey,
  normalizeEntryKitBotUsername,
  normalizeQuickReplyShortcut,
} from "./handover-pure.js"

const db = getDb()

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
      const details = error.details as { deliveryStatus?: unknown } | undefined
      if (details?.deliveryStatus === "blocked") {
        throw new AppError(
          ERROR_CODES.CHANNEL_POLICY_BLOCKED,
          409,
          error.message,
          error.details
        )
      }
      throw new AppError(ERROR_CODES.CONFLICT, 409, error.message, error.details)
    }
    throw new AppError(ERROR_CODES.INTERNAL, 500, error.message, error.details)
  }
  throw error
}

function buildOutboundInboxJob(
  storeId: string,
  chatId: number,
  message: InboxMessage
): TelegramOutboundJob {
  const firstAttachment = message.attachments[0]
  if (firstAttachment) {
    if (!isStoreInboxAttachmentKey(storeId, firstAttachment.objectKey)) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Invalid attachment key for store"
      )
    }
    return {
      groupKey: storeId,
      storeId,
      chatId,
      kind: "photo",
      text: message.body ?? undefined,
      inboxMessageId: message.id,
      conversationId: message.conversationId,
      attachmentObjectKey: firstAttachment.objectKey,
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
    const result = await listStoreConversations({ storeId, userId, query })
    const presented = result.data.map(presentInboxConversationAvatar)
    triggerMissingTelegramAvatarSyncs(storeId, presented)
    triggerMissingMetaProfileSyncs(storeId, presented)
    return { ...result, data: presented }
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
    sourcePost: OrderSourcePostSummary | null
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
        paymentStatus: orders.paymentStatus,
        fulfillmentStatus: orders.fulfillmentStatus,
        paymentMethod: orders.paymentMethod,
        totalMinor: orders.totalMinor,
        currency: orders.currency,
        createdAt: orders.createdAt,
        plannedPostId: orders.plannedPostId,
        channelPostId: orders.channelPostId,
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
        paidOrders: sql<number>`count(*) filter (where ${orders.paymentStatus} in ('paid', 'partially_refunded'))::int`,
        totalSpentMinor: sql<string>`coalesce(sum(${orders.totalMinor}) filter (where ${orders.paymentStatus} in ('paid', 'partially_refunded')), 0)::bigint`,
      })
      .from(orders)
      .where(
        and(
          eq(orders.storeId, storeId),
          eq(orders.customerId, conversation.customerId)
        )
      ),
  ])

  const sourcePostByOrderId = await loadOrderSourcePosts(storeId, orderRows)
  const presentedConversation = presentInboxConversationAvatar(conversation)
  triggerMissingTelegramAvatarSyncs(storeId, [presentedConversation])
  triggerMissingMetaProfileSyncs(storeId, [presentedConversation])

  return {
    conversation: presentedConversation,
    customerOrders: orderRows.map((row) => ({
      id: row.id,
      orderNumber: row.orderNumber,
      status: deriveUnifiedOrderStatus(
        row.paymentStatus,
        row.fulfillmentStatus
      ),
      paymentMethod: row.paymentMethod,
      totalMinor: row.totalMinor,
      currency: row.currency,
      createdAt: row.createdAt.toISOString(),
      sourcePost: sourcePostByOrderId.get(row.id) ?? null,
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
  const hasBlankMetaCandidate = result.data.some(
    (msg) =>
      !msg.body?.trim() &&
      msg.attachments.length === 0 &&
      Boolean(msg.providerMessageId?.trim()) &&
      msg.metadata?.hydrationAttempted !== true
  )
  if (hasBlankMetaCandidate) {
    void getStoreConversation({ storeId, conversationId })
      .then((conv) => {
        if (conv) {
          triggerMissingMetaMessageHydrations(storeId, conv, result.data)
        }
      })
      .catch(() => undefined)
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
  const existingConv = await getStoreConversation({ storeId, conversationId })
  if (!existingConv) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }

  if (
    existingConv.channel !== "telegram" ||
    env.OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED
  ) {
    await resolveAuthorizedOutboundConnection({
      store,
      conversation: existingConv,
      messageKind: body.type === "image" ? "image" : "text",
    })

    if (body.attachmentIds && body.attachmentIds.length > 0) {
      const uniqueAttIds = Array.from(new Set(body.attachmentIds))
      const attachments = await Promise.all(
        uniqueAttIds.map((attId) => getStoreAttachment(storeId, attId))
      )
      for (const att of attachments) {
        if (!att || !isStoreInboxAttachmentKey(storeId, att.objectKey)) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            400,
            "Invalid attachment key for store"
          )
        }
      }
    }

    let created: Awaited<ReturnType<typeof createOutboundMessageWithOutbox>>
    try {
      created = await createOutboundMessageWithOutbox({
        storeId,
        conversationId,
        senderUserId,
        type: body.type,
        body: body.body ?? null,
        metadata: body.clientMessageId
          ? { clientMessageId: body.clientMessageId }
          : {},
        attachmentIds: body.attachmentIds,
        clientIdempotencyKey: body.clientMessageId,
      })
    } catch (error) {
      mapInboxError(error)
    }

    if (!created.deduplicated) {
      await safeEnqueueChannelOutbound({
        outboxId: created.outbox.id,
        messageId: created.message.id,
        storeId,
        connectionId: created.outbox.connectionId,
        conversationId: created.conversation.id,
        provider: created.conversation.channel,
      })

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
    }

    return {
      conversation: created.conversation,
      message: created.message,
    }
  }

  const activeTelegram = await getActiveTelegramConnection(storeId)
  if (!activeTelegram) {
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

  const externalChatId = Number(created.conversation.externalThreadId)
  if (!Number.isSafeInteger(externalChatId)) {
    await updateMessageDeliveryStatus({
      storeId,
      messageId: created.message.id,
      deliveryStatus: "failed",
      deliveryError: "Conversation has no Telegram chat target",
    }).catch(() => null)
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Conversation does not support Telegram delivery"
    )
  }

  const job = buildOutboundInboxJob(
    storeId,
    externalChatId,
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
  messageId: string,
  options?: { confirmDuplicate?: boolean }
): Promise<InboxMessage> {
  const { store } = await loadStore(storeId)
  const conversation = await getStoreConversation({ storeId, conversationId })
  if (!conversation) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }

  if (
    conversation.channel !== "telegram" ||
    env.OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED
  ) {
    await resolveAuthorizedOutboundConnection({
      store,
      conversation,
      messageKind: "text",
    })

    let retried: Awaited<ReturnType<typeof resetMessageForRetryWithOutbox>>
    try {
      retried = await resetMessageForRetryWithOutbox({
        storeId,
        conversationId,
        messageId,
        allowUnknown: options?.confirmDuplicate,
      })
    } catch (error) {
      mapInboxError(error)
    }

    await safeEnqueueChannelOutbound(
      {
        outboxId: retried.outbox.id,
        messageId: retried.message.id,
        storeId,
        connectionId: retried.outbox.connectionId,
        conversationId,
        provider: conversation.channel,
      },
      { retryNonce: randomUUID() }
    )

    publishInboxEvent(storeId, {
      type: "inbox.message.status_changed",
      storeId,
      conversationId,
      messageId: retried.message.id,
      deliveryStatus: retried.message.deliveryStatus,
      providerMessageId: retried.message.providerMessageId,
      deliveryError: retried.message.deliveryError,
    })

    return retried.message
  }

  const activeTelegram = await getActiveTelegramConnection(storeId)
  if (!activeTelegram) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Connect a Telegram bot before retrying inbox messages"
    )
  }

  const retryExternalChatId = Number(conversation.externalThreadId)
  if (!Number.isSafeInteger(retryExternalChatId)) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Conversation does not support Telegram delivery"
    )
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

  const job = buildOutboundInboxJob(
    storeId,
    retryExternalChatId,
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

export async function reactInboxMessage(
  storeId: string,
  conversationId: string,
  messageId: string,
  body: SetMessageReactionBody
): Promise<InboxMessage> {
  await loadStore(storeId)
  const conversation = await getStoreConversation({ storeId, conversationId })
  if (!conversation) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }
  if (conversation.channel !== "telegram") {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Reactions are only supported on Telegram conversations"
    )
  }

  const chatId = Number(conversation.externalThreadId)
  if (!Number.isSafeInteger(chatId)) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Conversation has no Telegram chat target"
    )
  }

  const [targetMessage] = await db
    .select({
      id: messages.id,
      providerMessageId: messages.providerMessageId,
    })
    .from(messages)
    .where(
      and(
        eq(messages.id, messageId),
        eq(messages.conversationId, conversationId),
        eq(messages.storeId, storeId)
      )
    )
    .limit(1)
  if (!targetMessage) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Message not found")
  }

  const providerMessageId = targetMessage.providerMessageId
    ? Number(targetMessage.providerMessageId.trim())
    : Number.NaN
  if (!Number.isSafeInteger(providerMessageId) || providerMessageId <= 0) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Message has not been delivered to Telegram yet"
    )
  }

  const activeTelegram = await getActiveTelegramConnection(storeId)
  if (!activeTelegram) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Connect a Telegram bot before reacting to inbox messages"
    )
  }

  const emoji = body.emoji?.trim() ? body.emoji.trim() : null
  const api = new Api(decryptSecret(activeTelegram.encryptedToken))
  const reactionPayload = (
    emoji ? [{ type: "emoji" as const, emoji }] : []
  ) as Parameters<Api["setMessageReaction"]>[2]

  try {
    await api.setMessageReaction(chatId, providerMessageId, reactionPayload)
  } catch (error) {
    if (error instanceof GrammyError && error.error_code === 400) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        error.description.includes("REACTION_INVALID")
          ? "Telegram does not support that reaction emoji"
          : error.description
      )
    }
    throw new AppError(
      ERROR_CODES.TELEGRAM_API_ERROR,
      502,
      "Telegram failed to update message reaction"
    )
  }

  const updated = await updateMessageReactionsByMessageId({
    storeId,
    conversationId,
    messageId,
    actor: "staff",
    emojis: emoji ? [emoji] : [],
  })
  if (!updated) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Message not found")
  }

  publishInboxEvent(storeId, {
    type: "inbox.message.updated",
    storeId,
    conversationId,
    message: updated,
  })

  return updated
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
    archived: body.archived,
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

  if (body.archived !== undefined) {
    const unreadTotal = await getStoreInboxUnreadCount(storeId, userId)
    publishInboxEvent(storeId, {
      type: "inbox.unread_count",
      storeId,
      userId,
      unreadTotal,
    })
  }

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
  rejectPaymentRequestStaff,
  searchInboxProducts,
  sendInboxProductCard,
  submitPublicPaymentRequestProof,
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
  const [{ store }, catalog, activeTelegram] = await Promise.all([
    loadStore(storeId),
    publicCatalog(storeId),
    getActiveTelegramConnection(storeId),
  ])

  const botUsername = normalizeEntryKitBotUsername(
    activeTelegram?.connection.handle ?? null
  )
  const botConnected = Boolean(activeTelegram && botUsername)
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

/**
 * Generates an AI reply draft for an inbox conversation without persisting,
 * sending, or consuming the store's daily auto-reply cap.
 */
export async function draftInboxAiReply(
  storeId: string,
  conversationId: string,
  deps?: AiGroundedGenerationDeps & {
    loadStore?: typeof loadStore
    getConversation?: typeof getStoreConversation
  }
): Promise<DraftAiReplyResponse> {
  const resolveStore = deps?.loadStore ?? loadStore
  const resolveConversation = deps?.getConversation ?? getStoreConversation
  const [{ store }, conversation] = await Promise.all([
    resolveStore(storeId),
    resolveConversation({ storeId, conversationId }),
  ])
  if (!conversation) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }

  try {
    const { result } = await generateGroundedAiReply(
      {
        store,
        conversationId: conversation.id,
        customerLanguageCode: conversation.customer.languageCode,
      },
      deps
    )
    return {
      draftText: result.replyText,
      needsHuman: result.needsHuman,
      matchedProductIds: result.matchedProductIds,
    }
  } catch (error) {
    if (error instanceof AiReplyNotConfiguredError) {
      throw new AppError(
        ERROR_CODES.INTERNAL,
        503,
        "AI reply drafting is not configured (GEMINI_API_KEY is unset)"
      )
    }
    if (error instanceof AiReplyGenerationError) {
      throw new AppError(
        ERROR_CODES.INTERNAL,
        502,
        "Could not generate AI reply draft"
      )
    }
    throw error
  }
}
