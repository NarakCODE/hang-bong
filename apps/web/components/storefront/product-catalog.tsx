"use client"

import NextImage from "next/image"
import {
  Badge,
  Button,
  Caption,
  Card,
  Cell,
  IconButton,
  Image as TelegramImage,
  Placeholder,
  Section,
  Subheadline,
  Text,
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

function formatVariantGroupLabel(product: ProductRecord): string | undefined {
  if (product.variants.length <= 1) return undefined
  return `${product.variants.length} options · ${product.variants
    .map((variant) => variant.title)
    .join(", ")}`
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
      <div className="flex w-22 shrink-0 justify-end">
        <Badge
          type="number"
          mode="critical"
          className="m-0 w-full justify-center"
        >
          Sold out
        </Badge>
      </div>
    )
  }

  if (hasMultipleVariants) {
    return (
      <div className="w-26 shrink-0">
        <Button
          type="button"
          mode="bezeled"
          size="s"
          stretched
          onClick={() => {
            triggerHaptic("selection")
            onSelectProduct(product.id, defaultVariant.id)
          }}
          className="h-8 justify-center tabular-nums"
        >
          {totalQty > 0 ? `In cart (${totalQty})` : "Options"}
        </Button>
      </div>
    )
  }

  if (defaultQty === 0) {
    return (
      <div className="w-22 shrink-0">
        <Button
          type="button"
          mode="bezeled"
          size="s"
          stretched
          before={<PlusIcon aria-hidden="true" className="size-3.5" />}
          onClick={() => {
            triggerHaptic("light")
            onUpdateCart(defaultVariant.id, 1, defaultVariant.availableQty)
          }}
          className="h-8 justify-center"
        >
          Add
        </Button>
      </div>
    )
  }

  return (
    <div className="flex h-8 w-22 shrink-0 items-center justify-between gap-1">
      <IconButton
        type="button"
        mode="gray"
        size="s"
        aria-label={`Decrease quantity for ${product.name}`}
        onClick={() => {
          triggerHaptic("light")
          onUpdateCart(defaultVariant.id, -1, defaultVariant.availableQty)
        }}
        className="size-7"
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
        className="size-7"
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
          <ShoppingBagIcon aria-hidden="true" className="size-10" />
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
        const variantGroupLabel = formatVariantGroupLabel(product)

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
                className="cursor-pointer"
              >
                <TelegramImage
                  size={48}
                  src={safeProductImage ?? undefined}
                  alt={product.name}
                  fallbackIcon={
                    <ShoppingBagIcon aria-hidden="true" className="size-5" />
                  }
                />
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
              {variantGroupLabel ? (
                <Caption
                  level="1"
                  className="line-clamp-1 text-text-secondary"
                >
                  {variantGroupLabel}
                </Caption>
              ) : product.nameKm && product.nameKm !== product.name ? (
                <Caption
                  level="1"
                  className="line-clamp-1 leading-relaxed text-text-secondary"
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
        const variantGroupLabel = formatVariantGroupLabel(product)

        return (
          <Card
            key={product.id}
            type="plain"
            className="flex w-full flex-col justify-between shadow-none"
            style={{ backgroundColor: "var(--tgui--card_bg_color)" }}
          >
            <button
              type="button"
              onClick={() => {
                triggerHaptic("selection")
                onSelectProduct(product.id, defaultVariant.id)
              }}
              className="w-full cursor-pointer text-left"
            >
              {safeProductImage ? (
                <div
                  className={cn(
                    "relative w-full overflow-hidden",
                    isFeatured ? "aspect-video" : "aspect-square"
                  )}
                >
                  <NextImage
                    src={safeProductImage}
                    alt={product.name}
                    width={isFeatured ? 480 : 240}
                    height={isFeatured ? 270 : 240}
                    unoptimized
                    className="size-full object-cover"
                  />
                </div>
              ) : null}

              <Card.Cell
                Component="div"
                readOnly
                multiline
                className={cn("shadow-none", !isFeatured && "px-3")}
                subtitle={
                  isFeatured ? (
                    variantGroupLabel ||
                    (product.nameKm && product.nameKm !== product.name
                      ? product.nameKm
                      : undefined)
                  ) : (
                    <span className="flex flex-col gap-0.5">
                      {variantGroupLabel ? (
                        <Caption
                          level="1"
                          className="line-clamp-1 text-text-secondary"
                        >
                          {variantGroupLabel}
                        </Caption>
                      ) : null}
                      <Subheadline
                        level="2"
                        weight="2"
                        className="tabular-nums text-text-primary"
                      >
                        {priceLabel}
                      </Subheadline>
                    </span>
                  )
                }
              >
                {product.name}
              </Card.Cell>
            </button>

            {isFeatured ? (
              <Card.Cell
                Component="div"
                readOnly
                className="shadow-none"
                after={
                  <div className="flex h-8 items-center">
                    <ProductActionControls
                      product={product}
                      cart={cart}
                      onSelectProduct={onSelectProduct}
                      onUpdateCart={onUpdateCart}
                    />
                  </div>
                }
              >
                <Subheadline level="1" weight="2" className="tabular-nums">
                  {priceLabel}
                </Subheadline>
              </Card.Cell>
            ) : (
              <div className="flex items-center justify-end px-3 pb-3">
                <div className="flex h-8 items-center">
                  <ProductActionControls
                    product={product}
                    cart={cart}
                    onSelectProduct={onSelectProduct}
                    onUpdateCart={onUpdateCart}
                  />
                </div>
              </div>
            )}
          </Card>
        )
      })}
    </div>
  )
}
