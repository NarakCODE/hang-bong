import {
  ERROR_CODES,
  formatMinor,
  type CreateOrderDraftItemInput,
  type Currency,
  type OrderDraftItem,
  type OrderDraftStatus,
  type PaymentConfig,
} from "@hangbong/contracts"

import { AppError } from "../../lib/errors.js"
import {
  DIGITAL_KEY_TELEGRAM_KHQR_BLOCKED_MESSAGE,
  isDigitalKeyKhqrBlocked,
  type FulfillmentType,
} from "../orders/checkout-policy-pure.js"

export function escapeTelegramHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
}

export function buildPublicPayUrl(
  miniAppBaseUrl: string,
  publicToken: string
): string {
  return `${miniAppBaseUrl.replace(/\/$/, "")}/pay/${encodeURIComponent(publicToken)}`
}

export function buildProductCardPriceLabel(
  variants: ReadonlyArray<{
    priceMinor: number
    currency: Currency
    availableQty: number
  }>,
  fallbackCurrency: Currency
): string {
  if (variants.length === 0) {
    return formatMinor(0, fallbackCurrency)
  }
  const inStock = variants.filter((variant) => variant.availableQty > 0)
  const pool = inStock.length > 0 ? inStock : variants
  const currency = pool[0]?.currency ?? fallbackCurrency
  const prices = pool.map((variant) => variant.priceMinor)
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  return min === max
    ? formatMinor(min, currency)
    : `${formatMinor(min, currency)} – ${formatMinor(max, currency)}`
}

export function formatPaymentRequestTelegramHtml(input: {
  title: string
  amountMinor: number
  currency: Currency
  note?: string | null
  bankName?: string | null
  accountName?: string | null
  accountNumberMasked?: string | null
  instructions?: string | null
}): string {
  const lines = [
    `<b>${escapeTelegramHtml(input.title)}</b>`,
    `Amount: <b>${escapeTelegramHtml(formatMinor(input.amountMinor, input.currency))}</b>`,
  ]
  if (input.bankName?.trim()) {
    const acct = [
      input.accountName?.trim(),
      input.accountNumberMasked?.trim(),
    ]
      .filter(Boolean)
      .join(" · ")
    lines.push(
      `Bank: <b>${escapeTelegramHtml(input.bankName.trim())}</b>${acct ? ` (${escapeTelegramHtml(acct)})` : ""}`
    )
  }
  const trimmedInstructions = input.instructions?.trim()
  if (trimmedInstructions) {
    lines.push(escapeTelegramHtml(trimmedInstructions))
  }
  const trimmedNote = input.note?.trim()
  if (trimmedNote) {
    lines.push(escapeTelegramHtml(trimmedNote))
  }
  lines.push(
    input.bankName?.trim()
      ? "Scan the QR above, pay the exact amount, and upload your transfer slip via the link below or reply with a screenshot."
      : "Scan the KHQR above or open the payment link below."
  )
  return lines.join("\n")
}

export type CatalogVariantLookupRow = {
  productId: string
  productName: string
  productActive: boolean
  variantId: string
  variantTitle: string
  priceMinor: number
  currency: Currency
}

export function resolveOrderDraftItems(input: {
  storeCurrency: Currency
  requestedCurrency?: Currency
  items: ReadonlyArray<CreateOrderDraftItemInput>
  catalogLookup: ReadonlyMap<string, CatalogVariantLookupRow>
}): { currency: Currency; items: OrderDraftItem[] } {
  const currency = input.requestedCurrency ?? input.storeCurrency
  const resolved: OrderDraftItem[] = []

  for (const item of input.items) {
    if (item.kind === "custom") {
      const title = item.title.trim()
      if (!title) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          400,
          "Custom item title is required"
        )
      }
      resolved.push({
        kind: "custom",
        title,
        qty: item.qty,
        unitPriceMinor: item.unitPriceMinor,
        lineTotalMinor: item.qty * item.unitPriceMinor,
      })
      continue
    }

    const catalogVariant = input.catalogLookup.get(item.variantId)
    if (!catalogVariant || !catalogVariant.productActive) {
      throw new AppError(
        ERROR_CODES.NOT_FOUND,
        404,
        "Product variant not found or inactive",
        { variantId: item.variantId }
      )
    }
    if (catalogVariant.currency !== currency) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Variant currency does not match order draft currency",
        {
          variantId: item.variantId,
          variantCurrency: catalogVariant.currency,
          draftCurrency: currency,
        }
      )
    }

    const combinedTitle = catalogVariant.variantTitle.trim()
      ? `${catalogVariant.productName.trim()} (${catalogVariant.variantTitle.trim()})`
      : catalogVariant.productName.trim()

    resolved.push({
      kind: "catalog",
      variantId: catalogVariant.variantId,
      productId: catalogVariant.productId,
      title: combinedTitle.slice(0, 200),
      qty: item.qty,
      unitPriceMinor: catalogVariant.priceMinor,
      lineTotalMinor: catalogVariant.priceMinor * item.qty,
    })
  }

  return { currency, items: resolved }
}

export function validateDraftCheckoutPolicy(input: {
  storeStatus: string
  paymentMethod: "khqr_direct" | "aba_payway" | "cod" | "wallet"
  walletEnabled: boolean
  paywayConfigured?: boolean
  paymentConfig: PaymentConfig
  fulfillmentTypes: ReadonlyArray<FulfillmentType>
  allowTelegramDigitalKhqr: boolean
}): { staticQrImageUrl: string | null } {
  if (input.storeStatus !== "active") {
    throw new AppError(
      ERROR_CODES.STORE_NOT_SHOPPABLE,
      403,
      "This store is not accepting orders"
    )
  }
  if (input.paymentMethod === "wallet" && !input.walletEnabled) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Wallet checkout is not enabled"
    )
  }
  if (input.paymentMethod === "aba_payway" && input.paywayConfigured === false) {
    throw new AppError(
      ERROR_CODES.PAYMENT_NOT_CONFIGURED,
      409,
      "Configure ABA PayWay credentials before accepting PayWay payments"
    )
  }

  const staticQrImageUrl =
    input.paymentConfig.mode === "static_qr"
      ? input.paymentConfig.staticQrImageUrl?.trim() || null
      : null

  if (
    input.paymentMethod === "khqr_direct" &&
    !staticQrImageUrl &&
    input.paymentConfig.bakongAccountId.trim().length === 0
  ) {
    throw new AppError(
      ERROR_CODES.PAYMENT_NOT_CONFIGURED,
      409,
      "Upload a static QR image or add a Bakong account before taking QR payments"
    )
  }

  if (
    isDigitalKeyKhqrBlocked({
      paymentMethod: input.paymentMethod,
      fulfillmentTypes: input.fulfillmentTypes,
      channel: "telegram_bot",
      allowTelegramDigitalKhqr: input.allowTelegramDigitalKhqr,
    })
  ) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      DIGITAL_KEY_TELEGRAM_KHQR_BLOCKED_MESSAGE
    )
  }

  return { staticQrImageUrl }
}

export function resolvePaymentRequestAmounts(input: {
  storeCurrency: Currency
  requestedAmountMinor?: number
  requestedCurrency?: Currency
  order?: {
    id: string
    customerId: string
    status: string
    totalMinor: number
    currency: Currency
  } | null
  conversationCustomerId?: string | null
}): { amountMinor: number; currency: Currency; customerId: string | null } {
  if (input.order) {
    if (
      input.order.status !== "pending_payment" &&
      input.order.status !== "awaiting_verification"
    ) {
      throw new AppError(
        ERROR_CODES.ORDER_NOT_PAYABLE,
        409,
        "This order is not awaiting payment"
      )
    }
    if (
      input.conversationCustomerId &&
      input.order.customerId !== input.conversationCustomerId
    ) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Order customer does not match conversation"
      )
    }
    if (!Number.isSafeInteger(input.order.totalMinor) || input.order.totalMinor <= 0) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Order total must be greater than zero to request KHQR payment"
      )
    }
    return {
      amountMinor: input.order.totalMinor,
      currency: input.order.currency,
      customerId: input.order.customerId,
    }
  }

  const amountMinor = input.requestedAmountMinor
  if (
    amountMinor === undefined ||
    !Number.isSafeInteger(amountMinor) ||
    amountMinor <= 0
  ) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Payment request amount must be greater than zero"
    )
  }

  return {
    amountMinor,
    currency: input.requestedCurrency ?? input.storeCurrency,
    customerId: input.conversationCustomerId ?? null,
  }
}

export function resolveOrderDraftConfirmAction(draft: {
  status: OrderDraftStatus
  confirmedOrderId: string | null
}):
  | { action: "return_existing"; orderId: string; alreadyConfirmed: true }
  | { action: "create_order" } {
  if (draft.status === "confirmed" && draft.confirmedOrderId) {
    return {
      action: "return_existing",
      orderId: draft.confirmedOrderId,
      alreadyConfirmed: true,
    }
  }
  if (draft.status !== "draft") {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      `Order draft is ${draft.status} and cannot be confirmed`,
      { status: draft.status }
    )
  }
  return { action: "create_order" }
}

export function canCheckTier2PaymentRequest(pr: {
  khqrTier: "tier1" | "tier2"
  khqrMd5: string | null
  status: string
}): boolean {
  if (pr.khqrTier !== "tier2" || !pr.khqrMd5) return false
  return (
    pr.status === "pending" ||
    pr.status === "review_required" ||
    pr.status === "expired"
  )
}
