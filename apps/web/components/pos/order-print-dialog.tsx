"use client"

import * as React from "react"
import { PrinterIcon } from "lucide-react"

import { DEFAULT_USD_TO_KHR_RATE, type Currency } from "@hangbong/contracts"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { toast } from "@workspace/ui/components/ui/toast"
import { formatMoney } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

export type PrintTemplateId =
  | "receipt_80mm"
  | "receipt_58mm"
  | "counter_ticket"
  | "packing_slip"

export interface PrintableOrderItem {
  id: string
  name: string
  variantTitle?: string
  sku?: string
  quantity: number
  unitPriceMinor: number
  modifierSummary?: string
}

export interface PrintableOrderData {
  orderNumber: string
  createdAt: string
  storeName: string
  storeLocation?: string
  storePhoneOrHandle?: string
  currency: Currency
  exchangeRateKhr?: number
  source?: "pos" | "telegram"
  statusLabel?: string
  paymentMethodLabel: string
  customerName: string
  customerPhone?: string
  customerAddress?: string
  customerHandle?: string
  orderNote?: string
  cashierName?: string
  promoCode?: string | null
  subtotalMinor: number
  discountMinor: number
  deliveryFeeMinor: number
  courierPayableFeeMinor?: number
  fulfillmentMode?: "delivery" | "pickup"
  deliveryProviderName?: string | null
  deliveryRateName?: string | null
  trackingNumber?: string | null
  totalMinor: number
  tenderedMinor?: number
  changeMinor?: number
  paidMinor?: number
  items: PrintableOrderItem[]
}

export interface OrderPrintDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: PrintableOrderData | null
  defaultTemplate?: PrintTemplateId
  overlayZIndex?: "dialog" | "drawer"
}

export const PRINT_TEMPLATE_OPTIONS: ReadonlyArray<{
  id: PrintTemplateId
  label: string
  description: string
}> = [
  {
    id: "receipt_80mm",
    label: "80mm thermal receipt",
    description: "Standard counter thermal printer width",
  },
  {
    id: "receipt_58mm",
    label: "58mm thermal receipt",
    description: "Compact portable Bluetooth printer width",
  },
  {
    id: "counter_ticket",
    label: "Kitchen/counter ticket",
    description: "Prep & packing checklist without prices",
  },
  {
    id: "packing_slip",
    label: "A5 packing slip",
    description: "Dispatch sheet with shipping details and check boxes",
  },
]

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function formatPrintDate(raw: string): string {
  const parsed = Date.parse(raw)
  if (Number.isNaN(parsed)) return raw
  return new Date(parsed).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function formatKhrEquivalent(
  totalMinor: number,
  currency: Currency,
  exchangeRateKhr: number
): string {
  if (currency === "KHR") {
    return formatMoney(totalMinor, "USD")
  }
  const khr = Math.round((totalMinor / 100) * exchangeRateKhr)
  return `${khr.toLocaleString("en-US")}៛`
}

function buildIsolatedPrintHtml(
  order: PrintableOrderData,
  template: PrintTemplateId
): string {
  const rate = order.exchangeRateKhr ?? DEFAULT_USD_TO_KHR_RATE
  const dateText = formatPrintDate(order.createdAt)
  const totalUnits = order.items.reduce((sum, item) => sum + item.quantity, 0)
  const fmt = (minor: number) => formatMoney(minor, order.currency)

  const pageCss =
    template === "receipt_58mm"
      ? "@page { size: 58mm auto; margin: 3mm; } body { width: 52mm; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 10px; line-height: 1.35; }"
      : template === "packing_slip"
        ? "@page { size: A5 portrait; margin: 10mm; } body { width: 100%; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 12px; line-height: 1.45; }"
        : "@page { size: 80mm auto; margin: 4mm; } body { width: 72mm; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11px; line-height: 1.4; }"

  let bodyHtml: string

  if (template === "counter_ticket") {
    const rows = order.items
      .map((item) => {
        const variant = item.variantTitle
          ? `<div class="muted">${escapeHtml(item.variantTitle)}</div>`
          : ""
        const mods = item.modifierSummary
          ? `<div class="mod">+ ${escapeHtml(item.modifierSummary)}</div>`
          : ""
        return `
          <div class="ticket-row">
            <div class="ticket-qty">${item.quantity}x</div>
            <div class="ticket-main">
              <div class="strong">${escapeHtml(item.name)}</div>
              ${variant}
              ${mods}
            </div>
            <div class="box">[ ]</div>
          </div>
        `
      })
      .join("")

    bodyHtml = `
      <div class="center">
        <div class="title">Counter ticket</div>
        <div class="order-big">#${escapeHtml(order.orderNumber)}</div>
        <div class="muted">${escapeHtml(order.storeName)} · ${escapeHtml(dateText)}</div>
      </div>
      <div class="rule"></div>
      <div class="row"><span>Customer</span><span class="strong">${escapeHtml(order.customerName)}</span></div>
      <div class="row"><span>Channel</span><span>${order.source === "pos" ? "Counter POS" : "Telegram order"}</span></div>
      <div class="row"><span>Total items</span><span class="strong">${totalUnits}</span></div>
      <div class="rule"></div>
      ${rows}
      ${
        order.orderNote
          ? `<div class="rule"></div><div class="strong">Note:</div><div>${escapeHtml(order.orderNote)}</div>`
          : ""
      }
      <div class="rule"></div>
      <div class="center muted">Checked by: ________________</div>
    `
  } else if (template === "packing_slip") {
    const rows = order.items
      .map((item) => {
        const details = [item.variantTitle, item.modifierSummary]
          .filter(Boolean)
          .join(" · ")
        return `
          <tr>
            <td>
              <div class="strong">${escapeHtml(item.name)}</div>
              ${details ? `<div class="muted">${escapeHtml(details)}</div>` : ""}
            </td>
            <td class="mono">${escapeHtml(item.sku || "—")}</td>
            <td class="num strong">${item.quantity}</td>
            <td class="num">[ ]</td>
          </tr>
        `
      })
      .join("")

    const remainingMinor =
      order.paidMinor !== undefined
        ? Math.max(0, order.totalMinor - order.paidMinor)
        : 0

    bodyHtml = `
      <div class="slip-header">
        <div>
          <div class="slip-title">${escapeHtml(order.storeName)}</div>
          ${order.storeLocation ? `<div class="muted">${escapeHtml(order.storeLocation)}</div>` : ""}
          ${order.storePhoneOrHandle ? `<div class="muted">${escapeHtml(order.storePhoneOrHandle)}</div>` : ""}
        </div>
        <div class="right">
          <div class="slip-title">Packing slip</div>
          <div class="mono strong">#${escapeHtml(order.orderNumber)}</div>
          <div class="muted">${escapeHtml(dateText)}</div>
        </div>
      </div>
      <div class="rule-solid"></div>
      <div class="slip-grid">
        <div>
          <div class="muted">Deliver to</div>
          <div class="strong">${escapeHtml(order.customerName)}</div>
          ${order.customerPhone ? `<div>${escapeHtml(order.customerPhone)}</div>` : ""}
          ${order.customerHandle ? `<div>${escapeHtml(order.customerHandle)}</div>` : ""}
          ${order.customerAddress ? `<div>${escapeHtml(order.customerAddress)}</div>` : ""}
        </div>
        <div>
          <div class="muted">Dispatch summary</div>
          <div>Payment: ${escapeHtml(order.paymentMethodLabel)}</div>
          ${order.statusLabel ? `<div>Status: ${escapeHtml(order.statusLabel)}</div>` : ""}
          <div>Total units: ${totalUnits}</div>
          <div>Order total: ${escapeHtml(fmt(order.totalMinor))}</div>
          ${remainingMinor > 0 ? `<div class="strong">Balance due: ${escapeHtml(fmt(remainingMinor))}</div>` : ""}
        </div>
      </div>
      ${
        order.orderNote
          ? `<div class="note-box"><span class="strong">Delivery note:</span> ${escapeHtml(order.orderNote)}</div>`
          : ""
      }
      <table class="slip-table table-fixed">
        <thead>
          <tr>
            <th style="width: 54%;">Item</th>
            <th style="width: 22%;">SKU</th>
            <th class="num" style="width: 12%;">Qty</th>
            <th class="num" style="width: 12%;">Packed</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="slip-footer">
        <div>Packed by: ______________________</div>
        <div>Received by: ______________________</div>
      </div>
    `
  } else {
    const isNarrow = template === "receipt_58mm"
    const rows = order.items
      .map((item) => {
        const lineTotal = fmt(item.unitPriceMinor * item.quantity)
        const variantPart = item.variantTitle ? ` (${item.variantTitle})` : ""
        const modPart = item.modifierSummary
          ? `<div class="muted indent">+ ${escapeHtml(item.modifierSummary)}</div>`
          : ""
        if (isNarrow) {
          return `
            <div class="item">
              <div class="strong">${escapeHtml(item.name)}${escapeHtml(variantPart)}</div>
              ${modPart}
              <div class="row">
                <span class="muted">${item.quantity} x ${escapeHtml(fmt(item.unitPriceMinor))}</span>
                <span class="num">${escapeHtml(lineTotal)}</span>
              </div>
            </div>
          `
        }
        return `
          <div class="item">
            <div class="row">
              <span class="strong">${escapeHtml(item.name)}${escapeHtml(variantPart)}</span>
              <span class="num">${escapeHtml(lineTotal)}</span>
            </div>
            <div class="muted">${item.quantity} x ${escapeHtml(fmt(item.unitPriceMinor))}</div>
            ${modPart}
          </div>
        `
      })
      .join("")

    bodyHtml = `
      <div class="center">
        <div class="title">${escapeHtml(order.storeName)}</div>
        ${order.storeLocation ? `<div class="muted">${escapeHtml(order.storeLocation)}</div>` : ""}
        ${order.storePhoneOrHandle ? `<div class="muted">${escapeHtml(order.storePhoneOrHandle)}</div>` : ""}
      </div>
      <div class="rule"></div>
      <div class="row"><span>Receipt</span><span class="strong">#${escapeHtml(order.orderNumber)}</span></div>
      <div class="row"><span>Date</span><span>${escapeHtml(dateText)}</span></div>
      <div class="row"><span>Customer</span><span>${escapeHtml(order.customerName)}</span></div>
      ${order.cashierName ? `<div class="row"><span>Staff</span><span>${escapeHtml(order.cashierName)}</span></div>` : ""}
      <div class="rule"></div>
      ${rows}
      <div class="rule"></div>
      <div class="row"><span>Subtotal (${totalUnits})</span><span class="num">${escapeHtml(fmt(order.subtotalMinor))}</span></div>
      ${
        order.discountMinor > 0
          ? `<div class="row"><span>Discount${order.promoCode ? ` (${escapeHtml(order.promoCode)})` : ""}</span><span class="num">-${escapeHtml(fmt(order.discountMinor))}</span></div>`
          : ""
      }
      ${
        order.deliveryProviderName || order.fulfillmentMode === "pickup"
          ? `<div class="row"><span>Shipping</span><span>${escapeHtml(
              order.fulfillmentMode === "pickup"
                ? "Store pickup"
                : `${order.deliveryProviderName}${order.deliveryRateName ? ` (${order.deliveryRateName})` : ""}`
            )}</span></div>`
          : ""
      }
      ${
        order.deliveryFeeMinor > 0
          ? `<div class="row"><span>Delivery</span><span class="num">${escapeHtml(fmt(order.deliveryFeeMinor))}</span></div>`
          : ""
      }
      ${
        (order.courierPayableFeeMinor ?? 0) > 0
          ? `<div class="row"><span>Pay to courier</span><span class="num">${escapeHtml(fmt(order.courierPayableFeeMinor ?? 0))}</span></div>`
          : ""
      }
      ${
        order.trackingNumber
          ? `<div class="row"><span>Tracking</span><span>${escapeHtml(order.trackingNumber)}</span></div>`
          : ""
      }
      <div class="rule"></div>
      <div class="row total"><span>Total</span><span class="num">${escapeHtml(fmt(order.totalMinor))}</span></div>
      <div class="row muted"><span>Equivalent (FX ${rate.toLocaleString("en-US")})</span><span class="num">${escapeHtml(formatKhrEquivalent(order.totalMinor, order.currency, rate))}</span></div>
      <div class="rule"></div>
      <div class="row"><span>Payment</span><span>${escapeHtml(order.paymentMethodLabel)}</span></div>
      ${
        order.tenderedMinor !== undefined && order.tenderedMinor > 0
          ? `<div class="row"><span>Tendered</span><span class="num">${escapeHtml(fmt(order.tenderedMinor))}</span></div>`
          : ""
      }
      ${
        order.changeMinor !== undefined && order.changeMinor > 0
          ? `<div class="row"><span>Change</span><span class="num">${escapeHtml(fmt(order.changeMinor))}</span></div>`
          : ""
      }
      ${
        order.paidMinor !== undefined && order.paidMinor > 0 && order.paidMinor < order.totalMinor
          ? `<div class="row"><span>Paid</span><span class="num">${escapeHtml(fmt(order.paidMinor))}</span></div><div class="row strong"><span>Balance due</span><span class="num">${escapeHtml(fmt(order.totalMinor - order.paidMinor))}</span></div>`
          : ""
      }
      <div class="rule"></div>
      <div class="center muted">Thank you for your order.</div>
    `
  }

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Order #${escapeHtml(order.orderNumber)}</title>
    <style>
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; background: white; color: black; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      ${pageCss}
      .center { text-align: center; }
      .right { text-align: right; }
      .strong { font-weight: 500; }
      .muted { opacity: 0.72; }
      .title { font-size: 13px; font-weight: 500; margin-bottom: 2px; }
      .order-big { font-size: 18px; font-weight: 500; margin: 2px 0; }
      .rule { border-top: 1px dashed black; margin: 6px 0; }
      .rule-solid { border-top: 1px solid black; margin: 10px 0; }
      .row { display: flex; justify-content: space-between; gap: 8px; }
      .total { font-size: 13px; font-weight: 500; }
      .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
      .item { margin: 4px 0; }
      .indent { padding-left: 8px; }
      .ticket-row { display: flex; align-items: flex-start; gap: 8px; padding: 5px 0; border-bottom: 1px dotted gray; }
      .ticket-qty { font-size: 14px; font-weight: 500; min-width: 28px; }
      .ticket-main { flex: 1; }
      .mod { padding-left: 4px; }
      .box { font-variant-numeric: tabular-nums; }
      .slip-header { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; }
      .slip-title { font-size: 16px; font-weight: 500; }
      .slip-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 12px; }
      .note-box { border: 1px solid black; padding: 8px; margin-bottom: 12px; }
      .slip-table { width: 100%; table-layout: fixed; border-collapse: collapse; margin-top: 8px; }
      .slip-table th, .slip-table td { border-bottom: 1px solid silver; padding: 6px 4px; text-align: left; vertical-align: top; }
      .slip-table th { border-bottom: 1px solid black; font-weight: 500; }
      .slip-footer { display: flex; justify-content: space-between; gap: 16px; margin-top: 28px; }
    </style>
  </head>
  <body>${bodyHtml}</body>
</html>`
}

function triggerIsolatedPrint(html: string): boolean {
  if (typeof document === "undefined") return false
  try {
    const iframe = document.createElement("iframe")
    iframe.setAttribute("aria-hidden", "true")
    iframe.style.position = "fixed"
    iframe.style.right = "0"
    iframe.style.bottom = "0"
    iframe.style.width = "0"
    iframe.style.height = "0"
    iframe.style.border = "0"
    document.body.appendChild(iframe)

    const cleanup = () => {
      window.setTimeout(() => {
        iframe.remove()
      }, 600)
    }

    const doc = iframe.contentDocument ?? iframe.contentWindow?.document
    if (!doc || !iframe.contentWindow) {
      iframe.remove()
      return false
    }
    doc.open()
    doc.write(html)
    doc.close()

    const win = iframe.contentWindow
    win.onafterprint = cleanup
    window.setTimeout(() => {
      try {
        win.focus()
        win.print()
      } finally {
        cleanup()
      }
    }, 120)
    return true
  } catch {
    const popup = window.open("", "_blank", "width=640,height=800")
    if (!popup) return false
    popup.document.open()
    popup.document.write(html)
    popup.document.close()
    popup.focus()
    popup.print()
    return true
  }
}

export function OrderPrintDialog({
  open,
  onOpenChange,
  order,
  defaultTemplate = "receipt_80mm",
  overlayZIndex = "dialog",
}: OrderPrintDialogProps) {
  const [heldOrder, setHeldOrder] = React.useState<PrintableOrderData | null>(
    order
  )
  if (order !== null && order !== heldOrder) {
    setHeldOrder(order)
  }

  const sessionKey = `${open}:${defaultTemplate}`
  const [templateState, setTemplateState] = React.useState<{
    sessionKey: string
    value: PrintTemplateId
  }>({
    sessionKey,
    value: defaultTemplate,
  })
  const template =
    templateState.sessionKey === sessionKey
      ? templateState.value
      : defaultTemplate
  const setTemplate = (next: PrintTemplateId) => {
    setTemplateState({ sessionKey, value: next })
  }

  const activeOrder = order ?? heldOrder
  const activeTemplateMeta =
    PRINT_TEMPLATE_OPTIONS.find((item) => item.id === template) ??
    PRINT_TEMPLATE_OPTIONS[0]!

  const handlePrint = () => {
    if (!activeOrder) return
    const html = buildIsolatedPrintHtml(activeOrder, template)
    const ok = triggerIsolatedPrint(html)
    if (ok) {
      toast.success({
        heading: `Sent #${activeOrder.orderNumber} to print`,
        description: activeTemplateMeta.label,
      })
    } else {
      toast.warning({
        heading: "Print window blocked",
        description: "Allow print popups in your browser and try again.",
      })
    }
  }

  const rate = activeOrder?.exchangeRateKhr ?? DEFAULT_USD_TO_KHR_RATE
  const totalUnits =
    activeOrder?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0
  const fmt = (minor: number) =>
    activeOrder ? formatMoney(minor, activeOrder.currency) : "$0.00"

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        variant="structured"
        size="lg"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
        overlayZIndex={overlayZIndex}
      >
        <DialogHeader divider>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <DialogTitle className="text-title-mini-medium text-text-primary">
                Print order{" "}
                {activeOrder ? `#${activeOrder.orderNumber}` : ""}
              </DialogTitle>
              <DialogDescription className="text-body-mini-regular text-text-secondary">
                Monochrome print preview with isolated page layout.
              </DialogDescription>
            </div>
            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                size="small"
                aria-label="Print template"
                className="min-w-48 justify-between"
              >
                {activeTemplateMeta.label}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={236}>
                <Dropdown.RadioGroup
                  value={template}
                  onValueChange={(next) => {
                    const matched = PRINT_TEMPLATE_OPTIONS.find(
                      (item) => item.id === next
                    )
                    if (matched) setTemplate(matched.id)
                  }}
                >
                  {PRINT_TEMPLATE_OPTIONS.map((option) => (
                    <Dropdown.RadioItem key={option.id} value={option.id}>
                      {option.label}
                    </Dropdown.RadioItem>
                  ))}
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
          </div>
        </DialogHeader>

        <DialogBody className="bg-bg-secondary">
          {activeOrder ? (
            <div className="flex justify-center py-2">
              <div
                className={cn(
                  "w-full rounded-lg bg-text-white p-5 text-text-black",
                  template === "receipt_58mm"
                    ? "max-w-64 font-mono text-body-micro-regular"
                    : template === "packing_slip"
                      ? "max-w-lg font-sans text-body-mini-regular"
                      : "max-w-sm font-mono text-body-mini-regular"
                )}
              >
                {template === "counter_ticket" ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col items-center gap-0.5 text-center">
                      <span className="text-body-mini-medium">
                        Counter ticket
                      </span>
                      <span className="text-title-small-medium tabular-nums">
                        #{activeOrder.orderNumber}
                      </span>
                      <span className="text-body-micro-regular opacity-75">
                        {activeOrder.storeName} ·{" "}
                        {formatPrintDate(activeOrder.createdAt)}
                      </span>
                    </div>
                    <div className="border-t border-dashed border-text-black" />
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between gap-2">
                        <span>Customer</span>
                        <span className="font-medium">
                          {activeOrder.customerName}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Channel</span>
                        <span>
                          {activeOrder.source === "pos"
                            ? "Counter POS"
                            : "Telegram order"}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Total items</span>
                        <span className="font-medium tabular-nums">
                          {totalUnits}
                        </span>
                      </div>
                    </div>
                    <div className="border-t border-dashed border-text-black" />
                    <div className="flex flex-col divide-y divide-border-gray">
                      {activeOrder.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-start gap-2.5 py-2 first:pt-0 last:pb-0"
                        >
                          <span className="min-w-7 text-body-regular-medium tabular-nums">
                            {item.quantity}x
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="font-medium">{item.name}</p>
                            {item.variantTitle ? (
                              <p className="text-body-micro-regular opacity-75">
                                {item.variantTitle}
                              </p>
                            ) : null}
                            {item.modifierSummary ? (
                              <p className="text-body-micro-regular">
                                + {item.modifierSummary}
                              </p>
                            ) : null}
                          </div>
                          <span className="shrink-0 tabular-nums">[ ]</span>
                        </div>
                      ))}
                    </div>
                    {activeOrder.orderNote ? (
                      <>
                        <div className="border-t border-dashed border-text-black" />
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium">Note</span>
                          <span>{activeOrder.orderNote}</span>
                        </div>
                      </>
                    ) : null}
                    <div className="border-t border-dashed border-text-black" />
                    <div className="text-center text-body-micro-regular opacity-75">
                      Checked by: ________________
                    </div>
                  </div>
                ) : template === "packing_slip" ? (
                  <div className="flex flex-col gap-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-body-regular-medium">
                          {activeOrder.storeName}
                        </span>
                        {activeOrder.storeLocation ? (
                          <span className="text-body-micro-regular opacity-75">
                            {activeOrder.storeLocation}
                          </span>
                        ) : null}
                        {activeOrder.storePhoneOrHandle ? (
                          <span className="text-body-micro-regular opacity-75">
                            {activeOrder.storePhoneOrHandle}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-col items-end gap-0.5 text-right">
                        <span className="text-body-regular-medium">
                          Packing slip
                        </span>
                        <span className="font-mono font-medium tabular-nums">
                          #{activeOrder.orderNumber}
                        </span>
                        <span className="text-body-micro-regular opacity-75">
                          {formatPrintDate(activeOrder.createdAt)}
                        </span>
                      </div>
                    </div>

                    <div className="border-t border-text-black" />

                    <div className="grid grid-cols-2 gap-4">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-body-micro-regular opacity-70">
                          Deliver to
                        </span>
                        <span className="font-medium">
                          {activeOrder.customerName}
                        </span>
                        {activeOrder.customerPhone ? (
                          <span className="tabular-nums">
                            {activeOrder.customerPhone}
                          </span>
                        ) : null}
                        {activeOrder.customerHandle ? (
                          <span>{activeOrder.customerHandle}</span>
                        ) : null}
                        {activeOrder.customerAddress ? (
                          <span>{activeOrder.customerAddress}</span>
                        ) : null}
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <span className="text-body-micro-regular opacity-70">
                          Dispatch summary
                        </span>
                        <span>Payment: {activeOrder.paymentMethodLabel}</span>
                        {activeOrder.statusLabel ? (
                          <span>Status: {activeOrder.statusLabel}</span>
                        ) : null}
                        <span className="tabular-nums">
                          Total units: {totalUnits}
                        </span>
                        <span className="font-medium tabular-nums">
                          Total: {fmt(activeOrder.totalMinor)}
                        </span>
                      </div>
                    </div>

                    {activeOrder.orderNote ? (
                      <div className="border border-text-black p-2.5 text-body-micro-regular">
                        <span className="font-medium">Delivery note: </span>
                        {activeOrder.orderNote}
                      </div>
                    ) : null}

                    <table className="w-full table-fixed border-collapse text-left">
                      <thead>
                        <tr className="border-b border-text-black text-body-micro-medium">
                          <th className="w-[52%] py-1.5 pr-2 font-medium">
                            Item
                          </th>
                          <th className="w-[24%] py-1.5 pr-2 font-medium">
                            SKU
                          </th>
                          <th className="w-[12%] py-1.5 text-right font-medium">
                            Qty
                          </th>
                          <th className="w-[12%] py-1.5 text-right font-medium">
                            Check
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-gray">
                        {activeOrder.items.map((item) => (
                          <tr key={item.id}>
                            <td className="py-2 pr-2">
                              <p className="truncate font-medium">
                                {item.name}
                              </p>
                              {item.variantTitle || item.modifierSummary ? (
                                <p className="truncate text-body-micro-regular opacity-75">
                                  {[item.variantTitle, item.modifierSummary]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              ) : null}
                            </td>
                            <td className="truncate py-2 pr-2 font-mono text-body-micro-regular">
                              {item.sku || "—"}
                            </td>
                            <td className="py-2 text-right font-medium tabular-nums">
                              {item.quantity}
                            </td>
                            <td className="py-2 text-right font-mono">[ ]</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    <div className="flex justify-between gap-4 pt-4 text-body-micro-regular">
                      <span>Packed by: ______________</span>
                      <span>Received by: ______________</span>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-col items-center gap-0.5 text-center">
                      <span className="text-body-regular-medium">
                        {activeOrder.storeName}
                      </span>
                      {activeOrder.storeLocation ? (
                        <span className="opacity-75">
                          {activeOrder.storeLocation}
                        </span>
                      ) : null}
                      {activeOrder.storePhoneOrHandle ? (
                        <span className="opacity-75">
                          {activeOrder.storePhoneOrHandle}
                        </span>
                      ) : null}
                    </div>

                    <div className="border-t border-dashed border-text-black" />

                    <div className="flex flex-col gap-0.5">
                      <div className="flex justify-between gap-2">
                        <span>Receipt</span>
                        <span className="font-medium tabular-nums">
                          #{activeOrder.orderNumber}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Date</span>
                        <span className="tabular-nums">
                          {formatPrintDate(activeOrder.createdAt)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Customer</span>
                        <span className="truncate">
                          {activeOrder.customerName}
                        </span>
                      </div>
                      {activeOrder.cashierName ? (
                        <div className="flex justify-between gap-2">
                          <span>Staff</span>
                          <span className="truncate">
                            {activeOrder.cashierName}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="border-t border-dashed border-text-black" />

                    <div className="flex flex-col gap-2">
                      {activeOrder.items.map((item) => (
                        <div key={item.id} className="flex flex-col gap-0.5">
                          <div className="flex justify-between gap-2">
                            <span className="min-w-0 flex-1 font-medium">
                              {item.name}
                              {item.variantTitle
                                ? ` (${item.variantTitle})`
                                : ""}
                            </span>
                            {template === "receipt_80mm" ? (
                              <span className="shrink-0 tabular-nums">
                                {fmt(item.unitPriceMinor * item.quantity)}
                              </span>
                            ) : null}
                          </div>
                          {item.modifierSummary ? (
                            <span className="pl-2 opacity-75">
                              + {item.modifierSummary}
                            </span>
                          ) : null}
                          <div className="flex justify-between gap-2 opacity-75">
                            <span className="tabular-nums">
                              {item.quantity} × {fmt(item.unitPriceMinor)}
                            </span>
                            {template === "receipt_58mm" ? (
                              <span className="shrink-0 font-medium opacity-100 tabular-nums">
                                {fmt(item.unitPriceMinor * item.quantity)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-dashed border-text-black" />

                    <div className="flex flex-col gap-0.5">
                      <div className="flex justify-between gap-2">
                        <span>Subtotal ({totalUnits})</span>
                        <span className="tabular-nums">
                          {fmt(activeOrder.subtotalMinor)}
                        </span>
                      </div>
                      {activeOrder.discountMinor > 0 ? (
                        <div className="flex justify-between gap-2">
                          <span>
                            Discount
                            {activeOrder.promoCode
                              ? ` (${activeOrder.promoCode})`
                              : ""}
                          </span>
                          <span className="tabular-nums">
                            -{fmt(activeOrder.discountMinor)}
                          </span>
                        </div>
                      ) : null}
                      {activeOrder.deliveryFeeMinor > 0 ? (
                        <div className="flex justify-between gap-2">
                          <span>
                            Delivery
                            {activeOrder.deliveryProviderName
                              ? ` (${activeOrder.deliveryProviderName})`
                              : ""}
                          </span>
                          <span className="tabular-nums">
                            {fmt(activeOrder.deliveryFeeMinor)}
                          </span>
                        </div>
                      ) : null}
                      {(activeOrder.courierPayableFeeMinor ?? 0) > 0 ? (
                        <div className="flex justify-between gap-2">
                          <span>Pay to courier</span>
                          <span className="tabular-nums">
                            {fmt(activeOrder.courierPayableFeeMinor ?? 0)}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="border-t border-dashed border-text-black" />

                    <div className="flex flex-col gap-0.5">
                      <div className="flex justify-between gap-2 text-body-regular-medium">
                        <span>Total</span>
                        <span className="tabular-nums">
                          {fmt(activeOrder.totalMinor)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2 opacity-75">
                        <span>FX {rate.toLocaleString("en-US")}</span>
                        <span className="tabular-nums">
                          {formatKhrEquivalent(
                            activeOrder.totalMinor,
                            activeOrder.currency,
                            rate
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="border-t border-dashed border-text-black" />

                    <div className="flex flex-col gap-0.5">
                      <div className="flex justify-between gap-2">
                        <span>Payment</span>
                        <span>{activeOrder.paymentMethodLabel}</span>
                      </div>
                      {activeOrder.tenderedMinor !== undefined &&
                      activeOrder.tenderedMinor > 0 ? (
                        <div className="flex justify-between gap-2">
                          <span>Tendered</span>
                          <span className="tabular-nums">
                            {fmt(activeOrder.tenderedMinor)}
                          </span>
                        </div>
                      ) : null}
                      {activeOrder.changeMinor !== undefined &&
                      activeOrder.changeMinor > 0 ? (
                        <div className="flex justify-between gap-2">
                          <span>Change</span>
                          <span className="tabular-nums">
                            {fmt(activeOrder.changeMinor)}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="border-t border-dashed border-text-black" />
                    <p className="text-center opacity-75">
                      Thank you for your order.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </DialogBody>

        <DialogFooter divider>
          <Button
            type="button"
            mode="secondary"
            size="small"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          <Button
            type="button"
            mode="primary"
            size="small"
            iconStart={<PrinterIcon aria-hidden="true" />}
            disabled={!activeOrder}
            onClick={handlePrint}
          >
            Print {activeTemplateMeta.label.toLowerCase()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
