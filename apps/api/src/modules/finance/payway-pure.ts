import type { PaymentTxType, PaywayEnvironment } from "@hangbong/contracts"

export function isPaywayApprovedStatus(status: string): boolean {
  const normalized = status.trim().toUpperCase()
  return (
    normalized === "0" ||
    normalized === "00" ||
    normalized === "APPROVED" ||
    normalized === "COMPLETED"
  )
}

export function isPaywayFailedStatus(status: string): boolean {
  const normalized = status.trim().toUpperCase()
  return (
    normalized === "1" ||
    normalized === "DECLINED" ||
    normalized === "CANCELLED" ||
    normalized === "FAILED" ||
    normalized === "EXPIRED"
  )
}

export function resolvePaywayCallbackSecret(input: {
  configuredApiKey: string | null
  environment: PaywayEnvironment
  nodeEnv: string
  mockMode?: boolean
}): string | null {
  const trimmed = input.configuredApiKey?.trim() ?? ""
  if (trimmed.length > 0) return trimmed
  if (
    input.nodeEnv !== "production" &&
    (input.mockMode === true || input.environment === "sandbox")
  ) {
    return "mock-payway-key"
  }
  return null
}

export function computeCheckoutChargeMinor(input: {
  requestedAmountMinor?: number
  txType: Exclude<PaymentTxType, "refund">
  orderRemainingMinor?: number
  allowDeposits: boolean
  defaultDepositPercent: number
}): number | null {
  if (input.requestedAmountMinor !== undefined) {
    if (
      input.orderRemainingMinor !== undefined &&
      input.requestedAmountMinor > input.orderRemainingMinor
    ) {
      return null
    }
    return input.requestedAmountMinor
  }

  if (input.orderRemainingMinor === undefined || input.orderRemainingMinor <= 0) {
    return null
  }

  if (input.txType === "deposit" && input.allowDeposits) {
    const pct = Math.min(99, Math.max(1, input.defaultDepositPercent))
    return Math.max(1, Math.round((input.orderRemainingMinor * pct) / 100))
  }

  return input.orderRemainingMinor
}

export function serializePaymentTransactionDto(tx: {
  id: string
  storeId: string
  orderId: string | null
  provider: string
  method: string
  tranId: string | null
  txType: string
  paymentOption: string | null
  amountMinor: number
  currency: string
  exchangeRateKhr: number | null
  status: string
  externalRef: string | null
  checkoutUrl: string | null
  abapayDeeplink: string | null
  settledAt: Date | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: tx.id,
    storeId: tx.storeId,
    orderId: tx.orderId,
    provider: tx.provider,
    method: tx.method,
    tranId: tx.tranId,
    txType: tx.txType,
    paymentOption: tx.paymentOption,
    amountMinor: tx.amountMinor,
    currency: tx.currency,
    exchangeRateKhr: tx.exchangeRateKhr,
    status: tx.status,
    externalRef: tx.externalRef,
    checkoutUrl: tx.checkoutUrl,
    abapayDeeplink: tx.abapayDeeplink,
    settledAt: tx.settledAt ? tx.settledAt.toISOString() : null,
    createdAt: tx.createdAt.toISOString(),
    updatedAt: tx.updatedAt.toISOString(),
  }
}
