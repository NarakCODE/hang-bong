"use client"

import * as React from "react"
import type {
  Currency,
  OrderDocumentType,
  ParcelLabelSize,
  PrintLocale,
  PrintPaperSize,
  StorePrintConfig,
} from "@hangbong/contracts"

import { HangBongMark } from "@/components/brand/hangbong-logo"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"

export type PrintSampleScenarioId = "paid_khqr" | "cod_rider"

export type PrintPreviewZone =
  | "logo"
  | "header"
  | "paper"
  | "prices"
  | "qr"
  | "footer"
  | null

export const PAPER_SIZE_LABELS: Record<PrintPaperSize, string> = {
  "80mm": "80mm thermal",
  "58mm": "58mm thermal",
  "100x150": "100×150mm sticker",
  a4: "A4 sheet",
  a4_4up: "A4 sheet (4-up)",
}

export const PARCEL_SIZE_LABELS: Record<ParcelLabelSize, string> = {
  "100x150": "100×150mm sticker",
  "80mm": "80mm thermal",
  a4_4up: "A4 sheet (4-up)",
}

export const DOC_TYPE_LABELS: Record<OrderDocumentType, string> = {
  receipt: "Receipt",
  invoice: "Invoice",
  parcel_label: "Parcel sticker",
}

export interface PrintStoreIdentity {
  name: string
  location?: string | null
  supportHandle?: string | null
  logoUrl?: string | null
  currency: Currency
}

interface SampleOrderView {
  orderNumber: string
  createdAt: string
  paymentStampEn: string
  paymentStampKm: string
  isCod: boolean
  codCollectAmount: string
  customerName: string
  customerPhone: string
  address: string
  carrier: string
  items: ReadonlyArray<{
    nameEn: string
    nameKm: string
    variant: string
    qty: number
    unitPrice: string
    linePrice: string
  }>
  deliveryFee: string
  totalPrimary: string
  totalSecondary: string | null
}

function buildSampleOrder(
  scenario: PrintSampleScenarioId,
  currency: Currency
): SampleOrderView {
  const isKhr = currency === "KHR"
  if (scenario === "cod_rider") {
    return {
      orderNumber: "HB-2049",
      createdAt: "17 Dec · 14:35",
      paymentStampEn: "Cash on delivery",
      paymentStampKm: "ទូទាត់ពេលទទួល",
      isCod: true,
      codCollectAmount: isKhr ? "74,000\u2009៛" : "$18.50",
      customerName: "Dara Vong (តារា វង្ស)",
      customerPhone: "093 882 410",
      address: "BKK1, St 310, Chamkarmon, Phnom Penh",
      carrier: "Virak Buntham · Express",
      items: [
        {
          nameEn: "Arabica beans 250g",
          nameKm: "គ្រាប់កាហ្វេអារ៉ាប៊ីកា",
          variant: "Medium roast",
          qty: 1,
          unitPrice: isKhr ? "48,000\u2009៛" : "$12.00",
          linePrice: isKhr ? "48,000\u2009៛" : "$12.00",
        },
        {
          nameEn: "Cold brew bottle",
          nameKm: "កាហ្វេដកស្រង់ត្រជាក់",
          variant: "500ml",
          qty: 1,
          unitPrice: isKhr ? "20,000\u2009៛" : "$5.00",
          linePrice: isKhr ? "20,000\u2009៛" : "$5.00",
        },
      ],
      deliveryFee: isKhr ? "6,000\u2009៛" : "$1.50",
      totalPrimary: isKhr ? "74,000\u2009៛" : "$18.50",
      totalSecondary: isKhr ? null : "74,000\u2009៛",
    }
  }

  return {
    orderNumber: "HB-2048",
    createdAt: "17 Dec · 14:22",
    paymentStampEn: "Paid · KHQR",
    paymentStampKm: "បានទូទាត់ · KHQR",
    isCod: false,
    codCollectAmount: isKhr ? "0\u2009៛" : "$0.00",
    customerName: "Sokha Chan (សុខា ចាន់)",
    customerPhone: "012 345 678",
    address: "St 271, Toul Kork, Phnom Penh",
    carrier: "J&T Express · Same-day",
    items: [
      {
        nameEn: "Iced pandan latte",
        nameKm: "កាហ្វេតើយទឹកកក",
        variant: "Large · 50% sugar",
        qty: 2,
        unitPrice: isKhr ? "18,000\u2009៛" : "$4.50",
        linePrice: isKhr ? "36,000\u2009៛" : "$9.00",
      },
      {
        nameEn: "Butter croissant",
        nameKm: "នំក្រូសង់ប៊ឺ",
        variant: "Warm",
        qty: 1,
        unitPrice: isKhr ? "12,000\u2009៛" : "$3.00",
        linePrice: isKhr ? "12,000\u2009៛" : "$3.00",
      },
    ],
    deliveryFee: isKhr ? "6,000\u2009៛" : "$1.50",
    totalPrimary: isKhr ? "54,000\u2009៛" : "$13.50",
    totalSecondary: isKhr ? null : "54,000\u2009៛",
  }
}

function localizeText(locale: PrintLocale, en: string, km: string): string {
  if (locale === "km") return km
  if (locale === "both") return `${en} / ${km}`
  return en
}

/** Deterministic SVG QR placeholder rendered dark-on-light so it stays scannable in both themes. */
function MockQrMatrix({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      viewBox="0 0 21 21"
      aria-hidden="true"
      className={cn(
        "shrink-0 bg-text-white text-text-black",
        compact ? "size-9" : "size-12"
      )}
    >
      <rect width="21" height="21" fill="white" />
      <path
        fill="currentColor"
        d="M1 1h6v6H1zm1 1v4h4V2zm1 1h2v2H3zM14 1h6v6h-6zm1 1v4h4V2zm1 1h2v2h-2zM1 14h6v6H1zm1 1v4h4v-4zm1 1h2v2H3zM9 1h2v2H9zm3 2h1v3h-1zm-3 3h2v2H9zm-8 3h3v2H1zm5 0h2v3H6zm4 0h3v1h-3zm5 0h2v2h-2zm3 0h2v4h-2zm-9 2h2v3H9zm3 1h2v2h-2zm-3 4h2v4H9zm3 1h3v2h-3zm4 0h2v3h-2zm3 1h1v2h-1zm-6 2h2v1h-2z"
      />
    </svg>
  )
}

function StorePaperLogo({
  logoUrl,
  storeName,
  sizeClass,
}: {
  logoUrl?: string | null
  storeName: string
  sizeClass: string
}) {
  const safeUrl = toSafeMediaUrl(logoUrl)
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null)
  if (safeUrl && failedUrl !== safeUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={safeUrl}
        alt={storeName}
        onError={() => setFailedUrl(safeUrl)}
        className={cn(
          "block shrink-0 rounded-md object-cover ring-1 ring-border-gray ring-inset",
          sizeClass
        )}
      />
    )
  }
  return <HangBongMark className={cn("shrink-0", sizeClass)} />
}

function zoneRing(active: boolean, clickable: boolean): string {
  return cn(
    "rounded-md transition-[background-color,box-shadow] duration-150 ease-out motion-reduce:transition-none",
    clickable && "cursor-pointer hover:ring-1 hover:ring-blue-base",
    active && "ring-2 ring-blue-base bg-blue-muted-fill/40"
  )
}

export function PaperDocumentPreview({
  config,
  store,
  docType,
  paperSize,
  scenario = "paid_khqr",
  highlightZone = null,
  onSelectZone,
  compact = false,
}: {
  config: StorePrintConfig
  store: PrintStoreIdentity
  docType: OrderDocumentType
  paperSize: PrintPaperSize
  scenario?: PrintSampleScenarioId
  highlightZone?: PrintPreviewZone
  onSelectZone?: (zone: Exclude<PrintPreviewZone, null>) => void
  compact?: boolean
}) {
  const order = buildSampleOrder(scenario, store.currency)
  const storeName = store.name.trim() || "HangBong Store"
  const storeMeta = [store.location?.trim(), store.supportHandle?.trim()]
    .filter(Boolean)
    .join(" · ")
  const isNarrow = paperSize === "58mm"
  const isA4 = paperSize === "a4"
  const is4Up = paperSize === "a4_4up" && docType === "parcel_label"
  const kmText = config.locale !== "en"

  const footerLines: string[] = []
  if (
    (config.locale === "en" || config.locale === "both") &&
    config.footerTextEn.trim()
  ) {
    footerLines.push(config.footerTextEn.trim())
  }
  if (
    (config.locale === "km" || config.locale === "both") &&
    config.footerTextKm.trim()
  ) {
    footerLines.push(config.footerTextKm.trim())
  }

  const widthClass =
    paperSize === "58mm"
      ? "max-w-56"
      : paperSize === "80mm"
        ? "max-w-72"
        : paperSize === "100x150"
          ? "max-w-80"
          : "max-w-md"

  const wrapZone = (
    zone: Exclude<PrintPreviewZone, null>,
    content: React.ReactNode,
    className?: string
  ) => {
    if (!onSelectZone) {
      return (
        <div className={cn(zoneRing(highlightZone === zone, false), className)}>
          {content}
        </div>
      )
    }
    return (
      <button
        type="button"
        onClick={() => onSelectZone(zone)}
        className={cn(
          "block w-full text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          zoneRing(highlightZone === zone, true),
          className
        )}
      >
        {content}
      </button>
    )
  }

  if (is4Up) {
    return (
      <div
        className={cn(
          "mx-auto w-full rounded-lg border border-border-gray bg-text-white p-3 text-text-black",
          widthClass,
          highlightZone === "paper" && "ring-2 ring-blue-base"
        )}
      >
        <div className="mb-2 flex items-center justify-between text-body-micro-medium text-text-black/60">
          <span>A4 sheet · 4 stickers per page</span>
          <span className="font-mono tabular-nums">210×297mm</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[order.orderNumber, "HB-2050", "HB-2051", "HB-2052"].map(
            (num, idx) => (
              <div
                key={num}
                className={cn(
                  "flex flex-col gap-1.5 rounded-md border border-dashed border-text-black/35 p-2",
                  idx > 0 && "opacity-75"
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-body-micro-medium tabular-nums">
                    #{num}
                  </span>
                  <span className="truncate text-body-micro-regular text-text-black/70">
                    {order.isCod ? `COD ${order.codCollectAmount}` : "Paid"}
                  </span>
                </div>
                <span className="truncate text-body-micro-medium">
                  {idx === 0 ? order.customerName : "Sovann Kem"}
                </span>
                <span className="truncate text-body-micro-regular text-text-black/70">
                  {idx === 0 ? order.address : "Sensok, Phnom Penh"}
                </span>
                <div className="mt-auto flex items-end justify-between border-t border-text-black/20 pt-1">
                  <span className="text-body-micro-regular text-text-black/70">
                    {config.hidePricesOnParcelLabel
                      ? "Gift · prices hidden"
                      : `${order.items.length} items · ${order.totalPrimary}`}
                  </span>
                  {config.showTrackingQr && !config.hidePricesOnParcelLabel ? (
                    <MockQrMatrix compact />
                  ) : null}
                </div>
              </div>
            )
          )}
        </div>
      </div>
    )
  }

  if (docType === "parcel_label") {
    return (
      <div
        className={cn(
          "mx-auto flex w-full flex-col gap-2.5 rounded-lg border border-border-gray bg-text-white text-text-black",
          isNarrow ? "p-3" : "p-4",
          widthClass,
          highlightZone === "paper" && "ring-2 ring-blue-base"
        )}
      >
        <div className="flex items-start justify-between gap-2 border-b border-text-black/25 pb-2">
          <div className="flex min-w-0 items-center gap-2">
            {config.showStoreLogo
              ? wrapZone(
                  "logo",
                  <StorePaperLogo
                    logoUrl={store.logoUrl}
                    storeName={storeName}
                    sizeClass="size-6"
                  />,
                  "w-auto p-0.5"
                )
              : null}
            <div className="min-w-0">
              <div
                className={cn(
                  "truncate text-body-small-medium",
                  containsKhmer(storeName) && "leading-relaxed"
                )}
              >
                {storeName}
              </div>
              <div className="truncate text-body-micro-regular text-text-black/70">
                {order.carrier}
              </div>
            </div>
          </div>
          <div className="shrink-0 text-end">
            <div className="font-mono text-body-small-medium tabular-nums">
              #{order.orderNumber}
            </div>
            <div className="text-body-micro-regular text-text-black/65">
              {paperSize === "100x150" ? "100×150mm" : "80mm"}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-0.5 rounded-md border border-text-black/20 p-2">
          <span
            className={cn(
              "text-body-micro-medium text-text-black/65",
              kmText && "leading-relaxed"
            )}
          >
            {localizeText(config.locale, "Deliver to", "ដឹកជូនទៅ")}
          </span>
          <span
            className={cn(
              "text-body-small-medium",
              containsKhmer(order.customerName) && "leading-relaxed"
            )}
          >
            {order.customerName}
          </span>
          <span className="font-mono text-body-mini-medium tabular-nums">
            {order.customerPhone}
          </span>
          <span className="text-body-mini-regular text-text-black/80">
            {order.address}
          </span>
        </div>

        {wrapZone(
          "prices",
          <div className="flex flex-col gap-1 p-1">
            <div className="flex items-center justify-between gap-2 text-body-micro-medium text-text-black/65">
              <span className={kmText ? "leading-relaxed" : undefined}>
                {localizeText(config.locale, "Items", "ទំនិញ")}
              </span>
              {config.hidePricesOnParcelLabel ? (
                <span className="rounded-sm bg-bg-secondary px-1.5 py-0.5 text-body-micro-medium text-text-secondary">
                  Prices hidden
                </span>
              ) : null}
            </div>
            {order.items.map((item) => (
              <div
                key={item.nameEn}
                className="flex items-baseline justify-between gap-2 text-body-mini-regular"
              >
                <span className="min-w-0 truncate">
                  <span className="font-mono">{item.qty}×</span>{" "}
                  {config.locale === "km" ? item.nameKm : item.nameEn}
                </span>
                {!config.hidePricesOnParcelLabel ? (
                  <span className="shrink-0 font-mono tabular-nums">
                    {item.linePrice}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-dashed border-text-black/30 pt-2">
          <div className="flex flex-col">
            <span
              className={cn(
                "text-body-micro-medium text-text-black/65",
                kmText && "leading-relaxed"
              )}
            >
              {order.isCod
                ? localizeText(config.locale, "Rider collect (COD)", "ប្រមូលប្រាក់")
                : localizeText(config.locale, "Payment", "ការទូទាត់")}
            </span>
            <span className="font-mono text-body-regular-medium tabular-nums">
              {order.isCod
                ? order.codCollectAmount
                : config.locale === "km"
                  ? order.paymentStampKm
                  : order.paymentStampEn}
            </span>
          </div>
          {config.showTrackingQr && !config.hidePricesOnParcelLabel
            ? wrapZone(
                "qr",
                <div className="flex items-center gap-1.5 p-1">
                  <div className="text-end text-body-micro-regular text-text-black/65">
                    <div>Track</div>
                    <div className="font-mono">QR</div>
                  </div>
                  <MockQrMatrix compact={compact} />
                </div>,
                "w-auto"
              )
            : wrapZone(
                "qr",
                <span className="px-1.5 py-1 text-body-micro-regular text-text-black/50">
                  {config.hidePricesOnParcelLabel
                    ? "QR hidden (gift privacy)"
                    : "Tracking QR off"}
                </span>,
                "w-auto"
              )}
        </div>
      </div>
    )
  }

  return (
    <div
      className={cn(
        "mx-auto flex w-full flex-col gap-2.5 rounded-lg border border-border-gray bg-text-white text-text-black",
        isNarrow ? "p-3 text-body-micro-regular" : "p-4 text-body-mini-regular",
        widthClass,
        highlightZone === "paper" && "ring-2 ring-blue-base"
      )}
    >
      <div
        className={cn(
          "flex gap-2",
          isA4
            ? "items-start justify-between border-b border-text-black/25 pb-2.5"
            : "flex-col items-center text-center"
        )}
      >
        <div
          className={cn(
            "flex gap-2",
            isA4 ? "items-center text-start" : "flex-col items-center"
          )}
        >
          {config.showStoreLogo
            ? wrapZone(
                "logo",
                <StorePaperLogo
                  logoUrl={store.logoUrl}
                  storeName={storeName}
                  sizeClass={isNarrow ? "size-6" : "size-7"}
                />,
                "w-auto p-0.5"
              )
            : wrapZone(
                "logo",
                <span className="px-1.5 py-0.5 text-body-micro-regular text-text-black/45">
                  Logo hidden
                </span>,
                "w-auto"
              )}
          <div className="flex min-w-0 flex-col gap-0.5">
            <span
              className={cn(
                "truncate",
                isNarrow ? "text-body-mini-medium" : "text-body-regular-medium",
                containsKhmer(storeName) && "leading-relaxed"
              )}
            >
              {storeName}
            </span>
            {storeMeta ? (
              <span className="truncate text-body-micro-regular text-text-black/65">
                {storeMeta}
              </span>
            ) : null}
            {wrapZone(
              "header",
              <span
                className={cn(
                  "block px-1 py-0.5 text-body-micro-regular",
                  config.headerText.trim()
                    ? "text-text-black/75"
                    : "text-text-black/40",
                  containsKhmer(config.headerText) && "leading-relaxed"
                )}
              >
                {config.headerText.trim() || "No custom header line"}
              </span>
            )}
          </div>
        </div>

        <div className={cn("shrink-0", isA4 ? "text-end" : "text-center")}>
          <span className="inline-block rounded-sm border border-text-black/35 px-1.5 py-0.5 text-body-micro-medium">
            {docType === "invoice"
              ? localizeText(config.locale, "Invoice", "វិក្កយបត្រ")
              : localizeText(config.locale, "Receipt", "បង្កាន់ដៃ")}{" "}
            ·{" "}
            {config.locale === "km"
              ? order.paymentStampKm
              : order.paymentStampEn}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-1 border-t border-dashed border-text-black/30 pt-2">
        <div className="flex justify-between gap-2">
          <span className="text-text-black/65">
            {localizeText(config.locale, "Order", "លេខ")}
          </span>
          <span className="font-mono font-medium tabular-nums">
            #{order.orderNumber} · {order.createdAt}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-text-black/65">
            {localizeText(config.locale, "Customer", "អតិថិជន")}
          </span>
          <span className="truncate font-medium">{order.customerName}</span>
        </div>
      </div>

      <div className="flex flex-col gap-1.5 border-t border-dashed border-text-black/30 pt-2">
        {order.items.map((item) => (
          <div key={item.nameEn} className="flex flex-col">
            <div className="flex justify-between gap-2">
              <span
                className={cn(
                  "min-w-0 truncate font-medium",
                  kmText && "leading-relaxed"
                )}
              >
                <span className="font-mono">{item.qty}×</span>{" "}
                {config.locale === "km" ? item.nameKm : item.nameEn}
              </span>
              <span className="shrink-0 font-mono tabular-nums">
                {item.linePrice}
              </span>
            </div>
            {!compact ? (
              <span className="text-body-micro-regular text-text-black/65">
                {item.variant} · @ {item.unitPrice}
              </span>
            ) : null}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-0.5 border-t border-dashed border-text-black/30 pt-2">
        <div className="flex justify-between gap-2 text-text-black/75">
          <span>{localizeText(config.locale, "Delivery", "ដឹកជញ្ជូន")}</span>
          <span className="font-mono tabular-nums">{order.deliveryFee}</span>
        </div>
        <div className="flex items-baseline justify-between gap-2 text-body-small-medium">
          <span>{localizeText(config.locale, "Total", "សរុប")}</span>
          <span className="font-mono tabular-nums">
            {order.totalPrimary}
            {order.totalSecondary ? ` (${order.totalSecondary})` : ""}
          </span>
        </div>
      </div>

      {config.showTrackingQr
        ? wrapZone(
            "qr",
            <div className="flex items-center justify-between gap-2 border-t border-dashed border-text-black/30 pt-2">
              <div className="min-w-0 text-body-micro-regular text-text-black/70">
                <div className="font-medium text-text-black">
                  {localizeText(config.locale, "Track order", "តាមដានការបញ្ជាទិញ")}
                </div>
                <div className="truncate">Scan QR for live status</div>
              </div>
              <MockQrMatrix compact={isNarrow || compact} />
            </div>
          )
        : null}

      {wrapZone(
        "footer",
        <div className="flex flex-col items-center gap-0.5 border-t border-dashed border-text-black/30 pt-2 text-center">
          {footerLines.length > 0 ? (
            footerLines.map((line, i) => (
              <span
                key={i}
                className={cn(
                  "text-body-micro-regular text-text-black/75",
                  containsKhmer(line) && "leading-relaxed"
                )}
              >
                {line}
              </span>
            ))
          ) : (
            <span className="text-body-micro-regular text-text-black/40">
              No footer note
            </span>
          )}
        </div>
      )}
    </div>
  )
}

export function PaperFormatCard({
  size,
  label,
  meta,
  selected,
  disabled = false,
  onClick,
}: {
  size: PrintPaperSize | ParcelLabelSize
  label: string
  meta: string
  selected: boolean
  disabled?: boolean
  onClick: () => void
}) {
  const shapeClass =
    size === "58mm"
      ? "h-12 w-7"
      : size === "80mm"
        ? "h-12 w-9"
        : size === "100x150"
          ? "h-12 w-8"
          : "h-12 w-9"

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-2 rounded-lg border p-2.5 text-center transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
        selected
          ? "border-fill-secondary bg-control-selected text-text-primary"
          : "border-border-gray bg-bg-primary text-text-secondary hover:bg-control-hover"
      )}
    >
      <div className="flex h-14 items-center justify-center">
        {size === "a4_4up" ? (
          <div className="grid h-12 w-9 grid-cols-2 gap-0.5 rounded-sm border border-border-gray bg-text-white p-1">
            <span className="rounded-xs border border-dashed border-text-black/40" />
            <span className="rounded-xs border border-dashed border-text-black/40" />
            <span className="rounded-xs border border-dashed border-text-black/40" />
            <span className="rounded-xs border border-dashed border-text-black/40" />
          </div>
        ) : (
          <div
            className={cn(
              "flex flex-col justify-between rounded-sm border border-border-gray bg-text-white p-1",
              shapeClass
            )}
          >
            <span className="h-1 w-2/3 rounded-xs bg-text-black/35" />
            <div className="flex flex-col gap-0.5">
              <span className="h-0.5 w-full bg-text-black/20" />
              <span className="h-0.5 w-4/5 bg-text-black/20" />
            </div>
            <span className="h-1 w-1/2 self-end rounded-xs bg-text-black/30" />
          </div>
        )}
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="text-body-mini-medium text-text-primary">{label}</span>
        <span className="font-mono text-body-micro-regular text-text-tertiary tabular-nums">
          {meta}
        </span>
      </div>
    </button>
  )
}
