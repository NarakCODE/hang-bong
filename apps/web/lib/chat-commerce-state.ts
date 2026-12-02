import {
  formatMinor,
  type Currency,
  type PaymentRequest,
  type PaymentRequestCurrencyTotals,
  type PaymentVerificationSource,
  type WsServerFrame,
} from "@hangbong/contracts"

export type PaymentVerifiedFrame = Extract<
  WsServerFrame,
  { type: "payment.verified" }
>

export type PaymentRequestUpdatedFrame = Extract<
  WsServerFrame,
  { type: "inbox.payment_request.updated" }
>

export type FormattedCurrencySummary = {
  verified: string
  pending: string
  count: number
}

export type SeparateCurrencyTotalsDisplay = {
  usd: FormattedCurrencySummary
  khr: FormattedCurrencySummary
}

function createdAtTimestamp(iso: string): number {
  const ts = Date.parse(iso)
  return Number.isNaN(ts) ? 0 : ts
}

/**
 * Deduplicates payment requests by `id` and sorts newest-first (`createdAt` desc, `id` desc).
 */
export function upsertPaymentRequest(
  list: readonly PaymentRequest[],
  incoming: PaymentRequest
): PaymentRequest[] {
  const byId = new Map<string, PaymentRequest>()
  for (const item of list) {
    byId.set(item.id, item)
  }
  byId.set(incoming.id, incoming)

  return Array.from(byId.values()).sort((a, b) => {
    const timeDiff =
      createdAtTimestamp(b.createdAt) - createdAtTimestamp(a.createdAt)
    if (timeDiff !== 0) return timeDiff
    return b.id.localeCompare(a.id)
  })
}

/**
 * Recomputes USD and KHR verified/pending totals independently (never mixing or converting).
 */
export function recomputeCurrencyTotals(
  requests: readonly Pick<PaymentRequest, "currency" | "status" | "amountMinor">[]
): PaymentRequestCurrencyTotals {
  const totals: PaymentRequestCurrencyTotals = {
    USD: { verifiedMinor: 0, pendingMinor: 0, count: 0 },
    KHR: { verifiedMinor: 0, pendingMinor: 0, count: 0 },
  }

  for (const req of requests) {
    const bucket = totals[req.currency]
    bucket.count += 1
    if (req.status === "verified") {
      bucket.verifiedMinor += req.amountMinor
    } else if (req.status === "pending") {
      bucket.pendingMinor += req.amountMinor
    }
  }

  return totals
}

/**
 * Applies a live `payment.verified` socket frame to the payment request list and totals.
 */
export function applyPaymentVerifiedFrame(
  paymentRequests: readonly PaymentRequest[],
  frame: PaymentVerifiedFrame
): {
  paymentRequests: PaymentRequest[]
  totalsByCurrency: PaymentRequestCurrencyTotals
} {
  const nextRequests = upsertPaymentRequest(paymentRequests, frame.paymentRequest)
  return {
    paymentRequests: nextRequests,
    totalsByCurrency: recomputeCurrencyTotals(nextRequests),
  }
}

/**
 * Formats USD and KHR payment summaries separately for display without cross-currency math.
 */
export function formatSeparateCurrencyTotals(
  totals: PaymentRequestCurrencyTotals
): SeparateCurrencyTotalsDisplay {
  return {
    usd: {
      verified: formatMinor(totals.USD.verifiedMinor, "USD"),
      pending: formatMinor(totals.USD.pendingMinor, "USD"),
      count: totals.USD.count,
    },
    khr: {
      verified: formatMinor(totals.KHR.verifiedMinor, "KHR"),
      pending: formatMinor(totals.KHR.pendingMinor, "KHR"),
      count: totals.KHR.count,
    },
  }
}

/**
 * Builds the customer-facing public `/pay/[token]` URL from a base origin and token.
 */
export function buildPublicPayUrl(origin: string, publicToken: string): string {
  const cleanOrigin = origin.trim().replace(/\/+$/, "")
  const encodedToken = encodeURIComponent(publicToken.trim())
  return cleanOrigin ? `${cleanOrigin}/pay/${encodedToken}` : `/pay/${encodedToken}`
}

/**
 * Distinguishes automated Bakong provider settlement from manual staff confirmation.
 */
export function isPaymentVerificationSourceProvider(
  source: PaymentVerificationSource | null | undefined
): boolean {
  return source === "provider_verified"
}

/**
 * Returns the UI label for a payment verification source, or null when unverified.
 */
export function formatVerificationSourceLabel(
  source: PaymentVerificationSource | null | undefined
): string | null {
  if (source === "provider_verified") return "Provider verified"
  if (source === "staff_confirmed") return "Staff confirmed"
  return null
}

/**
 * Counts payment requests that require staff or customer attention (`pending` + `review_required`).
 */
export function countActionablePaymentRequests(
  requests: readonly Pick<PaymentRequest, "status">[]
): number {
  let count = 0
  for (const req of requests) {
    if (req.status === "pending" || req.status === "review_required") {
      count += 1
    }
  }
  return count
}

/**
 * Parses a human-entered decimal USD (`4.50`) or integer KHR (`18000`) string into minor units.
 */
export function parseMinorAmountInput(
  raw: string,
  currency: Currency
): number | null {
  const cleaned = raw.trim().replaceAll(",", "")
  if (!cleaned) return null

  if (currency === "KHR") {
    if (!/^\d+$/.test(cleaned)) return null
    const value = Number(cleaned)
    return Number.isSafeInteger(value) && value >= 0 ? value : null
  }

  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null
  const [wholePart = "0", fracPart = ""] = cleaned.split(".")
  const cents = Number(wholePart) * 100 + Number(fracPart.padEnd(2, "0"))
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null
}

/**
 * Formats minor units into an editable form value (`450` -> `"4.50"` for USD, `"18000"` for KHR).
 */
export function formatMinorForInput(
  amountMinor: number,
  currency: Currency
): string {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) return ""
  if (currency === "KHR") return String(amountMinor)
  const dollars = Math.trunc(amountMinor / 100)
  const cents = amountMinor % 100
  return `${dollars}.${String(cents).padStart(2, "0")}`
}

/**
 * Computes a hydration-safe remaining countdown string until `expiresAtIso`.
 */
export function formatRemainingCountdown(
  expiresAtIso: string,
  nowMs: number | null
): { label: string; expired: boolean } {
  if (nowMs === null) {
    return { label: "--:--", expired: false }
  }
  const expiresMs = Date.parse(expiresAtIso)
  if (Number.isNaN(expiresMs)) {
    return { label: "--:--", expired: false }
  }
  const remainingSec = Math.floor((expiresMs - nowMs) / 1000)
  if (remainingSec <= 0) {
    return { label: "Expired", expired: true }
  }
  const days = Math.floor(remainingSec / 86_400)
  const hours = Math.floor((remainingSec % 86_400) / 3_600)
  const minutes = Math.floor((remainingSec % 3_600) / 60)
  const seconds = remainingSec % 60
  if (days > 0) {
    return { label: `${days}d ${hours}h`, expired: false }
  }
  if (hours > 0) {
    return {
      label: `${hours}h ${String(minutes).padStart(2, "0")}m`,
      expired: false,
    }
  }
  return {
    label: `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`,
    expired: false,
  }
}
