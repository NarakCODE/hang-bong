import type {
  BroadcastAudienceInput,
  BroadcastAudienceMode,
  BroadcastAudiencePreviewDto,
  BroadcastDetailDto,
  BroadcastDto,
  BroadcastListMeta,
  BroadcastStatus,
  ChannelProvider,
  CreateBroadcastBody,
  CreateCustomerLabelBody,
  Currency,
  CustomerDetailDto,
  CustomerLabelColor,
  CustomerLabelDto,
  CustomerListMeta,
  CustomerStatusFilter,
  CustomerSummaryDto,
  DeleteBroadcastDto,
  NotificationItem,
  NotificationListMeta,
  NotificationSeverity,
  NotificationType,
  ReconciliationResponse,
  StorePaywayConfigDto,
  UpdateBroadcastBody,
  UpdateCustomerBody,
  UpdateCustomerLabelBody,
} from '@hangbong/contracts'
import { formatMinor } from '@hangbong/contracts'
import type { SFSymbol } from 'expo-symbols'

import { api, API_URL, ApiError } from './api'
import type { Palette, Tone } from './theme'

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    sp.set(key, String(value))
  }
  const qs = sp.toString()
  return qs ? `?${qs}` : ''
}

// ---------------------------------------------------------------------------
// Customers API (apps/api/src/modules/customers/routes.ts)
// ---------------------------------------------------------------------------

export const customersApi = {
  list(
    storeId: string,
    token: string | null,
    params: {
      cursor?: string
      limit?: number
      q?: string
      status?: CustomerStatusFilter
      provider?: ChannelProvider
      labelId?: string
    } = {},
    signal?: AbortSignal
  ) {
    const qs = buildQuery({
      cursor: params.cursor,
      limit: params.limit ?? 20,
      q: params.q?.trim(),
      status: params.status,
      provider: params.provider,
      labelId: params.labelId,
    })
    return api<{ data: CustomerSummaryDto[]; meta: CustomerListMeta }>(
      `/api/v1/stores/${storeId}/customers${qs}`,
      { token, signal }
    )
  },

  async detail(storeId: string, customerId: string, token: string | null, signal?: AbortSignal) {
    const res = await api<{ data: CustomerDetailDto }>(
      `/api/v1/stores/${storeId}/customers/${customerId}`,
      { token, signal }
    )
    return res.data
  },

  async update(
    storeId: string,
    customerId: string,
    token: string | null,
    body: UpdateCustomerBody
  ) {
    const res = await api<{ data: CustomerDetailDto }>(
      `/api/v1/stores/${storeId}/customers/${customerId}`,
      { method: 'PATCH', token, body }
    )
    return res.data
  },

  async listLabels(storeId: string, token: string | null, signal?: AbortSignal) {
    const res = await api<{ data: CustomerLabelDto[] }>(
      `/api/v1/stores/${storeId}/customer-labels`,
      { token, signal }
    )
    return res.data
  },

  async createLabel(storeId: string, token: string | null, body: CreateCustomerLabelBody) {
    const res = await api<{ data: CustomerLabelDto }>(
      `/api/v1/stores/${storeId}/customer-labels`,
      { method: 'POST', token, body }
    )
    return res.data
  },

  async updateLabel(
    storeId: string,
    labelId: string,
    token: string | null,
    body: UpdateCustomerLabelBody
  ) {
    const res = await api<{ data: CustomerLabelDto }>(
      `/api/v1/stores/${storeId}/customer-labels/${labelId}`,
      { method: 'PATCH', token, body }
    )
    return res.data
  },

  async deleteLabel(storeId: string, labelId: string, token: string | null) {
    const res = await api<{ data: { id: string; deleted: boolean } }>(
      `/api/v1/stores/${storeId}/customer-labels/${labelId}`,
      { method: 'DELETE', token }
    )
    return res.data
  },
}

// ---------------------------------------------------------------------------
// Notifications API (apps/api/src/modules/notifications/routes.ts)
// ---------------------------------------------------------------------------

export const notificationsApi = {
  list(
    token: string | null,
    params: {
      beforeSeq?: number
      afterSeq?: number
      limit?: number
      unreadOnly?: boolean
      storeId?: string
    } = {},
    signal?: AbortSignal
  ) {
    const qs = buildQuery({
      beforeSeq: params.beforeSeq,
      afterSeq: params.afterSeq,
      limit: params.limit ?? 25,
      unreadOnly: params.unreadOnly ? 'true' : undefined,
      storeId: params.storeId,
    })
    return api<{ data: NotificationItem[]; meta: NotificationListMeta }>(
      `/api/v1/notifications${qs}`,
      { token, signal }
    )
  },

  async markRead(token: string | null, id: string) {
    const res = await api<{ data: NotificationItem }>(`/api/v1/notifications/${id}/read`, {
      method: 'PATCH',
      token,
    })
    return res.data
  },

  async markAllRead(token: string | null, body: { upToSeq: number; storeId?: string }) {
    const res = await api<{ data: { updatedCount: number; readAt: string } }>(
      '/api/v1/notifications/read-all',
      { method: 'POST', token, body }
    )
    return res.data
  },
}

// ---------------------------------------------------------------------------
// Finance API (apps/api/src/modules/finance/routes.ts)
// ---------------------------------------------------------------------------

export const financeApi = {
  async reconciliation(
    storeId: string,
    token: string | null,
    params: { from?: string; to?: string; paymentMethod?: string } = {},
    signal?: AbortSignal
  ) {
    const qs = buildQuery({
      from: params.from,
      to: params.to,
      paymentMethod: params.paymentMethod,
    })
    const res = await api<{ data: ReconciliationResponse }>(
      `/api/v1/stores/${storeId}/finance/reconciliation${qs}`,
      { token, signal }
    )
    return res.data
  },

  async paywayConfig(storeId: string, token: string | null, signal?: AbortSignal) {
    const res = await api<{ data: StorePaywayConfigDto }>(
      `/api/v1/stores/${storeId}/payment-config/payway`,
      { token, signal }
    )
    return res.data
  },

  async exportCsv(
    storeId: string,
    token: string | null,
    params: { from?: string; to?: string } = {}
  ): Promise<{ filename: string; csv: string }> {
    const qs = buildQuery({ format: 'csv', from: params.from, to: params.to })
    let response: Response
    try {
      response = await fetch(`${API_URL}/api/v1/stores/${storeId}/finance/export${qs}`, {
        method: 'GET',
        headers: {
          Accept: 'text/csv',
          ...(token ? { Authorization: `Bearer ${token}` } : null),
        },
      })
    } catch {
      throw new ApiError(`Cannot reach the server at ${API_URL}.`, 0)
    }

    if (!response.ok) {
      const payload = await response.json().catch(() => null)
      throw new ApiError(
        payload?.error?.message ?? `Export failed (${response.status})`,
        response.status,
        payload?.error?.code
      )
    }

    const disposition = response.headers.get('content-disposition') ?? ''
    const match = /filename="([^"]+)"/.exec(disposition)
    const filename =
      match?.[1] ?? `hangbong-finance-${params.from ?? 'export'}-${params.to ?? 'now'}.csv`
    const csv = await response.text()
    return { filename, csv }
  },
}

// ---------------------------------------------------------------------------
// Broadcasts API (apps/api/src/modules/broadcasts/routes.ts)
// ---------------------------------------------------------------------------

export const broadcastsApi = {
  list(
    storeId: string,
    token: string | null,
    params: { cursor?: string; limit?: number; q?: string; status?: BroadcastStatus } = {},
    signal?: AbortSignal
  ) {
    const qs = buildQuery({
      cursor: params.cursor,
      limit: params.limit ?? 20,
      q: params.q?.trim(),
      status: params.status,
    })
    return api<{ data: BroadcastDto[]; meta: BroadcastListMeta }>(
      `/api/v1/stores/${storeId}/broadcasts${qs}`,
      { token, signal }
    )
  },

  async detail(storeId: string, broadcastId: string, token: string | null, signal?: AbortSignal) {
    const res = await api<{ data: BroadcastDetailDto }>(
      `/api/v1/stores/${storeId}/broadcasts/${broadcastId}`,
      { token, signal }
    )
    return res.data
  },

  async previewAudience(
    storeId: string,
    token: string | null,
    body: BroadcastAudienceInput,
    signal?: AbortSignal
  ) {
    const res = await api<{ data: BroadcastAudiencePreviewDto }>(
      `/api/v1/stores/${storeId}/broadcasts/preview`,
      { method: 'POST', token, body, signal }
    )
    return res.data
  },

  async create(storeId: string, token: string | null, body: CreateBroadcastBody) {
    const res = await api<{ data: BroadcastDetailDto }>(
      `/api/v1/stores/${storeId}/broadcasts`,
      { method: 'POST', token, body }
    )
    return res.data
  },

  async update(
    storeId: string,
    broadcastId: string,
    token: string | null,
    body: UpdateBroadcastBody
  ) {
    const res = await api<{ data: BroadcastDetailDto }>(
      `/api/v1/stores/${storeId}/broadcasts/${broadcastId}`,
      { method: 'PATCH', token, body }
    )
    return res.data
  },

  async remove(storeId: string, broadcastId: string, token: string | null) {
    const res = await api<{ data: DeleteBroadcastDto }>(
      `/api/v1/stores/${storeId}/broadcasts/${broadcastId}`,
      { method: 'DELETE', token }
    )
    return res.data
  },
}

// ---------------------------------------------------------------------------
// Display & Formatting Helpers
// ---------------------------------------------------------------------------

export function customerDisplayName(
  customer: Pick<CustomerSummaryDto, 'firstName' | 'lastName' | 'phone' | 'primaryChannel'>
): string {
  const full = [customer.firstName, customer.lastName].filter(Boolean).join(' ').trim()
  if (full) return full
  if (customer.primaryChannel?.displayName?.trim()) return customer.primaryChannel.displayName.trim()
  if (customer.primaryChannel?.username?.trim()) return `@${customer.primaryChannel.username.trim()}`
  if (customer.phone?.trim()) return customer.phone.trim()
  return 'Customer'
}

export function customerInitials(name: string): string {
  const parts = name.trim().replace(/^@/, '').split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'C'
  const first = Array.from(parts[0]!)
  if (parts.length === 1) return first.slice(0, 2).join('').toUpperCase()
  const last = Array.from(parts[parts.length - 1]!)
  return `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase()
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)
  if (diffSec < 0) {
    return date.toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  }
  if (diffSec < 60) return 'Now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 7) return `${diffDay}d`
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function formatSpentSummary(usdMinor: number, khrMinor: number): string {
  const parts: string[] = []
  if (usdMinor > 0) parts.push(formatMinor(usdMinor, 'USD'))
  if (khrMinor > 0) parts.push(formatMinor(khrMinor, 'KHR'))
  if (parts.length === 0) return '$0.00'
  return parts.join(' + ')
}

export function formatCurrencyAmount(amountMinor: number, currency: Currency): string {
  return formatMinor(amountMinor, currency)
}

export function dateRangeForDays(days: number): { from: string; to: string } {
  const now = new Date()
  const endStr = now.toISOString().slice(0, 10)
  const start = new Date(now.getTime() - Math.max(0, days - 1) * 86_400_000)
  const startStr = start.toISOString().slice(0, 10)
  return { from: startStr, to: endStr }
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return 0
  const toLinear = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const r = toLinear(parseInt(clean.slice(0, 2), 16))
  const g = toLinear(parseInt(clean.slice(2, 4), 16))
  const b = toLinear(parseInt(clean.slice(4, 6), 16))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function pickContrastInk(bgHex: string): '#000000' | '#ffffff' {
  const lum = relativeLuminance(bgHex)
  const whiteContrast = 1.05 / (lum + 0.05)
  const blackContrast = (lum + 0.05) / 0.05
  return blackContrast > whiteContrast ? '#000000' : '#ffffff'
}

export function labelChipColors(
  color: CustomerLabelColor,
  theme: Palette
): { bg: string; fg: string; activeBg: string; activeFg: '#000000' | '#ffffff' } {
  const isDark = theme.nav.background === '#000000'
  if (color.startsWith('#') && color.length === 7) {
    return {
      bg: `${color}22`,
      fg: color,
      activeBg: color,
      activeFg: pickContrastInk(color),
    }
  }
  if (color === 'purple') {
    const fg = isDark ? '#d48cff' : '#8934b8'
    return {
      bg: isDark ? 'rgba(191, 90, 242, 0.22)' : 'rgba(175, 82, 222, 0.16)',
      fg,
      activeBg: fg,
      activeFg: pickContrastInk(fg),
    }
  }
  const tone: Tone =
    color === 'blue' || color === 'green' || color === 'amber' || color === 'red' ? color : 'gray'
  const pair = theme.tones[tone]
  const activeBg = !isDark && tone === 'blue' ? '#0062cc' : pair.fg
  return {
    bg: pair.bg,
    fg: pair.fg,
    activeBg,
    activeFg: pickContrastInk(activeBg),
  }
}

export const CHANNEL_META: Record<
  ChannelProvider,
  { label: string; icon: SFSymbol; fallback: string; tone: Tone }
> = {
  telegram: { label: 'Telegram', icon: 'paperplane.fill', fallback: 'TG', tone: 'blue' },
  messenger: { label: 'Messenger', icon: 'bubble.left.fill', fallback: 'FB', tone: 'blue' },
  instagram: { label: 'Instagram', icon: 'camera.fill', fallback: 'IG', tone: 'red' },
  whatsapp: { label: 'WhatsApp', icon: 'phone.bubble.left.fill', fallback: 'WA', tone: 'green' },
}

export const BROADCAST_STATUS_META: Record<BroadcastStatus, { label: string; tone: Tone }> = {
  scheduled: { label: 'Scheduled', tone: 'blue' },
  queued: { label: 'Queued', tone: 'amber' },
  sending: { label: 'Sending', tone: 'blue' },
  completed: { label: 'Sent', tone: 'green' },
  failed: { label: 'Failed', tone: 'red' },
}

export const AUDIENCE_MODE_META: Record<
  BroadcastAudienceMode,
  { label: string; description: string }
> = {
  all_telegram: {
    label: 'All Telegram',
    description: 'Every active customer connected via Telegram',
  },
  labels: {
    label: 'By Labels',
    description: 'Customers with at least one selected label',
  },
  leads_no_orders: {
    label: 'Leads',
    description: 'Customers who have not placed an order yet',
  },
  repeat_buyers: {
    label: 'Repeat Buyers',
    description: 'Customers with 2 or more paid orders',
  },
}

export function notificationVisual(
  type: NotificationType,
  severity: NotificationSeverity
): { icon: SFSymbol; fallback: string; tone: Tone } {
  switch (type) {
    case 'order.created':
      return { icon: 'bag.badge.plus', fallback: 'O', tone: 'blue' }
    case 'order.awaiting_verification':
    case 'payment_proof.submitted':
      return { icon: 'doc.text.magnifyingglass', fallback: '!', tone: 'amber' }
    case 'order.paid':
      return { icon: 'checkmark.circle.fill', fallback: '$', tone: 'green' }
    case 'order.expired':
      return { icon: 'clock.badge.xmark', fallback: 'X', tone: 'gray' }
    case 'inventory.low_stock':
      return { icon: 'shippingbox.fill', fallback: 'S', tone: 'amber' }
    case 'team.invite_accepted':
      return { icon: 'person.badge.plus', fallback: 'T', tone: 'green' }
    case 'inbox.needs_human':
      return { icon: 'bubble.left.and.exclamationmark.bubble.right.fill', fallback: 'M', tone: 'amber' }
    case 'kyc.submitted':
    case 'user.registration_pending':
      return { icon: 'person.text.rectangle', fallback: 'K', tone: 'blue' }
    case 'kyc.approved':
    case 'subscription.approved':
    case 'store.reactivated':
      return { icon: 'checkmark.seal.fill', fallback: 'OK', tone: 'green' }
    case 'kyc.rejected':
    case 'subscription.rejected':
    case 'store.suspended':
      return { icon: 'exclamationmark.octagon.fill', fallback: '!', tone: 'red' }
    case 'subscription.payment_submitted':
    case 'subscription.upgrade_requested':
      return { icon: 'creditcard.fill', fallback: '$', tone: 'blue' }
    case 'subscription.expiring_soon':
    case 'subscription.past_due':
    case 'subscription.expired':
      return { icon: 'exclamationmark.triangle.fill', fallback: '!', tone: 'amber' }
    case 'auth.new_login':
      return { icon: 'lock.shield.fill', fallback: 'L', tone: 'blue' }
    case 'live_comment.captured':
      return { icon: 'video.fill', fallback: 'LV', tone: 'red' }
    case 'planned_post.reminder':
      return { icon: 'calendar.badge.clock', fallback: 'P', tone: 'blue' }
    case 'planned_post.stopped':
      return { icon: 'calendar.badge.exclamationmark', fallback: 'P', tone: 'amber' }
    case 'system.announcement':
      return { icon: 'megaphone.fill', fallback: 'i', tone: severityTone(severity) }
  }
}

export function severityTone(severity: NotificationSeverity): Tone {
  switch (severity) {
    case 'success':
      return 'green'
    case 'warning':
      return 'amber'
    case 'critical':
      return 'red'
    case 'info':
      return 'blue'
  }
}

export function paymentStatusMeta(status: string): { label: string; tone: Tone } {
  switch (status) {
    case 'paid':
      return { label: 'Paid', tone: 'green' }
    case 'awaiting_verification':
      return { label: 'To Verify', tone: 'amber' }
    case 'partially_paid':
      return { label: 'Partial', tone: 'amber' }
    case 'pending_payment':
      return { label: 'Unpaid', tone: 'gray' }
    case 'rejected':
      return { label: 'Rejected', tone: 'red' }
    case 'refunded':
      return { label: 'Refunded', tone: 'gray' }
    case 'partially_refunded':
      return { label: 'Part. Refunded', tone: 'amber' }
    case 'expired':
    case 'cancelled':
      return { label: 'Cancelled', tone: 'gray' }
    default:
      return { label: status.replaceAll('_', ' '), tone: 'gray' }
  }
}

export function safeTelegramUrl(username: string | null | undefined): string | null {
  if (!username) return null
  const clean = username.trim().replace(/^@/, '')
  if (!/^[a-zA-Z0-9_]{3,64}$/.test(clean)) return null
  return `https://t.me/${clean}`
}

export function safeTelUrl(phone: string | null | undefined): string | null {
  if (!phone) return null
  const clean = phone.trim().replace(/[^\d+]/g, '')
  if (clean.length < 5) return null
  return `tel:${clean}`
}

export function extractRouteFromNotification(
  item: Pick<NotificationItem, 'entityType' | 'entityId' | 'href' | 'type'>
): { pathname: string; params?: Record<string, string> } | null {
  const id = item.entityId?.trim()
  if (item.entityType === 'order' && id) {
    return { pathname: '/orders/[id]', params: { id } }
  }
  if (item.entityType === 'conversation' && id) {
    return { pathname: '/inbox/[id]', params: { id } }
  }
  if (item.entityType === 'customer' && id) {
    return { pathname: '/customers/[id]', params: { id } }
  }
  if (item.entityType === 'product' && id) {
    return { pathname: '/products/[id]', params: { id } }
  }
  if (item.entityType === 'store_subscription' || item.type.startsWith('subscription.')) {
    return { pathname: '/settings/billing' }
  }
  if (item.entityType === 'store_invitation' || item.type === 'team.invite_accepted') {
    return { pathname: '/settings/team' }
  }
  if (item.type === 'auth.new_login') {
    return { pathname: '/security' }
  }
  if (item.entityType === 'broadcast') {
    return { pathname: '/broadcasts' }
  }

  const href = item.href ?? ''
  const convMatch = /conversationId=([0-9a-f-]{36})/i.exec(href)
  if (convMatch?.[1]) {
    return { pathname: '/inbox/[id]', params: { id: convMatch[1] } }
  }
  const orderMatch = /\/orders\/([0-9a-f-]{36})/i.exec(href)
  if (orderMatch?.[1]) {
    return { pathname: '/orders/[id]', params: { id: orderMatch[1] } }
  }
  const customerMatch = /\/customers\/([0-9a-f-]{36})/i.exec(href)
  if (customerMatch?.[1]) {
    return { pathname: '/customers/[id]', params: { id: customerMatch[1] } }
  }
  if (href.includes('/billing')) return { pathname: '/settings/billing' }
  if (href.includes('/team')) return { pathname: '/settings/team' }
  if (href.includes('/broadcasts')) return { pathname: '/broadcasts' }
  if (href.includes('/inbox')) return { pathname: '/inbox' }
  if (href.includes('/orders')) return { pathname: '/orders' }
  return null
}
