"use client"

import Image from "next/image"
import {
  Button,
  Card,
  IconButton,
  Placeholder,
  Section,
  Subheadline,
  Text,
  Caption,
  Cell,
} from "@telegram-apps/telegram-ui"
import { MinusIcon, PlusIcon, ShoppingBagIcon } from "lucide-react"

import { triggerHaptic } from "@/components/storefront/telegram-webapp"
import type { ProductRecord } from "@/lib/api/schemas"
import { formatMoney, type StorefrontUiConfig } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  getProductCartQty,
  getProductPriceSummary,
} from "@/lib/storefront-helpers"
import { cn } from "@/lib/utils"

interface ProductCatalogProps {
  products: readonly ProductRecord[]
  currency: "USD" | "KHR"
  productLayout: StorefrontUiConfig["productLayout"]
  cart: Record<string, number>
  hasActiveFilters: boolean
  onResetFilters: () => void
  onSelectProduct: (productId: string, variantId: string) => void
  onUpdateCart: (variantId: string, delta: number, maxQty: number) => void
}

function ProductActionControls({
  product,
  cart,
  onSelectProduct,
  onUpdateCart,
}: {
  product: ProductRecord
  cart: Record<string, number>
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

  if (outOfStock) {
    return (
      <span className="inline-flex h-8 shrink-0 items-center rounded-full bg-red-muted-fill px-2.5 text-body-mini-medium text-red-emphasis">
        Sold out
      </span>
    )
  }

  if (hasMultipleVariants) {
    return (
      <Button
        type="button"
        mode="bezeled"
        size="s"
        onClick={() => {
          triggerHaptic("selection")
          onSelectProduct(product.id, defaultVariant.id)
        }}
        className="hangbong-tma-compact-btn hangbong-tma-control-radius h-8 shrink-0 tabular-nums"
      >
        {totalQty > 0 ? `In cart (${totalQty})` : "Options"}
      </Button>
    )
  }

  if (defaultQty === 0) {
    return (
      <Button
        type="button"
        mode="bezeled"
        size="s"
        before={<PlusIcon aria-hidden="true" className="size-3.5" />}
        onClick={() => {
          triggerHaptic("light")
          onUpdateCart(defaultVariant.id, 1, defaultVariant.availableQty)
        }}
        className="hangbong-tma-compact-btn hangbong-tma-control-radius h-8 shrink-0"
      >
        Add
      </Button>
    )
  }

  return (
    <div className="flex h-8 shrink-0 items-center gap-1">
      <IconButton
        type="button"
        mode="gray"
        size="s"
        aria-label={`Decrease quantity for ${product.name}`}
        onClick={() => {
          triggerHaptic("light")
          onUpdateCart(defaultVariant.id, -1, defaultVariant.availableQty)
        }}
        className="hangbong-tma-control-radius size-7"
      >
        <MinusIcon aria-hidden="true" className="size-3.5" />
      </IconButton>
      <Text weight="2" className="min-w-6 text-center tabular-nums">
        {defaultQty}
      </Text>
      <IconButton
        type="button"
        mode="bezeled"
        size="s"
        disabled={defaultQty >= defaultVariant.availableQty}
        aria-label={`Increase quantity for ${product.name}`}
        onClick={() => {
          triggerHaptic("light")
          onUpdateCart(defaultVariant.id, 1, defaultVariant.availableQty)
        }}
        className="hangbong-tma-control-radius size-7"
      >
        <PlusIcon aria-hidden="true" className="size-3.5" />
      </IconButton>
    </div>
  )
}

export function ProductCatalog({
  products,
  currency,
  productLayout,
  cart,
  hasActiveFilters,
  onResetFilters,
  onSelectProduct,
  onUpdateCart,
}: ProductCatalogProps) {
  if (products.length === 0) {
    return (
      <Section>
        <Placeholder
          header="No products found"
          description="Try another category or search term."
          action={
            hasActiveFilters ? (
              <Button
                type="button"
                mode="bezeled"
                size="s"
                onClick={onResetFilters}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        >
          <ShoppingBagIcon
            aria-hidden="true"
            className="size-10 hangbong-tma-hint"
          />
        </Placeholder>
      </Section>
    )
  }

  if (productLayout === "list_compact") {
    const rows = products
      .filter((product) => product.variants.length > 0)
      .map((product) => {
        const defaultVariant = product.variants[0]!
        const safeProductImage = toSafeMediaUrl(product.imageUrl)
        const priceSummary = getProductPriceSummary(product)
        const priceLabel = priceSummary.hasMultiplePrices
          ? `From ${formatMoney(priceSummary.minPriceMinor, currency)}`
          : formatMoney(defaultVariant.priceMinor, currency)

        return (
          <Cell
            key={product.id}
            Component="div"
            readOnly
            multiline
            before={
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("selection")
                  onSelectProduct(product.id, defaultVariant.id)
                }}
                aria-label={`View ${product.name}`}
                className="hangbong-tma-media-frame flex size-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg"
              >
                {safeProductImage ? (
                  <Image
                    src={safeProductImage}
                    alt={product.name}
                    width={48}
                    height={48}
                    unoptimized
                    className="size-full object-cover"
                  />
                ) : (
                  <ShoppingBagIcon
                    aria-hidden="true"
                    className="size-5 hangbong-tma-hint"
                  />
                )}
              </button>
            }
            after={
              <ProductActionControls
                product={product}
                cart={cart}
                onSelectProduct={onSelectProduct}
                onUpdateCart={onUpdateCart}
              />
            }
          >
            <button
              type="button"
              onClick={() => {
                triggerHaptic("selection")
                onSelectProduct(product.id, defaultVariant.id)
              }}
              className="flex w-full cursor-pointer flex-col gap-0.5 text-left"
            >
              <Text weight="2" className="line-clamp-1">
                {product.name}
              </Text>
              {product.nameKm && product.nameKm !== product.name ? (
                <Caption
                  level="1"
                  className="hangbong-tma-hint line-clamp-1 leading-relaxed"
                >
                  {product.nameKm}
                </Caption>
              ) : null}
              <Subheadline level="2" weight="2" className="tabular-nums">
                {priceLabel}
              </Subheadline>
            </button>
          </Cell>
        )
      })

    return <Section header="Catalog">{rows}</Section>
  }

  return (
    <div
      className={cn(
        productLayout === "grid_2col"
          ? "grid grid-cols-2 gap-3"
          : "flex flex-col gap-4"
      )}
    >
      {products.map((product) => {
        const defaultVariant = product.variants[0]
        if (!defaultVariant) return null
        const safeProductImage = toSafeMediaUrl(product.imageUrl)
        const priceSummary = getProductPriceSummary(product)
        const priceLabel = priceSummary.hasMultiplePrices
          ? `From ${formatMoney(priceSummary.minPriceMinor, currency)}`
          : formatMoney(defaultVariant.priceMinor, currency)
        const isFeatured = productLayout === "featured_cards"

        return (
          <Card
            key={product.id}
            type="plain"
            className="hangbong-tma-card shadow-none justify-between gap-2.5 p-3"
          >
            <button
              type="button"
              onClick={() => {
                triggerHaptic("selection")
                onSelectProduct(product.id, defaultVariant.id)
              }}
              className="flex cursor-pointer flex-col gap-2 text-left"
            >
              {safeProductImage ? (
                <div
                  className={cn(
                    "hangbong-tma-media-frame w-full overflow-hidden rounded-lg",
                    isFeatured ? "aspect-video" : "aspect-square"
                  )}
                >
                  <Image
                    src={safeProductImage}
                    alt={product.name}
                    width={isFeatured ? 480 : 240}
                    height={isFeatured ? 270 : 240}
                    unoptimized
                    className="size-full object-cover"
                  />
                </div>
              ) : null}

              <div className="flex flex-col gap-1">
                <Subheadline
                  level={isFeatured ? "1" : "2"}
                  weight="2"
                  className="line-clamp-2"
                >
                  {product.name}
                </Subheadline>
                {isFeatured &&
                product.nameKm &&
                product.nameKm !== product.name ? (
                  <Caption
                    level="1"
                    className="hangbong-tma-hint line-clamp-1 leading-relaxed"
                  >
                    {product.nameKm}
                  </Caption>
                ) : null}
                {product.description ? (
                  <Caption
                    level="1"
                    className="hangbong-tma-hint line-clamp-2"
                  >
                    {product.description}
                  </Caption>
                ) : null}
              </div>
            </button>

            <div
              className={cn(
                "flex gap-2 pt-1",
                isFeatured
                  ? "min-h-8 items-center justify-between"
                  : "flex-col items-start sm:flex-row sm:items-center sm:justify-between"
              )}
            >
              <Subheadline
                level={isFeatured ? "1" : "2"}
                weight="2"
                className="tabular-nums"
              >
                {priceLabel}
              </Subheadline>
              <div className="flex h-8 items-center">
                <ProductActionControls
                  product={product}
                  cart={cart}
                  onSelectProduct={onSelectProduct}
                  onUpdateCart={onUpdateCart}
                />
              </div>
            </div>
          </Card>
        )
      })}
    </div>
  )
}
