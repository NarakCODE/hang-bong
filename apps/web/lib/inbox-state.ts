import type {
  ChannelConnectionDto,
  ChannelProvider,
  InboxAttachment,
  InboxConversation,
  InboxConversationCustomer,
  InboxConversationItem,
  InboxMessage,
  InboxQuickReply,
  InboxSseEvent,
  OutboundStatus,
  WsServerFrame,
} from "@hangbong/contracts"

export type InboxMessageCreatedFrame = Extract<
  WsServerFrame,
  { type: "inbox.message.created" }
>

export type InboxMessageStatusChangedFrame = Extract<
  WsServerFrame,
  { type: "inbox.message.status_changed" }
>

export type InboxMessageUpdatedFrame = Extract<
  WsServerFrame,
  { type: "inbox.message.updated" }
>

export type InboxConversationUpdatedFrame = Extract<
  WsServerFrame,
  { type: "inbox.conversation.updated" }
>

export type InboxUnreadCountFrame = Extract<
  InboxSseEvent,
  { type: "inbox.unread_count" }
>

export const OPTIMISTIC_MESSAGE_PREFIX = "optimistic:"

export function isOptimisticMessage(message: Pick<InboxMessage, "id">): boolean {
  return message.id.startsWith(OPTIMISTIC_MESSAGE_PREFIX)
}

export function getClientMessageId(
  message: Pick<InboxMessage, "metadata">
): string | null {
  const raw = message.metadata?.clientMessageId
  return typeof raw === "string" && raw.length > 0 ? raw : null
}

export function createOptimisticOutboundMessage(input: {
  storeId: string
  conversationId: string
  clientMessageId: string
  type: "text" | "image"
  body: string | null
  attachments?: InboxAttachment[]
  createdAt?: string
}): InboxMessage {
  return {
    id: `${OPTIMISTIC_MESSAGE_PREFIX}${input.clientMessageId}`,
    seq: 0,
    storeId: input.storeId,
    conversationId: input.conversationId,
    direction: "outbound",
    type: input.type,
    body: input.body,
    metadata: {
      clientMessageId: input.clientMessageId,
      optimistic: true,
    },
    senderUserId: null,
    providerMessageId: null,
    deliveryStatus: "pending",
    deliveryError: null,
    attachments: input.attachments ?? [],
    createdAt: input.createdAt ?? new Date().toISOString(),
  }
}

export function removeOptimisticMessage(
  messages: readonly InboxMessage[],
  clientMessageId: string
): InboxMessage[] {
  const targetId = `${OPTIMISTIC_MESSAGE_PREFIX}${clientMessageId}`
  return messages.filter((msg) => msg.id !== targetId)
}

export function privateAttachmentUrl(
  storeId: string,
  attachmentId: string,
  impersonationSessionId?: string
): string {
  const base = `/api/inbox/${encodeURIComponent(storeId)}/attachments/${encodeURIComponent(attachmentId)}`
  if (!impersonationSessionId) return base
  return `${base}?impersonationSessionId=${encodeURIComponent(impersonationSessionId)}`
}

function conversationSortKey(conv: {
  lastMessageAt: string | null
  createdAt: string
}): number {
  const ts = Date.parse(conv.lastMessageAt ?? conv.createdAt)
  return Number.isNaN(ts) ? 0 : ts
}

export function sortConversationsDesc(
  conversations: readonly InboxConversationItem[]
): InboxConversationItem[] {
  return [...conversations].sort((a, b) => {
    const diff = conversationSortKey(b) - conversationSortKey(a)
    if (diff !== 0) return diff
    if (b.lastMessageSeq !== a.lastMessageSeq) {
      return b.lastMessageSeq - a.lastMessageSeq
    }
    return b.id.localeCompare(a.id)
  })
}

function buildMessagePreview(message: InboxMessage): string {
  const trimmed = message.body?.trim()
  if (trimmed) return trimmed.slice(0, 120)
  if (message.type === "image") return "Photo"
  if (message.type === "audio") return "Voice message"
  if (message.type === "product_card") return "Product card"
  if (message.type === "payment_request") return "Payment request"
  if (message.type === "receipt") return "Receipt"
  return "Message"
}

export function mergeConversationMessages(
  existing: readonly InboxMessage[],
  incoming: readonly InboxMessage[]
): InboxMessage[] {
  const byId = new Map<string, InboxMessage>()
  const optimisticIdByClientMsgId = new Map<string, string>()

  for (const item of existing) {
    byId.set(item.id, item)
    if (isOptimisticMessage(item)) {
      const clientId = getClientMessageId(item)
      if (clientId) {
        optimisticIdByClientMsgId.set(clientId, item.id)
      }
    }
  }
  for (const item of incoming) {
    if (!isOptimisticMessage(item)) {
      const clientId = getClientMessageId(item)
      if (clientId) {
        const optimisticId = optimisticIdByClientMsgId.get(clientId)
        if (optimisticId) {
          byId.delete(optimisticId)
          optimisticIdByClientMsgId.delete(clientId)
        }
      }
    }

    const prev = byId.get(item.id)
    if (!prev) {
      byId.set(item.id, item)
      continue
    }
    byId.set(item.id, {
      ...prev,
      ...item,
      attachments:
        item.attachments.length > 0 ? item.attachments : prev.attachments,
    })
  }
  return Array.from(byId.values()).sort((a, b) => {
    const aOpt = isOptimisticMessage(a)
    const bOpt = isOptimisticMessage(b)
    if (aOpt !== bOpt) return aOpt ? 1 : -1
    if (!aOpt && !bOpt && a.seq !== b.seq) return a.seq - b.seq
    const timeDiff = Date.parse(a.createdAt) - Date.parse(b.createdAt)
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) return timeDiff
    return a.id.localeCompare(b.id)
  })
}

export function applyInboxMessageCreated(
  conversations: readonly InboxConversationItem[],
  messagesByConv: Record<string, InboxMessage[]>,
  selectedConvId: string | null,
  frame: InboxMessageCreatedFrame
): {
  conversations: InboxConversationItem[]
  messagesByConv: Record<string, InboxMessage[]>
  inserted: boolean
} {
  const currentMessages = messagesByConv[frame.conversationId] ?? []
  const incomingClientId = getClientMessageId(frame.message)
  const alreadyExists = currentMessages.some(
    (msg) =>
      msg.id === frame.message.id ||
      (incomingClientId !== null &&
        isOptimisticMessage(msg) &&
        getClientMessageId(msg) === incomingClientId)
  )
  const mergedMessages = mergeConversationMessages(currentMessages, [
    frame.message,
  ])
  const nextMessagesByConv: Record<string, InboxMessage[]> = {
    ...messagesByConv,
    [frame.conversationId]: mergedMessages,
  }

  let matched = false
  const updatedConversations = conversations.map((conv) => {
    if (conv.id !== frame.conversationId) return conv
    matched = true
    const isSelected = selectedConvId === conv.id
    const isNewer = frame.message.seq >= conv.lastMessageSeq
    const unreadDelta =
      !alreadyExists &&
      frame.message.direction === "inbound" &&
      !isSelected
        ? 1
        : 0

    return {
      ...conv,
      status:
        frame.message.direction === "inbound" && conv.status === "resolved"
          ? ("open" as const)
          : conv.status,
      ...(frame.message.direction === "inbound" && conv.archivedAt
        ? { archivedAt: null }
        : {}),
      lastMessageSeq: Math.max(conv.lastMessageSeq, frame.message.seq),
      lastMessagePreview: isNewer
        ? buildMessagePreview(frame.message)
        : conv.lastMessagePreview,
      lastMessageAt: isNewer ? frame.message.createdAt : conv.lastMessageAt,
      updatedAt: frame.message.createdAt,
      unreadCount: isSelected
        ? 0
        : Math.max(0, conv.unreadCount + unreadDelta),
    }
  })

  return {
    conversations: matched
      ? sortConversationsDesc(updatedConversations)
      : [...conversations],
    messagesByConv: nextMessagesByConv,
    inserted: !alreadyExists,
  }
}

export function applyOptimisticMessageToConversation(
  conversations: readonly InboxConversationItem[],
  conversationId: string,
  message: InboxMessage
): InboxConversationItem[] {
  let matched = false
  const next = conversations.map((conv) => {
    if (conv.id !== conversationId) return conv
    matched = true
    return {
      ...conv,
      lastMessagePreview: buildMessagePreview(message),
      lastMessageAt: message.createdAt,
      updatedAt: message.createdAt,
    }
  })
  return matched ? sortConversationsDesc(next) : [...conversations]
}

export function applyInboxUnreadCount(
  conversations: readonly InboxConversationItem[],
  event: InboxUnreadCountFrame
): InboxConversationItem[] {
  if (!event.conversationId) return [...conversations]
  let changed = false
  const next = conversations.map((conv) => {
    if (conv.id !== event.conversationId) return conv
    const nextUnread =
      event.conversationUnreadCount !== undefined
        ? Math.max(0, event.conversationUnreadCount)
        : conv.unreadCount
    const nextLastRead =
      event.lastReadSeq !== undefined
        ? Math.max(conv.lastReadSeq ?? 0, event.lastReadSeq)
        : conv.lastReadSeq
    if (conv.unreadCount === nextUnread && conv.lastReadSeq === nextLastRead) {
      return conv
    }
    changed = true
    return {
      ...conv,
      unreadCount: nextUnread,
      ...(nextLastRead !== undefined ? { lastReadSeq: nextLastRead } : {}),
    }
  })
  return changed ? next : [...conversations]
}

export function applyInboxMessageStatusChanged(
  messages: readonly InboxMessage[],
  frame: InboxMessageStatusChangedFrame
): InboxMessage[] {
  let changed = false
  const next = messages.map((msg) => {
    if (msg.id !== frame.messageId) return msg
    if (
      msg.deliveryStatus === frame.deliveryStatus &&
      msg.providerMessageId === frame.providerMessageId &&
      msg.deliveryError === frame.deliveryError
    ) {
      return msg
    }
    changed = true
    return {
      ...msg,
      deliveryStatus: frame.deliveryStatus,
      providerMessageId: frame.providerMessageId,
      deliveryError: frame.deliveryError,
    }
  })
  return changed ? next : [...messages]
}

export function applyInboxMessageUpdated(
  messages: readonly InboxMessage[],
  frame: InboxMessageUpdatedFrame
): InboxMessage[] {
  let changed = false
  const next = messages.map((msg) => {
    if (msg.id !== frame.message.id) return msg
    changed = true
    return {
      ...msg,
      ...frame.message,
      attachments:
        frame.message.attachments.length > 0
          ? frame.message.attachments
          : msg.attachments,
    }
  })
  return changed ? next : [...messages]
}

export function applyInboxConversationUpdated(
  conversations: readonly InboxConversationItem[],
  updated: InboxConversation & { unreadCount?: number }
): InboxConversationItem[] {
  const exists = conversations.some((conv) => conv.id === updated.id)
  if (!exists) {
    const inserted: InboxConversationItem = {
      ...updated,
      unreadCount: Math.max(0, updated.unreadCount ?? 0),
    }
    return sortConversationsDesc([inserted, ...conversations])
  }

  const next = conversations.map((conv) => {
    if (conv.id !== updated.id) return conv
    return {
      ...conv,
      ...updated,
      unreadCount:
        updated.unreadCount !== undefined
          ? Math.max(0, updated.unreadCount)
          : conv.unreadCount,
    }
  })
  return sortConversationsDesc(next)
}

export function filterQuickReplies(
  replies: readonly InboxQuickReply[],
  queryAfterSlash: string
): InboxQuickReply[] {
  const q = queryAfterSlash.trim().toLowerCase()
  if (!q) return [...replies]

  const matched = replies.filter(
    (reply) =>
      reply.shortcut.toLowerCase().includes(q) ||
      reply.title.toLowerCase().includes(q) ||
      reply.bodyEn.toLowerCase().includes(q) ||
      reply.bodyKm.toLowerCase().includes(q)
  )

  return matched.sort((a, b) => {
    const aPrefix = a.shortcut.toLowerCase().startsWith(q) ? 0 : 1
    const bPrefix = b.shortcut.toLowerCase().startsWith(q) ? 0 : 1
    if (aPrefix !== bPrefix) return aPrefix - bPrefix
    return a.shortcut.localeCompare(b.shortcut)
  })
}

export function shouldRedirectDashboardToInbox(input: {
  botConnected: boolean
  hasConnectedChannel?: boolean
  hasInboxView: boolean
  viewParam?: string | null
  tabParam?: string | null
}): boolean {
  const channelReady = input.hasConnectedChannel ?? input.botConnected
  return Boolean(
    channelReady &&
      input.hasInboxView &&
      input.viewParam !== "overview" &&
      input.tabParam !== "finance"
  )
}

export function hasActiveChannelConnection(
  connections: readonly Pick<ChannelConnectionDto, "status">[],
  legacyBotConnected: boolean
): boolean {
  if (legacyBotConnected) return true
  return connections.some((connection) => connection.status !== "disconnected")
}

export function applyChannelConnectionUpdated(
  connections: readonly ChannelConnectionDto[],
  updated: ChannelConnectionDto
): ChannelConnectionDto[] {
  const exists = connections.some((item) => item.id === updated.id)
  if (!exists) return [updated, ...connections]
  return connections.map((item) => (item.id === updated.id ? updated : item))
}

export function formatChannelProviderLabel(
  provider: ChannelProvider,
  locale: "en" | "km" = "en"
): string {
  switch (provider) {
    case "telegram":
      return "Telegram"
    case "messenger":
      return "Messenger"
    case "instagram":
      return "Instagram"
    case "whatsapp":
      return locale === "km" ? "WhatsApp" : "WhatsApp"
  }
}

export function formatCustomerChannelIdentity(
  customer: Pick<
    InboxConversationCustomer,
    "telegramUserId" | "telegramUsername" | "externalUserId" | "handle"
  >,
  channel: ChannelProvider
): string | null {
  if (channel === "telegram") {
    const clean = customer.telegramUsername?.trim().replace(/^@+/, "")
    if (clean) return `@${clean}`
    if (customer.telegramUserId !== null) return `ID ${customer.telegramUserId}`
  }
  if (customer.handle?.trim()) return customer.handle.trim()
  if (customer.externalUserId?.trim()) return customer.externalUserId.trim()
  if (customer.telegramUserId !== null) return `ID ${customer.telegramUserId}`
  return null
}

export function filterConversationsByChannel(
  conversations: readonly InboxConversationItem[],
  filter: { provider?: ChannelProvider | "all"; connectionId?: string | "all" }
): InboxConversationItem[] {
  return conversations.filter((conv) => {
    if (
      filter.provider &&
      filter.provider !== "all" &&
      conv.channel !== filter.provider
    ) {
      return false
    }
    if (
      filter.connectionId &&
      filter.connectionId !== "all" &&
      conv.connectionId !== filter.connectionId
    ) {
      return false
    }
    return true
  })
}

export type ComposerBlockState = {
  blocked: boolean
  tone: "amber" | "red"
  code: string | null
  reason: string | null
  canReconnect: boolean
}

export function isConversationComposerBlocked(
  conversation: Pick<
    InboxConversationItem,
    "channel" | "connectionStatus" | "messagingWindow"
  > | null
): ComposerBlockState {
  if (!conversation) {
    return { blocked: false, tone: "amber", code: null, reason: null, canReconnect: false }
  }
  if (conversation.connectionStatus === "reauth_required") {
    return {
      blocked: true,
      tone: "red",
      code: "CHANNEL_REAUTH_REQUIRED",
      reason: "Channel authorization expired. Reconnect this channel in Settings to resume replies.",
      canReconnect: true,
    }
  }
  if (conversation.connectionStatus === "disconnected") {
    return {
      blocked: true,
      tone: "red",
      code: "CHANNEL_DISCONNECTED",
      reason: "This channel is disconnected. Reconnect it in Settings to send messages.",
      canReconnect: true,
    }
  }
  if (conversation.messagingWindow && !conversation.messagingWindow.canSend) {
    return {
      blocked: true,
      tone: "amber",
      code: conversation.messagingWindow.blockCode ?? "CHANNEL_WINDOW_CLOSED",
      reason:
        conversation.messagingWindow.blockReason ??
        "The 24-hour customer reply window has expired. Wait for a customer message or share a payment link.",
      canReconnect: false,
    }
  }
  return { blocked: false, tone: "amber", code: null, reason: null, canReconnect: false }
}

export function canRetryDeliveryStatus(
  status: OutboundStatus
): "direct" | "confirm_duplicate" | "none" {
  if (status === "failed") return "direct"
  if (status === "unknown") return "confirm_duplicate"
  return "none"
}

export function resolveHandoverAutoReturnState(input: {
  automationPausedAt: string | null | undefined
  automationPauseExpiresAt?: string | null
  nowMs: number | null
  locale: "en" | "km"
}): { isPaused: boolean; resumeLabel: string | null } {
  if (!input.automationPausedAt) {
    return { isPaused: false, resumeLabel: null }
  }

  const expiresIso = input.automationPauseExpiresAt
  if (!expiresIso) {
    return { isPaused: true, resumeLabel: null }
  }

  const expiresMs = Date.parse(expiresIso)
  if (Number.isNaN(expiresMs)) {
    return { isPaused: true, resumeLabel: null }
  }

  if (input.nowMs === null) {
    return { isPaused: true, resumeLabel: null }
  }

  const remainingMs = expiresMs - input.nowMs
  if (remainingMs <= 0) {
    return { isPaused: false, resumeLabel: null }
  }

  const remainingMinutes = Math.max(1, Math.ceil(remainingMs / 60_000))
  const resumeLabel =
    input.locale === "km"
      ? `បូតនឹងបន្តក្នុង ${remainingMinutes} នាទី`
      : `Bot resumes in ${remainingMinutes}m`

  return { isPaused: true, resumeLabel }
}
