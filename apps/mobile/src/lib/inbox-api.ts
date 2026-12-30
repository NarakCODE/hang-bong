import {
  hasKhmer,
  type ChannelProvider,
  type ConversationStatus,
  type InboxConversation,
  type InboxConversationItem,
  type InboxConversationListMeta,
  type InboxMessage,
  type InboxMessageListMeta,
  type InboxQuickReply,
  type PatchConversationBody,
  type SendInboxMessageBody,
} from '@hangbong/contracts'

import { api } from './api'

export type ConversationListFilters = {
  provider?: ChannelProvider
  status?: ConversationStatus
  search?: string
  archived?: boolean
}

export type ConversationPage = {
  data: InboxConversationItem[]
  meta: InboxConversationListMeta
}

export type MessagePage = {
  data: InboxMessage[]
  meta: InboxMessageListMeta
}

export type CustomerOrderSummary = {
  id: string
  orderNumber: string
  status: string
  paymentMethod: string
  totalMinor: number
  currency: string
  createdAt: string
}

export type InboxConversationDetail = {
  conversation: InboxConversationItem
  customerOrders: CustomerOrderSummary[]
  customerStats: {
    totalOrders: number
    paidOrders: number
    totalSpentMinor: number
  }
}

export type SendMessageResult = {
  conversation: InboxConversation
  message: InboxMessage
}

export type MarkReadResult = {
  conversationId: string
  lastReadSeq: number
  unreadTotal: number
}

export type InboxSegment = 'all' | 'unread' | 'paused'

export const INBOX_KEYS = {
  all: (storeId: string) => ['inbox', storeId] as const,
  conversations: (storeId: string, filters?: ConversationListFilters) =>
    filters
      ? (['inbox', storeId, 'conversations', filters] as const)
      : (['inbox', storeId, 'conversations'] as const),
  conversation: (storeId: string, conversationId: string) =>
    ['inbox', storeId, 'conversation', conversationId] as const,
  messages: (storeId: string, conversationId: string) =>
    ['inbox', storeId, 'messages', conversationId] as const,
  quickReplies: (storeId: string) => ['inbox', storeId, 'quick-replies'] as const,
}

export function generateClientUuid(): string {
  const randomUuid = globalThis.crypto?.randomUUID
  if (typeof randomUuid === 'function') {
    return randomUuid.call(globalThis.crypto)
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const r = Math.floor(Math.random() * 16)
    const v = char === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function inboxAttachmentUrl(storeId: string, attachmentId: string): string {
  return `/api/v1/stores/${encodeURIComponent(storeId)}/inbox/attachments/${encodeURIComponent(attachmentId)}`
}

export function inboxCustomerName(customer: InboxConversationItem['customer']): string {
  const full = [customer.firstName, customer.lastName].filter(Boolean).join(' ').trim()
  if (full) return full
  const handle = customer.handle?.trim() || customer.telegramUsername?.trim()
  if (handle) return handle.startsWith('@') ? handle : `@${handle}`
  if (customer.phone?.trim()) return customer.phone.trim()
  return 'Customer'
}

export function inboxCustomerInitials(customer: InboxConversationItem['customer']): string {
  const name = inboxCustomerName(customer).replace(/^@/, '').trim()
  if (!name) return 'C'
  const parts = name.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    const first = Array.from(parts[0]!)[0] ?? ''
    const last = Array.from(parts[parts.length - 1]!)[0] ?? ''
    return `${first}${last}`.toUpperCase()
  }
  return Array.from(parts[0]!).slice(0, 2).join('').toUpperCase()
}

export function isConversationPaused(
  conversation: Pick<InboxConversation, 'automationPausedAt' | 'automationPauseExpiresAt'>
): boolean {
  if (!conversation.automationPausedAt) return false
  if (conversation.automationPauseExpiresAt) {
    const expiresMs = Date.parse(conversation.automationPauseExpiresAt)
    if (Number.isFinite(expiresMs) && expiresMs <= Date.now()) {
      return false
    }
  }
  return true
}

export function textHasKhmer(value: string | null | undefined): boolean {
  if (!value) return false
  return hasKhmer(value)
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 45) return 'now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h`
  const date = new Date(ts)
  const now = new Date()
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday'
  }
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  })
}

export function formatMessageTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function dayKey(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

export function formatDayLabel(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  if (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  ) {
    return 'Today'
  }
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday'
  }
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  })
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const entries = Object.entries(params).filter(
    ([, value]) => value !== undefined && value !== ''
  )
  if (entries.length === 0) return ''
  const search = new URLSearchParams()
  for (const [key, value] of entries) {
    search.set(key, String(value))
  }
  return `?${search.toString()}`
}

export const inboxApi = {
  listConversations(
    storeId: string,
    token: string | null,
    params: ConversationListFilters & { cursor?: string; limit?: number },
    signal?: AbortSignal
  ) {
    const query = buildQuery({
      provider: params.provider,
      status: params.status,
      search: params.search?.trim() || undefined,
      archived: params.archived,
      cursor: params.cursor,
      limit: params.limit ?? 30,
    })
    return api<ConversationPage>(
      `/api/v1/stores/${encodeURIComponent(storeId)}/inbox/conversations${query}`,
      { token, signal }
    )
  },

  getConversation(
    storeId: string,
    conversationId: string,
    token: string | null,
    signal?: AbortSignal
  ) {
    return api<{ data: InboxConversationDetail }>(
      `/api/v1/stores/${encodeURIComponent(storeId)}/inbox/conversations/${encodeURIComponent(conversationId)}`,
      { token, signal }
    ).then((res) => res.data)
  },

  listMessages(
    storeId: string,
    conversationId: string,
    token: string | null,
    params: { beforeSeq?: number; afterSeq?: number; limit?: number },
    signal?: AbortSignal
  ) {
    const query = buildQuery({
      beforeSeq: params.beforeSeq,
      afterSeq: params.afterSeq,
      limit: params.limit ?? 50,
    })
    return api<MessagePage>(
      `/api/v1/stores/${encodeURIComponent(storeId)}/inbox/conversations/${encodeURIComponent(conversationId)}/messages${query}`,
      { token, signal }
    )
  },

  sendMessage(
    storeId: string,
    conversationId: string,
    token: string | null,
    body: SendInboxMessageBody,
    idempotencyKey: string
  ) {
    return api<{ data: SendMessageResult }>(
      `/api/v1/stores/${encodeURIComponent(storeId)}/inbox/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: 'POST',
        token,
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }
    ).then((res) => res.data)
  },

  retryMessage(
    storeId: string,
    conversationId: string,
    messageId: string,
    token: string | null,
    idempotencyKey: string,
    body?: { confirmDuplicate?: boolean }
  ) {
    return api<{ data: InboxMessage }>(
      `/api/v1/stores/${encodeURIComponent(storeId)}/inbox/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/retry`,
      {
        method: 'POST',
        token,
        body: body ?? {},
        headers: { 'Idempotency-Key': idempotencyKey },
      }
    ).then((res) => res.data)
  },

  patchConversation(
    storeId: string,
    conversationId: string,
    token: string | null,
    body: PatchConversationBody
  ) {
    return api<{ data: InboxConversationItem }>(
      `/api/v1/stores/${encodeURIComponent(storeId)}/inbox/conversations/${encodeURIComponent(conversationId)}`,
      {
        method: 'PATCH',
        token,
        body,
      }
    ).then((res) => res.data)
  },

  markRead(
    storeId: string,
    conversationId: string,
    token: string | null,
    lastReadSeq?: number
  ) {
    return api<{ data: MarkReadResult }>(
      `/api/v1/stores/${encodeURIComponent(storeId)}/inbox/conversations/${encodeURIComponent(conversationId)}/read`,
      {
        method: 'POST',
        token,
        body: lastReadSeq !== undefined ? { lastReadSeq } : {},
      }
    ).then((res) => res.data)
  },

  listQuickReplies(storeId: string, token: string | null, signal?: AbortSignal) {
    return api<{ data: InboxQuickReply[] }>(
      `/api/v1/stores/${encodeURIComponent(storeId)}/inbox/quick-replies`,
      { token, signal }
    ).then((res) => res.data)
  },
}
