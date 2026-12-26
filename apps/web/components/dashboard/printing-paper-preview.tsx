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

import { cx } from "@workspace/ui/utils/cx"
import { HangBongMarkMono } from "@/components/brand/hangbong-logo"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import { toSafeMediaUrl } from "@/lib/media-url"

export type PrintSampleScenarioId = "paid_khqr" | "cod_rider"

export type PrintPreviewZone =
  "logo" | "header" | "paper" | "prices" | "qr" | "footer" | null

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
      className={cx(
        "shrink-0 bg-white text-black",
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
        className={cx(
          "block shrink-0 rounded-md object-cover ring-1 ring-border-button-default ring-inset",
          sizeClass
        )}
      />
    )
  }
  return <HangBongMarkMono className={cx("shrink-0", sizeClass)} />
}

function zoneRing(active: boolean, clickable: boolean): string {
  return cx(
    "rounded-md transition-[background-color,box-shadow] duration-150 ease-out motion-reduce:transition-none",
    clickable && "cursor-pointer hover:ring-1 hover:ring-border-focus-ring",
    active && "ring-2 ring-border-focus-ring bg-status-blue-background/40"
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
        <div className={cx(zoneRing(highlightZone === zone, false), className)}>
          {content}
        </div>
      )
    }
    return (
      <button
        type="button"
        onClick={() => onSelectZone(zone)}
        className={cx(
          "block w-full text-start focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none",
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
        className={cx(
          "mx-auto w-full rounded-lg border border-border-button-default bg-white p-3 text-black",
          widthClass,
          highlightZone === "paper" && "ring-2 ring-border-focus-ring"
        )}
      >
        <div className="mb-2 flex items-center justify-between text-caption-1-medium text-black/60">
          <span>A4 sheet · 4 stickers per page</span>
          <span className="font-mono tabular-nums">210×297mm</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {[order.orderNumber, "HB-2050", "HB-2051", "HB-2052"].map(
            (num, idx) => (
              <div
                key={num}
                className={cx(
                  "flex flex-col gap-1.5 rounded-md border border-dashed border-black/35 p-2",
                  idx > 0 && "opacity-75"
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-caption-1-medium tabular-nums">
                    #{num}
                  </span>
                  <span className="truncate text-caption-1-regular text-black/70">
                    {order.isCod ? `COD ${order.codCollectAmount}` : "Paid"}
                  </span>
                </div>
                <span className="truncate text-caption-1-medium">
                  {idx === 0 ? order.customerName : "Sovann Kem"}
                </span>
                <span className="truncate text-caption-1-regular text-black/70">
                  {idx === 0 ? order.address : "Sensok, Phnom Penh"}
                </span>
                <div className="mt-auto flex items-end justify-between border-t border-black/20 pt-1">
                  <span className="text-caption-1-regular text-black/70 tabular-nums">
                    {config.hidePricesOnParcelLabel
                      ? "Gift · prices hidden"
                      : `${order.items.length} ${order.items.length === 1 ? "item" : "items"} · ${order.totalPrimary}`}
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
        className={cx(
          "mx-auto flex w-full flex-col gap-2.5 rounded-lg border border-border-button-default bg-white text-black",
          isNarrow ? "p-3" : "p-4",
          widthClass,
          highlightZone === "paper" && "ring-2 ring-border-focus-ring"
        )}
      >
        <div className="flex items-start justify-between gap-2 border-b border-black/25 pb-2">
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
                className={cx(
                  "truncate text-body-medium",
                  containsKhmer(storeName) && "leading-relaxed"
                )}
              >
                {storeName}
              </div>
              <div className="truncate text-caption-1-regular text-black/70">
                {order.carrier}
              </div>
            </div>
          </div>
          <div className="shrink-0 text-end">
            <div className="font-mono text-body-medium tabular-nums">
              #{order.orderNumber}
            </div>
            <div className="text-caption-1-regular text-black/65">
              {paperSize === "100x150" ? "100×150mm" : "80mm"}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-0.5 rounded-md border border-black/20 p-2">
          <span
            className={cx(
              "text-caption-1-medium text-black/65",
              kmText && "leading-relaxed"
            )}
          >
            {localizeText(config.locale, "Deliver to", "ដឹកជូនទៅ")}
          </span>
          <span
            className={cx(
              "text-body-medium",
              containsKhmer(order.customerName) && "leading-relaxed"
            )}
          >
            {order.customerName}
          </span>
          <span className="font-mono text-body-2-medium tabular-nums">
            {order.customerPhone}
          </span>
          <span className="text-body-2-regular text-black/80">
            {order.address}
          </span>
        </div>

        {wrapZone(
          "prices",
          <div className="flex flex-col gap-1 p-1">
            <div className="flex items-center justify-between gap-2 text-caption-1-medium text-black/65">
              <span className={kmText ? "leading-relaxed" : undefined}>
                {localizeText(config.locale, "Items", "ទំនិញ")}
              </span>
              {config.hidePricesOnParcelLabel ? (
                <span className="rounded-sm bg-background-secondary-default px-1.5 py-0.5 text-caption-1-medium text-text-secondary">
                  Prices hidden
                </span>
              ) : null}
            </div>
            {order.items.map((item) => (
              <div
                key={item.nameEn}
                className="flex items-baseline justify-between gap-2 text-body-2-regular"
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

        <div className="flex items-center justify-between gap-2 border-t border-dashed border-black/30 pt-2">
          <div className="flex flex-col">
            <span
              className={cx(
                "text-caption-1-medium text-black/65",
                kmText && "leading-relaxed"
              )}
            >
              {order.isCod
                ? localizeText(config.locale, "Rider collect (COD)", "ប្រមូលប្រាក់")
                : localizeText(config.locale, "Payment", "ការទូទាត់")}
            </span>
            <span className="font-mono text-headline-medium tabular-nums">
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
                  <div className="text-end text-caption-1-regular text-black/65">
                    <div>Track</div>
                    <div className="font-mono">QR</div>
                  </div>
                  <MockQrMatrix compact={compact} />
                </div>,
                "w-auto"
              )
            : wrapZone(
                "qr",
                <span className="px-1.5 py-1 text-caption-1-regular text-black/50">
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
      className={cx(
        "mx-auto flex w-full flex-col gap-2.5 rounded-lg border border-border-button-default bg-white text-black",
        isNarrow ? "p-3 text-caption-1-regular" : "p-4 text-body-2-regular",
        widthClass,
        highlightZone === "paper" && "ring-2 ring-border-focus-ring"
      )}
    >
      <div
        className={cx(
          "flex gap-2",
          isA4
            ? "items-start justify-between border-b border-black/25 pb-2.5"
            : "flex-col items-center text-center"
        )}
      >
        <div
          className={cx(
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
                <span className="px-1.5 py-0.5 text-caption-1-regular text-black/45">
                  Logo hidden
                </span>,
                "w-auto"
              )}
          <div className="flex min-w-0 flex-col gap-0.5">
            <span
              className={cx(
                "truncate",
                isNarrow ? "text-body-2-medium" : "text-headline-medium",
                containsKhmer(storeName) && "leading-relaxed"
              )}
            >
              {storeName}
            </span>
            {storeMeta ? (
              <span className="truncate text-caption-1-regular text-black/65">
                {storeMeta}
              </span>
            ) : null}
            {wrapZone(
              "header",
              <span
                className={cx(
                  "block px-1 py-0.5 text-caption-1-regular",
                  config.headerText.trim() ? "text-black/75" : "text-black/40",
                  containsKhmer(config.headerText) && "leading-relaxed"
                )}
              >
                {config.headerText.trim() || "No custom header line"}
              </span>
            )}
          </div>
        </div>

        <div className={cx("shrink-0", isA4 ? "text-end" : "text-center")}>
          <span className="inline-block rounded-sm border border-black/35 px-1.5 py-0.5 text-caption-1-medium">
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

      <div className="flex flex-col gap-1 border-t border-dashed border-black/30 pt-2">
        <div className="flex justify-between gap-2">
          <span className="text-black/65">
            {localizeText(config.locale, "Order", "លេខ")}
          </span>
          <span className="font-mono font-medium tabular-nums">
            #{order.orderNumber} · {order.createdAt}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-black/65">
            {localizeText(config.locale, "Customer", "អតិថិជន")}
          </span>
          <span className="truncate font-medium">{order.customerName}</span>
        </div>
      </div>

      <div className="flex flex-col gap-1.5 border-t border-dashed border-black/30 pt-2">
        {order.items.map((item) => (
          <div key={item.nameEn} className="flex flex-col">
            <div className="flex justify-between gap-2">
              <span
                className={cx(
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
              <span className="text-caption-1-regular text-black/65">
                {item.variant} · @ {item.unitPrice}
              </span>
            ) : null}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-0.5 border-t border-dashed border-black/30 pt-2">
        <div className="flex justify-between gap-2 text-black/75">
          <span>{localizeText(config.locale, "Delivery", "ដឹកជញ្ជូន")}</span>
          <span className="font-mono tabular-nums">{order.deliveryFee}</span>
        </div>
        <div className="flex items-baseline justify-between gap-2 text-body-medium">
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
            <div className="flex items-center justify-between gap-2 border-t border-dashed border-black/30 pt-2">
              <div className="min-w-0 text-caption-1-regular text-black/70">
                <div className="font-medium text-black">
                  {localizeText(
                    config.locale,
                    "Track order",
                    "តាមដានការបញ្ជាទិញ"
                  )}
                </div>
                <div className="truncate">Scan QR for live status</div>
              </div>
              <MockQrMatrix compact={isNarrow || compact} />
            </div>
          )
        : null}

      {wrapZone(
        "footer",
        <div className="flex flex-col items-center gap-0.5 border-t border-dashed border-black/30 pt-2 text-center">
          {footerLines.length > 0 ? (
            footerLines.map((line, i) => (
              <span
                key={i}
                className={cx(
                  "text-caption-1-regular text-black/75",
                  containsKhmer(line) && "leading-relaxed"
                )}
              >
                {line}
              </span>
            ))
          ) : (
            <span className="text-caption-1-regular text-black/40">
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
      className={cx(
        "flex flex-col items-center gap-2 rounded-lg border p-2.5 text-center transition-colors duration-150 ease-out focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none motion-reduce:transition-none",
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
        selected
          ? "border-neutral-400 bg-background-tertiary-default text-text-primary"
          : "border-border-button-default bg-background-full text-text-secondary hover:bg-background-secondary-default"
      )}
    >
      <div className="flex h-14 items-center justify-center">
        {size === "a4_4up" ? (
          <div className="grid h-12 w-9 grid-cols-2 gap-0.5 rounded-sm border border-border-button-default bg-white p-1">
            <span className="rounded-xs border border-dashed border-black/40" />
            <span className="rounded-xs border border-dashed border-black/40" />
            <span className="rounded-xs border border-dashed border-black/40" />
            <span className="rounded-xs border border-dashed border-black/40" />
          </div>
        ) : (
          <div
            className={cx(
              "flex flex-col justify-between rounded-sm border border-border-button-default bg-white p-1",
              shapeClass
            )}
          >
            <span className="h-1 w-2/3 rounded-xs bg-black/35" />
            <div className="flex flex-col gap-0.5">
              <span className="h-0.5 w-full bg-black/20" />
              <span className="h-0.5 w-4/5 bg-black/20" />
            </div>
            <span className="h-1 w-1/2 self-end rounded-xs bg-black/30" />
          </div>
        )}
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="text-body-2-medium text-text-primary">{label}</span>
        <span className="font-mono text-caption-1-regular text-text-tertiary tabular-nums">
          {meta}
        </span>
      </div>
    </button>
  )
}
