import type {
  InboxConversation,
  InboxConversationItem,
  InboxMessage,
  InboxQuickReply,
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

export type InboxConversationUpdatedFrame = Extract<
  WsServerFrame,
  { type: "inbox.conversation.updated" }
>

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
  for (const item of existing) {
    byId.set(item.id, item)
  }
  for (const item of incoming) {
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
    if (a.seq !== b.seq) return a.seq - b.seq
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
  const alreadyExists = currentMessages.some(
    (msg) => msg.id === frame.message.id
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
  hasInboxView: boolean
  viewParam?: string | null
}): boolean {
  return Boolean(
    input.botConnected && input.hasInboxView && input.viewParam !== "overview"
  )
}
