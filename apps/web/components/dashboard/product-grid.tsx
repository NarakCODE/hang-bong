"use client"

import * as React from "react"
import Link from "next/link"
import { RiImageLine } from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { cx } from "@workspace/ui/utils/cx"
import { ProductRowActions } from "@/components/dashboard/product-row-actions"
import {
  formatMoney,
  type Currency,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"

const PLURAL_EN = new Intl.PluralRules("en-US")
const COUNT_FORMAT = new Intl.NumberFormat("en-US")

function formatPriceRange(
  variants: readonly ProductVariant[],
  currency: Currency,
  storeCurrency: Currency
): string {
  if (variants.length === 0) return "–"
  let min = variants[0]!.priceMinor
  let max = min
  for (let i = 1; i < variants.length; i++) {
    const price = variants[i]!.priceMinor
    if (price < min) min = price
    if (price > max) max = price
  }
  return min === max
    ? formatMoney(min, currency, storeCurrency)
    : `${formatMoney(min, currency, storeCurrency)} – ${formatMoney(max, currency, storeCurrency)}`
}

function getVariantSummary(variants: readonly ProductVariant[]): string {
  if (variants.length === 0) return "No variants"
  if (variants.length === 1) {
    const only = variants[0]!
    return only.sku ? `${only.title} · ${only.sku}` : only.title
  }
  const noun =
    PLURAL_EN.select(variants.length) === "one" ? "variant" : "variants"
  return `${variants.length} ${noun}`
}

function getStockSummary(variants: readonly ProductVariant[]) {
  let totalAvailable = 0
  let hasLowVariant = false
  for (const variant of variants) {
    const available = Math.max(0, variant.onHand - variant.reserved)
    totalAvailable += available
    if (available > 0 && available <= variant.lowStockThreshold) {
      hasLowVariant = true
    }
  }
  const isOut = totalAvailable === 0
  const isLow = !isOut && hasLowVariant
  return {
    totalAvailable,
    label: isOut
      ? "Out of stock"
      : `${COUNT_FORMAT.format(totalAvailable)} in stock`,
    toneClass: isOut
      ? "text-text-error-primary"
      : isLow
        ? "text-status-yellow-text"
        : "text-text-secondary",
  }
}

export interface ProductGridProps {
  products: readonly ProductRecord[]
  locale: "en" | "km"
  currency: Currency
  storeCurrency: Currency
  botUsername?: string
  botConnected: boolean
  telegramChannelId?: string
  canEditCatalog: boolean
  canAdjustStock: boolean
  switchingPage?: boolean
  isActionPending: (key: string) => boolean
  onEdit: (productId: string) => void
  onAdjustStock: (product: ProductRecord, variant: ProductVariant) => void
  onTogglePublish: (product: ProductRecord) => void
  onPostToChannel: (productId: string) => Promise<boolean>
  onDelete: (product: ProductRecord) => void
}

function ProductGridCard({
  product,
  locale,
  currency,
  storeCurrency,
  botUsername,
  botConnected,
  telegramChannelId,
  canEditCatalog,
  canAdjustStock,
  isTogglingPublish,
  onEdit,
  onAdjustStock,
  onTogglePublish,
  onPostToChannel,
  onDelete,
}: Omit<ProductGridProps, "products" | "switchingPage" | "isActionPending"> & {
  product: ProductRecord
  isTogglingPublish: boolean
}) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)
  const safeSrc = toSafeMediaUrl(product.imageUrl)
  const isKm = locale === "km"
  const displayName = isKm ? product.nameKm || product.name : product.name
  const primaryVariant = product.variants[0]
  const priceLabel = formatPriceRange(product.variants, currency, storeCurrency)
  const metaLine = getVariantSummary(product.variants)
  const stock = getStockSummary(product.variants)
  const showActions =
    primaryVariant !== undefined &&
    (canEditCatalog || canAdjustStock || Boolean(botUsername?.trim()))

  return (
    <li className="min-w-0">
      <article className="flex h-full min-w-0 flex-col overflow-clip rounded-2xl surface-card transition-colors duration-150 ease-out hover:bg-background-secondary-hover">
        <Link
          href={`/dashboard/products/${product.id}`}
          className="flex min-w-0 flex-1 flex-col transition-colors duration-100 ease-out active:bg-background-secondary-default/60 focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none focus-visible:ring-inset motion-reduce:transition-none"
        >
          <div className="relative aspect-4/3 w-full overflow-hidden border-b border-separator-border bg-background-secondary-default">
            {safeSrc && failedSrc !== safeSrc ? (
              <img
                src={safeSrc}
                alt=""
                loading="lazy"
                onError={() => setFailedSrc(safeSrc)}
                className="size-full object-cover"
              />
            ) : (
              <span
                aria-hidden="true"
                className="flex size-full items-center justify-center text-foreground-icon-tertiary"
              >
                <RiImageLine className="size-8" />
              </span>
            )}
            <Chip
              variant="bold"
              color={product.active ? "lime" : "soft"}
              className="pointer-events-none absolute end-2 top-2 z-10 shadow-xs"
            >
              {product.active ? "Published" : "Draft"}
            </Chip>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1 px-3 pt-3 pb-2.5">
            <h2
              title={displayName}
              className={cx(
                "line-clamp-2 text-body-medium wrap-anywhere text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {displayName}
            </h2>
            <p
              title={metaLine}
              className="truncate text-body-2-regular text-text-tertiary"
            >
              {metaLine}
            </p>
            <div className="mt-auto flex items-center pt-2">
              <Chip variant="subtle" color="gray" className="tabular-nums">
                {priceLabel}
              </Chip>
            </div>
          </div>
        </Link>
        <div className="flex min-h-12 items-center justify-between gap-2 border-t border-separator-border px-3 py-2">
          <span
            className={cx(
              "min-w-0 truncate text-body-2-medium tabular-nums",
              stock.toneClass
            )}
          >
            {stock.label}
          </span>
          {showActions ? (
            <ProductRowActions
              product={product}
              variant={primaryVariant}
              botUsername={botUsername}
              botConnected={botConnected}
              telegramChannelId={telegramChannelId}
              canEditCatalog={canEditCatalog}
              canAdjustStock={canAdjustStock}
              isTogglingPublish={isTogglingPublish}
              onEdit={onEdit}
              onAdjustStock={onAdjustStock}
              onTogglePublish={onTogglePublish}
              onPostToChannel={onPostToChannel}
              onDelete={onDelete}
            />
          ) : null}
        </div>
      </article>
    </li>
  )
}

export function ProductGrid({
  products,
  switchingPage = false,
  isActionPending,
  ...cardProps
}: ProductGridProps) {
  return (
    <ul
      role="list"
      aria-label="Products grid"
      aria-busy={switchingPage || undefined}
      className={cx(
        "grid grid-cols-1 gap-3 border-t border-separator-border p-3 transition-opacity duration-150 ease-out motion-reduce:transition-none sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
        switchingPage && "opacity-60"
      )}
    >
      {products.map((product) => (
        <ProductGridCard
          key={product.id}
          product={product}
          isTogglingPublish={isActionPending(`product:${product.id}`)}
          {...cardProps}
        />
      ))}
    </ul>
  )
}

export function ProductGridSkeleton({
  label,
  count = 8,
}: {
  label: string
  count?: number
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="grid grid-cols-1 gap-3 border-t border-separator-border p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="flex min-w-0 flex-col overflow-clip rounded-2xl surface-card"
        >
          <div className="relative">
            <Skeleton shape="rect" className="aspect-4/3 w-full rounded-none" />
            <Skeleton
              shape="rect"
              className="absolute end-2 top-2 h-5 w-16 rounded-full"
            />
          </div>
          <div className="flex flex-col gap-2 px-3 pt-3 pb-2.5">
            <Skeleton shape="text" className="h-4 w-3/4" />
            <Skeleton shape="text" className="h-3.5 w-1/2" />
            <div className="flex items-center pt-2">
              <Skeleton shape="rect" className="h-5 w-14 rounded-md" />
            </div>
          </div>
          <div className="flex h-12 items-center justify-between border-t border-separator-border px-3 py-2">
            <Skeleton shape="text" className="h-3.5 w-24" />
            <Skeleton shape="rect" className="size-8 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  )
}
