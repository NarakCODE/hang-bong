import { z } from "zod"

import { formatMinor, type Currency } from "./money.js"
import { DEFAULT_USD_TO_KHR_RATE } from "./payway.js"

export const ORDER_DOCUMENT_TYPES = [
  "invoice",
  "receipt",
  "parcel_label",
] as const
export type OrderDocumentType = (typeof ORDER_DOCUMENT_TYPES)[number]
export const orderDocumentTypeSchema = z.enum(ORDER_DOCUMENT_TYPES)

export const PRINT_PAPER_SIZES = [
  "80mm",
  "58mm",
  "100x150",
  "a4",
  "a4_4up",
] as const
export type PrintPaperSize = (typeof PRINT_PAPER_SIZES)[number]
export const printPaperSizeSchema = z.enum(PRINT_PAPER_SIZES)

export const PARCEL_LABEL_SIZES = ["100x150", "80mm", "a4_4up"] as const
export type ParcelLabelSize = (typeof PARCEL_LABEL_SIZES)[number]
export const parcelLabelSizeSchema = z.enum(PARCEL_LABEL_SIZES)

export const PRINT_LOCALES = ["en", "km", "both"] as const
export type PrintLocale = (typeof PRINT_LOCALES)[number]
export const printLocaleSchema = z.enum(PRINT_LOCALES)

export const storePrintConfigSchema = z.object({
  defaultPaperSize: printPaperSizeSchema.default("80mm"),
  defaultParcelLabelSize: parcelLabelSizeSchema.default("100x150"),
  defaultDocumentType: orderDocumentTypeSchema.default("receipt"),
  autoPrint80mmOnPaid: z.boolean().default(false),
  hidePricesOnParcelLabel: z.boolean().default(false),
  showStoreLogo: z.boolean().default(true),
  showTrackingQr: z.boolean().default(true),
  locale: printLocaleSchema.default("en"),
  headerText: z.string().trim().max(240).default(""),
  footerTextEn: z
    .string()
    .trim()
    .max(400)
    .default("Thank you for your order."),
  footerTextKm: z
    .string()
    .trim()
    .max(400)
    .default("អរគុណសម្រាប់ការបញ្ជាទិញរបស់អ្នក។"),
})
export type StorePrintConfig = z.infer<typeof storePrintConfigSchema>

export function defaultPrintConfig(): StorePrintConfig {
  return storePrintConfigSchema.parse({})
}

export const updateStorePrintConfigBodySchema = z
  .object({
    defaultPaperSize: printPaperSizeSchema.optional(),
    defaultParcelLabelSize: parcelLabelSizeSchema.optional(),
    defaultDocumentType: orderDocumentTypeSchema.optional(),
    autoPrint80mmOnPaid: z.boolean().optional(),
    hidePricesOnParcelLabel: z.boolean().optional(),
    showStoreLogo: z.boolean().optional(),
    showTrackingQr: z.boolean().optional(),
    locale: printLocaleSchema.optional(),
    headerText: z.string().trim().max(240).optional(),
    footerTextEn: z.string().trim().max(400).optional(),
    footerTextKm: z.string().trim().max(400).optional(),
  })
  .strict()
export type UpdateStorePrintConfigBody = z.infer<
  typeof updateStorePrintConfigBodySchema
>

export const markOrdersPrintedBodySchema = z.object({
  orderIds: z.array(z.uuid()).min(1).max(50),
  documentType: orderDocumentTypeSchema,
})
export type MarkOrdersPrintedBody = z.infer<typeof markOrdersPrintedBodySchema>

export const markedOrderPrintItemSchema = z.object({
  id: z.uuid(),
  printCount: z.number().int().nonnegative(),
  printedAt: z.string(),
  parcelLabelPrintCount: z.number().int().nonnegative(),
  parcelLabelPrintedAt: z.string().nullable(),
  receiptPrintCount: z.number().int().nonnegative(),
  receiptPrintedAt: z.string().nullable(),
})
export type MarkedOrderPrintItem = z.infer<typeof markedOrderPrintItemSchema>

export const markOrdersPrintedResultSchema = z.object({
  updatedCount: z.number().int().nonnegative(),
  orders: z.array(markedOrderPrintItemSchema),
})
export type MarkOrdersPrintedResult = z.infer<
  typeof markOrdersPrintedResultSchema
>

export const sendOrderDocumentBodySchema = z.object({
  documentType: z.enum(["invoice", "receipt"]),
  imageBase64: z.string().min(32).max(8_000_000),
  contentType: z
    .enum(["image/png", "image/jpeg", "image/webp"])
    .default("image/png"),
  conversationId: z.uuid().optional(),
  caption: z.string().trim().max(1000).optional(),
})
export type SendOrderDocumentBody = z.infer<typeof sendOrderDocumentBodySchema>

export const sendOrderDocumentResultSchema = z.object({
  conversationId: z.uuid(),
  messageId: z.uuid(),
  channel: z.enum(["telegram", "messenger", "instagram", "whatsapp"]),
})
export type SendOrderDocumentResult = z.infer<
  typeof sendOrderDocumentResultSchema
>

export const orderDocumentContextSchema = z.object({
  orderId: z.uuid(),
  trackingUrl: z.string().nullable(),
  trackingQrSvg: z.string().nullable(),
  paymentUrl: z.string().nullable(),
  paymentQrSvg: z.string().nullable(),
  paymentQrSource: z
    .enum(["payment_link", "khqr_string", "static_qr", "none"])
    .default("none"),
  paymentReference: z.string().nullable(),
  settledAt: z.string().nullable(),
  activeConversationId: z.uuid().nullable(),
  activeConversationChannel: z
    .enum(["telegram", "messenger", "instagram", "whatsapp"])
    .nullable(),
  canSendToChat: z.boolean(),
  chatUnavailableReason: z.string().nullable(),
})
export type OrderDocumentContext = z.infer<typeof orderDocumentContextSchema>

export const orderDocumentsBatchContextBodySchema = z.object({
  orderIds: z.array(z.uuid()).min(1).max(50),
})
export type OrderDocumentsBatchContextBody = z.infer<
  typeof orderDocumentsBatchContextBodySchema
>

export const orderDocumentsBatchContextResultSchema = z.object({
  items: z.array(
    z.object({
      orderId: z.uuid(),
      trackingUrl: z.string().nullable(),
      trackingQrSvg: z.string().nullable(),
    })
  ),
})
export type OrderDocumentsBatchContextResult = z.infer<
  typeof orderDocumentsBatchContextResultSchema
>

export type RiderCollectionKind =
  | "prepaid"
  | "prepaid_courier_fee"
  | "cod_collect"
  | "balance_due"
  | "pickup_paid"
  | "pickup_collect"
  | "blocked"

export interface RiderCollectionSummary {
  kind: RiderCollectionKind
  goodsCollectMinor: number
  courierFeeCollectMinor: number
  totalCollectMinor: number
  isWarningOrder: boolean
  warningReason: string | null
}

export function computeRiderCollectionSummary(input: {
  paymentMethod: string
  paymentStatus?: string | null
  fulfillmentStatus?: string | null
  unifiedStatus?: string | null
  codStatus?: string | null
  fulfillmentMode?: "delivery" | "pickup" | null
  deliveryFeeCollectionMode?: "included_in_order" | "pay_to_courier" | null
  totalMinor: number
  paidMinor?: number | null
  refundedMinor?: number | null
  courierPayableFeeMinor?: number | null
}): RiderCollectionSummary {
  const paymentStatus = input.paymentStatus ?? ""
  const fulfillmentStatus = input.fulfillmentStatus ?? ""
  const unifiedStatus = input.unifiedStatus ?? ""
  const isBlockedStatus =
    fulfillmentStatus === "cancelled" ||
    unifiedStatus === "cancelled" ||
    unifiedStatus === "expired" ||
    unifiedStatus === "rejected" ||
    unifiedStatus === "refunded" ||
    paymentStatus === "cancelled" ||
    paymentStatus === "expired" ||
    paymentStatus === "rejected" ||
    paymentStatus === "refunded" ||
    paymentStatus === "failed"

  if (isBlockedStatus) {
    const reason =
      fulfillmentStatus === "cancelled" || unifiedStatus === "cancelled"
        ? "Order is cancelled"
        : paymentStatus === "refunded" || unifiedStatus === "refunded"
          ? "Order is refunded"
          : paymentStatus === "rejected" || unifiedStatus === "rejected"
            ? "Payment was rejected"
            : "Order is expired or failed"
    return {
      kind: "blocked",
      goodsCollectMinor: 0,
      courierFeeCollectMinor: 0,
      totalCollectMinor: 0,
      isWarningOrder: true,
      warningReason: reason,
    }
  }

  const totalMinor = Math.max(0, input.totalMinor)
  const paidMinor = Math.max(0, input.paidMinor ?? 0)
  const isPaidSettled =
    paymentStatus === "paid" ||
    paymentStatus === "partially_refunded" ||
    (input.paymentMethod === "cod" && input.codStatus === "collected") ||
    (!paymentStatus &&
      (unifiedStatus === "paid" ||
        unifiedStatus === "preparing" ||
        unifiedStatus === "shipped" ||
        unifiedStatus === "completed" ||
        unifiedStatus === "partially_refunded"))

  const balanceDueMinor = isPaidSettled
    ? 0
    : Math.max(0, totalMinor - paidMinor)

  if (input.fulfillmentMode === "pickup") {
    return balanceDueMinor > 0
      ? {
          kind: "pickup_collect",
          goodsCollectMinor: balanceDueMinor,
          courierFeeCollectMinor: 0,
          totalCollectMinor: balanceDueMinor,
          isWarningOrder: false,
          warningReason: null,
        }
      : {
          kind: "pickup_paid",
          goodsCollectMinor: 0,
          courierFeeCollectMinor: 0,
          totalCollectMinor: 0,
          isWarningOrder: false,
          warningReason: null,
        }
  }

  const courierFeeCollectMinor =
    input.deliveryFeeCollectionMode === "pay_to_courier"
      ? Math.max(0, input.courierPayableFeeMinor ?? 0)
      : 0

  if (input.paymentMethod === "cod" && input.codStatus !== "collected") {
    const goodsCollectMinor = balanceDueMinor
    return {
      kind: "cod_collect",
      goodsCollectMinor,
      courierFeeCollectMinor,
      totalCollectMinor: goodsCollectMinor + courierFeeCollectMinor,
      isWarningOrder: false,
      warningReason: null,
    }
  }

  if (balanceDueMinor > 0) {
    return {
      kind: "balance_due",
      goodsCollectMinor: balanceDueMinor,
      courierFeeCollectMinor,
      totalCollectMinor: balanceDueMinor + courierFeeCollectMinor,
      isWarningOrder:
        paymentStatus === "unpaid" ||
        paymentStatus === "awaiting_verification" ||
        unifiedStatus === "pending_payment" ||
        unifiedStatus === "awaiting_verification",
      warningReason:
        paymentStatus === "partially_paid" || unifiedStatus === "partially_paid"
          ? null
          : "Payment has not been confirmed yet",
    }
  }

  if (courierFeeCollectMinor > 0) {
    return {
      kind: "prepaid_courier_fee",
      goodsCollectMinor: 0,
      courierFeeCollectMinor,
      totalCollectMinor: courierFeeCollectMinor,
      isWarningOrder: false,
      warningReason: null,
    }
  }

  return {
    kind: "prepaid",
    goodsCollectMinor: 0,
    courierFeeCollectMinor: 0,
    totalCollectMinor: 0,
    isWarningOrder: false,
    warningReason: null,
  }
}

export function formatDualCurrencyEquivalent(
  amountMinor: number,
  currency: Currency,
  exchangeRateKhr: number = DEFAULT_USD_TO_KHR_RATE
): string {
  const safeRate =
    Number.isFinite(exchangeRateKhr) && exchangeRateKhr > 0
      ? exchangeRateKhr
      : DEFAULT_USD_TO_KHR_RATE
  if (currency === "KHR") {
    const usdCents = Math.round((amountMinor / safeRate) * 100)
    return formatMinor(usdCents, "USD")
  }
  const khrRiels = Math.round((amountMinor / 100) * safeRate)
  return formatMinor(khrRiels, "KHR")
}
