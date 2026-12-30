import type {
  CodStatus,
  Currency,
  OrderFulfillmentStatus,
  OrderOrigin,
  OrderPaymentProofStatus,
  OrderPaymentProofSubmitter,
  OrderPaymentStatus,
} from '@hangbong/contracts'

import { api } from './api'
import { customerName } from './format'
import type { Order, OrderStatus } from './types'

export type OrderPaymentProof = {
  id: string
  storeId: string
  orderId: string | null
  paymentRequestId: string | null
  qrAccountId: string | null
  submittedByType: OrderPaymentProofSubmitter
  submittedByUserId: string | null
  senderBankName: string | null
  transactionRef: string | null
  claimedAmountMinor: number | null
  currency: Currency
  transferredAt: string | null
  slipImageUrl: string | null
  hasSlipImage: boolean
  slipHashSha256: string | null
  duplicateSlipCount: number
  status: OrderPaymentProofStatus
  reviewedByUserId: string | null
  reviewedAt: string | null
  reviewNote: string | null
  createdAt: string
}

export type OrderTransaction = {
  id: string
  storeId: string
  orderId: string | null
  provider: string
  method: string
  tranId: string | null
  txType: string
  paymentOption: string | null
  amountMinor: number
  currency: Currency
  exchangeRateKhr: number | null
  status: string
  externalRef: string | null
  checkoutUrl: string | null
  abapayDeeplink: string | null
  settledAt: string | null
  createdAt: string
  updatedAt: string
}

export type OrderCustomerDetail = {
  id: string
  telegramUserId: number | null
  telegramUsername: string | null
  firstName: string | null
  lastName: string | null
  phone: string | null
  avatarUrl: string | null
  languageCode: string | null
}

export type OrderItemDetail = {
  id: string
  productId: string | null
  variantId: string | null
  sku: string | null
  name: string
  variantTitle: string
  fulfillmentType: string
  quantity: number
  unitPriceMinor: number
  lineTotalMinor: number
  itemNote: string | null
}

export type OrderDeliveryLocation = {
  formattedEn?: string | null
  formattedKm?: string | null
  provinceName?: string | null
  districtName?: string | null
  communeName?: string | null
  villageName?: string | null
  landmark?: string | null
}

export type OrderDetail = Omit<Order, 'latestProof' | 'customer' | 'items'> & {
  paymentStatus: OrderPaymentStatus
  fulfillmentStatus: OrderFulfillmentStatus
  origin: OrderOrigin | string
  khqrTier: string | null
  totalLabel: string
  deliveryZoneId: string | null
  deliveryZoneName: string | null
  deliveryProviderId: string | null
  deliveryProviderCode: string | null
  deliveryProviderName: string | null
  deliveryProviderNameKm: string | null
  deliveryRateName: string | null
  deliveryFeeCollectionMode: string | null
  deliveryFeeSource: string | null
  courierPayableFeeMinor: number | null
  trackingNumber: string | null
  trackingUrl: string | null
  trackingToken: string
  exchangeRateKhr: number | null
  paidMinor: number
  refundedMinor: number
  codStatus: CodStatus | null
  codCollectedAt: string | null
  khqrString: string | null
  khqrImageUrl: string | null
  qrAccountId: string | null
  qrBankName: string | null
  qrAccountName: string | null
  qrCurrency: string | null
  qrInstructions: string | null
  deliveryLocation: OrderDeliveryLocation | null
  expiresAt: string
  paidAt: string | null
  updatedAt: string
  latestProof: OrderPaymentProof | null
  customer: OrderCustomerDetail | null
  items: OrderItemDetail[]
}

export type OrderDetailPage = {
  data: OrderDetail[]
  meta: { hasMore: boolean; nextCursor: string | null }
}

export type FulfillStatus = 'preparing' | 'shipped' | 'ready_for_pickup' | 'completed'

export type VerifyPaymentBody = {
  decision: 'approve' | 'reject'
  reason?: string
  transactionRef?: string
  proofId?: string
}

export type FulfillOrderBody = {
  status: FulfillStatus
  deliveryProviderId?: string
  trackingNumber?: string
  trackingUrl?: string
}

export type RefundOrderBody = {
  amountMinor?: number
  reason?: string
}

export type CodStatusBody = {
  codStatus: CodStatus
  note?: string
}

export function makeIdempotencyKey(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 10)
  return `mobile-${prefix}-${Date.now()}-${random}`
}

export const ordersApi = {
  async list(
    storeId: string,
    token: string | null,
    params: { status?: OrderStatus; cursor?: string | null; limit?: number },
    signal?: AbortSignal
  ): Promise<OrderDetailPage> {
    const query = new URLSearchParams({ limit: String(params.limit ?? 30) })
    if (params.status) query.set('status', params.status)
    if (params.cursor) query.set('cursor', params.cursor)
    return api<OrderDetailPage>(`/api/v1/stores/${storeId}/orders?${query}`, {
      token,
      signal,
    })
  },

  async get(
    storeId: string,
    orderId: string,
    token: string | null,
    signal?: AbortSignal
  ): Promise<OrderDetail> {
    const res = await api<{ data: OrderDetail }>(
      `/api/v1/stores/${storeId}/orders/${orderId}`,
      { token, signal }
    )
    return res.data
  },

  async listProofs(
    storeId: string,
    orderId: string,
    token: string | null,
    signal?: AbortSignal
  ): Promise<OrderPaymentProof[]> {
    const res = await api<{ data: OrderPaymentProof[] }>(
      `/api/v1/stores/${storeId}/orders/${orderId}/proofs`,
      { token, signal }
    )
    return res.data
  },

  async listTransactions(
    storeId: string,
    orderId: string,
    token: string | null,
    signal?: AbortSignal
  ): Promise<OrderTransaction[]> {
    const res = await api<{ data: OrderTransaction[] }>(
      `/api/v1/stores/${storeId}/orders/${orderId}/transactions`,
      { token, signal }
    )
    return res.data
  },

  async verifyPayment(
    storeId: string,
    orderId: string,
    token: string | null,
    body: VerifyPaymentBody,
    idempotencyKey: string
  ): Promise<OrderDetail> {
    const res = await api<{ data: OrderDetail }>(
      `/api/v1/stores/${storeId}/orders/${orderId}/verify-payment`,
      {
        method: 'POST',
        token,
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }
    )
    return res.data
  },

  async fulfill(
    storeId: string,
    orderId: string,
    token: string | null,
    body: FulfillOrderBody,
    idempotencyKey: string
  ): Promise<OrderDetail> {
    const res = await api<{ data: OrderDetail }>(
      `/api/v1/stores/${storeId}/orders/${orderId}/fulfill`,
      {
        method: 'POST',
        token,
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }
    )
    return res.data
  },

  async cancel(
    storeId: string,
    orderId: string,
    token: string | null,
    idempotencyKey: string
  ): Promise<OrderDetail> {
    const res = await api<{ data: OrderDetail }>(
      `/api/v1/stores/${storeId}/orders/${orderId}/cancel`,
      {
        method: 'POST',
        token,
        headers: { 'Idempotency-Key': idempotencyKey },
      }
    )
    return res.data
  },

  async resendDelivery(
    storeId: string,
    orderId: string,
    token: string | null
  ): Promise<{ id: string; queued: boolean }> {
    const res = await api<{ data: { id: string; queued: boolean } }>(
      `/api/v1/stores/${storeId}/orders/${orderId}/resend`,
      {
        method: 'POST',
        token,
      }
    )
    return res.data
  },

  async updateCodStatus(
    storeId: string,
    orderId: string,
    token: string | null,
    body: CodStatusBody,
    idempotencyKey: string
  ): Promise<{ order: OrderDetail; transaction: OrderTransaction | null }> {
    const res = await api<{
      data: { order: OrderDetail; transaction: OrderTransaction | null }
    }>(`/api/v1/stores/${storeId}/orders/${orderId}/cod-status`, {
      method: 'PATCH',
      token,
      body,
      headers: { 'Idempotency-Key': idempotencyKey },
    })
    return res.data
  },

  async refund(
    storeId: string,
    orderId: string,
    token: string | null,
    body: RefundOrderBody,
    idempotencyKey: string
  ): Promise<{ order: OrderDetail; transaction: OrderTransaction }> {
    const res = await api<{
      data: { order: OrderDetail; transaction: OrderTransaction }
    }>(`/api/v1/stores/${storeId}/orders/${orderId}/refund`, {
      method: 'POST',
      token,
      body,
      headers: { 'Idempotency-Key': idempotencyKey },
    })
    return res.data
  },
}

/** Matches apps/api/src/modules/finance/service.ts refundableMinor calculation. */
export function getRefundableMinor(order: OrderDetail): number {
  const effectivePaid =
    order.paidMinor > 0
      ? order.paidMinor
      : order.paidAt !== null
        ? order.totalMinor
        : 0
  return Math.max(0, effectivePaid - order.refundedMinor)
}

/** Matches packages/db/src/commerce.ts releaseOrder() guard. */
export function canCancelOrder(order: OrderDetail): boolean {
  const isPaidLike =
    order.paymentStatus === 'paid' ||
    order.paymentStatus === 'partially_refunded' ||
    order.paymentStatus === 'refunded'
  if (isPaidLike) return false
  if (
    order.paymentStatus === 'expired' ||
    order.paymentStatus === 'rejected' ||
    order.paymentStatus === 'failed' ||
    order.fulfillmentStatus === 'cancelled'
  ) {
    return false
  }
  return true
}

/** Matches apps/api/src/modules/orders/service.ts resendDelivery() guard. */
export function canResendDelivery(order: OrderDetail): boolean {
  return order.paymentStatus === 'paid' || order.paymentStatus === 'partially_refunded'
}

/** Matches apps/api/src/modules/finance/service.ts COD collection flow. */
export function canUpdateCodStatus(order: OrderDetail): boolean {
  if (order.paymentMethod !== 'cod') return false
  if (order.codStatus === 'collected') return false
  if (
    order.paymentStatus === 'expired' ||
    order.paymentStatus === 'rejected' ||
    order.paymentStatus === 'failed' ||
    order.fulfillmentStatus === 'cancelled'
  ) {
    return false
  }
  return true
}

export type FulfillmentActionSpec = {
  status: FulfillStatus
  label: string
  confirmTitle: string
  confirmMessage: string
  needsTracking?: boolean
}

/** Matches apps/api/src/modules/orders/service.ts fulfillOrder() allowed matrix. */
export function getNextFulfillmentActions(order: OrderDetail): FulfillmentActionSpec[] {
  const isPaid =
    order.paymentStatus === 'paid' || order.paymentStatus === 'partially_refunded'
  const isCodFulfillable =
    order.paymentMethod === 'cod' &&
    (order.paymentStatus === 'unpaid' || order.paymentStatus === 'partially_paid')
  if (!isPaid && !isCodFulfillable) return []

  const actions: FulfillmentActionSpec[] = []
  const current = order.fulfillmentStatus

  if (current === 'pending') {
    actions.push({
      status: 'preparing',
      label: 'Mark Preparing',
      confirmTitle: 'Start preparing?',
      confirmMessage: `Move ${order.orderNumber} to Preparing. The customer will be notified.`,
    })
  }

  if (current === 'pending' || current === 'preparing') {
    if (order.fulfillmentMode === 'pickup') {
      actions.push({
        status: 'ready_for_pickup',
        label: 'Ready for Pickup',
        confirmTitle: 'Ready for pickup?',
        confirmMessage: `Let the customer know ${order.orderNumber} is ready to pick up.`,
      })
    } else {
      actions.push({
        status: 'shipped',
        label: 'Mark Out for Delivery',
        confirmTitle: 'Mark out for delivery?',
        confirmMessage: `Move ${order.orderNumber} to Out for delivery.`,
        needsTracking: true,
      })
    }
  }

  if (
    current === 'pending' ||
    current === 'preparing' ||
    current === 'shipped' ||
    current === 'ready_for_pickup'
  ) {
    actions.push({
      status: 'completed',
      label: 'Mark Completed',
      confirmTitle: 'Complete order?',
      confirmMessage: `Mark ${order.orderNumber} as completed.${
        order.paymentMethod === 'cod' ? ' Reserved stock will be committed.' : ''
      }`,
    })
  }

  return actions
}

export function matchesOrderSearch(order: OrderDetail, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return true
  const haystacks: (string | null | undefined)[] = [
    order.orderNumber,
    customerName(order),
    order.checkoutPhone,
    order.customer?.phone,
    order.customer?.telegramUsername,
    order.paymentReference,
    order.trackingNumber,
    ...order.items.flatMap((item) => [item.name, item.variantTitle, item.sku]),
  ]
  return haystacks.some((value) => value?.toLowerCase().includes(q))
}

/**
 * Parses a decimal USD amount (e.g. "12.50") or whole KHR amount (e.g. "5000")
 * into positive integer minor units. Returns null when invalid or <= 0.
 */
export function parseMinorAmountInput(raw: string, currency: Currency): number | null {
  const cleaned = raw.trim().replaceAll(',', '')
  if (!cleaned) return null
  if (currency === 'KHR') {
    if (!/^\d+$/.test(cleaned)) return null
    const parsed = Number(cleaned)
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null
  const [dollarsPart, centsPart = ''] = cleaned.split('.')
  const minor = Number(dollarsPart) * 100 + Number(centsPart.padEnd(2, '0'))
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null
}
