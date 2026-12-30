import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm"

import {
  INBOX_HANDOVER_TTL_MS,
  PLAN_INBOX_RETENTION_DAYS,
  getDefaultChannelCapabilities,
  mergeMessageReactionsMetadata,
  type AttachmentProcessingState,
  type ConnectionStatus,
  type ConversationChannel,
  type ConversationListQuery,
  type ConversationStatus,
  type InboxAttachment,
  type InboxConversation,
  type InboxConversationCustomer,
  type InboxConversationItem,
  type InboxConversationListMeta,
  type InboxMessage,
  type InboxMessageListMeta,
  type InboxQuickReply,
  type InboxReactionActor,
  type InboxRetentionPlan,
  type MessageDeliveryStatus,
  type MessageDirection,
  type MessageListQuery,
  type MessageType,
} from "@hangbong/contracts"

import {
  canTransitionDeliveryStatus,
  computeMessagingWindowState,
  isErrorDeliveryStatus,
} from "./channels.js"
import { getDb, type Database, type Transaction } from "./client.js"
import {
  channelConnections,
  channelContacts,
  conversationReads,
  conversations,
  customers,
  messageAttachments,
  messages,
  quickReplies,
  storeEntitlements,
  stores,
  type ChannelContact,
  type Conversation,
  type Customer,
  type Message,
  type MessageAttachment,
  type QuickReply,
} from "./schema.js"

export class InboxError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: unknown
  ) {
    super(message)
    this.name = "InboxError"
  }
}

const PREVIEW_MAX_LENGTH = 160

const TYPE_PREVIEW_LABELS: Record<MessageType, string> = {
  text: "",
  image: "[Image]",
  audio: "[Voice message]",
  product_card: "[Product]",
  payment_request: "[Payment request]",
  receipt: "[Receipt]",
}

export function buildMessagePreview(
  type: MessageType,
  body: string | null | undefined
): string {
  const trimmed = body?.trim().replace(/\s+/g, " ") ?? ""
  if (trimmed.length > 0) {
    if (trimmed.length <= PREVIEW_MAX_LENGTH) return trimmed
    return `${trimmed.slice(0, PREVIEW_MAX_LENGTH - 1).trimEnd()}…`
  }
  return TYPE_PREVIEW_LABELS[type] || "[Message]"
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function encodeConversationCursor(ts: string, id: string): string {
  return Buffer.from(JSON.stringify({ ts, id }), "utf8").toString("base64url")
}

export function decodeConversationCursor(
  cursor: string
): { ts: Date; id: string } | null {
  try {
    const raw = Buffer.from(cursor, "base64url").toString("utf8")
    const parsed = JSON.parse(raw) as { ts?: unknown; id?: unknown }
    if (typeof parsed.ts !== "string" || typeof parsed.id !== "string") {
      return null
    }
    if (!UUID_RE.test(parsed.id)) return null
    const ts = new Date(parsed.ts)
    if (Number.isNaN(ts.getTime())) return null
    return { ts, id: parsed.id }
  } catch {
    return null
  }
}

export type InboxAttachmentRowLike = Omit<
  MessageAttachment,
  "providerMediaId" | "processingState"
> &
  Partial<Pick<MessageAttachment, "providerMediaId" | "processingState">>

export function toInboxAttachment(
  row: InboxAttachmentRowLike
): InboxAttachment {
  return {
    id: row.id,
    storeId: row.storeId,
    messageId: row.messageId,
    objectKey: row.objectKey,
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    telegramFileId: row.telegramFileId,
    providerMediaId: row.providerMediaId ?? null,
    processingState:
      (row.processingState as AttachmentProcessingState | undefined) ?? "ready",
    createdAt: row.createdAt.toISOString(),
  }
}

export type InboxMessageRowLike = Omit<
  Message,
  | "connectionId"
  | "clientIdempotencyKey"
  | "providerSentAt"
  | "providerDeliveredAt"
  | "providerReadAt"
  | "normalizedErrorCode"
> &
  Partial<
    Pick<
      Message,
      | "connectionId"
      | "clientIdempotencyKey"
      | "providerSentAt"
      | "providerDeliveredAt"
      | "providerReadAt"
      | "normalizedErrorCode"
    >
  >

export function toInboxMessage(
  row: InboxMessageRowLike,
  attachments: InboxAttachment[] = []
): InboxMessage {
  return {
    id: row.id,
    seq: row.seq,
    storeId: row.storeId,
    conversationId: row.conversationId,
    connectionId: row.connectionId ?? null,
    direction: row.direction as MessageDirection,
    type: row.type as MessageType,
    body: row.body,
    metadata: row.metadata ?? {},
    senderUserId: row.senderUserId,
    providerMessageId: row.providerMessageId,
    deliveryStatus: row.deliveryStatus as MessageDeliveryStatus,
    deliveryError: row.deliveryError,
    normalizedErrorCode: row.normalizedErrorCode ?? null,
    providerSentAt: row.providerSentAt ? row.providerSentAt.toISOString() : null,
    providerDeliveredAt: row.providerDeliveredAt
      ? row.providerDeliveredAt.toISOString()
      : null,
    providerReadAt: row.providerReadAt ? row.providerReadAt.toISOString() : null,
    attachments,
    createdAt: row.createdAt.toISOString(),
  }
}

export type InboxContactLike = Pick<
  ChannelContact,
  "externalUserId" | "username"
> & {
  displayName?: string | null
}

export function toInboxConversationCustomer(
  row: Customer,
  contact?: InboxContactLike | null
): InboxConversationCustomer {
  const externalUserId = contact?.externalUserId ?? null
  const parsedTg =
    externalUserId && /^\d+$/.test(externalUserId)
      ? Number(externalUserId)
      : null
  const telegramUserId =
    parsedTg !== null && Number.isSafeInteger(parsedTg) ? parsedTg : null
  const hasCustomerName = Boolean(row.firstName?.trim() || row.lastName?.trim())
  const fallbackFirstName = !hasCustomerName
    ? contact?.displayName?.trim() || null
    : null
  return {
    id: row.id,
    telegramUserId,
    telegramUsername: contact?.username ?? null,
    externalUserId,
    handle: contact?.username ?? null,
    firstName: row.firstName ?? fallbackFirstName,
    lastName: row.lastName,
    phone: row.phone,
    avatarUrl: row.avatarUrl,
    languageCode: row.languageCode,
  }
}

export const DEFAULT_INBOX_RETENTION_DAYS = 30
export const PRESERVED_INBOX_MESSAGE_TYPES = [
  "payment_request",
  "receipt",
] as const

export function computeHandoverPauseExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + INBOX_HANDOVER_TTL_MS)
}

/** Computes conversation automation-pause fields for an outbound message, or `{}` when `pauseAutomation` is false. */
export function buildOutboundConversationPausePatch(input: {
  automationPausedAt: Date | null
  automationPauseExpiresAt: Date | null
  senderUserId: string | null
  pauseAutomation?: boolean
  now?: Date
}): {
  automationPausedAt?: Date
  automationPausedBy?: string | null
  automationPauseExpiresAt?: Date
} {
  if (input.pauseAutomation === false) return {}
  const now = input.now ?? new Date()
  const pauseExpiresAt = computeHandoverPauseExpiry(now)
  const pauseExpired =
    input.automationPauseExpiresAt !== null &&
    input.automationPauseExpiresAt.getTime() <= now.getTime()
  const shouldStartPause = input.automationPausedAt === null || pauseExpired

  return {
    ...(shouldStartPause
      ? {
          automationPausedAt: now,
          automationPausedBy: input.senderUserId,
        }
      : {}),
    automationPauseExpiresAt: pauseExpiresAt,
  }
}

export function getInboxRetentionDaysForPlan(
  plan: string | null | undefined
): number {
  if (
    plan &&
    Object.prototype.hasOwnProperty.call(PLAN_INBOX_RETENTION_DAYS, plan)
  ) {
    return PLAN_INBOX_RETENTION_DAYS[plan as InboxRetentionPlan]
  }
  return DEFAULT_INBOX_RETENTION_DAYS
}

export function getInboxRetentionCutoff(
  plan: string | null | undefined,
  now: Date = new Date()
): Date {
  const days = getInboxRetentionDaysForPlan(plan)
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
}

export type InboxConversationRowLike = Conversation

export function toInboxConversation(
  row: InboxConversationRowLike,
  customer: Customer,
  options?: {
    contact?: InboxContactLike | null
    connectionStatus?: ConnectionStatus | null
  }
): InboxConversation {
  const channel = row.channel as ConversationChannel
  const externalThreadId = row.externalThreadId
  const numericChatId =
    channel === "telegram" && /^-?\d+$/.test(externalThreadId)
      ? Number(externalThreadId)
      : null
  const policyWindowExpiresAt = row.policyWindowExpiresAt ?? null
  return {
    id: row.id,
    storeId: row.storeId,
    customerId: row.customerId,
    channel,
    externalChatId:
      numericChatId !== null && Number.isSafeInteger(numericChatId)
        ? numericChatId
        : null,
    connectionId: row.connectionId,
    contactId: row.contactId,
    externalThreadId,
    lastInboundAt: row.lastInboundAt ? row.lastInboundAt.toISOString() : null,
    policyWindowExpiresAt: policyWindowExpiresAt
      ? policyWindowExpiresAt.toISOString()
      : null,
    connectionStatus: options?.connectionStatus ?? null,
    capabilities: getDefaultChannelCapabilities(channel),
    messagingWindow: computeMessagingWindowState(channel, policyWindowExpiresAt),
    status: row.status as ConversationStatus,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    automationPausedAt: row.automationPausedAt
      ? row.automationPausedAt.toISOString()
      : null,
    automationPauseExpiresAt: row.automationPauseExpiresAt
      ? row.automationPauseExpiresAt.toISOString()
      : null,
    automationPausedBy: row.automationPausedBy,
    lastMessageSeq: row.lastMessageSeq,
    lastMessagePreview: row.lastMessagePreview,
    lastMessageAt: row.lastMessageAt ? row.lastMessageAt.toISOString() : null,
    customer: toInboxConversationCustomer(customer, options?.contact),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function toInboxConversationItem(
  row: InboxConversationRowLike,
  customer: Customer,
  unreadCount: number,
  lastReadSeq?: number,
  contact?: InboxContactLike | null
): InboxConversationItem {
  return {
    ...toInboxConversation(row, customer, { contact }),
    unreadCount,
    ...(lastReadSeq !== undefined ? { lastReadSeq } : {}),
  }
}

export function toInboxQuickReply(row: QuickReply): InboxQuickReply {
  return {
    id: row.id,
    storeId: row.storeId,
    shortcut: row.shortcut,
    title: row.title,
    bodyEn: row.bodyEn,
    bodyKm: row.bodyKm,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&")
}

async function fetchAttachmentsByMessageIds(
  executor: Database | Transaction,
  storeId: string,
  messageIds: string[]
): Promise<Map<string, InboxAttachment[]>> {
  const byMessage = new Map<string, InboxAttachment[]>()
  if (messageIds.length === 0) return byMessage

  const rows = await executor
    .select()
    .from(messageAttachments)
    .where(
      and(
        eq(messageAttachments.storeId, storeId),
        inArray(messageAttachments.messageId, messageIds)
      )
    )
    .orderBy(asc(messageAttachments.createdAt), asc(messageAttachments.id))

  for (const row of rows) {
    if (!row.messageId) continue
    const list = byMessage.get(row.messageId) ?? []
    list.push(toInboxAttachment(row))
    byMessage.set(row.messageId, list)
  }

  return byMessage
}

async function findOrCreateConversationRow(
  tx: Database | Transaction,
  input: {
    storeId: string
    customerId: string
    channel?: ConversationChannel
    externalChatId?: number | null
    connectionId?: string | null
    contactId?: string | null
    externalThreadId?: string | null
    policyWindowExpiresAt?: Date | null
  },
  options?: { forUpdate?: boolean }
): Promise<Conversation> {
  const channel = input.channel ?? "telegram"
  let connectionId = input.connectionId ?? null
  let contactId = input.contactId ?? null
  const externalThreadId =
    input.externalThreadId ??
    (input.externalChatId !== null && input.externalChatId !== undefined
      ? String(input.externalChatId)
      : null)

  if (!externalThreadId) {
    throw new InboxError(
      "BAD_REQUEST",
      "externalChatId or (connectionId, externalThreadId) is required"
    )
  }

  if (!connectionId) {
    const [conn] = await tx
      .select({ id: channelConnections.id })
      .from(channelConnections)
      .where(
        and(
          eq(channelConnections.storeId, input.storeId),
          eq(channelConnections.provider, channel),
          isNull(channelConnections.deletedAt)
        )
      )
      .orderBy(asc(channelConnections.createdAt), asc(channelConnections.id))
      .limit(1)
    connectionId = conn?.id ?? null
  }
  if (!connectionId) {
    throw new InboxError(
      "CONFLICT",
      `No ${channel} channel connection configured for store`
    )
  }

  if (!contactId) {
    const [existingContact] = await tx
      .select({ id: channelContacts.id })
      .from(channelContacts)
      .where(
        and(
          eq(channelContacts.storeId, input.storeId),
          eq(channelContacts.connectionId, connectionId),
          eq(channelContacts.customerId, input.customerId)
        )
      )
      .limit(1)
    contactId = existingContact?.id ?? null
    if (!contactId) {
      const [insertedContact] = await tx
        .insert(channelContacts)
        .values({
          storeId: input.storeId,
          connectionId,
          customerId: input.customerId,
          externalUserId: externalThreadId,
        })
        .onConflictDoNothing({
          target: [channelContacts.connectionId, channelContacts.externalUserId],
        })
        .returning({ id: channelContacts.id })
      contactId = insertedContact?.id ?? null
      if (!contactId) {
        const [racedContact] = await tx
          .select({ id: channelContacts.id })
          .from(channelContacts)
          .where(
            and(
              eq(channelContacts.connectionId, connectionId),
              eq(channelContacts.externalUserId, externalThreadId),
              eq(channelContacts.storeId, input.storeId)
            )
          )
          .limit(1)
        contactId = racedContact?.id ?? null
      }
    }
  }
  if (!contactId) {
    throw new InboxError("INTERNAL_ERROR", "Failed to resolve channel contact")
  }

  const selectByConn = () => {
    const query = tx
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.connectionId, connectionId),
          eq(conversations.externalThreadId, externalThreadId)
        )
      )
      .limit(1)
    return options?.forUpdate ? query.for("update") : query
  }

  const [existing] = await selectByConn()
  if (existing) return existing

  const [inserted] = await tx
    .insert(conversations)
    .values({
      storeId: input.storeId,
      customerId: input.customerId,
      channel,
      connectionId,
      contactId,
      externalThreadId,
      policyWindowExpiresAt: input.policyWindowExpiresAt ?? null,
    })
    .onConflictDoNothing({
      target: [conversations.connectionId, conversations.externalThreadId],
    })
    .returning()

  if (inserted) return inserted
  const [raced] = await selectByConn()
  if (raced) return raced
  throw new InboxError("INTERNAL_ERROR", "Failed to find or create conversation")
}

async function requireStoreCustomer(
  executor: Database | Transaction,
  storeId: string,
  customerId: string
): Promise<Customer> {
  const [customer] = await executor
    .select()
    .from(customers)
    .where(and(eq(customers.id, customerId), eq(customers.storeId, storeId)))
    .limit(1)

  if (!customer) {
    throw new InboxError("NOT_FOUND", "Customer not found for store")
  }
  return customer
}

export async function findOrCreateConversation(
  input: {
    storeId: string
    customerId: string
    channel?: ConversationChannel
    externalChatId?: number | null
    connectionId?: string | null
    contactId?: string | null
    externalThreadId?: string | null
    policyWindowExpiresAt?: Date | null
  },
  executor: Database | Transaction = getDb()
): Promise<InboxConversation> {
  const [conv, customer] = await Promise.all([
    findOrCreateConversationRow(executor, input),
    requireStoreCustomer(executor, input.storeId, input.customerId),
  ])
  return toInboxConversation(conv, customer)
}

export async function findStoreConversationByChat(
  storeId: string,
  externalChatId: number,
  channel: ConversationChannel = "telegram"
): Promise<InboxConversation | null> {
  const [row] = await getDb()
    .select({
      conversation: conversations,
      customer: customers,
      contact: channelContacts,
    })
    .from(conversations)
    .innerJoin(
      customers,
      and(
        eq(customers.id, conversations.customerId),
        eq(customers.storeId, storeId)
      )
    )
    .leftJoin(
      channelContacts,
      and(
        eq(channelContacts.id, conversations.contactId),
        eq(channelContacts.storeId, storeId)
      )
    )
    .where(
      and(
        eq(conversations.storeId, storeId),
        eq(conversations.channel, channel),
        eq(conversations.externalThreadId, String(externalChatId))
      )
    )
    .limit(1)

  return row
    ? toInboxConversation(row.conversation, row.customer, { contact: row.contact })
    : null
}

export interface RecordInboundMessageInput {
  storeId: string
  customerId: string
  channel?: ConversationChannel
  externalChatId?: number | null
  connectionId?: string | null
  contactId?: string | null
  externalThreadId?: string | null
  policyWindowExpiresAt?: Date | null
  type?: MessageType
  body?: string | null
  metadata?: Record<string, unknown>
  providerMessageId?: string | null
  providerSentAt?: Date | null
  attachment?: {
    objectKey: string
    mimeType: string
    byteSize: number
    telegramFileId?: string | null
    providerMediaId?: string | null
    processingState?: AttachmentProcessingState
  }
}

export async function recordInboundMessage(
  input: RecordInboundMessageInput
): Promise<{
  conversation: InboxConversation
  message: InboxMessage
  inserted: boolean
}> {
  const type = input.type ?? "text"
  const body = input.body ?? null
  const providerMsgId = input.providerMessageId || null

  return getDb().transaction(async (tx) => {
    const conv = await findOrCreateConversationRow(
      tx,
      {
        storeId: input.storeId,
        customerId: input.customerId,
        channel: input.channel,
        externalChatId: input.externalChatId,
        connectionId: input.connectionId,
        contactId: input.contactId,
        externalThreadId: input.externalThreadId,
        policyWindowExpiresAt: input.policyWindowExpiresAt,
      },
      { forUpdate: true }
    )
    const customer = await requireStoreCustomer(
      tx,
      input.storeId,
      conv.customerId
    )

    const [insertedMsg] = await tx
      .insert(messages)
      .values({
        storeId: input.storeId,
        conversationId: conv.id,
        connectionId: input.connectionId ?? conv.connectionId,
        direction: "inbound",
        type,
        body,
        metadata: input.metadata ?? {},
        providerMessageId: providerMsgId,
        providerSentAt: input.providerSentAt ?? null,
        deliveryStatus: "sent",
      })
      .onConflictDoNothing({
        target: [
          messages.conversationId,
          messages.direction,
          messages.providerMessageId,
        ],
        where: sql`${messages.providerMessageId} IS NOT NULL`,
      })
      .returning()

    if (!insertedMsg) {
      if (!providerMsgId) {
        throw new InboxError("INTERNAL_ERROR", "Failed to insert message")
      }
      const [existingMsg] = await tx
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, conv.id),
            eq(messages.direction, "inbound"),
            eq(messages.providerMessageId, providerMsgId)
          )
        )
        .limit(1)

      if (!existingMsg) {
        throw new InboxError("INTERNAL_ERROR", "Duplicate message not found")
      }
      const attachmentsMap = await fetchAttachmentsByMessageIds(
        tx,
        input.storeId,
        [existingMsg.id]
      )
      return {
        conversation: toInboxConversation(conv, customer),
        message: toInboxMessage(
          existingMsg,
          attachmentsMap.get(existingMsg.id) ?? []
        ),
        inserted: false,
      }
    }

    const attachments: InboxAttachment[] = []
    if (input.attachment) {
      const [attRow] = await tx
        .insert(messageAttachments)
        .values({
          storeId: input.storeId,
          messageId: insertedMsg.id,
          objectKey: input.attachment.objectKey,
          mimeType: input.attachment.mimeType,
          byteSize: input.attachment.byteSize,
          telegramFileId: input.attachment.telegramFileId ?? null,
          providerMediaId: input.attachment.providerMediaId ?? null,
          processingState: input.attachment.processingState ?? "ready",
        })
        .returning()
      if (attRow) {
        attachments.push(toInboxAttachment(attRow))
      }
    }

    const now = new Date()
    const nextStatus: ConversationStatus =
      conv.status === "resolved" ? "open" : conv.status
    const preview = buildMessagePreview(type, body)

    const [updatedConv] = await tx
      .update(conversations)
      .set({
        status: nextStatus,
        archivedAt: null,
        lastInboundAt: now,
        ...(input.policyWindowExpiresAt !== undefined
          ? { policyWindowExpiresAt: input.policyWindowExpiresAt }
          : {}),
        lastMessageSeq: insertedMsg.seq,
        lastMessagePreview: preview,
        lastMessageAt: insertedMsg.createdAt,
        updatedAt: now,
      })
      .where(
        and(eq(conversations.id, conv.id), eq(conversations.storeId, input.storeId))
      )
      .returning()

    return {
      conversation: toInboxConversation(updatedConv ?? conv, customer),
      message: toInboxMessage(insertedMsg, attachments),
      inserted: true,
    }
  })
}

export interface CreateOutboundMessageInput {
  storeId: string
  conversationId: string
  senderUserId: string | null
  pauseAutomation?: boolean
  deliveryStatus?: MessageDeliveryStatus
  connectionId?: string | null
  clientIdempotencyKey?: string | null
  type?: MessageType
  body?: string | null
  metadata?: Record<string, unknown>
  attachmentIds?: string[]
}

export async function createOutboundMessage(
  input: CreateOutboundMessageInput
): Promise<{ conversation: InboxConversation; message: InboxMessage }> {
  const type = input.type ?? "text"
  const body = input.body ?? null
  const deliveryStatus = input.deliveryStatus ?? "pending"
  const uniqueAttachmentIds = Array.from(new Set(input.attachmentIds ?? []))
  const idempotencyKey = input.clientIdempotencyKey?.trim() || null

  return getDb().transaction(async (tx) => {
    const [conv] = await tx
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.id, input.conversationId),
          eq(conversations.storeId, input.storeId)
        )
      )
      .for("update")

    if (!conv) {
      throw new InboxError("NOT_FOUND", "Conversation not found")
    }

    const customer = await requireStoreCustomer(
      tx,
      input.storeId,
      conv.customerId
    )

    if (idempotencyKey) {
      const [existingMsg] = await tx
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, conv.id),
            eq(messages.direction, "outbound"),
            eq(messages.clientIdempotencyKey, idempotencyKey)
          )
        )
        .limit(1)

      if (existingMsg) {
        const attachmentsMap = await fetchAttachmentsByMessageIds(
          tx,
          input.storeId,
          [existingMsg.id]
        )
        return {
          conversation: toInboxConversation(conv, customer),
          message: toInboxMessage(
            existingMsg,
            attachmentsMap.get(existingMsg.id) ?? []
          ),
        }
      }
    }

    const [insertedMsg] = await tx
      .insert(messages)
      .values({
        storeId: input.storeId,
        conversationId: conv.id,
        connectionId: input.connectionId ?? conv.connectionId,
        direction: "outbound",
        type,
        body,
        metadata: input.metadata ?? {},
        senderUserId: input.senderUserId,
        clientIdempotencyKey: idempotencyKey,
        deliveryStatus,
      })
      .returning()

    if (!insertedMsg) {
      throw new InboxError("INTERNAL_ERROR", "Failed to create outbound message")
    }

    const attachments: InboxAttachment[] = []
    if (uniqueAttachmentIds.length > 0) {
      const bound = await tx
        .update(messageAttachments)
        .set({ messageId: insertedMsg.id })
        .where(
          and(
            eq(messageAttachments.storeId, input.storeId),
            inArray(messageAttachments.id, uniqueAttachmentIds),
            isNull(messageAttachments.messageId)
          )
        )
        .returning()

      if (bound.length !== uniqueAttachmentIds.length) {
        throw new InboxError(
          "BAD_REQUEST",
          "One or more attachments are invalid or already attached"
        )
      }

      const byId = new Map(bound.map((row) => [row.id, toInboxAttachment(row)]))
      for (const attId of uniqueAttachmentIds) {
        const item = byId.get(attId)
        if (item) attachments.push(item)
      }
    }

    const now = new Date()
    const preview = buildMessagePreview(type, body)
    const pausePatch = buildOutboundConversationPausePatch({
      automationPausedAt: conv.automationPausedAt,
      automationPauseExpiresAt: conv.automationPauseExpiresAt,
      senderUserId: input.senderUserId,
      pauseAutomation: input.pauseAutomation,
      now,
    })

    const [updatedConv] = await tx
      .update(conversations)
      .set({
        ...pausePatch,
        lastMessageSeq: insertedMsg.seq,
        lastMessagePreview: preview,
        lastMessageAt: insertedMsg.createdAt,
        updatedAt: now,
      })
      .where(
        and(eq(conversations.id, conv.id), eq(conversations.storeId, input.storeId))
      )
      .returning()

    return {
      conversation: toInboxConversation(updatedConv ?? conv, customer),
      message: toInboxMessage(insertedMsg, attachments),
    }
  })
}

export async function updateMessageDeliveryStatus(input: {
  storeId: string
  messageId: string
  deliveryStatus: MessageDeliveryStatus
  providerMessageId?: string | null
  deliveryError?: string | null
  normalizedErrorCode?: string | null
  providerSentAt?: Date | null
  providerDeliveredAt?: Date | null
  providerReadAt?: Date | null
}): Promise<InboxMessage | null> {
  const db = getDb()
  const updated = await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(messages)
      .where(
        and(eq(messages.id, input.messageId), eq(messages.storeId, input.storeId))
      )
      .for("update")

    if (!current) return null

    if (
      !canTransitionDeliveryStatus(
        current.deliveryStatus as MessageDeliveryStatus,
        input.deliveryStatus
      )
    ) {
      return current
    }

    const isErr = isErrorDeliveryStatus(input.deliveryStatus)
    const patch: Partial<typeof messages.$inferInsert> = {
      deliveryStatus: input.deliveryStatus,
      deliveryError: isErr ? (input.deliveryError ?? "Delivery failed") : null,
      normalizedErrorCode: isErr ? (input.normalizedErrorCode ?? null) : null,
    }
    if (input.providerMessageId !== undefined) {
      patch.providerMessageId = input.providerMessageId
    }
    if (input.providerSentAt !== undefined) {
      patch.providerSentAt = input.providerSentAt
    } else if (input.deliveryStatus === "sent" && !current.providerSentAt) {
      patch.providerSentAt = new Date()
    }
    if (input.providerDeliveredAt !== undefined) {
      patch.providerDeliveredAt = input.providerDeliveredAt
    } else if (
      input.deliveryStatus === "delivered" &&
      !current.providerDeliveredAt
    ) {
      patch.providerDeliveredAt = new Date()
    }
    if (input.providerReadAt !== undefined) {
      patch.providerReadAt = input.providerReadAt
    } else if (input.deliveryStatus === "read" && !current.providerReadAt) {
      patch.providerReadAt = new Date()
    }

    const [saved] = await tx
      .update(messages)
      .set(patch)
      .where(
        and(eq(messages.id, input.messageId), eq(messages.storeId, input.storeId))
      )
      .returning()
    return saved ?? current
  })

  if (!updated) return null

  const attachmentsMap = await fetchAttachmentsByMessageIds(
    db,
    input.storeId,
    [updated.id]
  )
  return toInboxMessage(updated, attachmentsMap.get(updated.id) ?? [])
}

async function persistMessageReactionsInTx(
  tx: Transaction,
  input: {
    storeId: string
    messageId: string
    actor: InboxReactionActor
    emojis: readonly string[]
    reactedAt?: string
  }
) {
  const [current] = await tx
    .select()
    .from(messages)
    .where(
      and(eq(messages.id, input.messageId), eq(messages.storeId, input.storeId))
    )
    .for("update")
  if (!current) return null
  const nextMetadata = mergeMessageReactionsMetadata(
    current.metadata,
    input.actor,
    input.emojis,
    input.reactedAt
  )
  const [saved] = await tx
    .update(messages)
    .set({ metadata: nextMetadata })
    .where(
      and(eq(messages.id, input.messageId), eq(messages.storeId, input.storeId))
    )
    .returning()
  return saved ?? current
}

export async function updateMessageReactionsByMessageId(input: {
  storeId: string
  conversationId: string
  messageId: string
  actor: InboxReactionActor
  emojis: readonly string[]
  reactedAt?: string
}): Promise<InboxMessage | null> {
  const db = getDb()
  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.id, input.messageId),
          eq(messages.conversationId, input.conversationId),
          eq(messages.storeId, input.storeId)
        )
      )
      .limit(1)
    if (!existing) return null
    return persistMessageReactionsInTx(tx, {
      storeId: input.storeId,
      messageId: existing.id,
      actor: input.actor,
      emojis: input.emojis,
      reactedAt: input.reactedAt,
    })
  })
  if (!updated) return null
  const attachmentsMap = await fetchAttachmentsByMessageIds(db, input.storeId, [
    updated.id,
  ])
  return toInboxMessage(updated, attachmentsMap.get(updated.id) ?? [])
}

export async function updateMessageReactionsByProviderId(input: {
  storeId: string
  externalChatId: number
  providerMessageId: string
  actor: InboxReactionActor
  emojis: readonly string[]
  reactedAt?: string
}): Promise<InboxMessage | null> {
  const db = getDb()
  const updated = await db.transaction(async (tx) => {
    const [hit] = await tx
      .select({ id: messages.id })
      .from(messages)
      .innerJoin(
        conversations,
        and(
          eq(conversations.id, messages.conversationId),
          eq(conversations.storeId, input.storeId)
        )
      )
      .where(
        and(
          eq(messages.storeId, input.storeId),
          eq(conversations.channel, "telegram"),
          eq(conversations.externalThreadId, String(input.externalChatId)),
          eq(messages.providerMessageId, input.providerMessageId)
        )
      )
      .orderBy(desc(messages.seq))
      .limit(1)
    if (!hit) return null
    return persistMessageReactionsInTx(tx, {
      storeId: input.storeId,
      messageId: hit.id,
      actor: input.actor,
      emojis: input.emojis,
      reactedAt: input.reactedAt,
    })
  })
  if (!updated) return null
  const attachmentsMap = await fetchAttachmentsByMessageIds(db, input.storeId, [
    updated.id,
  ])
  return toInboxMessage(updated, attachmentsMap.get(updated.id) ?? [])
}

export async function resetMessageForRetry(input: {
  storeId: string
  conversationId: string
  messageId: string
  allowUnknown?: boolean
}): Promise<InboxMessage | null> {
  const db = getDb()
  const retryableStatuses: MessageDeliveryStatus[] = input.allowUnknown
    ? ["failed", "unknown"]
    : ["failed"]
  const [updated] = await db
    .update(messages)
    .set({
      deliveryStatus: "pending",
      deliveryError: null,
      normalizedErrorCode: null,
    })
    .where(
      and(
        eq(messages.id, input.messageId),
        eq(messages.conversationId, input.conversationId),
        eq(messages.storeId, input.storeId),
        eq(messages.direction, "outbound"),
        inArray(messages.deliveryStatus, retryableStatuses)
      )
    )
    .returning()

  if (!updated) return null

  const attachmentsMap = await fetchAttachmentsByMessageIds(
    db,
    input.storeId,
    [updated.id]
  )
  return toInboxMessage(updated, attachmentsMap.get(updated.id) ?? [])
}

export async function getStoreInboxUnreadCount(
  storeId: string,
  userId: string
): Promise<number> {
  const [row] = await getDb()
    .select({
      unreadCount: sql<number>`COUNT(*)::int`,
    })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .leftJoin(
      conversationReads,
      and(
        eq(conversationReads.conversationId, conversations.id),
        eq(conversationReads.userId, userId)
      )
    )
    .where(
      and(
        eq(conversations.storeId, storeId),
        isNull(conversations.archivedAt),
        eq(messages.storeId, storeId),
        eq(messages.direction, "inbound"),
        sql`${messages.seq} > COALESCE(${conversationReads.lastReadSeq}, 0)`
      )
    )

  return Number(row?.unreadCount ?? 0)
}

export async function getStoreInboxLatestSeq(storeId: string): Promise<number> {
  const [row] = await getDb()
    .select({
      latestSeq: sql<string>`COALESCE(MAX(${messages.seq}), 0)`,
    })
    .from(messages)
    .where(eq(messages.storeId, storeId))

  return Number(row?.latestSeq ?? 0)
}

export async function listStoreInboxRecoveryEvents(input: {
  storeId: string
  userId: string
  afterSeq: number
  limit?: number
}): Promise<{
  messages: InboxMessage[]
  conversations: InboxConversationItem[]
  unreadTotal: number
  latestSeq: number
  truncated: boolean
}> {
  const db = getDb()
  const limit = Math.min(200, Math.max(1, Math.trunc(input.limit ?? 100)))

  const [rows, unreadTotal, latestSeq] = await Promise.all([
    db
      .select()
      .from(messages)
      .where(
        and(eq(messages.storeId, input.storeId), gt(messages.seq, input.afterSeq))
      )
      .orderBy(asc(messages.seq))
      .limit(limit + 1),
    getStoreInboxUnreadCount(input.storeId, input.userId),
    getStoreInboxLatestSeq(input.storeId),
  ])

  const truncated = rows.length > limit
  const sliced = truncated ? rows.slice(0, limit) : rows
  const attachmentsMap = await fetchAttachmentsByMessageIds(
    db,
    input.storeId,
    sliced.map((row) => row.id)
  )
  const recoveredMessages = sliced.map((row) =>
    toInboxMessage(row, attachmentsMap.get(row.id) ?? [])
  )

  const convIds = Array.from(
    new Set(recoveredMessages.map((msg) => msg.conversationId))
  )
  let recoveredConversations: InboxConversationItem[] = []
  if (convIds.length > 0) {
    const unreadCountExpr = sql<number>`(
      SELECT COUNT(*)::int
      FROM ${messages} m
      WHERE m.conversation_id = ${conversations.id}
        AND m.store_id = ${input.storeId}
        AND m.direction = 'inbound'
        AND m.seq > COALESCE(${conversationReads.lastReadSeq}, 0)
    )`
    const convRows = await db
      .select({
        conversation: conversations,
        customer: customers,
        contact: channelContacts,
        unreadCount: unreadCountExpr,
        lastReadSeq: sql<number>`COALESCE(${conversationReads.lastReadSeq}, 0)`,
      })
      .from(conversations)
      .innerJoin(
        customers,
        and(
          eq(customers.id, conversations.customerId),
          eq(customers.storeId, input.storeId)
        )
      )
      .leftJoin(
        channelContacts,
        and(
          eq(channelContacts.id, conversations.contactId),
          eq(channelContacts.storeId, input.storeId)
        )
      )
      .leftJoin(
        conversationReads,
        and(
          eq(conversationReads.conversationId, conversations.id),
          eq(conversationReads.userId, input.userId)
        )
      )
      .where(
        and(
          eq(conversations.storeId, input.storeId),
          inArray(conversations.id, convIds)
        )
      )
    recoveredConversations = convRows.map((row) =>
      toInboxConversationItem(
        row.conversation,
        row.customer,
        Number(row.unreadCount ?? 0),
        Number(row.lastReadSeq ?? 0),
        row.contact
      )
    )
  }

  return {
    messages: recoveredMessages,
    conversations: recoveredConversations,
    unreadTotal,
    latestSeq,
    truncated,
  }
}

export async function listStoreConversations(input: {
  storeId: string
  userId: string
  query: ConversationListQuery
}): Promise<{ data: InboxConversationItem[]; meta: InboxConversationListMeta }> {
  const db = getDb()
  const sortTimestamp = sql`COALESCE(${conversations.lastMessageAt}, ${conversations.createdAt})`
  const conditions: SQL[] = [eq(conversations.storeId, input.storeId)]

  if (input.query.archived === true) {
    conditions.push(isNotNull(conversations.archivedAt))
  } else {
    conditions.push(isNull(conversations.archivedAt))
  }
  if (input.query.status !== undefined) {
    conditions.push(eq(conversations.status, input.query.status))
  }
  if (input.query.provider !== undefined) {
    conditions.push(eq(conversations.channel, input.query.provider))
  }
  if (input.query.connectionId !== undefined) {
    conditions.push(eq(conversations.connectionId, input.query.connectionId))
  }

  const trimmedSearch = input.query.search?.trim()
  if (trimmedSearch) {
    const pattern = `%${escapeIlikePattern(trimmedSearch)}%`
    conditions.push(
      or(
        sql`${customers.firstName} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${customers.lastName} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${channelContacts.displayName} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${channelContacts.username} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${customers.phone} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${conversations.lastMessagePreview} ILIKE ${pattern} ESCAPE '\\'`
      )!
    )
  }

  if (input.query.cursor !== undefined) {
    const decoded = decodeConversationCursor(input.query.cursor)
    if (!decoded) {
      throw new InboxError("BAD_REQUEST", "Invalid conversation cursor")
    }
    conditions.push(
      sql`(${sortTimestamp}, ${conversations.id}) < (${decoded.ts.toISOString()}::timestamptz, ${decoded.id}::uuid)`
    )
  }

  const unreadCountExpr = sql<number>`(
    SELECT COUNT(*)::int
    FROM ${messages} m
    WHERE m.conversation_id = ${conversations.id}
      AND m.store_id = ${input.storeId}
      AND m.direction = 'inbound'
      AND m.seq > COALESCE(${conversationReads.lastReadSeq}, 0)
  )`

  const [rows, unreadTotal] = await Promise.all([
    db
      .select({
        conversation: conversations,
        customer: customers,
        contact: channelContacts,
        unreadCount: unreadCountExpr,
        lastReadSeq: sql<number>`COALESCE(${conversationReads.lastReadSeq}, 0)`,
      })
      .from(conversations)
      .innerJoin(
        customers,
        and(
          eq(customers.id, conversations.customerId),
          eq(customers.storeId, input.storeId)
        )
      )
      .leftJoin(
        channelContacts,
        and(
          eq(channelContacts.id, conversations.contactId),
          eq(channelContacts.storeId, input.storeId)
        )
      )
      .leftJoin(
        conversationReads,
        and(
          eq(conversationReads.storeId, input.storeId),
          eq(conversationReads.conversationId, conversations.id),
          eq(conversationReads.userId, input.userId)
        )
      )
      .where(and(...conditions))
      .orderBy(sql`${sortTimestamp} DESC`, desc(conversations.id))
      .limit(input.query.limit + 1),
    getStoreInboxUnreadCount(input.storeId, input.userId),
  ])

  const hasMore = rows.length > input.query.limit
  const sliced = hasMore ? rows.slice(0, input.query.limit) : rows
  const data = sliced.map((row) =>
    toInboxConversationItem(
      row.conversation,
      row.customer,
      Number(row.unreadCount ?? 0),
      Number(row.lastReadSeq ?? 0),
      row.contact
    )
  )

  const last = sliced[sliced.length - 1]
  const nextCursor =
    hasMore && last
      ? encodeConversationCursor(
          (
            last.conversation.lastMessageAt ?? last.conversation.createdAt
          ).toISOString(),
          last.conversation.id
        )
      : null

  return {
    data,
    meta: {
      hasMore,
      nextCursor,
      unreadTotal,
    },
  }
}

export async function getStoreConversation(input: {
  storeId: string
  conversationId: string
  userId?: string
}): Promise<InboxConversationItem | null> {
  const db = getDb()

  if (!input.userId) {
    const [row] = await db
      .select({
        conversation: conversations,
        customer: customers,
        contact: channelContacts,
      })
      .from(conversations)
      .innerJoin(
        customers,
        and(
          eq(customers.id, conversations.customerId),
          eq(customers.storeId, input.storeId)
        )
      )
      .leftJoin(
        channelContacts,
        and(
          eq(channelContacts.id, conversations.contactId),
          eq(channelContacts.storeId, input.storeId)
        )
      )
      .where(
        and(
          eq(conversations.id, input.conversationId),
          eq(conversations.storeId, input.storeId)
        )
      )
      .limit(1)

    return row
      ? toInboxConversationItem(row.conversation, row.customer, 0, undefined, row.contact)
      : null
  }

  const unreadCountExpr = sql<number>`(
    SELECT COUNT(*)::int
    FROM ${messages} m
    WHERE m.conversation_id = ${conversations.id}
      AND m.store_id = ${input.storeId}
      AND m.direction = 'inbound'
      AND m.seq > COALESCE(${conversationReads.lastReadSeq}, 0)
  )`

  const [row] = await db
    .select({
      conversation: conversations,
      customer: customers,
      contact: channelContacts,
      unreadCount: unreadCountExpr,
      lastReadSeq: sql<number>`COALESCE(${conversationReads.lastReadSeq}, 0)`,
    })
    .from(conversations)
    .innerJoin(
      customers,
      and(
        eq(customers.id, conversations.customerId),
        eq(customers.storeId, input.storeId)
      )
    )
    .leftJoin(
      channelContacts,
      and(
        eq(channelContacts.id, conversations.contactId),
        eq(channelContacts.storeId, input.storeId)
      )
    )
    .leftJoin(
      conversationReads,
      and(
        eq(conversationReads.storeId, input.storeId),
        eq(conversationReads.conversationId, conversations.id),
        eq(conversationReads.userId, input.userId)
      )
    )
    .where(
      and(
        eq(conversations.id, input.conversationId),
        eq(conversations.storeId, input.storeId)
      )
    )
    .limit(1)

  return row
    ? toInboxConversationItem(
        row.conversation,
        row.customer,
        Number(row.unreadCount ?? 0),
        Number(row.lastReadSeq ?? 0),
        row.contact
      )
    : null
}

export async function listConversationMessages(input: {
  storeId: string
  conversationId: string
  query: MessageListQuery
}): Promise<{ data: InboxMessage[]; meta: InboxMessageListMeta } | null> {
  const db = getDb()

  const [conv] = await db
    .select({
      id: conversations.id,
      lastMessageSeq: conversations.lastMessageSeq,
    })
    .from(conversations)
    .where(
      and(
        eq(conversations.id, input.conversationId),
        eq(conversations.storeId, input.storeId)
      )
    )
    .limit(1)

  if (!conv) return null

  const conditions: SQL[] = [
    eq(messages.conversationId, input.conversationId),
    eq(messages.storeId, input.storeId),
  ]

  const isBackfill = input.query.afterSeq !== undefined
  if (isBackfill) {
    conditions.push(gt(messages.seq, input.query.afterSeq!))
  } else if (input.query.beforeSeq !== undefined) {
    conditions.push(lt(messages.seq, input.query.beforeSeq))
  }

  const [rows, latestRow] = await Promise.all([
    db
      .select()
      .from(messages)
      .where(and(...conditions))
      .orderBy(isBackfill ? asc(messages.seq) : desc(messages.seq))
      .limit(input.query.limit + 1),
    db
      .select({
        latestSeq: sql<string>`COALESCE(MAX(${messages.seq}), 0)`,
      })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, input.conversationId),
          eq(messages.storeId, input.storeId)
        )
      ),
  ])

  const latestSeq = Number(latestRow[0]?.latestSeq ?? conv.lastMessageSeq ?? 0)
  const hasMore = rows.length > input.query.limit
  const sliced = hasMore ? rows.slice(0, input.query.limit) : rows
  const ordered = isBackfill ? sliced : [...sliced].reverse()

  const attachmentsMap = await fetchAttachmentsByMessageIds(
    db,
    input.storeId,
    ordered.map((row) => row.id)
  )

  const data = ordered.map((row) =>
    toInboxMessage(row, attachmentsMap.get(row.id) ?? [])
  )

  if (isBackfill) {
    return {
      data,
      meta: {
        hasMore,
        nextBeforeSeq: null,
        latestSeq,
        ...(hasMore ? { truncated: true } : {}),
      },
    }
  }

  const nextBeforeSeq =
    hasMore && data.length > 0 ? data[0]!.seq : null

  return {
    data,
    meta: {
      hasMore,
      nextBeforeSeq,
      latestSeq,
    },
  }
}

export async function patchStoreConversation(input: {
  storeId: string
  conversationId: string
  userId: string
  status?: ConversationStatus
  archived?: boolean
  automationPaused?: boolean
}): Promise<InboxConversationItem | null> {
  const now = new Date()
  const patch: Partial<typeof conversations.$inferInsert> = {
    updatedAt: now,
  }

  if (input.status !== undefined) {
    patch.status = input.status
  }
  if (input.archived === true) {
    patch.archivedAt = now
  } else if (input.archived === false) {
    patch.archivedAt = null
  }
  if (input.automationPaused === true) {
    patch.automationPausedAt = now
    patch.automationPauseExpiresAt = computeHandoverPauseExpiry(now)
    patch.automationPausedBy = input.userId
  } else if (input.automationPaused === false) {
    patch.automationPausedAt = null
    patch.automationPauseExpiresAt = null
    patch.automationPausedBy = null
  }

  const [updated] = await getDb()
    .update(conversations)
    .set(patch)
    .where(
      and(
        eq(conversations.id, input.conversationId),
        eq(conversations.storeId, input.storeId)
      )
    )
    .returning({ id: conversations.id })

  if (!updated) return null

  return getStoreConversation({
    storeId: input.storeId,
    conversationId: input.conversationId,
    userId: input.userId,
  })
}

/** Clears a customer handover pause so the bot can reply again. No-op when already enabled. */
export async function clearConversationAutomationPause(input: {
  storeId: string
  conversationId: string
  now?: Date
}): Promise<boolean> {
  const now = input.now ?? new Date()
  const updated = await getDb()
    .update(conversations)
    .set({
      automationPausedAt: null,
      automationPauseExpiresAt: null,
      automationPausedBy: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(conversations.id, input.conversationId),
        eq(conversations.storeId, input.storeId),
        isNotNull(conversations.automationPausedAt)
      )
    )
    .returning({ id: conversations.id })

  return updated.length > 0
}

export async function markConversationRead(input: {
  storeId: string
  conversationId: string
  userId: string
  lastReadSeq?: number
}): Promise<{
  conversationId: string
  userId: string
  lastReadSeq: number
  updatedAt: string
} | null> {
  const db = getDb()
  const [conv] = await db
    .select({
      id: conversations.id,
      lastMessageSeq: conversations.lastMessageSeq,
    })
    .from(conversations)
    .where(
      and(
        eq(conversations.id, input.conversationId),
        eq(conversations.storeId, input.storeId)
      )
    )
    .limit(1)

  if (!conv) return null

  const targetSeq = input.lastReadSeq ?? conv.lastMessageSeq
  const now = new Date()

  const [row] = await db
    .insert(conversationReads)
    .values({
      storeId: input.storeId,
      conversationId: input.conversationId,
      userId: input.userId,
      lastReadSeq: targetSeq,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [
        conversationReads.storeId,
        conversationReads.conversationId,
        conversationReads.userId,
      ],
      set: {
        lastReadSeq: sql`GREATEST(${conversationReads.lastReadSeq}, EXCLUDED.last_read_seq)`,
        updatedAt: now,
      },
    })
    .returning()

  if (!row) return null

  return {
    conversationId: row.conversationId,
    userId: row.userId,
    lastReadSeq: row.lastReadSeq,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function createMessageAttachment(input: {
  storeId: string
  messageId?: string | null
  objectKey: string
  mimeType: string
  byteSize: number
  telegramFileId?: string | null
  providerMediaId?: string | null
  processingState?: AttachmentProcessingState
}): Promise<InboxAttachment> {
  const [row] = await getDb()
    .insert(messageAttachments)
    .values({
      storeId: input.storeId,
      messageId: input.messageId ?? null,
      objectKey: input.objectKey,
      mimeType: input.mimeType,
      byteSize: input.byteSize,
      telegramFileId: input.telegramFileId ?? null,
      providerMediaId: input.providerMediaId ?? null,
      processingState: input.processingState ?? "ready",
    })
    .returning()

  if (!row) {
    throw new InboxError("INTERNAL_ERROR", "Failed to create attachment")
  }
  return toInboxAttachment(row)
}

export async function getStoreAttachment(
  storeId: string,
  attachmentId: string
): Promise<InboxAttachment | null> {
  const [row] = await getDb()
    .select()
    .from(messageAttachments)
    .where(
      and(
        eq(messageAttachments.id, attachmentId),
        eq(messageAttachments.storeId, storeId)
      )
    )
    .limit(1)

  return row ? toInboxAttachment(row) : null
}

export async function listQuickReplies(
  storeId: string
): Promise<InboxQuickReply[]> {
  const rows = await getDb()
    .select()
    .from(quickReplies)
    .where(eq(quickReplies.storeId, storeId))
    .orderBy(asc(quickReplies.shortcut), asc(quickReplies.id))

  return rows.map(toInboxQuickReply)
}

export async function createQuickReply(input: {
  storeId: string
  shortcut: string
  title: string
  bodyEn: string
  bodyKm: string
}): Promise<InboxQuickReply> {
  const [row] = await getDb()
    .insert(quickReplies)
    .values({
      storeId: input.storeId,
      shortcut: input.shortcut,
      title: input.title,
      bodyEn: input.bodyEn,
      bodyKm: input.bodyKm,
    })
    .returning()

  if (!row) {
    throw new InboxError("INTERNAL_ERROR", "Failed to create quick reply")
  }
  return toInboxQuickReply(row)
}

export async function updateQuickReply(input: {
  storeId: string
  quickReplyId: string
  shortcut?: string
  title?: string
  bodyEn?: string
  bodyKm?: string
}): Promise<InboxQuickReply | null> {
  const patch: Partial<typeof quickReplies.$inferInsert> = {
    updatedAt: new Date(),
  }
  if (input.shortcut !== undefined) patch.shortcut = input.shortcut
  if (input.title !== undefined) patch.title = input.title
  if (input.bodyEn !== undefined) patch.bodyEn = input.bodyEn
  if (input.bodyKm !== undefined) patch.bodyKm = input.bodyKm

  const [row] = await getDb()
    .update(quickReplies)
    .set(patch)
    .where(
      and(
        eq(quickReplies.id, input.quickReplyId),
        eq(quickReplies.storeId, input.storeId)
      )
    )
    .returning()

  return row ? toInboxQuickReply(row) : null
}

export async function deleteQuickReply(
  storeId: string,
  quickReplyId: string
): Promise<boolean> {
  const [deleted] = await getDb()
    .delete(quickReplies)
    .where(
      and(
        eq(quickReplies.id, quickReplyId),
        eq(quickReplies.storeId, storeId)
      )
    )
    .returning({ id: quickReplies.id })

  return Boolean(deleted)
}

export async function pruneExpiredInboxMessages(options?: {
  batchSize?: number
  now?: Date
}): Promise<{
  deletedMessages: number
  deletedAttachmentKeys: string[]
}> {
  const batchSize = Math.min(
    5_000,
    Math.max(1, Math.trunc(options?.batchSize ?? 500))
  )
  const now = options?.now ?? new Date()

  return getDb().transaction(async (tx) => {
    const storePlans = await tx
      .select({
        storeId: stores.id,
        plan: storeEntitlements.plan,
      })
      .from(stores)
      .leftJoin(storeEntitlements, eq(storeEntitlements.storeId, stores.id))

    const candidateIds: string[] = []
    for (const store of storePlans) {
      if (candidateIds.length >= batchSize) break
      const remaining = batchSize - candidateIds.length
      const cutoff = getInboxRetentionCutoff(store.plan, now)
      const rows = await tx
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.storeId, store.storeId),
            lt(messages.createdAt, cutoff),
            notInArray(messages.type, [...PRESERVED_INBOX_MESSAGE_TYPES])
          )
        )
        .orderBy(asc(messages.createdAt), asc(messages.id))
        .limit(remaining)
        .for("update", { skipLocked: true })

      for (const row of rows) {
        candidateIds.push(row.id)
      }
    }

    if (candidateIds.length === 0) {
      return { deletedMessages: 0, deletedAttachmentKeys: [] }
    }

    const attachmentRows = await tx
      .select({ objectKey: messageAttachments.objectKey })
      .from(messageAttachments)
      .where(inArray(messageAttachments.messageId, candidateIds))

    const deletedRows = await tx
      .delete(messages)
      .where(inArray(messages.id, candidateIds))
      .returning({ id: messages.id })

    return {
      deletedMessages: deletedRows.length,
      deletedAttachmentKeys: Array.from(
        new Set(attachmentRows.map((row) => row.objectKey))
      ),
    }
  })
}

export function buildStoreAiRepliesSinceCondition(
  storeId: string,
  since: Date
): SQL {
  return and(
    eq(messages.storeId, storeId),
    eq(messages.direction, "outbound"),
    gte(messages.createdAt, since),
    sql`${messages.metadata}->>'senderType' = 'ai'`
  )!
}

/** Counts AI-authored outbound messages for a store created at or after `since`. */
export async function countStoreAiRepliesSince(
  storeId: string,
  since: Date,
  executor: Database | Transaction = getDb()
): Promise<number> {
  const [row] = await executor
    .select({
      count: sql<number>`COUNT(*)::int`,
    })
    .from(messages)
    .where(buildStoreAiRepliesSinceCondition(storeId, since))

  return Number(row?.count ?? 0)
}
