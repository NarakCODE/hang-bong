import {
  DEFAULT_USD_TO_KHR_RATE,
  convertMinorWithRate,
  formatMinor,
  type Currency,
  type DeliveryZoneDto,
  type PaywayMethod,
  type PaywayOption,
} from "@hangbong/contracts"

export type FinanceDatePreset = "today" | "7d" | "30d" | "month"

export type DashboardOverviewTab = "overview" | "finance"

/** Resolves the active `/dashboard` tab from `?tab=` and the member's permissions. */
export function resolveDashboardTab(input: {
  tabParam?: string | null
  canViewAnalytics: boolean
  canViewFinance: boolean
}): DashboardOverviewTab | null {
  if (!input.canViewAnalytics && !input.canViewFinance) return null
  if (input.canViewFinance && !input.canViewAnalytics) return "finance"
  if (input.canViewAnalytics && !input.canViewFinance) return "overview"
  return input.tabParam === "finance" ? "finance" : "overview"
}

export const FINANCE_DATE_PRESETS: ReadonlyArray<{
  value: FinanceDatePreset
  label: string
}> = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "month", label: "This month" },
]

function toIsoDate(date: Date): string {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, "0")
  const day = String(date.getUTCDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

/** Resolves `from` and `to` (`YYYY-MM-DD`) bounds for reconciliation filters. */
export function getFinanceDatePresetRange(
  preset: FinanceDatePreset,
  now: Date = new Date()
): { from: string; to: string } {
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  )
  const start = new Date(end)
  if (preset === "7d") {
    start.setUTCDate(start.getUTCDate() - 6)
  } else if (preset === "30d") {
    start.setUTCDate(start.getUTCDate() - 29)
  } else if (preset === "month") {
    start.setUTCDate(1)
  }
  return { from: toIsoDate(start), to: toIsoDate(end) }
}

/** Formats primary amount and dual-currency converted equivalent cleanly. */
export function formatDualCurrencySummary(
  amountMinor: number,
  currency: Currency,
  usdToKhrRate: number = DEFAULT_USD_TO_KHR_RATE
): {
  primary: string
  secondary: string
  convertedMinor: number
  secondaryCurrency: Currency
} {
  const safeRate =
    Number.isFinite(usdToKhrRate) && usdToKhrRate > 0
      ? usdToKhrRate
      : DEFAULT_USD_TO_KHR_RATE
  const safeAmount = Math.trunc(amountMinor)
  const converted = convertMinorWithRate(safeAmount, currency, safeRate)
  return {
    primary: formatMinor(safeAmount, currency),
    secondary: formatMinor(converted.amountMinor, converted.currency),
    convertedMinor: converted.amountMinor,
    secondaryCurrency: converted.currency,
  }
}

/** Builds the authenticated Next.js export proxy URL. */
export function buildFinanceExportUrl(
  storeId: string,
  options: {
    format: "csv" | "xlsx"
    from?: string
    to?: string
    impersonationSessionId?: string
  }
): string {
  const params = new URLSearchParams({ format: options.format })
  if (options.from) params.set("from", options.from)
  if (options.to) params.set("to", options.to)
  if (options.impersonationSessionId) {
    params.set("impersonationSessionId", options.impersonationSessionId)
  }
  return `/api/stores/${encodeURIComponent(storeId)}/finance/export?${params.toString()}`
}

/** Computes paid/remaining/refundable progress for an order. */
export function computeOrderPaymentProgress(
  totalMinor: number,
  paidMinor: number = 0,
  refundedMinor: number = 0
): {
  paidMinor: number
  remainingMinor: number
  refundedMinor: number
  refundableMinor: number
  percentPaid: number
  isPartiallyPaid: boolean
} {
  const safeTotal = Math.max(0, Math.trunc(totalMinor))
  const safePaid = Math.max(0, Math.trunc(paidMinor))
  const safeRefunded = Math.max(0, Math.min(safePaid, Math.trunc(refundedMinor)))
  const remainingMinor = Math.max(0, safeTotal - safePaid)
  const refundableMinor = Math.max(0, safePaid - safeRefunded)
  const percentPaid =
    safeTotal > 0 ? Math.min(100, Math.round((safePaid / safeTotal) * 100)) : 0
  return {
    paidMinor: safePaid,
    remainingMinor,
    refundedMinor: safeRefunded,
    refundableMinor,
    percentPaid,
    isPartiallyPaid: safePaid > 0 && safePaid < safeTotal,
  }
}

export interface PaywaySelectorChoice {
  option: Extract<PaywayOption, "abapay_khqr" | "abapay_deeplink" | "cards">
  method: Extract<PaywayMethod, "khqr" | "abapay" | "cards">
  label: string
  labelKm: string
}

const PAYWAY_SELECTOR_CATALOG: readonly PaywaySelectorChoice[] = [
  {
    option: "abapay_khqr",
    method: "khqr",
    label: "ABA KHQR",
    labelKm: "ABA KHQR",
  },
  {
    option: "abapay_deeplink",
    method: "abapay",
    label: "ABA PAY app",
    labelKm: "កម្មវិធី ABA PAY",
  },
  {
    option: "cards",
    method: "cards",
    label: "Card",
    labelKm: "កាតធនាគារ",
  },
]

/** Filters supported online checkout tabs from store enabledMethods, defaulting to ABA KHQR. */
export function resolvePaywaySelectorOptions(
  enabledMethods?: readonly PaywayMethod[]
): PaywaySelectorChoice[] {
  if (!enabledMethods || enabledMethods.length === 0) {
    return [PAYWAY_SELECTOR_CATALOG[0]!]
  }
  const filtered = PAYWAY_SELECTOR_CATALOG.filter((item) =>
    enabledMethods.includes(item.method)
  )
  return filtered.length > 0 ? filtered : [PAYWAY_SELECTOR_CATALOG[0]!]
}

/** Formats delivery zone pricing and optional free-shipping threshold for Settings rows. */
export function formatDeliveryZoneSummary(
  zone: Pick<DeliveryZoneDto, "feeMinor" | "freeShippingThresholdMinor">,
  currency: Currency
): string {
  const feeText =
    zone.feeMinor <= 0 ? "Free" : formatMinor(zone.feeMinor, currency)
  if (
    zone.freeShippingThresholdMinor !== null &&
    zone.freeShippingThresholdMinor > 0
  ) {
    return `${feeText} (free over ${formatMinor(zone.freeShippingThresholdMinor, currency)})`
  }
  return feeText
}

/** Formats PayWay payment method codes into concise sentence-case labels. */
export function formatFinanceMethodLabel(method: string): string {
  switch (method) {
    case "aba_payway":
      return "ABA PayWay"
    case "abapay_khqr":
      return "ABA KHQR"
    case "abapay_deeplink":
      return "ABA PAY app"
    case "cards":
      return "Card"
    case "cod":
      return "Cash on delivery"
    case "wallet":
      return "Store wallet"
    case "khqr_direct":
      return "Bakong KHQR"
    default:
      return method
        .replace(/_/g, " ")
        .replace(/\b\w/, (char) => char.toUpperCase())
  }
}
