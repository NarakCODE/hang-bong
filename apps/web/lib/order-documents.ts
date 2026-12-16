import {
  DEFAULT_USD_TO_KHR_RATE,
  computeRiderCollectionSummary,
  defaultPrintConfig,
  formatDualCurrencyEquivalent,
  formatMinor,
  type Currency,
  type OrderDocumentContext,
  type OrderDocumentType,
  type ParcelLabelSize,
  type PrintLocale,
  type PrintPaperSize,
  type RiderCollectionSummary,
  type StorePrintConfig,
  type StructuredLocationSnapshotDto,
} from "@hangbong/contracts"

import type { OrderRecord, OrderStatus, StoreWorkspace } from "@/lib/hangbong-types"

export interface PrintableOrderItem {
  id: string
  name: string
  variantTitle?: string | null
  sku?: string | null
  quantity: number
  unitPriceMinor: number
}

export interface PrintableOrderData {
  orderId?: string
  orderNumber: string
  createdAt: string
  storeName: string
  storeLocation?: string | null
  storePhoneOrHandle?: string | null
  storeLogoUrl?: string | null
  currency: Currency
  exchangeRateKhr?: number
  source: string
  statusLabel?: string
  unifiedStatus?: OrderStatus | string
  paymentStatus?: string | null
  fulfillmentStatus?: string | null
  paymentMethod?: string
  paymentMethodLabel: string
  codStatus?: string | null
  deliveryFeeCollectionMode?: "included_in_order" | "pay_to_courier" | null
  customerName: string
  customerPhone?: string | null
  customerAddress?: string | null
  customerHandle?: string | null
  deliveryZoneName?: string | null
  deliveryLocation?: StructuredLocationSnapshotDto | null
  orderNote?: string | null
  subtotalMinor: number
  discountMinor: number
  deliveryFeeMinor: number
  courierPayableFeeMinor?: number
  fulfillmentMode?: "delivery" | "pickup"
  deliveryProviderName?: string | null
  deliveryRateName?: string | null
  trackingNumber?: string | null
  trackingToken?: string | null
  totalMinor: number
  paidMinor?: number
  refundedMinor?: number
  paidAt?: string | null
  paymentReference?: string | null
  qrBankName?: string | null
  qrAccountName?: string | null
  qrInstructions?: string | null
  khqrImageUrl?: string | null
  items: PrintableOrderItem[]
}

export type PrintDocumentMode =
  | OrderDocumentType
  | "counter_ticket"
  | "packing_slip"

export interface RenderDocumentOptions {
  documentType: PrintDocumentMode
  paperSize: PrintPaperSize
  locale: PrintLocale
  hidePrices?: boolean
  config?: Partial<StorePrintConfig>
  context?: OrderDocumentContext | null
}

const ORIGIN_LABELS: Record<string, string> = {
  telegram: "Telegram",
  storefront: "Mini App",
  inbox: "Inbox",
  messenger: "Messenger",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  pos: "Walk-in POS",
  manual: "Manual",
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  awaiting_verification: "Awaiting verification",
  pending_payment: "Pending payment",
  partially_paid: "Partially paid",
  paid: "Paid",
  preparing: "Preparing",
  shipped: "Out for delivery",
  completed: "Completed",
  partially_refunded: "Partially refunded",
  refunded: "Refunded",
  rejected: "Rejected",
  expired: "Cancelled",
  cancelled: "Cancelled",
}

function paymentMethodDisplay(method: OrderRecord["paymentMethod"]): string {
  if (method === "wallet") return "Customer wallet"
  if (method === "aba_payway") return "ABA PayWay"
  if (method === "cod") return "Cash on delivery"
  if (method === "khqr_dynamic") return "Automated Bakong KHQR"
  return "KHQR transfer slip"
}

export function buildPrintableOrderData(
  order: OrderRecord,
  activeStore: StoreWorkspace,
  currency: Currency
): PrintableOrderData {
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    createdAt: order.createdAt,
    storeName: activeStore.name || "HangBong Store",
    storeLocation: activeStore.location,
    storePhoneOrHandle: activeStore.supportHandle,
    storeLogoUrl: activeStore.logoUrl,
    currency,
    exchangeRateKhr: order.exchangeRateKhr ?? DEFAULT_USD_TO_KHR_RATE,
    source: order.origin ?? "telegram",
    statusLabel: ORDER_STATUS_LABELS[order.status] ?? order.status,
    unifiedStatus: order.status,
    paymentStatus: order.paymentStatus ?? null,
    fulfillmentStatus: order.fulfillmentStatus ?? null,
    paymentMethod: order.paymentMethod,
    paymentMethodLabel: paymentMethodDisplay(order.paymentMethod),
    codStatus: order.codStatus ?? null,
    deliveryFeeCollectionMode: order.deliveryFeeCollectionMode ?? "included_in_order",
    customerName: order.customerName,
    customerPhone: order.phone,
    customerAddress: order.address,
    customerHandle: order.telegramHandle,
    deliveryZoneName: order.deliveryZoneName ?? null,
    deliveryLocation: order.deliveryLocation ?? null,
    orderNote: order.note,
    subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor ?? 0,
    deliveryFeeMinor: order.deliveryFeeMinor,
    courierPayableFeeMinor: order.courierPayableFeeMinor ?? 0,
    fulfillmentMode: order.fulfillmentMode ?? "delivery",
    deliveryProviderName: order.deliveryProviderName ?? null,
    deliveryRateName: order.deliveryRateName ?? null,
    trackingNumber: order.trackingNumber ?? null,
    trackingToken: order.trackingToken ?? null,
    totalMinor: order.totalMinor,
    paidMinor: order.paidMinor,
    refundedMinor: order.refundedMinor ?? 0,
    paidAt: order.paidAt ?? null,
    paymentReference: order.paymentReference ?? null,
    qrBankName: order.qrBankName ?? null,
    qrAccountName: order.qrAccountName ?? null,
    qrInstructions: order.qrInstructions ?? null,
    khqrImageUrl: order.khqrImageUrl ?? null,
    items: order.items.map((item) => ({
      id: item.id,
      name: item.name,
      variantTitle: item.variantTitle,
      sku: item.sku ?? null,
      quantity: item.quantity,
      unitPriceMinor: item.unitPriceMinor,
    })),
  }
}

export function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

export function sanitizeSvgMarkup(svg: string | null | undefined): string | null {
  if (!svg) return null
  const trimmed = svg.trim()
  if (!trimmed.startsWith("<svg") || !trimmed.endsWith("</svg>")) return null
  if (/<script\b|javascript:|on[a-z]+\s*=/i.test(trimmed)) return null
  return trimmed
}

function safeImageSrc(url: string | null | undefined): string | null {
  if (!url) return null
  const trimmed = url.trim()
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("/")
  ) {
    return trimmed
  }
  return null
}

function labelText(en: string, km: string, locale: PrintLocale): string {
  if (locale === "km") return km
  if (locale === "both") return `${en} / ${km}`
  return en
}

export function resolveOrderRiderSummary(
  order: PrintableOrderData
): RiderCollectionSummary {
  return computeRiderCollectionSummary({
    paymentMethod: order.paymentMethod ?? "khqr_direct",
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    unifiedStatus: order.unifiedStatus,
    codStatus: order.codStatus,
    fulfillmentMode: order.fulfillmentMode ?? "delivery",
    deliveryFeeCollectionMode:
      order.deliveryFeeCollectionMode ?? "included_in_order",
    totalMinor: order.totalMinor,
    paidMinor: order.paidMinor,
    refundedMinor: order.refundedMinor,
    courierPayableFeeMinor: order.courierPayableFeeMinor,
  })
}

export function resolvePaymentStamp(
  order: PrintableOrderData,
  locale: PrintLocale
): { text: string; isPaid: boolean; isWarning: boolean } {
  const ps = order.paymentStatus ?? ""
  const fs = order.fulfillmentStatus ?? ""
  const us = order.unifiedStatus ?? ""

  if (fs === "cancelled" || us === "expired" || us === "cancelled") {
    return {
      text: labelText("CANCELLED", "បានបោះបង់", locale),
      isPaid: false,
      isWarning: true,
    }
  }
  if (ps === "refunded" || us === "refunded") {
    return {
      text: labelText("REFUNDED", "បានសងប្រាក់វិញ", locale),
      isPaid: false,
      isWarning: true,
    }
  }
  if (ps === "partially_refunded" || us === "partially_refunded") {
    return {
      text: labelText("PARTIALLY REFUNDED", "សងប្រាក់វិញខ្លះ", locale),
      isPaid: true,
      isWarning: true,
    }
  }
  if (ps === "rejected" || us === "rejected") {
    return {
      text: labelText("REJECTED", "បានបដិសេធ", locale),
      isPaid: false,
      isWarning: true,
    }
  }
  const settled =
    ps === "paid" ||
    (order.paymentMethod === "cod" && order.codStatus === "collected") ||
    (!ps && (us === "paid" || us === "preparing" || us === "shipped" || us === "completed"))
  if (settled) {
    return {
      text: labelText("PAID", "បានទូទាត់", locale),
      isPaid: true,
      isWarning: false,
    }
  }
  if (ps === "partially_paid" || us === "partially_paid") {
    return {
      text: labelText("PARTIALLY PAID", "បង់ប្រាក់ខ្លះ", locale),
      isPaid: false,
      isWarning: false,
    }
  }
  if (ps === "awaiting_verification" || us === "awaiting_verification") {
    return {
      text: labelText("AWAITING VERIFICATION", "រង់ចាំការផ្ទៀងផ្ទាត់", locale),
      isPaid: false,
      isWarning: true,
    }
  }
  return {
    text: labelText("UNPAID", "មិនទាន់ទូទាត់", locale),
    isPaid: false,
    isWarning: true,
  }
}

export function resolveRiderBoxCopy(
  summary: RiderCollectionSummary,
  currency: Currency,
  exchangeRateKhr: number,
  locale: PrintLocale
): {
  headline: string
  amountLine: string
  subline: string | null
  inverted: boolean
} {
  const fmt = (minor: number) => formatMinor(minor, currency)
  const dual = (minor: number) =>
    formatDualCurrencyEquivalent(minor, currency, exchangeRateKhr)

  switch (summary.kind) {
    case "blocked":
      return {
        headline: labelText("DO NOT SHIP", "កុំដឹកជញ្ជូន", locale),
        amountLine: summary.warningReason ?? "Order blocked",
        subline: null,
        inverted: true,
      }
    case "prepaid":
      return {
        headline: labelText(
          "PREPAID — DO NOT COLLECT",
          "បានបង់ប្រាក់រួច — កុំប្រមូលប្រាក់",
          locale
        ),
        amountLine: fmt(0),
        subline: null,
        inverted: false,
      }
    case "prepaid_courier_fee":
      return {
        headline: labelText(
          "GOODS PAID — COLLECT DELIVERY FEE",
          "ទំនិញបង់រួច — ប្រមូលថ្លៃដឹក",
          locale
        ),
        amountLine: `${fmt(summary.courierFeeCollectMinor)} (~${dual(summary.courierFeeCollectMinor)})`,
        subline: labelText("Delivery fee payable to rider", "ថ្លៃដឹកជញ្ជូន", locale),
        inverted: true,
      }
    case "cod_collect":
      return {
        headline: labelText("COD — COLLECT", "ប្រមូលប្រាក់ COD", locale),
        amountLine: `${fmt(summary.totalCollectMinor)} (~${dual(summary.totalCollectMinor)})`,
        subline:
          summary.courierFeeCollectMinor > 0
            ? `${labelText("Order", "ទំនិញ", locale)} ${fmt(summary.goodsCollectMinor)} + ${labelText("Delivery", "ថ្លៃដឹក", locale)} ${fmt(summary.courierFeeCollectMinor)}`
            : null,
        inverted: true,
      }
    case "balance_due":
      return {
        headline: labelText(
          "BALANCE DUE — COLLECT",
          "ប្រាក់នៅខ្វះ — ប្រមូលប្រាក់",
          locale
        ),
        amountLine: `${fmt(summary.totalCollectMinor)} (~${dual(summary.totalCollectMinor)})`,
        subline:
          summary.courierFeeCollectMinor > 0
            ? `${labelText("Balance", "នៅខ្វះ", locale)} ${fmt(summary.goodsCollectMinor)} + ${labelText("Delivery", "ថ្លៃដឹក", locale)} ${fmt(summary.courierFeeCollectMinor)}`
            : null,
        inverted: true,
      }
    case "pickup_paid":
      return {
        headline: labelText(
          "STORE PICKUP — PAID",
          "មកយកនៅហាង — បានទូទាត់",
          locale
        ),
        amountLine: fmt(0),
        subline: null,
        inverted: false,
      }
    case "pickup_collect":
      return {
        headline: labelText(
          "STORE PICKUP — COLLECT",
          "មកយកនៅហាង — ប្រមូលប្រាក់",
          locale
        ),
        amountLine: `${fmt(summary.totalCollectMinor)} (~${dual(summary.totalCollectMinor)})`,
        subline: null,
        inverted: true,
      }
  }
}

export function resolveRecipientAddress(order: PrintableOrderData): string {
  const loc = order.deliveryLocation
  const parts: string[] = []
  if (order.customerAddress?.trim()) {
    parts.push(order.customerAddress.trim())
  } else if (loc?.formattedEn) {
    parts.push(loc.formattedEn)
  }
  if (
    order.deliveryZoneName?.trim() &&
    !parts.some((p) =>
      p.toLowerCase().includes(order.deliveryZoneName!.trim().toLowerCase())
    )
  ) {
    parts.push(order.deliveryZoneName.trim())
  }
  return parts.join(" · ")
}

function pageRuleForSize(paperSize: PrintPaperSize): string {
  switch (paperSize) {
    case "58mm":
      return "@page { size: 58mm auto; margin: 2mm; }"
    case "80mm":
      return "@page { size: 80mm auto; margin: 3mm; }"
    case "100x150":
      return "@page { size: 100mm 150mm; margin: 3mm; }"
    case "a4":
      return "@page { size: A4 portrait; margin: 12mm; }"
    case "a4_4up":
      return "@page { size: A4 portrait; margin: 6mm; }"
  }
}

const PRINT_BASE_CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body {
  background: #ffffff;
  color: #000000;
  font-family: 'Kantumruy Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-variant-numeric: tabular-nums; }
.tnum { font-variant-numeric: tabular-nums; }
.doc-wrap { width: 100%; margin: 0 auto; color: #000000; }
.doc-58 { max-width: 54mm; font-size: 10.5px; line-height: 1.35; }
.doc-80 { max-width: 74mm; font-size: 12px; line-height: 1.4; }
.doc-a4 { max-width: 186mm; font-size: 12.5px; line-height: 1.45; }
.doc-100x150 { width: 94mm; min-height: 142mm; font-size: 12px; line-height: 1.35; border: 1.5px solid #000000; padding: 3.5mm; display: flex; flex-direction: column; justify-content: space-between; }
.divider { border-top: 1px dashed #000000; margin: 7px 0; }
.solid-divider { border-top: 1.5px solid #000000; margin: 7px 0; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.center { text-align: center; }
.bold { font-weight: 700; }
.semi { font-weight: 600; }
.muted { color: #333333; }
.small { font-size: 0.88em; }
.xs { font-size: 0.8em; }
.stamp {
  display: inline-block;
  border: 1.5px solid #000000;
  padding: 2px 8px;
  font-weight: 700;
  letter-spacing: 0.04em;
  border-radius: 3px;
}
.rider-box {
  border: 2px solid #000000;
  padding: 8px;
  text-align: center;
  margin: 6px 0;
  border-radius: 3px;
}
.rider-box.inverted {
  background: #000000;
  color: #ffffff;
}
.qr-frame {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #ffffff;
  padding: 4px;
  border: 1px solid #000000;
}
.qr-frame svg { display: block; width: 100%; height: 100%; }
table.items { width: 100%; border-collapse: collapse; margin: 4px 0; table-layout: fixed; }
table.items th { text-align: left; border-bottom: 1.5px solid #000000; padding: 4px 2px; font-weight: 700; font-size: 0.88em; }
table.items td { padding: 4px 2px; border-bottom: 1px dotted #999999; vertical-align: top; }
table.items th.r, table.items td.r { text-align: right; white-space: nowrap; }
.ps-head { align-items: center; border-bottom: 2px solid #000000; padding-bottom: 4px; margin-bottom: 6px; }
.ps-note { margin-top: 4px; padding: 3px 5px; border: 1px solid #000000; font-size: 10.5px; }
.ps-items-hdr { border-bottom: 1px solid #000000; padding-bottom: 2px; }
.ps-footer { align-items: flex-end; border-top: 1.5px solid #000000; padding-top: 5px; margin-top: 6px; }
.doc-note { margin-top: 4px; padding: 4px 6px; border: 1px dashed #666666; }
.static-qr-img { width: 136px; height: 136px; object-fit: contain; border: 1px solid #000000; padding: 4px; }
.ticket-note { margin-top: 4px; border: 1px solid #000000; padding: 4px; }
.pack-note { margin-top: 4px; border: 1px solid #000000; padding: 4px 6px; }
.sheet-break { break-after: page; page-break-after: always; }
.a4-4up-page {
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
  gap: 4mm;
  width: 198mm;
  height: 282mm;
}
.a4-4up-cell {
  border: 1px dashed #666666;
  padding: 2.5mm;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  overflow: hidden;
  font-size: 11px;
  line-height: 1.3;
}
`

function buildParcelStickerInnerHtml(
  order: PrintableOrderData,
  trackingQrSvg: string | null,
  locale: PrintLocale,
  hidePrices: boolean,
  config: StorePrintConfig,
  compact: boolean
): string {
  const rate = order.exchangeRateKhr ?? DEFAULT_USD_TO_KHR_RATE
  const riderSummary = resolveOrderRiderSummary(order)
  const riderBox = resolveRiderBoxCopy(riderSummary, order.currency, rate, locale)
  const address = resolveRecipientAddress(order)
  const carrierLabel =
    order.fulfillmentMode === "pickup"
      ? labelText("Store pickup", "មកយកនៅហាង", locale)
      : [order.deliveryProviderName, order.deliveryRateName]
          .filter(Boolean)
          .join(" · ") || labelText("Delivery", "ដឹកជញ្ជូន", locale)
  const safeQr =
    config.showTrackingQr && !hidePrices ? sanitizeSvgMarkup(trackingQrSvg) : null
  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0)
  const itemRows = order.items
    .map((item) => {
      const meta = [item.variantTitle, item.sku ? `SKU: ${item.sku}` : null]
        .filter(Boolean)
        .join(" · ")
      const priceCell = hidePrices
        ? ""
        : `<span class="mono" style="margin-left:auto;white-space:nowrap;">${escapeHtml(
            formatMinor(item.unitPriceMinor * item.quantity, order.currency)
          )}</span>`
      return `<div class="row" style="margin-top:2px;">
        <div style="min-width:0;flex:1;">
          <span class="bold mono">${item.quantity}×</span> ${escapeHtml(item.name)}${
            meta ? ` <span class="muted xs">(${escapeHtml(meta)})</span>` : ""
          }
        </div>
        ${priceCell}
      </div>`
    })
    .join("")

  const phoneSize = compact ? "15px" : "19px"
  const nameSize = compact ? "14px" : "17px"
  const qrSize = compact ? "64px" : "76px"

  return `
    <div>
      <div class="row ps-head">
        <div style="min-width:0;">
          <div class="bold" style="font-size:${compact ? "11px" : "12.5px"};">${escapeHtml(carrierLabel)}</div>
          ${
            order.trackingNumber
              ? `<div class="mono xs">${labelText("Tracking", "លេខតាមដាន", locale)}: ${escapeHtml(order.trackingNumber)}</div>`
              : ""
          }
        </div>
        <div class="mono bold" style="font-size:${compact ? "13px" : "15px"};white-space:nowrap;">#${escapeHtml(order.orderNumber)}</div>
      </div>

      <div style="margin-bottom:6px;">
        <div class="xs bold muted" style="letter-spacing:0.05em;">${labelText("TO / RECIPIENT", "អ្នកទទួល", locale)}</div>
        <div class="bold" style="font-size:${nameSize};margin-top:1px;">${escapeHtml(order.customerName)}</div>
        ${
          order.customerPhone
            ? `<div class="mono bold" style="font-size:${phoneSize};margin-top:2px;letter-spacing:0.02em;">${escapeHtml(order.customerPhone)}</div>`
            : ""
        }
        ${
          address
            ? `<div style="margin-top:3px;font-size:${compact ? "11px" : "12px"};">${escapeHtml(address)}</div>`
            : ""
        }
        ${
          order.orderNote
            ? `<div class="ps-note"><span class="bold">${labelText("Note", "ចំណាំ", locale)}:</span> ${escapeHtml(order.orderNote)}</div>`
            : ""
        }
      </div>

      <div class="rider-box${riderBox.inverted ? " inverted" : ""}">
        <div class="bold" style="font-size:${compact ? "10.5px" : "11.5px"};letter-spacing:0.04em;">${escapeHtml(riderBox.headline)}</div>
        <div class="mono bold" style="font-size:${compact ? "15px" : "18px"};margin-top:2px;">${escapeHtml(riderBox.amountLine)}</div>
        ${
          riderBox.subline
            ? `<div class="xs" style="margin-top:2px;opacity:0.9;">${escapeHtml(riderBox.subline)}</div>`
            : ""
        }
      </div>

      <div style="margin-top:5px;">
        <div class="row xs bold muted ps-items-hdr">
          <span>${labelText("ITEMS", "ទំនិញ", locale)} (${totalQty})</span>
          ${hidePrices ? `<span>${labelText("PRICE HIDDEN", "លាក់តម្លៃ", locale)}</span>` : ""}
        </div>
        <div style="font-size:${compact ? "10px" : "11px"};">${itemRows}</div>
      </div>
    </div>

    <div class="row ps-footer">
      <div style="min-width:0;flex:1;">
        <div class="xs bold muted">${labelText("FROM", "អ្នកផ្ញើ", locale)}</div>
        <div class="bold" style="font-size:${compact ? "11px" : "12px"};">${escapeHtml(order.storeName)}</div>
        ${
          order.storePhoneOrHandle
            ? `<div class="xs">${escapeHtml(order.storePhoneOrHandle)}</div>`
            : ""
        }
        ${
          order.storeLocation
            ? `<div class="xs muted">${escapeHtml(order.storeLocation)}</div>`
            : ""
        }
        <div class="xs muted mono" style="margin-top:2px;">${escapeHtml(order.createdAt)}</div>
      </div>
      ${
        safeQr
          ? `<div class="center" style="flex-shrink:0;">
              <div class="qr-frame" style="width:${qrSize};height:${qrSize};">${safeQr}</div>
              <div class="xs" style="margin-top:2px;">${labelText("Track", "តាមដាន", locale)}</div>
            </div>`
          : ""
      }
    </div>
  `
}

function buildInvoiceOrReceiptInnerHtml(
  order: PrintableOrderData,
  options: {
    kind: "invoice" | "receipt"
    paperSize: PrintPaperSize
    locale: PrintLocale
    config: StorePrintConfig
    context?: OrderDocumentContext | null
  }
): string {
  const { kind, paperSize, locale, config, context } = options
  const isA4 = paperSize === "a4"
  const rate = order.exchangeRateKhr ?? DEFAULT_USD_TO_KHR_RATE
  const stamp = resolvePaymentStamp(order, locale)
  const logoSrc = config.showStoreLogo ? safeImageSrc(order.storeLogoUrl) : null
  const channelLabel = ORIGIN_LABELS[order.source] ?? order.source
  const address = resolveRecipientAddress(order)
  const balanceDueMinor = stamp.isPaid
    ? 0
    : Math.max(0, order.totalMinor - Math.max(0, order.paidMinor ?? 0))

  const title =
    kind === "invoice"
      ? labelText("INVOICE", "វិក្កយបត្រ", locale)
      : labelText("RECEIPT", "បង្កាន់ដៃ", locale)

  const paymentQrSvg =
    kind === "invoice" && !stamp.isPaid
      ? sanitizeSvgMarkup(context?.paymentQrSvg)
      : null
  const staticQrSrc =
    kind === "invoice" && !stamp.isPaid && !paymentQrSvg
      ? safeImageSrc(order.khqrImageUrl)
      : null
  const trackingQrSvg =
    kind === "receipt" && config.showTrackingQr
      ? sanitizeSvgMarkup(context?.trackingQrSvg)
      : null

  const paymentRef = context?.paymentReference ?? order.paymentReference ?? null
  const settledAt = context?.settledAt ?? order.paidAt ?? null

  const itemsHtml = isA4
    ? `<table class="items table-fixed">
        <thead>
          <tr>
            <th>${labelText("Item", "ទំនិញ", locale)}</th>
            <th class="r" style="width:48px;">${labelText("Qty", "ចំនួន", locale)}</th>
            <th class="r" style="width:88px;">${labelText("Unit", "តម្លៃរាយ", locale)}</th>
            <th class="r" style="width:96px;">${labelText("Total", "សរុប", locale)}</th>
          </tr>
        </thead>
        <tbody>
          ${order.items
            .map((item) => {
              const meta = [item.variantTitle, item.sku ? `SKU: ${item.sku}` : null]
                .filter(Boolean)
                .join(" · ")
              return `<tr>
                <td>
                  <div class="semi">${escapeHtml(item.name)}</div>
                  ${meta ? `<div class="xs muted">${escapeHtml(meta)}</div>` : ""}
                </td>
                <td class="r mono">${item.quantity}</td>
                <td class="r mono">${escapeHtml(formatMinor(item.unitPriceMinor, order.currency))}</td>
                <td class="r mono semi">${escapeHtml(formatMinor(item.unitPriceMinor * item.quantity, order.currency))}</td>
              </tr>`
            })
            .join("")}
        </tbody>
      </table>`
    : `<div>
        ${order.items
          .map((item) => {
            const meta = [item.variantTitle, item.sku ? item.sku : null]
              .filter(Boolean)
              .join(" · ")
            return `<div style="margin-bottom:5px;">
              <div class="row">
                <span class="semi" style="flex:1;min-width:0;">${item.quantity}× ${escapeHtml(item.name)}</span>
                <span class="mono semi">${escapeHtml(formatMinor(item.unitPriceMinor * item.quantity, order.currency))}</span>
              </div>
              <div class="row xs muted">
                <span>${escapeHtml(meta)}</span>
                <span class="mono">@ ${escapeHtml(formatMinor(item.unitPriceMinor, order.currency))}</span>
              </div>
            </div>`
          })
          .join("")}
      </div>`

  const footerLines: string[] = []
  if (locale === "en" || locale === "both") {
    if (config.footerTextEn.trim()) footerLines.push(config.footerTextEn.trim())
  }
  if (locale === "km" || locale === "both") {
    if (config.footerTextKm.trim()) footerLines.push(config.footerTextKm.trim())
  }

  return `
    <div class="center" style="margin-bottom:6px;">
      ${
        logoSrc
          ? `<img src="${escapeHtml(logoSrc)}" alt="" style="height:36px;width:36px;object-fit:contain;margin:0 auto 4px;display:block;border-radius:6px;" />`
          : ""
      }
      <div class="bold" style="font-size:${isA4 ? "18px" : "15px"};">${escapeHtml(order.storeName)}</div>
      ${order.storeLocation ? `<div class="xs muted">${escapeHtml(order.storeLocation)}</div>` : ""}
      ${order.storePhoneOrHandle ? `<div class="xs muted">${escapeHtml(order.storePhoneOrHandle)}</div>` : ""}
      ${config.headerText ? `<div class="xs" style="margin-top:3px;">${escapeHtml(config.headerText)}</div>` : ""}
      <div style="margin-top:6px;">
        <span class="stamp">${escapeHtml(title)} · ${escapeHtml(stamp.text)}</span>
      </div>
    </div>

    <div class="divider"></div>

    <div class="small">
      <div class="row">
        <span class="muted">${labelText("Order", "លេខបញ្ជាទិញ", locale)}</span>
        <span class="mono bold">#${escapeHtml(order.orderNumber)}</span>
      </div>
      <div class="row">
        <span class="muted">${labelText("Date", "កាលបរិច្ឆេទ", locale)}</span>
        <span class="mono">${escapeHtml(order.createdAt)}</span>
      </div>
      <div class="row">
        <span class="muted">${labelText("Channel", "ប្រភព", locale)}</span>
        <span>${escapeHtml(channelLabel)}</span>
      </div>
      <div class="row">
        <span class="muted">${labelText("Customer", "អតិថិជន", locale)}</span>
        <span class="semi">${escapeHtml(order.customerName)}</span>
      </div>
      ${
        order.customerPhone
          ? `<div class="row">
              <span class="muted">${labelText("Phone", "ទូរស័ព្ទ", locale)}</span>
              <span class="mono">${escapeHtml(order.customerPhone)}</span>
            </div>`
          : ""
      }
      ${
        address
          ? `<div class="row" style="align-items:flex-start;">
              <span class="muted" style="flex-shrink:0;">${labelText("Address", "អាសយដ្ឋាន", locale)}</span>
              <span style="text-align:right;">${escapeHtml(address)}</span>
            </div>`
          : ""
      }
      ${
        order.orderNote
          ? `<div class="xs doc-note">
              <span class="bold">${labelText("Note", "ចំណាំ", locale)}:</span> ${escapeHtml(order.orderNote)}
            </div>`
          : ""
      }
    </div>

    <div class="divider"></div>
    ${itemsHtml}
    <div class="divider"></div>

    <div class="small">
      <div class="row">
        <span class="muted">${labelText("Subtotal", "សរុបរង", locale)}</span>
        <span class="mono">${escapeHtml(formatMinor(order.subtotalMinor, order.currency))}</span>
      </div>
      ${
        order.discountMinor > 0
          ? `<div class="row">
              <span class="muted">${labelText("Discount", "បញ្ចុះតម្លៃ", locale)}</span>
              <span class="mono">-${escapeHtml(formatMinor(order.discountMinor, order.currency))}</span>
            </div>`
          : ""
      }
      ${
        order.fulfillmentMode === "pickup"
          ? `<div class="row">
              <span class="muted">${labelText("Fulfillment", "ការទទួលទំនិញ", locale)}</span>
              <span>${labelText("Store pickup", "មកយកនៅហាង", locale)}</span>
            </div>`
          : order.deliveryFeeCollectionMode === "pay_to_courier"
            ? `<div class="row">
                <span class="muted">${labelText("Delivery fee", "ថ្លៃដឹកជញ្ជូន", locale)}</span>
                <span class="mono">${
                  (order.courierPayableFeeMinor ?? 0) > 0
                    ? `${escapeHtml(formatMinor(order.courierPayableFeeMinor ?? 0, order.currency))} (${labelText("Pay courier", "បង់ឱ្យអ្នកដឹក", locale)})`
                    : labelText("Pay courier", "បង់ឱ្យអ្នកដឹក", locale)
                }</span>
              </div>`
            : `<div class="row">
                <span class="muted">${labelText("Delivery fee", "ថ្លៃដឹកជញ្ជូន", locale)}</span>
                <span class="mono">${
                  order.deliveryFeeMinor > 0
                    ? escapeHtml(formatMinor(order.deliveryFeeMinor, order.currency))
                    : labelText("Free", "ឥតគិតថ្លៃ", locale)
                }</span>
              </div>`
      }
      <div class="solid-divider"></div>
      <div class="row bold" style="font-size:${isA4 ? "16px" : "14px"};">
        <span>${labelText("TOTAL", "សរុប", locale)}</span>
        <span class="mono">${escapeHtml(formatMinor(order.totalMinor, order.currency))}</span>
      </div>
      <div class="row xs muted">
        <span>${labelText("Approx. equivalent", "សមមូលប្រហែល", locale)}</span>
        <span class="mono">~${escapeHtml(formatDualCurrencyEquivalent(order.totalMinor, order.currency, rate))}</span>
      </div>
      ${
        (order.paidMinor ?? 0) > 0 && !stamp.isPaid
          ? `<div class="row" style="margin-top:3px;">
              <span class="muted">${labelText("Paid", "បានបង់", locale)}</span>
              <span class="mono">${escapeHtml(formatMinor(order.paidMinor ?? 0, order.currency))}</span>
            </div>
            <div class="row bold">
              <span>${labelText("Balance due", "នៅខ្វះ", locale)}</span>
              <span class="mono">${escapeHtml(formatMinor(balanceDueMinor, order.currency))}</span>
            </div>`
          : ""
      }
      ${
        (order.refundedMinor ?? 0) > 0
          ? `<div class="row" style="margin-top:3px;">
              <span class="muted">${labelText("Refunded", "បានសងវិញ", locale)}</span>
              <span class="mono">-${escapeHtml(formatMinor(order.refundedMinor ?? 0, order.currency))}</span>
            </div>`
          : ""
      }
    </div>

    <div class="divider"></div>

    <div class="small">
      <div class="row">
        <span class="muted">${labelText("Payment", "វិធីទូទាត់", locale)}</span>
        <span>${escapeHtml(order.paymentMethodLabel)}</span>
      </div>
      ${
        paymentRef
          ? `<div class="row">
              <span class="muted">${labelText("Reference", "លេខយោង", locale)}</span>
              <span class="mono">${escapeHtml(paymentRef)}</span>
            </div>`
          : ""
      }
      ${
        kind === "receipt" && settledAt
          ? `<div class="row">
              <span class="muted">${labelText("Settled", "ទូទាត់នៅ", locale)}</span>
              <span class="mono">${escapeHtml(settledAt)}</span>
            </div>`
          : ""
      }
    </div>

    ${
      paymentQrSvg || staticQrSrc
        ? `<div class="center" style="margin-top:8px;">
            <div class="xs bold" style="margin-bottom:4px;">${labelText("Scan to pay", "ស្កេនដើម្បីទូទាត់", locale)}</div>
            ${
              paymentQrSvg
                ? `<div class="qr-frame" style="width:128px;height:128px;">${paymentQrSvg}</div>`
                : `<img src="${escapeHtml(staticQrSrc)}" alt="Payment QR" class="static-qr-img" />`
            }
            ${
              order.qrBankName || order.qrAccountName
                ? `<div class="xs" style="margin-top:4px;">${escapeHtml([order.qrBankName, order.qrAccountName].filter(Boolean).join(" · "))}</div>`
                : ""
            }
            ${
              order.qrInstructions
                ? `<div class="xs muted" style="margin-top:2px;">${escapeHtml(order.qrInstructions)}</div>`
                : ""
            }
          </div>`
        : ""
    }

    ${
      trackingQrSvg
        ? `<div class="center" style="margin-top:8px;">
            <div class="qr-frame" style="width:92px;height:92px;">${trackingQrSvg}</div>
            <div class="xs muted" style="margin-top:3px;">${labelText("Scan to track order", "ស្កេនដើម្បីតាមដានការបញ្ជាទិញ", locale)}</div>
          </div>`
        : ""
    }

    ${
      footerLines.length > 0
        ? `<div class="divider"></div>
          <div class="center xs muted" style="margin-top:4px;">
            ${footerLines.map((line) => `<div>${escapeHtml(line)}</div>`).join("")}
          </div>`
        : ""
    }
  `
}

function buildCounterTicketInnerHtml(
  order: PrintableOrderData,
  locale: PrintLocale
): string {
  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0)
  return `
    <div class="center">
      <div class="bold" style="font-size:15px;">${labelText("COUNTER TICKET", "ប័ណ្ណរៀបចំទំនិញ", locale)}</div>
      <div class="mono bold" style="font-size:20px;margin-top:2px;">#${escapeHtml(order.orderNumber)}</div>
      <div class="xs muted mono">${escapeHtml(order.createdAt)}</div>
    </div>
    <div class="solid-divider"></div>
    <div class="small">
      <div class="bold">${escapeHtml(order.customerName)}</div>
      ${order.customerPhone ? `<div class="mono">${escapeHtml(order.customerPhone)}</div>` : ""}
      ${order.orderNote ? `<div class="ticket-note"><span class="bold">${labelText("Note", "ចំណាំ", locale)}:</span> ${escapeHtml(order.orderNote)}</div>` : ""}
    </div>
    <div class="divider"></div>
    <div>
      ${order.items
        .map(
          (item) => `<div style="margin-bottom:6px;font-size:13.5px;">
            <span class="mono bold">${item.quantity}×</span> <span class="bold">${escapeHtml(item.name)}</span>
            ${
              item.variantTitle || item.sku
                ? `<div class="xs muted" style="padding-left:20px;">${escapeHtml(
                    [item.variantTitle, item.sku ? `SKU: ${item.sku}` : null]
                      .filter(Boolean)
                      .join(" · ")
                  )}</div>`
                : ""
            }
          </div>`
        )
        .join("")}
    </div>
    <div class="solid-divider"></div>
    <div class="row bold">
      <span>${labelText("Total items", "ចំនួនសរុប", locale)}</span>
      <span class="mono">${totalQty}</span>
    </div>
  `
}

function buildPackingSlipInnerHtml(
  order: PrintableOrderData,
  locale: PrintLocale,
  config: StorePrintConfig
): string {
  const address = resolveRecipientAddress(order)
  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0)
  return `
    <div class="row" style="align-items:flex-start;">
      <div>
        <div class="bold" style="font-size:18px;">${escapeHtml(order.storeName)}</div>
        ${order.storeLocation ? `<div class="xs muted">${escapeHtml(order.storeLocation)}</div>` : ""}
        ${order.storePhoneOrHandle ? `<div class="xs muted">${escapeHtml(order.storePhoneOrHandle)}</div>` : ""}
      </div>
      <div style="text-align:right;">
        <div class="stamp">${labelText("PACKING SLIP", "បញ្ជីវេចខ្ចប់", locale)}</div>
        <div class="mono bold" style="font-size:15px;margin-top:4px;">#${escapeHtml(order.orderNumber)}</div>
        <div class="xs muted mono">${escapeHtml(order.createdAt)}</div>
      </div>
    </div>
    <div class="solid-divider"></div>
    <div style="margin-bottom:10px;">
      <div class="xs bold muted">${labelText("SHIP TO", "ផ្ញើទៅ", locale)}</div>
      <div class="bold" style="font-size:14px;">${escapeHtml(order.customerName)}</div>
      ${order.customerPhone ? `<div class="mono">${escapeHtml(order.customerPhone)}</div>` : ""}
      ${address ? `<div>${escapeHtml(address)}</div>` : ""}
      ${order.orderNote ? `<div class="pack-note"><span class="bold">${labelText("Note", "ចំណាំ", locale)}:</span> ${escapeHtml(order.orderNote)}</div>` : ""}
    </div>
    <table class="items table-fixed">
      <thead>
        <tr>
          <th style="width:36px;">[ ]</th>
          <th>${labelText("Item / SKU", "ទំនិញ", locale)}</th>
          <th class="r" style="width:64px;">${labelText("Qty", "ចំនួន", locale)}</th>
        </tr>
      </thead>
      <tbody>
        ${order.items
          .map(
            (item) => `<tr>
              <td class="mono">[ ]</td>
              <td>
                <div class="semi">${escapeHtml(item.name)}</div>
                <div class="xs muted">${escapeHtml(
                  [item.variantTitle, item.sku ? `SKU: ${item.sku}` : null]
                    .filter(Boolean)
                    .join(" · ")
                )}</div>
              </td>
              <td class="r mono bold">${item.quantity}</td>
            </tr>`
          )
          .join("")}
      </tbody>
    </table>
    <div class="row bold" style="margin-top:8px;">
      <span>${labelText("Total units", "ចំនួនសរុប", locale)}</span>
      <span class="mono">${totalQty}</span>
    </div>
    ${
      config.footerTextEn
        ? `<div class="divider"></div><div class="center xs muted">${escapeHtml(config.footerTextEn)}</div>`
        : ""
    }
  `
}

function wrapHtmlDocument(title: string, pageCss: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
${pageCss}
${PRINT_BASE_CSS}
</style>
</head>
<body>${bodyHtml}</body>
</html>`
}

export function buildOrderDocumentHtml(
  order: PrintableOrderData,
  options: RenderDocumentOptions
): string {
  const config: StorePrintConfig = {
    ...defaultPrintConfig(),
    ...(options.config ?? {}),
  }
  const locale = options.locale ?? config.locale
  const hidePrices = options.hidePrices ?? config.hidePricesOnParcelLabel

  if (options.documentType === "parcel_label") {
    const isThermal80 = options.paperSize === "80mm"
    const is4Up = options.paperSize === "a4_4up"
    const effectivePaper: PrintPaperSize = isThermal80
      ? "80mm"
      : is4Up
        ? "a4_4up"
        : "100x150"
    const inner = buildParcelStickerInnerHtml(
      order,
      options.context?.trackingQrSvg ?? null,
      locale,
      hidePrices,
      config,
      is4Up || isThermal80
    )
    const body = is4Up
      ? `<div class="a4-4up-page"><div class="a4-4up-cell">${inner}</div></div>`
      : `<div class="doc-wrap ${isThermal80 ? "doc-80" : "doc-100x150"}">${inner}</div>`
    return wrapHtmlDocument(
      `Parcel #${order.orderNumber}`,
      pageRuleForSize(effectivePaper),
      body
    )
  }

  if (options.documentType === "counter_ticket") {
    return wrapHtmlDocument(
      `Ticket #${order.orderNumber}`,
      pageRuleForSize("80mm"),
      `<div class="doc-wrap doc-80">${buildCounterTicketInnerHtml(order, locale)}</div>`
    )
  }

  if (options.documentType === "packing_slip") {
    return wrapHtmlDocument(
      `Packing #${order.orderNumber}`,
      pageRuleForSize("a4"),
      `<div class="doc-wrap doc-a4">${buildPackingSlipInnerHtml(order, locale, config)}</div>`
    )
  }

  const sizeClass =
    options.paperSize === "58mm"
      ? "doc-58"
      : options.paperSize === "a4"
        ? "doc-a4"
        : "doc-80"
  const inner = buildInvoiceOrReceiptInnerHtml(order, {
    kind: options.documentType,
    paperSize: options.paperSize,
    locale,
    config,
    context: options.context,
  })
  return wrapHtmlDocument(
    `${options.documentType === "invoice" ? "Invoice" : "Receipt"} #${order.orderNumber}`,
    pageRuleForSize(options.paperSize),
    `<div class="doc-wrap ${sizeClass}">${inner}</div>`
  )
}

export function buildBatchParcelLabelsHtml(
  orders: readonly PrintableOrderData[],
  qrByOrderId: ReadonlyMap<string, string | null>,
  size: ParcelLabelSize,
  configOverride?: Partial<StorePrintConfig>,
  options?: { hidePrices?: boolean; locale?: PrintLocale }
): string {
  const config: StorePrintConfig = {
    ...defaultPrintConfig(),
    ...(configOverride ?? {}),
  }
  const locale = options?.locale ?? config.locale
  const hidePrices = options?.hidePrices ?? config.hidePricesOnParcelLabel

  if (size === "a4_4up") {
    const pages: string[] = []
    for (let i = 0; i < orders.length; i += 4) {
      const slice = orders.slice(i, i + 4)
      const isLast = i + 4 >= orders.length
      const cells = slice
        .map((order) => {
          const qr = order.orderId ? (qrByOrderId.get(order.orderId) ?? null) : null
          return `<div class="a4-4up-cell">${buildParcelStickerInnerHtml(
            order,
            qr,
            locale,
            hidePrices,
            config,
            true
          )}</div>`
        })
        .join("")
      pages.push(
        `<div class="a4-4up-page${isLast ? "" : " sheet-break"}">${cells}</div>`
      )
    }
    return wrapHtmlDocument(
      `Parcel stickers (${orders.length})`,
      pageRuleForSize("a4_4up"),
      pages.join("")
    )
  }

  const sizeClass = size === "80mm" ? "doc-80" : "doc-100x150"
  const pages = orders
    .map((order, index) => {
      const isLast = index === orders.length - 1
      const qr = order.orderId ? (qrByOrderId.get(order.orderId) ?? null) : null
      return `<div class="doc-wrap ${sizeClass}${isLast ? "" : " sheet-break"}">${buildParcelStickerInnerHtml(
        order,
        qr,
        locale,
        hidePrices,
        config,
        size === "80mm"
      )}</div>`
    })
    .join("")

  return wrapHtmlDocument(
    `Parcel stickers (${orders.length})`,
    pageRuleForSize(size),
    pages
  )
}

export function buildPrintTestPageHtml(
  storeName: string,
  paperSize: PrintPaperSize,
  configOverride?: Partial<StorePrintConfig>
): string {
  const config: StorePrintConfig = {
    ...defaultPrintConfig(),
    ...(configOverride ?? {}),
  }
  const sampleOrder: PrintableOrderData = {
    orderNumber: "TEST-001",
    createdAt: new Date().toLocaleString(),
    storeName: storeName || "HangBong Store",
    storeLocation: "Phnom Penh, Cambodia",
    storePhoneOrHandle: "@hangbong_store",
    currency: "USD",
    exchangeRateKhr: DEFAULT_USD_TO_KHR_RATE,
    source: "telegram",
    unifiedStatus: "paid",
    paymentStatus: "paid",
    fulfillmentStatus: "preparing",
    paymentMethod: "khqr_dynamic",
    paymentMethodLabel: "Automated Bakong KHQR",
    customerName: "Sokha Chan (សុខា ចាន់)",
    customerPhone: "012 345 678",
    customerAddress: "St 271, Toul Kork, Phnom Penh",
    deliveryZoneName: "Phnom Penh",
    deliveryProviderName: "J&T Express",
    deliveryRateName: "Same-day",
    fulfillmentMode: "delivery",
    deliveryFeeCollectionMode: "included_in_order",
    subtotalMinor: 1500,
    discountMinor: 0,
    deliveryFeeMinor: 150,
    totalMinor: 1650,
    paidMinor: 1650,
    items: [
      {
        id: "test-1",
        name: "Signature Coffee (កាហ្វេ)",
        variantTitle: "Large · Iced",
        sku: "COF-LG",
        quantity: 2,
        unitPriceMinor: 750,
      },
    ],
  }
  const documentType: OrderDocumentType =
    paperSize === "100x150" || paperSize === "a4_4up"
      ? "parcel_label"
      : config.defaultDocumentType
  return buildOrderDocumentHtml(sampleOrder, {
    documentType,
    paperSize,
    locale: config.locale,
    hidePrices: config.hidePricesOnParcelLabel,
    config,
  })
}

export async function printHtmlInHiddenIframe(html: string): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") return
  return new Promise<void>((resolve) => {
    const iframe = document.createElement("iframe")
    iframe.setAttribute("aria-hidden", "true")
    iframe.style.position = "fixed"
    iframe.style.right = "0"
    iframe.style.bottom = "0"
    iframe.style.width = "0"
    iframe.style.height = "0"
    iframe.style.border = "0"
    iframe.style.visibility = "hidden"

    let cleanedUp = false
    const cleanup = () => {
      if (cleanedUp) return
      cleanedUp = true
      window.setTimeout(() => {
        iframe.remove()
      }, 400)
      resolve()
    }

    document.body.appendChild(iframe)
    const doc = iframe.contentDocument
    const win = iframe.contentWindow
    if (!doc || !win) {
      cleanup()
      return
    }

    doc.open()
    doc.write(html)
    doc.close()

    const triggerPrint = () => {
      try {
        win.focus()
        win.onafterprint = cleanup
        win.print()
      } catch {
        cleanup()
        return
      }
      window.setTimeout(cleanup, 1200)
    }

    const images = Array.from(doc.images)
    if (images.length === 0) {
      window.setTimeout(triggerPrint, 80)
      return
    }

    let settled = false
    const runOnce = () => {
      if (settled) return
      settled = true
      window.setTimeout(triggerPrint, 60)
    }
    Promise.all(
      images.map(
        (img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((res) => {
                img.onload = () => res()
                img.onerror = () => res()
              })
      )
    ).then(runOnce)
    window.setTimeout(runOnce, 1200)
  })
}

function loadSvgAsImage(svgMarkup: string): Promise<HTMLImageElement | null> {
  const safe = sanitizeSvgMarkup(svgMarkup)
  if (!safe) return Promise.resolve(null)
  return new Promise((resolve) => {
    const encoded = btoa(unescape(encodeURIComponent(safe)))
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = `data:image/svg+xml;base64,${encoded}`
  })
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const lines: string[] = []
  let current = words[0] ?? ""
  for (let i = 1; i < words.length; i += 1) {
    const next = `${current} ${words[i]}`
    if (ctx.measureText(next).width <= maxWidth) {
      current = next
    } else {
      lines.push(current)
      current = words[i] ?? ""
    }
  }
  lines.push(current)
  return lines
}

export async function renderOrderDocumentPngBlob(
  order: PrintableOrderData,
  options: RenderDocumentOptions
): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("PNG export is only available in the browser")
  }
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => undefined)
  }

  const config: StorePrintConfig = {
    ...defaultPrintConfig(),
    ...(options.config ?? {}),
  }
  const locale = options.locale ?? config.locale
  const hidePrices = options.hidePrices ?? config.hidePricesOnParcelLabel
  const rate = order.exchangeRateKhr ?? DEFAULT_USD_TO_KHR_RATE
  const fontFamily = `'Kantumruy Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
  const monoFamily = `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`

  const qrSvg =
    options.documentType === "invoice"
      ? options.context?.paymentQrSvg ?? null
      : options.documentType === "parcel_label" && hidePrices
        ? null
        : config.showTrackingQr
          ? options.context?.trackingQrSvg ?? null
          : null
  const qrImage = qrSvg ? await loadSvgAsImage(qrSvg) : null

  const width = 760
  const pad = 44
  const contentWidth = width - pad * 2
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = 1800
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas context unavailable")

  const paint = (targetCtx: CanvasRenderingContext2D): number => {
    let y = pad
    targetCtx.fillStyle = "#FFFFFF"
    targetCtx.fillRect(0, 0, width, targetCtx.canvas.height)
    targetCtx.fillStyle = "#0F172A"
    targetCtx.textBaseline = "top"

    const drawDash = () => {
      targetCtx.save()
      targetCtx.strokeStyle = "#CBD5E1"
      targetCtx.lineWidth = 2
      targetCtx.setLineDash([6, 6])
      targetCtx.beginPath()
      targetCtx.moveTo(pad, y)
      targetCtx.lineTo(width - pad, y)
      targetCtx.stroke()
      targetCtx.restore()
      y += 18
    }

    const drawSolid = () => {
      targetCtx.save()
      targetCtx.strokeStyle = "#0F172A"
      targetCtx.lineWidth = 2.5
      targetCtx.beginPath()
      targetCtx.moveTo(pad, y)
      targetCtx.lineTo(width - pad, y)
      targetCtx.stroke()
      targetCtx.restore()
      y += 16
    }

    const drawRow = (
      left: string,
      right: string,
      opts?: { bold?: boolean; size?: number; color?: string; rightMono?: boolean }
    ) => {
      const size = opts?.size ?? 22
      const weight = opts?.bold ? "700" : "400"
      targetCtx.fillStyle = opts?.color ?? "#0F172A"
      targetCtx.font = `${weight} ${size}px ${fontFamily}`
      targetCtx.textAlign = "left"
      targetCtx.fillText(left, pad, y, contentWidth * 0.62)
      targetCtx.font = `${weight} ${size}px ${opts?.rightMono ? monoFamily : fontFamily}`
      targetCtx.textAlign = "right"
      targetCtx.fillText(right, width - pad, y, contentWidth * 0.42)
      targetCtx.textAlign = "left"
      y += Math.round(size * 1.48)
    }

    if (options.documentType === "parcel_label") {
      const riderSummary = resolveOrderRiderSummary(order)
      const riderBox = resolveRiderBoxCopy(riderSummary, order.currency, rate, locale)
      const address = resolveRecipientAddress(order)
      const carrier =
        order.fulfillmentMode === "pickup"
          ? labelText("Store pickup", "មកយកនៅហាង", locale)
          : [order.deliveryProviderName, order.deliveryRateName]
              .filter(Boolean)
              .join(" · ") || labelText("Delivery", "ដឹកជញ្ជូន", locale)

      drawRow(carrier, `#${order.orderNumber}`, {
        bold: true,
        size: 26,
        rightMono: true,
      })
      drawSolid()

      targetCtx.fillStyle = "#475569"
      targetCtx.font = `700 18px ${fontFamily}`
      targetCtx.fillText(labelText("TO / RECIPIENT", "អ្នកទទួល", locale), pad, y)
      y += 28

      targetCtx.fillStyle = "#0F172A"
      targetCtx.font = `700 32px ${fontFamily}`
      targetCtx.fillText(order.customerName, pad, y, contentWidth)
      y += 42

      if (order.customerPhone) {
        targetCtx.font = `700 36px ${monoFamily}`
        targetCtx.fillText(order.customerPhone, pad, y, contentWidth)
        y += 48
      }

      if (address) {
        targetCtx.font = `400 22px ${fontFamily}`
        for (const line of wrapCanvasText(targetCtx, address, contentWidth)) {
          targetCtx.fillText(line, pad, y)
          y += 30
        }
      }

      if (order.orderNote) {
        y += 6
        targetCtx.font = `600 20px ${fontFamily}`
        for (const line of wrapCanvasText(
          targetCtx,
          `${labelText("Note", "ចំណាំ", locale)}: ${order.orderNote}`,
          contentWidth
        )) {
          targetCtx.fillText(line, pad, y)
          y += 28
        }
      }

      y += 12
      const boxHeight = riderBox.subline ? 132 : 104
      targetCtx.fillStyle = riderBox.inverted ? "#0F172A" : "#F8FAFC"
      targetCtx.fillRect(pad, y, contentWidth, boxHeight)
      targetCtx.strokeStyle = "#0F172A"
      targetCtx.lineWidth = 3
      targetCtx.strokeRect(pad, y, contentWidth, boxHeight)

      targetCtx.fillStyle = riderBox.inverted ? "#FFFFFF" : "#0F172A"
      targetCtx.textAlign = "center"
      targetCtx.font = `700 20px ${fontFamily}`
      targetCtx.fillText(riderBox.headline, width / 2, y + 16, contentWidth - 24)
      targetCtx.font = `700 32px ${monoFamily}`
      targetCtx.fillText(riderBox.amountLine, width / 2, y + 48, contentWidth - 24)
      if (riderBox.subline) {
        targetCtx.font = `400 18px ${fontFamily}`
        targetCtx.fillText(riderBox.subline, width / 2, y + 92, contentWidth - 24)
      }
      targetCtx.textAlign = "left"
      y += boxHeight + 20

      targetCtx.fillStyle = "#475569"
      targetCtx.font = `700 18px ${fontFamily}`
      targetCtx.fillText(
        `${labelText("ITEMS", "ទំនិញ", locale)} (${order.items.reduce((s, i) => s + i.quantity, 0)})`,
        pad,
        y
      )
      y += 28

      for (const item of order.items) {
        const right = hidePrices
          ? ""
          : formatMinor(item.unitPriceMinor * item.quantity, order.currency)
        drawRow(`${item.quantity}× ${item.name}`, right, {
          size: 21,
          rightMono: true,
        })
      }

      drawSolid()
      const fromText = [order.storeName, order.storePhoneOrHandle]
        .filter(Boolean)
        .join(" · ")
      targetCtx.fillStyle = "#0F172A"
      targetCtx.font = `600 20px ${fontFamily}`
      targetCtx.fillText(`${labelText("FROM", "អ្នកផ្ញើ", locale)}: ${fromText}`, pad, y, contentWidth)
      y += 30
      if (qrImage) {
        y += 8
        const qrDim = 160
        targetCtx.drawImage(qrImage, Math.round((width - qrDim) / 2), y, qrDim, qrDim)
        y += qrDim + 16
      }
      return y + pad
    }

    const stamp = resolvePaymentStamp(order, locale)
    const docHeading =
      options.documentType === "invoice"
        ? labelText("INVOICE", "វិក្កយបត្រ", locale)
        : labelText("RECEIPT", "បង្កាន់ដៃ", locale)

    targetCtx.textAlign = "center"
    targetCtx.fillStyle = "#0F172A"
    targetCtx.font = `700 32px ${fontFamily}`
    targetCtx.fillText(order.storeName, width / 2, y, contentWidth)
    y += 42
    if (order.storeLocation || order.storePhoneOrHandle) {
      targetCtx.fillStyle = "#475569"
      targetCtx.font = `400 20px ${fontFamily}`
      targetCtx.fillText(
        [order.storeLocation, order.storePhoneOrHandle].filter(Boolean).join(" · "),
        width / 2,
        y,
        contentWidth
      )
      y += 30
    }
    y += 6
    const badgeLabel = `${docHeading} · ${stamp.text}`
    targetCtx.font = `700 20px ${fontFamily}`
    const badgeW = Math.min(contentWidth, targetCtx.measureText(badgeLabel).width + 36)
    targetCtx.strokeStyle = "#0F172A"
    targetCtx.lineWidth = 2.5
    targetCtx.strokeRect(Math.round((width - badgeW) / 2), y, badgeW, 38)
    targetCtx.fillStyle = "#0F172A"
    targetCtx.fillText(badgeLabel, width / 2, y + 8)
    targetCtx.textAlign = "left"
    y += 56

    drawDash()
    drawRow(labelText("Order", "លេខបញ្ជាទិញ", locale), `#${order.orderNumber}`, {
      bold: true,
      rightMono: true,
    })
    drawRow(labelText("Date", "កាលបរិច្ឆេទ", locale), order.createdAt, {
      rightMono: true,
      color: "#334155",
    })
    drawRow(labelText("Customer", "អតិថិជន", locale), order.customerName)
    if (order.customerPhone) {
      drawRow(labelText("Phone", "ទូរស័ព្ទ", locale), order.customerPhone, {
        rightMono: true,
      })
    }

    drawDash()
    for (const item of order.items) {
      drawRow(
        `${item.quantity}× ${item.name}`,
        formatMinor(item.unitPriceMinor * item.quantity, order.currency),
        { bold: true, rightMono: true }
      )
      if (item.variantTitle || item.sku) {
        targetCtx.fillStyle = "#475569"
        targetCtx.font = `400 18px ${fontFamily}`
        targetCtx.fillText(
          [item.variantTitle, item.sku ? `SKU: ${item.sku}` : null]
            .filter(Boolean)
            .join(" · "),
          pad + 16,
          y - 6
        )
        y += 22
      }
    }

    drawDash()
    drawRow(
      labelText("Subtotal", "សរុបរង", locale),
      formatMinor(order.subtotalMinor, order.currency),
      { rightMono: true, color: "#334155" }
    )
    if (order.discountMinor > 0) {
      drawRow(
        labelText("Discount", "បញ្ចុះតម្លៃ", locale),
        `-${formatMinor(order.discountMinor, order.currency)}`,
        { rightMono: true, color: "#334155" }
      )
    }
    drawRow(
      labelText("Delivery fee", "ថ្លៃដឹកជញ្ជូន", locale),
      order.fulfillmentMode === "pickup"
        ? labelText("Store pickup", "មកយកនៅហាង", locale)
        : order.deliveryFeeCollectionMode === "pay_to_courier"
          ? labelText("Pay courier", "បង់ឱ្យអ្នកដឹក", locale)
          : order.deliveryFeeMinor > 0
            ? formatMinor(order.deliveryFeeMinor, order.currency)
            : labelText("Free", "ឥតគិតថ្លៃ", locale),
      { rightMono: true, color: "#334155" }
    )
    drawSolid()
    drawRow(
      labelText("TOTAL", "សរុប", locale),
      formatMinor(order.totalMinor, order.currency),
      { bold: true, size: 28, rightMono: true }
    )
    drawRow(
      labelText("Approx. equivalent", "សមមូលប្រហែល", locale),
      `~${formatDualCurrencyEquivalent(order.totalMinor, order.currency, rate)}`,
      { size: 19, color: "#475569", rightMono: true }
    )
    drawRow(
      labelText("Payment", "វិធីទូទាត់", locale),
      order.paymentMethodLabel,
      { size: 20, color: "#334155" }
    )

    if (qrImage) {
      y += 14
      const qrDim = 210
      const qrX = Math.round((width - qrDim) / 2)
      targetCtx.strokeStyle = "#0F172A"
      targetCtx.lineWidth = 2
      targetCtx.strokeRect(qrX - 10, y - 10, qrDim + 20, qrDim + 20)
      targetCtx.drawImage(qrImage, qrX, y, qrDim, qrDim)
      y += qrDim + 22
      targetCtx.textAlign = "center"
      targetCtx.fillStyle = "#334155"
      targetCtx.font = `600 19px ${fontFamily}`
      targetCtx.fillText(
        options.documentType === "invoice"
          ? labelText("Scan to pay", "ស្កេនដើម្បីទូទាត់", locale)
          : labelText("Scan to track order", "ស្កេនដើម្បីតាមដានការបញ្ជាទិញ", locale),
        width / 2,
        y
      )
      targetCtx.textAlign = "left"
      y += 32
    }

    const footer =
      locale === "km"
        ? config.footerTextKm
        : locale === "both"
          ? [config.footerTextEn, config.footerTextKm].filter(Boolean).join(" · ")
          : config.footerTextEn
    if (footer.trim()) {
      y += 8
      drawDash()
      targetCtx.textAlign = "center"
      targetCtx.fillStyle = "#475569"
      targetCtx.font = `400 18px ${fontFamily}`
      for (const line of wrapCanvasText(targetCtx, footer.trim(), contentWidth)) {
        targetCtx.fillText(line, width / 2, y)
        y += 26
      }
      targetCtx.textAlign = "left"
    }
    return y + pad
  }

  const measuredHeight = Math.max(420, Math.min(2800, paint(ctx)))
  const outCanvas = document.createElement("canvas")
  outCanvas.width = width
  outCanvas.height = measuredHeight
  const outCtx = outCanvas.getContext("2d")
  if (!outCtx) throw new Error("Canvas context unavailable")
  paint(outCtx)

  return new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Could not encode PNG"))
          return
        }
        resolve(blob)
      },
      "image/png",
      1
    )
  })
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const res = typeof reader.result === "string" ? reader.result : ""
      const idx = res.indexOf(",")
      resolve(idx >= 0 ? res.slice(idx + 1) : res)
    }
    reader.onerror = () => reject(new Error("Failed to read PNG blob"))
    reader.readAsDataURL(blob)
  })
}

const DEVICE_AUTO_PRINT_PREFIX = "hb:auto-print-device:"
const CLAIMED_AUTO_PRINT_PREFIX = "hb:auto-print-claimed:"

export function isDeviceAutoPrintEnabled(storeId: string): boolean {
  if (typeof window === "undefined") return true
  try {
    const val = window.localStorage.getItem(`${DEVICE_AUTO_PRINT_PREFIX}${storeId}`)
    if (val === "0" || val === "false") return false
    return true
  } catch {
    return true
  }
}

export function setDeviceAutoPrintEnabled(
  storeId: string,
  enabled: boolean
): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(
      `${DEVICE_AUTO_PRINT_PREFIX}${storeId}`,
      enabled ? "1" : "0"
    )
  } catch {
    // ignore storage quota / private mode
  }
}

export function claimAutoPrintOrder(storeId: string, orderId: string): boolean {
  if (typeof window === "undefined") return false
  const key = `${CLAIMED_AUTO_PRINT_PREFIX}${storeId}`
  const now = Date.now()
  try {
    const raw = window.localStorage.getItem(key)
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {}
    const next: Record<string, number> = {}
    for (const [id, ts] of Object.entries(parsed)) {
      if (typeof ts === "number" && now - ts < 10 * 60_000) {
        next[id] = ts
      }
    }
    if (next[orderId]) return false
    next[orderId] = now
    window.localStorage.setItem(key, JSON.stringify(next))
    return true
  } catch {
    return true
  }
}
