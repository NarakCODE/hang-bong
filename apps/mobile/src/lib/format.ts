import type { Order, OrderStatus } from './types'
import type { Tone } from './theme'

export const ORDER_STATUS: Record<OrderStatus, { label: string; tone: Tone }> = {
  awaiting_verification: { label: 'Awaiting verification', tone: 'amber' },
  pending_payment: { label: 'Pending payment', tone: 'gray' },
  partially_paid: { label: 'Partially paid', tone: 'amber' },
  paid: { label: 'Paid', tone: 'green' },
  preparing: { label: 'Preparing', tone: 'blue' },
  shipped: { label: 'Out for delivery', tone: 'blue' },
  ready_for_pickup: { label: 'Ready for pickup', tone: 'blue' },
  completed: { label: 'Completed', tone: 'green' },
  partially_refunded: { label: 'Partially refunded', tone: 'amber' },
  refunded: { label: 'Refunded', tone: 'gray' },
  rejected: { label: 'Rejected', tone: 'red' },
  expired: { label: 'Cancelled', tone: 'gray' },
  cancelled: { label: 'Cancelled', tone: 'gray' },
}

const PAYMENT_METHODS: Record<string, string> = {
  khqr_direct: 'KHQR',
  manual_qr: 'Bank QR',
  cod: 'Cash on delivery',
  wallet: 'Wallet',
  aba_payway: 'ABA PayWay',
}

export function paymentMethodLabel(method: string): string {
  return PAYMENT_METHODS[method] ?? method.replaceAll('_', ' ')
}

export function customerName(order: Order): string {
  const name = [order.customer?.firstName, order.customer?.lastName].filter(Boolean).join(' ')
  if (name) return name
  if (order.customer?.telegramUsername) return `@${order.customer.telegramUsername}`
  return order.checkoutPhone ?? 'Customer'
}

export function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  })
}

export function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime()
  if (Number.isNaN(ts)) return ''
  const diffSec = Math.round((Date.now() - ts) / 1000)
  if (diffSec < 45) return 'Just now'
  if (diffSec < 3600) return `${Math.max(1, Math.floor(diffSec / 60))}m ago`
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`
  const diffDays = Math.floor(diffSec / 86_400)
  if (diffDays === 1) return 'Yesterday'
  if (diffDays < 7) return `${diffDays}d ago`
  return formatShortDate(iso)
}

export function formatCount(count: number): string {
  if (!Number.isFinite(count)) return '0'
  const abs = Math.abs(count)
  if (abs >= 1_000_000) {
    const value = count / 1_000_000
    return `${Math.abs(value) >= 10 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, '')}M`
  }
  if (abs >= 1_000) {
    const value = count / 1_000
    return `${Math.abs(value) >= 10 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, '')}k`
  }
  return String(Math.round(count))
}
