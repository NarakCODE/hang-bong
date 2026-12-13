"use client"

import NextImage from "next/image"
import { Button } from "@workspace/ui/components/ui/button"
import { triggerHaptic } from "@/components/storefront/telegram-webapp"
import type { ProductRecord } from "@/lib/api/schemas"
import { formatMoney, type StorefrontUiConfig } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  getProductCartQty,
  getProductPriceSummary,
} from "@/lib/storefront-helpers"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { MinusSignIcon, Add01Icon, ShoppingBag01Icon } from "@hugeicons/core-free-icons";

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

const KHMER_SCRIPT_RE = /[\u1780-\u17FF]/

function formatVariantGroupLabel(product: ProductRecord): string | undefined {
  if (product.variants.length <= 1) return undefined
  return `${product.variants.length} options · ${product.variants
    .map((variant) => variant.title)
    .join(", ")}`
}

function ProductActionControls({
  product,
  cart,
  fullWidth = false,
  onSelectProduct,
  onUpdateCart,
}: {
  product: ProductRecord
  cart: Record<string, number>
  fullWidth?: boolean
  onSelectProduct: (productId: string, variantId: string) => void
  onUpdateCart: (variantId: string, delta: number, maxQty: number) => void
}) {
  const defaultVariant = product.variants[0]
  if (!defaultVariant) return null
  const { totalAvailable } = getProductPriceSummary(product)
  const outOfStock = totalAvailable <= 0
  const hasMultipleVariants = product.variants.length > 1
  const totalQty = getProductCartQty(product, cart)
  const defaultQty = cart[defaultVariant.id] ?? 0
  const widthClass = fullWidth ? "w-full" : "w-26 shrink-0"

  if (outOfStock) {
    return (
      <div
        className={cn(
          widthClass,
          "flex h-9 items-center justify-center rounded-lg bg-bg-secondary px-2 text-body-mini-medium text-text-tertiary"
        )}
      >
        Sold out
      </div>
    )
  }

  if (hasMultipleVariants) {
    return (
      <button
        type="button"
        onClick={() => {
          triggerHaptic("selection")
          onSelectProduct(product.id, defaultVariant.id)
        }}
        className={cn(
          widthClass,
          "hangbong-tma-pressable flex h-9 items-center justify-center rounded-lg border px-2.5 text-body-small-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          totalQty > 0
            ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
            : "border-border-gray bg-bg-secondary text-text-primary"
        )}
      >
        {totalQty > 0 ? `In cart (${totalQty})` : "Options"}
      </button>
    )
  }

  if (defaultQty === 0) {
    return (
      <button
        type="button"
        onClick={() => {
          triggerHaptic("light")
          onUpdateCart(defaultVariant.id, 1, defaultVariant.availableQty)
        }}
        className={cn(
          widthClass,
          "hangbong-tma-pressable flex h-9 items-center justify-center gap-1 rounded-lg border border-blue-border bg-blue-muted-fill px-2.5 text-body-small-medium text-blue-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        )}
      >
        <HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0" />
        <span>Add</span>
      </button>
    )
  }

  return (
    <div
      className={cn(
        widthClass,
        "flex h-9 items-center justify-between rounded-lg border border-blue-border bg-blue-muted-fill px-1"
      )}
    >
      <button
        type="button"
        aria-label={`Decrease quantity for ${product.name}`}
        onClick={() => {
          triggerHaptic("light")
          onUpdateCart(defaultVariant.id, -1, defaultVariant.availableQty)
        }}
        className="hangbong-tma-pressable inline-flex size-7 shrink-0 items-center justify-center rounded-md text-blue-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
      </button>
      <span className="min-w-6 text-center text-body-small-medium text-blue-emphasis tabular-nums">
        {defaultQty}
      </span>
      <button
        type="button"
        disabled={defaultQty >= defaultVariant.availableQty}
        aria-label={`Increase quantity for ${product.name}`}
        onClick={() => {
          triggerHaptic("light")
          onUpdateCart(defaultVariant.id, 1, defaultVariant.availableQty)
        }}
        className="hangbong-tma-pressable inline-flex size-7 shrink-0 items-center justify-center rounded-md text-blue-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
      >
        <HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
      </button>
    </div>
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
  if (products.length === 0) {
    return (
      <div className="mx-4 mt-4 flex flex-col items-center gap-3 rounded-xl border border-border-gray bg-bg-primary px-5 py-10 text-center">
        <HugeiconsIcon icon={ShoppingBag01Icon} strokeWidth={2} aria-hidden="true" className="size-9 text-text-tertiary" />
        <div className="flex flex-col gap-1">
          <p className="text-body-regular-medium text-text-primary">
            No products found
          </p>
          <p className="text-body-small-regular text-text-secondary">
            Try another category or search term.
          </p>
        </div>
        {hasActiveFilters ? (
          <Button
            type="button"
            mode="secondary"
            size="small"
            onClick={() => {
              triggerHaptic("selection")
              onResetFilters()
            }}
          >
            Clear filters
          </Button>
        ) : null}
      </div>
    )
  }

  const visibleProducts = products.filter((p) => p.variants.length > 0)
  const summaryLabel = activeCategoryLabel || "All items"
  const catalogSummary = (
    <div className="flex items-baseline justify-between gap-3 px-4 pt-3">
      <div className="flex min-w-0 items-baseline gap-2">
        <span
          className={cn(
            "truncate text-body-mini-medium text-text-secondary",
            KHMER_SCRIPT_RE.test(summaryLabel) && "leading-relaxed"
          )}
        >
          {summaryLabel}
        </span>
        <span className="shrink-0 text-body-mini-regular text-text-tertiary tabular-nums">
          {visibleProducts.length}
        </span>
      </div>
      {hasActiveFilters ? (
        <button
          type="button"
          onClick={() => {
            triggerHaptic("selection")
            onResetFilters()
          }}
          className="hangbong-tma-pressable shrink-0 rounded-md px-1.5 py-0.5 text-body-mini-medium text-blue-emphasis focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Reset
        </button>
      ) : null}
    </div>
  )

  if (productLayout === "list_compact") {
    return (
      <div className="flex flex-col pb-2">
        {catalogSummary}
        <div className="mx-4 mt-2 divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary">
          {visibleProducts.map((product) => {
            const defaultVariant = product.variants[0]!
            const safeProductImage = toSafeMediaUrl(product.imageUrl)
            const priceSummary = getProductPriceSummary(product)
            const priceLabel = priceSummary.hasMultiplePrices
              ? `From ${formatMoney(priceSummary.minPriceMinor, currency)}`
              : formatMoney(defaultVariant.priceMinor, currency)
            const variantGroupLabel = formatVariantGroupLabel(product)
            const outOfStock = priceSummary.totalAvailable <= 0

            return (
              <div key={product.id} className="flex items-center gap-3 p-3">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic("selection")
                    onSelectProduct(product.id, defaultVariant.id)
                  }}
                  className="hangbong-tma-pressable flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div
                    className={cn(
                      "hangbong-tma-card-media flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-bg-secondary ring-1 ring-inset ring-border",
                      outOfStock && "opacity-60"
                    )}
                  >
                    {safeProductImage ? (
                      <NextImage
                        src={safeProductImage}
                        alt={product.name}
                        width={56}
                        height={56}
                        unoptimized
                        draggable={false}
                        className="block size-full object-cover"
                      />
                    ) : (
                      <HugeiconsIcon icon={ShoppingBag01Icon} strokeWidth={2} aria-hidden="true" className="size-5 text-text-tertiary" />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span
                      className={cn(
                        "line-clamp-1 text-body-small-medium text-text-primary",
                        KHMER_SCRIPT_RE.test(product.name) && "leading-relaxed"
                      )}
                    >
                      {product.name}
                    </span>
                    {variantGroupLabel ? (
                      <span className="line-clamp-1 text-body-mini-regular text-text-secondary">
                        {variantGroupLabel}
                      </span>
                    ) : product.nameKm && product.nameKm !== product.name ? (
                      <span className="line-clamp-1 text-body-mini-regular text-text-secondary leading-relaxed">
                        {product.nameKm}
                      </span>
                    ) : null}
                    <span className="text-body-small-medium text-text-primary tabular-nums">
                      {priceLabel}
                    </span>
                  </div>
                </button>

                <ProductActionControls
                  product={product}
                  cart={cart}
                  onSelectProduct={onSelectProduct}
                  onUpdateCart={onUpdateCart}
                />
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  const isFeatured = productLayout === "featured_cards"

  return (
    <div className="flex flex-col pb-2">
      {catalogSummary}
      <div
        className={cn(
          "px-4 pt-2",
          isFeatured ? "flex flex-col gap-3" : "grid grid-cols-2 gap-2.5"
        )}
      >
        {visibleProducts.map((product) => {
          const defaultVariant = product.variants[0]!
          const safeProductImage = toSafeMediaUrl(product.imageUrl)
          const priceSummary = getProductPriceSummary(product)
          const priceLabel = priceSummary.hasMultiplePrices
            ? `From ${formatMoney(priceSummary.minPriceMinor, currency)}`
            : formatMoney(defaultVariant.priceMinor, currency)
          const variantGroupLabel = formatVariantGroupLabel(product)
          const outOfStock = priceSummary.totalAvailable <= 0

          if (isFeatured) {
            return (
              <article
                key={product.id}
                className="flex flex-col overflow-hidden rounded-xl border border-border-gray bg-bg-primary"
              >
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic("selection")
                    onSelectProduct(product.id, defaultVariant.id)
                  }}
                  className="hangbong-tma-pressable flex flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div
                    className={cn(
                      "hangbong-tma-card-media flex aspect-video w-full items-center justify-center overflow-hidden border-b border-border-gray bg-bg-secondary",
                      outOfStock && "opacity-60"
                    )}
                  >
                    {safeProductImage ? (
                      <NextImage
                        src={safeProductImage}
                        alt={product.name}
                        width={480}
                        height={270}
                        unoptimized
                        draggable={false}
                        className="block size-full object-cover"
                      />
                    ) : (
                      <HugeiconsIcon icon={ShoppingBag01Icon} strokeWidth={2} aria-hidden="true" className="size-8 text-text-tertiary" />
                    )}
                  </div>
                  <div className="flex flex-col gap-0.5 px-3.5 py-2.5">
                    <span
                      className={cn(
                        "line-clamp-2 text-body-regular-medium text-text-primary",
                        KHMER_SCRIPT_RE.test(product.name) && "leading-relaxed"
                      )}
                    >
                      {product.name}
                    </span>
                    {variantGroupLabel ? (
                      <span className="line-clamp-1 text-body-mini-regular text-text-secondary">
                        {variantGroupLabel}
                      </span>
                    ) : product.nameKm && product.nameKm !== product.name ? (
                      <span className="line-clamp-1 text-body-mini-regular text-text-secondary leading-relaxed">
                        {product.nameKm}
                      </span>
                    ) : null}
                  </div>
                </button>

                <div className="flex items-center justify-between gap-3 border-t border-border-gray px-3.5 py-2.5">
                  <span className="text-body-regular-medium text-text-primary tabular-nums">
                    {priceLabel}
                  </span>
                  <ProductActionControls
                    product={product}
                    cart={cart}
                    onSelectProduct={onSelectProduct}
                    onUpdateCart={onUpdateCart}
                  />
                </div>
              </article>
            )
          }

          return (
            <article
              key={product.id}
              className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border-gray bg-bg-primary"
            >
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("selection")
                  onSelectProduct(product.id, defaultVariant.id)
                }}
                className="hangbong-tma-pressable flex flex-1 flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div
                  className={cn(
                    "hangbong-tma-card-media flex aspect-square w-full items-center justify-center overflow-hidden border-b border-border-gray bg-bg-secondary",
                    outOfStock && "opacity-60"
                  )}
                >
                  {safeProductImage ? (
                    <NextImage
                      src={safeProductImage}
                      alt={product.name}
                      width={240}
                      height={240}
                      unoptimized
                      draggable={false}
                      className="block size-full object-cover"
                    />
                  ) : (
                    <HugeiconsIcon icon={ShoppingBag01Icon} strokeWidth={2} aria-hidden="true" className="size-8 text-text-tertiary" />
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between gap-1 px-2.5 pt-2.5 pb-2">
                  <span
                    className={cn(
                      "line-clamp-2 text-body-small-medium leading-snug text-text-primary",
                      KHMER_SCRIPT_RE.test(product.name) && "leading-relaxed"
                    )}
                  >
                    {product.name}
                  </span>
                  <span className="mt-auto text-body-small-medium text-text-primary tabular-nums">
                    {priceLabel}
                  </span>
                </div>
              </button>

              <div className="px-2.5 pb-2.5">
                <ProductActionControls
                  product={product}
                  cart={cart}
                  fullWidth
                  onSelectProduct={onSelectProduct}
                  onUpdateCart={onUpdateCart}
                />
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}
