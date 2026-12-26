"use client"

import * as React from "react"
import NextImage from "next/image"
import { RiAddLine, RiShoppingBagLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { cx } from "@workspace/ui/utils/cx"
import {
  khmerLeading,
  QuantityStepper,
} from "@/components/storefront/shop-parts"
import { triggerHaptic } from "@/components/storefront/telegram-webapp"
import type { ProductRecord } from "@/lib/api/schemas"
import { formatMoney, type StorefrontUiConfig } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  getProductCartQty,
  getProductPriceSummary,
} from "@/lib/storefront-helpers"

interface ProductCatalogProps {
  products: readonly ProductRecord[]
  currency: "USD" | "KHR"
  productLayout: StorefrontUiConfig["productLayout"]
  cart: Record<string, number>
  activeCategoryLabel?: string
  hasActiveFilters: boolean
  onResetFilters: () => void
  onSelectProduct: (productId: string, variantId: string) => void
  onUpdateCart: (variantId: string, delta: number, maxQty: number) => void
}

type ProductActions = Pick<
  ProductCatalogProps,
  "cart" | "onSelectProduct" | "onUpdateCart"
>

const OPEN_BUTTON =
  "cursor-pointer text-start outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-inset active:bg-background-secondary-default"

function ProductActionControls({
  product,
  cart,
  className,
  onSelectProduct,
  onUpdateCart,
}: ProductActions & { product: ProductRecord; className: string }) {
  const variant = product.variants[0]
  if (!variant) return null

  if (getProductPriceSummary(product).totalAvailable <= 0) {
    return (
      <Button variant="secondary" size="small" disabled className={className}>
        Sold out
      </Button>
    )
  }

  if (product.variants.length > 1) {
    const qty = getProductCartQty(product, cart)
    return (
      <Button
        size="small"
        variant={qty > 0 ? "ghost" : "secondary"}
        onClick={() => {
          triggerHaptic("selection")
          onSelectProduct(product.id, variant.id)
        }}
        className={cx("tabular-nums", className)}
      >
        {qty > 0 ? `In cart (${qty})` : "Options"}
      </Button>
    )
  }

  const qty = cart[variant.id] ?? 0
  if (qty === 0) {
    return (
      <Button
        size="small"
        variant="secondary"
        leadingIcon={RiAddLine}
        aria-label={`Add ${product.name} to cart`}
        onClick={() => {
          triggerHaptic("light")
          onUpdateCart(variant.id, 1, variant.availableQty)
        }}
        className={className}
      >
        Add
      </Button>
    )
  }

  return (
    <QuantityStepper
      name={product.name}
      qty={qty}
      max={variant.availableQty}
      onStep={(delta) => onUpdateCart(variant.id, delta, variant.availableQty)}
      className={cx("h-8", className)}
    />
  )
}

function ProductImage({
  product,
  size,
  dimmed,
  className,
}: {
  product: ProductRecord
  size: number
  dimmed: boolean
  className: string
}) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)
  const src = toSafeMediaUrl(product.imageUrl)
  return (
    <div
      className={cx(
        "flex shrink-0 items-center justify-center overflow-hidden bg-background-secondary-default",
        dimmed && "opacity-60",
        className
      )}
    >
      {src && failedSrc !== src ? (
        <NextImage
          src={src}
          alt=""
          width={size}
          height={size}
          unoptimized
          draggable={false}
          onError={() => setFailedSrc(src)}
          className="block size-full object-cover"
        />
      ) : (
        <RiShoppingBagLine
          aria-hidden="true"
          className="size-6 text-foreground-icon-tertiary"
        />
      )}
    </div>
  )
}

/** Names of the options, or the Khmer name when there is only one option. */
function ProductSubtitle({ product }: { product: ProductRecord }) {
  const text =
    product.variants.length > 1
      ? `${product.variants.length} options · ${product.variants
          .map((variant) => variant.title)
          .join(", ")}`
      : product.nameKm !== product.name
        ? product.nameKm
        : null
  if (!text) return null
  return (
    <span
      className={cx(
        "line-clamp-1 text-body-2-regular text-text-secondary",
        khmerLeading(text)
      )}
    >
      {text}
    </span>
  )
}

export function ProductCatalog({
  products,
  currency,
  productLayout,
  cart,
  activeCategoryLabel,
  hasActiveFilters,
  onResetFilters,
  onSelectProduct,
  onUpdateCart,
}: ProductCatalogProps) {
  const visibleProducts = products.filter(
    (product) => product.variants.length > 0
  )

  if (visibleProducts.length === 0) {
    return (
      <EmptyState
        size="page"
        figure="no-results"
        title={hasActiveFilters ? "No products match" : "No products yet"}
        description={
          hasActiveFilters
            ? "Try another category or clear your search."
            : "This store has not added any products."
        }
        actions={
          hasActiveFilters ? (
            <Button variant="secondary" onClick={onResetFilters}>
              Clear filters
            </Button>
          ) : null
        }
      />
    )
  }

  const summaryLabel = activeCategoryLabel ?? "All items"
  const isList = productLayout === "list_compact"
  const isFeatured = productLayout === "featured_cards"

  return (
    <div className="flex flex-col gap-3 px-4 pt-3">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <p className="flex min-w-0 items-baseline gap-1.5">
          <span
            className={cx(
              "truncate text-body-medium text-text-primary",
              khmerLeading(summaryLabel)
            )}
          >
            {summaryLabel}
          </span>
          <span className="shrink-0 text-body-2-regular text-text-secondary tabular-nums">
            {visibleProducts.length}
          </span>
        </p>
        {hasActiveFilters ? (
          <Button
            variant="secondary"
            size="small"
            onClick={() => {
              triggerHaptic("selection")
              onResetFilters()
            }}
          >
            Reset
          </Button>
        ) : null}
      </div>

      <div
        className={cx(
          isList &&
            "divide-y divide-separator-border overflow-hidden rounded-3xl border border-border-button-default",
          isFeatured && "flex flex-col gap-3",
          !isList && !isFeatured && "grid grid-cols-2 gap-3"
        )}
      >
        {visibleProducts.map((product) => {
          const variant = product.variants[0]!
          const price = getProductPriceSummary(product)
          const priceLabel = price.hasMultiplePrices
            ? `From ${formatMoney(price.minPriceMinor, currency)}`
            : formatMoney(variant.priceMinor, currency)
          const soldOut = price.totalAvailable <= 0
          const open = () => {
            triggerHaptic("selection")
            onSelectProduct(product.id, variant.id)
          }
          const actions = { product, cart, onSelectProduct, onUpdateCart }

          if (isList) {
            return (
              <article
                key={product.id}
                className="flex items-center gap-3 pe-3 has-[>button:active]:bg-background-secondary-default"
              >
                <button
                  type="button"
                  onClick={open}
                  className={cx(
                    "flex min-w-0 flex-1 items-center gap-3 py-3 ps-3",
                    OPEN_BUTTON
                  )}
                >
                  <ProductImage
                    product={product}
                    size={56}
                    dimmed={soldOut}
                    className="size-14 rounded-xl"
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span
                      title={product.name}
                      className={cx(
                        "line-clamp-1 text-body-medium wrap-anywhere text-text-primary",
                        khmerLeading(product.name)
                      )}
                    >
                      {product.name}
                    </span>
                    <ProductSubtitle product={product} />
                    <span className="text-body-medium text-text-primary tabular-nums">
                      {priceLabel}
                    </span>
                  </span>
                </button>
                <ProductActionControls
                  {...actions}
                  className="min-w-26 shrink-0 whitespace-nowrap"
                />
              </article>
            )
          }

          return (
            <article
              key={product.id}
              className={cx(
                "flex min-w-0 flex-col overflow-hidden border border-border-button-default bg-background-full",
                isFeatured ? "rounded-3xl" : "rounded-2xl"
              )}
            >
              <button
                type="button"
                onClick={open}
                className={cx("flex flex-1 flex-col", OPEN_BUTTON)}
              >
                <ProductImage
                  product={product}
                  size={isFeatured ? 480 : 240}
                  dimmed={soldOut}
                  className={cx(
                    "w-full",
                    isFeatured ? "aspect-video" : "aspect-square"
                  )}
                />
                <span
                  className={cx(
                    "flex w-full flex-1 flex-col gap-0.5",
                    isFeatured ? "px-4 pt-3" : "px-3 pt-2.5"
                  )}
                >
                  <span
                    title={product.name}
                    className={cx(
                      "line-clamp-2 text-body-medium wrap-anywhere text-text-primary",
                      khmerLeading(product.name)
                    )}
                  >
                    {product.name}
                  </span>
                  {isFeatured ? (
                    <ProductSubtitle product={product} />
                  ) : (
                    <span className="mt-auto text-body-regular text-text-secondary tabular-nums">
                      {priceLabel}
                    </span>
                  )}
                </span>
              </button>
              {isFeatured ? (
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="text-headline-semibold text-text-primary tabular-nums">
                    {priceLabel}
                  </span>
                  <ProductActionControls
                    {...actions}
                    className="min-w-26 shrink-0 whitespace-nowrap"
                  />
                </div>
              ) : (
                <div className="p-3 pt-2.5">
                  <ProductActionControls {...actions} className="w-full" />
                </div>
              )}
            </article>
          )
        })}
      </div>
    </div>
  )
}
