"use client"

import * as React from "react"
import {
  DEFAULT_USD_TO_KHR_RATE,
  defaultPrintConfig,
  formatDualCurrencyEquivalent,
  formatMinor,
  type OrderDocumentType,
  type PrintLocale,
  type PrintPaperSize,
  type StorePrintConfig,
} from "@hangbong/contracts"
import {
  DownloadIcon,
  EllipsisIcon,
  PrinterIcon,
  SendIcon,
  Share2Icon,
  CopyIcon,
} from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { toast } from "@workspace/ui/components/ui/toast"
import { Tooltip } from "@workspace/ui/components/ui/tooltip"
import {
  useMarkOrdersPrinted,
  useOrderDocumentContext,
  useSendOrderDocument,
} from "@/hooks"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  blobToBase64,
  buildOrderDocumentHtml,
  printHtmlInHiddenIframe,
  renderOrderDocumentPngBlob,
  resolveOrderRiderSummary,
  resolvePaymentStamp,
  resolveRecipientAddress,
  resolveRiderBoxCopy,
  sanitizeSvgMarkup,
  type PrintDocumentMode,
  type PrintableOrderData,
} from "@/lib/order-documents"
import { cn } from "@/lib/utils"

export type { PrintableOrderData }

export type PrintTemplateId =
  | "receipt_80mm"
  | "receipt_58mm"
  | "invoice_80mm"
  | "invoice_a4"
  | "parcel_100x150"
  | "parcel_80mm"
  | "parcel_a4_4up"
  | "counter_ticket"
  | "packing_slip"

export const PRINT_TEMPLATE_OPTIONS: ReadonlyArray<{
  id: PrintTemplateId
  label: string
  documentType: PrintDocumentMode
  paperSize: PrintPaperSize
}> = [
  {
    id: "receipt_80mm",
    label: "Receipt (80mm thermal)",
    documentType: "receipt",
    paperSize: "80mm",
  },
  {
    id: "parcel_100x150",
    label: "Parcel sticker (100×150mm)",
    documentType: "parcel_label",
    paperSize: "100x150",
  },
  {
    id: "invoice_80mm",
    label: "Invoice (80mm / A4)",
    documentType: "invoice",
    paperSize: "80mm",
  },
  {
    id: "counter_ticket",
    label: "Counter ticket (80mm)",
    documentType: "counter_ticket",
    paperSize: "80mm",
  },
  {
    id: "packing_slip",
    label: "Packing slip (A4)",
    documentType: "packing_slip",
    paperSize: "a4",
  },
]

const DOCUMENT_TABS: ReadonlyArray<{ id: PrintDocumentMode; label: string }> = [
  { id: "receipt", label: "Receipt" },
  { id: "parcel_label", label: "Parcel sticker" },
  { id: "invoice", label: "Invoice" },
  { id: "counter_ticket", label: "Counter ticket" },
  { id: "packing_slip", label: "Packing slip" },
]

const PAPER_SIZES_BY_DOC: Record<
  PrintDocumentMode,
  ReadonlyArray<{ id: PrintPaperSize; label: string }>
> = {
  receipt: [
    { id: "80mm", label: "80mm thermal" },
    { id: "58mm", label: "58mm thermal" },
    { id: "a4", label: "A4 sheet" },
  ],
  invoice: [
    { id: "80mm", label: "80mm thermal" },
    { id: "58mm", label: "58mm thermal" },
    { id: "a4", label: "A4 sheet" },
  ],
  parcel_label: [
    { id: "100x150", label: "100×150mm sticker" },
    { id: "80mm", label: "80mm thermal" },
    { id: "a4_4up", label: "A4 (4-up sheet)" },
  ],
  counter_ticket: [{ id: "80mm", label: "80mm thermal" }],
  packing_slip: [{ id: "a4", label: "A4 sheet" }],
}

const LOCALE_LABELS: Record<PrintLocale, string> = {
  en: "English",
  km: "Khmer",
  both: "Bilingual (EN + KM)",
}

function templateToSelection(
  template: PrintTemplateId,
  config: StorePrintConfig
): { doc: PrintDocumentMode; paper: PrintPaperSize } {
  switch (template) {
    case "receipt_58mm":
      return { doc: "receipt", paper: "58mm" }
    case "receipt_80mm":
      return {
        doc: "receipt",
        paper:
          config.defaultPaperSize === "58mm" || config.defaultPaperSize === "a4"
            ? config.defaultPaperSize
            : "80mm",
      }
    case "invoice_80mm":
      return {
        doc: "invoice",
        paper:
          config.defaultPaperSize === "58mm" || config.defaultPaperSize === "a4"
            ? config.defaultPaperSize
            : "80mm",
      }
    case "invoice_a4":
      return { doc: "invoice", paper: "a4" }
    case "parcel_100x150":
      return { doc: "parcel_label", paper: config.defaultParcelLabelSize }
    case "parcel_80mm":
      return { doc: "parcel_label", paper: "80mm" }
    case "parcel_a4_4up":
      return { doc: "parcel_label", paper: "a4_4up" }
    case "counter_ticket":
      return { doc: "counter_ticket", paper: "80mm" }
    case "packing_slip":
      return { doc: "packing_slip", paper: "a4" }
  }
}

function svgToDataUrl(svgMarkup: string | null | undefined): string | null {
  const safe = sanitizeSvgMarkup(svgMarkup)
  if (!safe) return null
  if (typeof window === "undefined") return null
  try {
    return `data:image/svg+xml;base64,${window.btoa(unescape(encodeURIComponent(safe)))}`
  } catch {
    return null
  }
}

export interface OrderPrintDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: PrintableOrderData | null
  storeId?: string
  printConfig?: StorePrintConfig
  defaultTemplate?: PrintTemplateId
  canMarkPrinted?: boolean
  canSendToChat?: boolean
  overlayZIndex?: React.ComponentProps<typeof DialogContent>["overlayZIndex"]
}

export function OrderPrintDialog({
  open,
  onOpenChange,
  order,
  storeId,
  printConfig,
  defaultTemplate = "receipt_80mm",
  canMarkPrinted = false,
  canSendToChat = false,
  overlayZIndex,
}: OrderPrintDialogProps) {
  const impersonation = useImpersonationSession()
  const effectiveConfig = React.useMemo(
    () => ({ ...defaultPrintConfig(), ...(printConfig ?? {}) }),
    [printConfig]
  )

  const [heldOrder, setHeldOrder] = React.useState<PrintableOrderData | null>(
    order
  )
  if (order && order !== heldOrder) {
    setHeldOrder(order)
  }

  const activeOrder = order ?? heldOrder
  const sessionKey = `${open ? "open" : "closed"}:${activeOrder?.orderId ?? activeOrder?.orderNumber ?? ""}:${defaultTemplate}`
  const initialSelection = templateToSelection(defaultTemplate, effectiveConfig)

  const [lastSessionKey, setLastSessionKey] = React.useState<string>("")
  const [docType, setDocType] = React.useState<PrintDocumentMode>(
    initialSelection.doc
  )
  const [paperSize, setPaperSize] = React.useState<PrintPaperSize>(
    initialSelection.paper
  )
  const [locale, setLocale] = React.useState<PrintLocale>(
    effectiveConfig.locale
  )
  const [hidePrices, setHidePrices] = React.useState<boolean>(
    effectiveConfig.hidePricesOnParcelLabel
  )
  const [exportingPng, setExportingPng] = React.useState(false)
  const [sendingChat, setSendingChat] = React.useState(false)
  const [printing, setPrinting] = React.useState(false)

  if (open && sessionKey !== lastSessionKey) {
    setLastSessionKey(sessionKey)
    const next = templateToSelection(defaultTemplate, effectiveConfig)
    setDocType(next.doc)
    setPaperSize(next.paper)
    setLocale(effectiveConfig.locale)
    setHidePrices(effectiveConfig.hidePricesOnParcelLabel)
  }

  const contextQuery = useOrderDocumentContext(
    storeId,
    activeOrder?.orderId,
    {
      enabled: Boolean(open && storeId && activeOrder?.orderId),
      impersonationSessionId: impersonation?.id,
    }
  )
  const markPrinted = useMarkOrdersPrinted(storeId, {
    impersonationSessionId: impersonation?.id,
  })
  const sendToChat = useSendOrderDocument(storeId, {
    impersonationSessionId: impersonation?.id,
  })

  const handleDocTypeChange = (next: PrintDocumentMode) => {
    setDocType(next)
    const allowed = PAPER_SIZES_BY_DOC[next]
    if (!allowed.some((item) => item.id === paperSize)) {
      setPaperSize(
        next === "parcel_label"
          ? effectiveConfig.defaultParcelLabelSize
          : (allowed[0]?.id ?? "80mm")
      )
    }
  }

  const renderOptions = React.useMemo(
    () => ({
      documentType: docType,
      paperSize,
      locale,
      hidePrices,
      config: effectiveConfig,
      context: contextQuery.data ?? null,
    }),
    [contextQuery.data, docType, effectiveConfig, hidePrices, locale, paperSize]
  )

  const handlePrint = async () => {
    if (!activeOrder || printing) return
    setPrinting(true)
    try {
      const html = buildOrderDocumentHtml(activeOrder, renderOptions)
      await printHtmlInHiddenIframe(html)
      if (
        canMarkPrinted &&
        !impersonation &&
        storeId &&
        activeOrder.orderId &&
        (docType === "invoice" ||
          docType === "receipt" ||
          docType === "parcel_label")
      ) {
        void markPrinted.mutate({
          orderIds: [activeOrder.orderId],
          documentType: docType as OrderDocumentType,
        })
      }
      toast.success({
        heading: `Sent #${activeOrder.orderNumber} to print`,
      })
    } finally {
      setPrinting(false)
    }
  }

  const handleDownloadPng = async () => {
    if (!activeOrder || exportingPng) return
    setExportingPng(true)
    try {
      const blob = await renderOrderDocumentPngBlob(activeOrder, renderOptions)
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = `hangbong-${docType}-${activeOrder.orderNumber}.png`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
      toast.success({ heading: "Saved PNG image" })
    } catch {
      toast.warning({ heading: "Could not export PNG" })
    } finally {
      setExportingPng(false)
    }
  }

  const handleSendToChat = async () => {
    if (!activeOrder?.orderId || sendingChat) return
    if (docType !== "invoice" && docType !== "receipt") return
    setSendingChat(true)
    try {
      const blob = await renderOrderDocumentPngBlob(activeOrder, renderOptions)
      const imageBase64 = await blobToBase64(blob)
      const res = await sendToChat.mutate({
        orderId: activeOrder.orderId,
        documentType: docType,
        imageBase64,
        contentType: "image/png",
        conversationId: contextQuery.data?.activeConversationId ?? undefined,
      })
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      toast.success({
        heading: `Sent ${docType} to customer chat`,
      })
    } catch {
      toast.warning({ heading: "Could not send document to chat" })
    } finally {
      setSendingChat(false)
    }
  }

  const handleNativeShare = async () => {
    if (!activeOrder || typeof navigator === "undefined" || !navigator.share) {
      return
    }
    try {
      const blob = await renderOrderDocumentPngBlob(activeOrder, renderOptions)
      const file = new File(
        [blob],
        `hangbong-${docType}-${activeOrder.orderNumber}.png`,
        { type: "image/png" }
      )
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `Order #${activeOrder.orderNumber}`,
          files: [file],
        })
        return
      }
      const trackingUrl = contextQuery.data?.trackingUrl
      if (trackingUrl) {
        await navigator.share({
          title: `Order #${activeOrder.orderNumber}`,
          url: trackingUrl,
        })
      }
    } catch {
      // User dismissed share sheet
    }
  }

  const handleCopyTrackingLink = () => {
    const url =
      contextQuery.data?.trackingUrl ??
      (activeOrder?.trackingToken && typeof window !== "undefined"
        ? `${window.location.origin}/track/${encodeURIComponent(activeOrder.trackingToken)}`
        : null)
    if (!url || typeof navigator === "undefined" || !navigator.clipboard) return
    void navigator.clipboard.writeText(url).then(() => {
      toast.success({ heading: "Tracking link copied" })
    })
  }

  const allowedPaperSizes = PAPER_SIZES_BY_DOC[docType]
  const activePaperLabel =
    allowedPaperSizes.find((s) => s.id === paperSize)?.label ?? paperSize

  const riderSummary = activeOrder ? resolveOrderRiderSummary(activeOrder) : null
  const stamp = activeOrder ? resolvePaymentStamp(activeOrder, locale) : null
  const rate = activeOrder?.exchangeRateKhr ?? DEFAULT_USD_TO_KHR_RATE
  const riderBox =
    activeOrder && riderSummary
      ? resolveRiderBoxCopy(riderSummary, activeOrder.currency, rate, locale)
      : null

  const warningText =
    docType === "parcel_label" && riderSummary?.isWarningOrder
      ? riderSummary.warningReason
      : docType === "receipt" && stamp && !stamp.isPaid
        ? "This order is not fully paid yet. Receipt status reflects current unpaid state."
        : null

  const trackingQrDataUrl = svgToDataUrl(contextQuery.data?.trackingQrSvg)
  const paymentQrDataUrl = svgToDataUrl(contextQuery.data?.paymentQrSvg)
  const canSendCurrentDoc =
    (docType === "invoice" || docType === "receipt") &&
    canSendToChat &&
    !impersonation &&
    Boolean(activeOrder?.orderId)
  const chatEnabled = Boolean(canSendCurrentDoc && contextQuery.data?.canSendToChat)
  const chatDisabledTooltip = !canSendCurrentDoc
    ? "Switch to Invoice or Receipt to send to customer chat"
    : contextQuery.loading
      ? "Checking customer chat availability"
      : (contextQuery.data?.chatUnavailableReason ?? "Customer chat unavailable")

  const canShare =
    typeof navigator !== "undefined" && typeof navigator.share === "function"
  const hasTrackingLink = Boolean(
    contextQuery.data?.trackingUrl || activeOrder?.trackingToken
  )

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
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <DialogTitle className="text-title-mini-medium text-text-primary">
                Order documents{" "}
                {activeOrder ? `#${activeOrder.orderNumber}` : ""}
              </DialogTitle>
              <DialogDescription className="text-body-mini-regular text-text-secondary">
                Preview, print, export PNG, or send directly to customer chat.
              </DialogDescription>
            </div>
            <DialogCloseButton />
          </div>

          <div className="mt-3 flex flex-col gap-2.5">
            <Tabs.Root
              value={docType}
              onValueChange={(next) =>
                handleDocTypeChange(next as PrintDocumentMode)
              }
            >
              <Tabs.List variant="line" size="small" divider="bottom">
                {DOCUMENT_TABS.map((tab) => (
                  <Tabs.Trigger key={tab.id} value={tab.id}>
                    {tab.label}
                  </Tabs.Trigger>
                ))}
              </Tabs.List>
            </Tabs.Root>

            <div className="flex flex-wrap items-center gap-2">
              {allowedPaperSizes.length > 1 ? (
                <Dropdown.Root>
                  <Dropdown.Trigger
                    buttonWithChevron
                    mode="secondary"
                    size="small"
                    aria-label="Paper size"
                  >
                    {activePaperLabel}
                  </Dropdown.Trigger>
                  <Dropdown.Content align="start" size={200}>
                    <Dropdown.Label>Paper size</Dropdown.Label>
                    <Dropdown.RadioGroup
                      value={paperSize}
                      onValueChange={(val) =>
                        setPaperSize(val as PrintPaperSize)
                      }
                    >
                      {allowedPaperSizes.map((item) => (
                        <Dropdown.RadioItem key={item.id} value={item.id}>
                          {item.label}
                        </Dropdown.RadioItem>
                      ))}
                    </Dropdown.RadioGroup>
                  </Dropdown.Content>
                </Dropdown.Root>
              ) : null}

              <Dropdown.Root>
                <Dropdown.Trigger
                  buttonWithChevron
                  mode="secondary"
                  size="small"
                  aria-label="Document language"
                >
                  {LOCALE_LABELS[locale]}
                </Dropdown.Trigger>
                <Dropdown.Content align="start" size={200}>
                  <Dropdown.Label>Document language</Dropdown.Label>
                  <Dropdown.RadioGroup
                    value={locale}
                    onValueChange={(val) => setLocale(val as PrintLocale)}
                  >
                    <Dropdown.RadioItem value="en">English</Dropdown.RadioItem>
                    <Dropdown.RadioItem value="km">Khmer</Dropdown.RadioItem>
                    <Dropdown.RadioItem value="both">
                      Bilingual (EN + KM)
                    </Dropdown.RadioItem>
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>

              {docType === "parcel_label" ? (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border-gray bg-bg-primary px-2.5 py-1 text-body-mini-medium text-text-secondary">
                  <Switch
                    checked={hidePrices}
                    onCheckedChange={setHidePrices}
                    aria-label="Hide item prices"
                  />
                  <span>Hide prices</span>
                </label>
              ) : null}
            </div>
          </div>
        </DialogHeader>

        <DialogBody className="flex flex-col gap-3 bg-bg-secondary">
          {warningText ? (
            <div className="rounded-lg border border-amber-border bg-amber-muted-fill px-3 py-2 text-body-mini-medium text-amber-emphasis">
              {warningText}
            </div>
          ) : null}

          {activeOrder ? (
            <div className="flex justify-center py-1">
              <div
                className={cn(
                  "w-full rounded-lg border border-border-gray bg-text-white p-5 text-text-black",
                  paperSize === "58mm"
                    ? "max-w-64 font-mono text-body-micro-regular"
                    : paperSize === "a4" || docType === "packing_slip"
                      ? "max-w-lg text-body-mini-regular"
                      : "max-w-sm text-body-mini-regular"
                )}
              >
                {docType === "parcel_label" && riderBox ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2 border-b-2 border-text-black pb-2">
                      <div className="min-w-0">
                        <div className="text-body-small-medium">
                          {activeOrder.fulfillmentMode === "pickup"
                            ? "Store pickup"
                            : [
                                activeOrder.deliveryProviderName,
                                activeOrder.deliveryRateName,
                              ]
                                .filter(Boolean)
                                .join(" · ") || "Delivery"}
                        </div>
                        {activeOrder.trackingNumber ? (
                          <div className="font-mono text-body-micro-regular opacity-80">
                            Tracking: {activeOrder.trackingNumber}
                          </div>
                        ) : null}
                      </div>
                      <div className="shrink-0 font-mono text-body-regular-medium tabular-nums">
                        #{activeOrder.orderNumber}
                      </div>
                    </div>

                    <div className="flex flex-col gap-0.5">
                      <span className="text-body-micro-medium opacity-70">
                        Recipient
                      </span>
                      <span className="text-title-mini-medium">
                        {activeOrder.customerName}
                      </span>
                      {activeOrder.customerPhone ? (
                        <span className="font-mono text-title-mini-medium tabular-nums">
                          {activeOrder.customerPhone}
                        </span>
                      ) : null}
                      {resolveRecipientAddress(activeOrder) ? (
                        <span className="text-body-mini-regular">
                          {resolveRecipientAddress(activeOrder)}
                        </span>
                      ) : null}
                      {activeOrder.orderNote ? (
                        <span className="mt-1 rounded border border-text-black px-2 py-1 text-body-micro-regular">
                          Note: {activeOrder.orderNote}
                        </span>
                      ) : null}
                    </div>

                    <div
                      className={cn(
                        "rounded border-2 border-text-black px-3 py-2.5 text-center",
                        riderBox.inverted
                          ? "bg-text-black text-text-white"
                          : "bg-text-white text-text-black"
                      )}
                    >
                      <div className="text-body-micro-medium">
                        {riderBox.headline}
                      </div>
                      <div className="mt-0.5 font-mono text-title-mini-medium tabular-nums">
                        {riderBox.amountLine}
                      </div>
                      {riderBox.subline ? (
                        <div className="mt-0.5 text-body-micro-regular opacity-90">
                          {riderBox.subline}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-col gap-1 border-t border-dashed border-text-black pt-2">
                      <div className="flex items-center justify-between text-body-micro-medium opacity-75">
                        <span>
                          Items (
                          {activeOrder.items.reduce(
                            (sum, item) => sum + item.quantity,
                            0
                          )}
                          )
                        </span>
                        {hidePrices ? <span>Prices hidden</span> : null}
                      </div>
                      {activeOrder.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-baseline justify-between gap-2 text-body-mini-regular"
                        >
                          <span className="min-w-0 truncate">
                            <span className="font-mono font-medium">
                              {item.quantity}×
                            </span>{" "}
                            {item.name}
                            {item.variantTitle ? ` (${item.variantTitle})` : ""}
                            {item.sku ? ` · ${item.sku}` : ""}
                          </span>
                          {!hidePrices ? (
                            <span className="shrink-0 font-mono tabular-nums">
                              {formatMinor(
                                item.unitPriceMinor * item.quantity,
                                activeOrder.currency
                              )}
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-end justify-between gap-3 border-t border-text-black pt-2">
                      <div className="min-w-0 text-body-micro-regular">
                        <div className="opacity-70">From</div>
                        <div className="text-body-mini-medium">
                          {activeOrder.storeName}
                        </div>
                        {activeOrder.storePhoneOrHandle ? (
                          <div>{activeOrder.storePhoneOrHandle}</div>
                        ) : null}
                        {activeOrder.storeLocation ? (
                          <div className="opacity-75">
                            {activeOrder.storeLocation}
                          </div>
                        ) : null}
                      </div>
                      {effectiveConfig.showTrackingQr &&
                      !hidePrices &&
                      trackingQrDataUrl ? (
                        <div className="flex shrink-0 flex-col items-center gap-0.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={trackingQrDataUrl}
                            alt="Order tracking QR code"
                            className="size-16 border border-text-black bg-text-white p-0.5"
                          />
                          <span className="text-body-micro-regular">Track</span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : docType === "counter_ticket" ? (
                  <div className="flex flex-col gap-3">
                    <div className="text-center">
                      <div className="text-body-mini-medium">Counter ticket</div>
                      <div className="font-mono text-title-small-medium tabular-nums">
                        #{activeOrder.orderNumber}
                      </div>
                      <div className="text-body-micro-regular opacity-75">
                        {activeOrder.storeName} · {activeOrder.createdAt}
                      </div>
                    </div>
                    <div className="border-t border-dashed border-text-black" />
                    <div className="flex flex-col gap-0.5">
                      <span className="text-body-small-medium">
                        {activeOrder.customerName}
                      </span>
                      {activeOrder.customerPhone ? (
                        <span className="font-mono text-body-mini-regular">
                          {activeOrder.customerPhone}
                        </span>
                      ) : null}
                      {activeOrder.orderNote ? (
                        <span className="mt-1 rounded border border-text-black px-2 py-1 text-body-micro-regular">
                          Note: {activeOrder.orderNote}
                        </span>
                      ) : null}
                    </div>
                    <div className="border-t border-dashed border-text-black" />
                    <div className="flex flex-col gap-1.5">
                      {activeOrder.items.map((item) => (
                        <div key={item.id}>
                          <div className="text-body-small-medium">
                            <span className="font-mono">{item.quantity}×</span>{" "}
                            {item.name}
                          </div>
                          {item.variantTitle || item.sku ? (
                            <div className="ps-5 text-body-micro-regular opacity-75">
                              {[
                                item.variantTitle,
                                item.sku ? `SKU: ${item.sku}` : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : docType === "packing_slip" ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-3 border-b border-text-black pb-2">
                      <div>
                        <div className="text-title-mini-medium">
                          {activeOrder.storeName}
                        </div>
                        {activeOrder.storeLocation ? (
                          <div className="text-body-micro-regular opacity-75">
                            {activeOrder.storeLocation}
                          </div>
                        ) : null}
                      </div>
                      <div className="text-end">
                        <span className="inline-block rounded border border-text-black px-2 py-0.5 text-body-micro-medium">
                          Packing slip
                        </span>
                        <div className="mt-1 font-mono text-body-small-medium tabular-nums">
                          #{activeOrder.orderNumber}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-body-micro-medium opacity-70">
                        Ship to
                      </span>
                      <span className="text-body-small-medium">
                        {activeOrder.customerName}
                      </span>
                      {activeOrder.customerPhone ? (
                        <span className="font-mono text-body-mini-regular">
                          {activeOrder.customerPhone}
                        </span>
                      ) : null}
                      {resolveRecipientAddress(activeOrder) ? (
                        <span>{resolveRecipientAddress(activeOrder)}</span>
                      ) : null}
                    </div>
                    <div className="flex flex-col gap-1 border-t border-text-black pt-2">
                      {activeOrder.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-baseline justify-between gap-2 border-b border-dotted border-text-black/40 py-1"
                        >
                          <div className="min-w-0">
                            <span className="me-2 font-mono">[ ]</span>
                            <span>{item.name}</span>
                            {item.variantTitle || item.sku ? (
                              <span className="ms-1.5 text-body-micro-regular opacity-75">
                                {[
                                  item.variantTitle,
                                  item.sku ? `SKU: ${item.sku}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            ) : null}
                          </div>
                          <span className="shrink-0 font-mono font-medium tabular-nums">
                            {item.quantity}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col items-center gap-0.5 text-center">
                      <span className="text-title-mini-medium">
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
                      {effectiveConfig.headerText ? (
                        <span className="text-body-micro-regular">
                          {effectiveConfig.headerText}
                        </span>
                      ) : null}
                      <span className="mt-1 inline-block rounded border border-text-black px-2 py-0.5 text-body-micro-medium">
                        {docType === "invoice" ? "Invoice" : "Receipt"} ·{" "}
                        {stamp?.text}
                      </span>
                    </div>

                    <div className="border-t border-dashed border-text-black" />

                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between gap-2">
                        <span className="opacity-75">Order</span>
                        <span className="font-mono font-medium tabular-nums">
                          #{activeOrder.orderNumber}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="opacity-75">Date</span>
                        <span className="font-mono tabular-nums">
                          {activeOrder.createdAt}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="opacity-75">Customer</span>
                        <span className="font-medium">
                          {activeOrder.customerName}
                        </span>
                      </div>
                      {activeOrder.customerPhone ? (
                        <div className="flex justify-between gap-2">
                          <span className="opacity-75">Phone</span>
                          <span className="font-mono tabular-nums">
                            {activeOrder.customerPhone}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="border-t border-dashed border-text-black" />

                    <div className="flex flex-col gap-1.5">
                      {activeOrder.items.map((item) => (
                        <div key={item.id} className="flex flex-col">
                          <div className="flex justify-between gap-2">
                            <span className="min-w-0 truncate font-medium">
                              {item.quantity}× {item.name}
                            </span>
                            <span className="shrink-0 font-mono tabular-nums">
                              {formatMinor(
                                item.unitPriceMinor * item.quantity,
                                activeOrder.currency
                              )}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2 text-body-micro-regular opacity-75">
                            <span className="truncate">
                              {[item.variantTitle, item.sku]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                            <span className="shrink-0 font-mono tabular-nums">
                              @{" "}
                              {formatMinor(
                                item.unitPriceMinor,
                                activeOrder.currency
                              )}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-dashed border-text-black" />

                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between gap-2">
                        <span className="opacity-75">Subtotal</span>
                        <span className="font-mono tabular-nums">
                          {formatMinor(
                            activeOrder.subtotalMinor,
                            activeOrder.currency
                          )}
                        </span>
                      </div>
                      {activeOrder.discountMinor > 0 ? (
                        <div className="flex justify-between gap-2">
                          <span className="opacity-75">Discount</span>
                          <span className="font-mono tabular-nums">
                            -
                            {formatMinor(
                              activeOrder.discountMinor,
                              activeOrder.currency
                            )}
                          </span>
                        </div>
                      ) : null}
                      <div className="flex justify-between gap-2">
                        <span className="opacity-75">Delivery</span>
                        <span className="font-mono tabular-nums">
                          {activeOrder.fulfillmentMode === "pickup"
                            ? "Store pickup"
                            : activeOrder.deliveryFeeCollectionMode ===
                                "pay_to_courier"
                              ? "Pay courier"
                              : activeOrder.deliveryFeeMinor > 0
                                ? formatMinor(
                                    activeOrder.deliveryFeeMinor,
                                    activeOrder.currency
                                  )
                                : "Free"}
                        </span>
                      </div>
                      <div className="my-1 border-t border-text-black" />
                      <div className="flex justify-between gap-2 text-body-regular-medium">
                        <span>Total</span>
                        <span className="font-mono tabular-nums">
                          {formatMinor(
                            activeOrder.totalMinor,
                            activeOrder.currency
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2 text-body-micro-regular opacity-75">
                        <span>Approx. equivalent</span>
                        <span className="font-mono tabular-nums">
                          ~
                          {formatDualCurrencyEquivalent(
                            activeOrder.totalMinor,
                            activeOrder.currency,
                            rate
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2 text-body-micro-regular opacity-75">
                        <span>Payment</span>
                        <span>{activeOrder.paymentMethodLabel}</span>
                      </div>
                      {(contextQuery.data?.paymentReference ||
                        activeOrder.paymentReference) ? (
                        <div className="flex justify-between gap-2 text-body-micro-regular opacity-75">
                          <span>Reference</span>
                          <span className="font-mono">
                            {contextQuery.data?.paymentReference ??
                              activeOrder.paymentReference}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    {docType === "invoice" &&
                    !stamp?.isPaid &&
                    (paymentQrDataUrl || activeOrder.khqrImageUrl) ? (
                      <div className="flex flex-col items-center gap-1 pt-1 text-center">
                        <span className="text-body-micro-medium">
                          Scan to pay
                        </span>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={paymentQrDataUrl ?? activeOrder.khqrImageUrl!}
                          alt="Payment QR code"
                          className="size-32 border border-text-black bg-text-white object-contain p-1"
                        />
                        {activeOrder.qrBankName || activeOrder.qrAccountName ? (
                          <span className="text-body-micro-regular">
                            {[activeOrder.qrBankName, activeOrder.qrAccountName]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    {docType === "receipt" &&
                    effectiveConfig.showTrackingQr &&
                    trackingQrDataUrl ? (
                      <div className="flex flex-col items-center gap-1 pt-1 text-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={trackingQrDataUrl}
                          alt="Order tracking QR code"
                          className="size-24 border border-text-black bg-text-white p-1"
                        />
                        <span className="text-body-micro-regular opacity-75">
                          Scan to track order
                        </span>
                      </div>
                    ) : null}

                    {(effectiveConfig.footerTextEn ||
                      effectiveConfig.footerTextKm) ? (
                      <div className="border-t border-dashed border-text-black pt-2 text-center text-body-micro-regular opacity-75">
                        {(locale === "en" || locale === "both") &&
                        effectiveConfig.footerTextEn ? (
                          <div>{effectiveConfig.footerTextEn}</div>
                        ) : null}
                        {(locale === "km" || locale === "both") &&
                        effectiveConfig.footerTextKm ? (
                          <div>{effectiveConfig.footerTextKm}</div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </DialogBody>

        <DialogFooter divider className="flex-wrap justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              mode="secondary"
              loading={{ isLoading: exportingPng }}
              onClick={() => void handleDownloadPng()}
              iconStart={<DownloadIcon aria-hidden="true" />}
            >
              Download PNG
            </Button>

            {docType === "invoice" || docType === "receipt" ? (
              <Tooltip content={chatEnabled ? "Send PNG into customer chat" : chatDisabledTooltip}>
                <span>
                  <Button
                    type="button"
                    mode="secondary"
                    disabled={!chatEnabled}
                    loading={{ isLoading: sendingChat }}
                    onClick={() => void handleSendToChat()}
                    iconStart={<SendIcon aria-hidden="true" />}
                  >
                    Send to chat
                  </Button>
                </span>
              </Tooltip>
            ) : null}

            {canShare || hasTrackingLink ? (
              <Dropdown.Root>
                <Dropdown.Trigger asChild>
                  <Button
                    type="button"
                    mode="secondary"
                    size="icon"
                    aria-label="More share actions"
                  >
                    <EllipsisIcon aria-hidden="true" className="size-4" />
                  </Button>
                </Dropdown.Trigger>
                <Dropdown.Content align="start" size={200}>
                  {canShare ? (
                    <Dropdown.Item onSelect={() => void handleNativeShare()}>
                      <Share2Icon aria-hidden="true" className="size-4" />
                      Share image
                    </Dropdown.Item>
                  ) : null}
                  {hasTrackingLink ? (
                    <Dropdown.Item onSelect={handleCopyTrackingLink}>
                      <CopyIcon aria-hidden="true" className="size-4" />
                      Copy tracking link
                    </Dropdown.Item>
                  ) : null}
                </Dropdown.Content>
              </Dropdown.Root>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              mode="secondary"
              onClick={() => onOpenChange(false)}
            >
              Close
            </Button>
            <Button
              type="button"
              mode="primary"
              loading={{ isLoading: printing }}
              onClick={() => void handlePrint()}
              iconStart={<PrinterIcon aria-hidden="true" />}
            >
              Print
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
