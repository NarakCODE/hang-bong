"use client"

import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import {
  QuantityStepper,
  ShopSection,
} from "@/components/storefront/shop-parts"
import { triggerHaptic } from "@/components/storefront/telegram-webapp"
import type { ProductRecord } from "@/lib/api/schemas"
import { formatMoney, type Currency } from "@/lib/hangbong-types"
import {
  groupCartItemsByProduct,
  type CartSummaryItem,
} from "@/lib/storefront-helpers"

interface CartProductSectionsProps {
  items: readonly CartSummaryItem[]
  products: readonly ProductRecord[]
  currency: Currency
  disabled?: boolean
  onUpdateCart: (variantId: string, delta: number, maxQty: number) => void
  onSwitchVariant: (fromVariantId: string, toVariantId: string) => void
}

export function CartProductSections({
  items,
  products,
  currency,
  disabled = false,
  onUpdateCart,
  onSwitchVariant,
}: CartProductSectionsProps) {
  return groupCartItemsByProduct(items, products).map((group) => {
    const selectedVariantIds = new Set(
      group.items.map((item) => item.variantId)
    )
    const hasMultipleVariants = group.variants.length > 1

    return (
      <ShopSection key={group.productId} title={group.productName}>
        {group.items.map((item) => (
          <div key={item.variantId} className="flex flex-col gap-3 px-4 py-3">
            {hasMultipleVariants ? (
              <Select
                aria-label={`Variant for ${group.productName}`}
                selectedKey={item.variantId}
                isDisabled={disabled}
                className="w-full"
                triggerClassName="w-full"
                onSelectionChange={(key) => {
                  const nextId = String(key)
                  if (nextId && nextId !== item.variantId) {
                    triggerHaptic("selection")
                    onSwitchVariant(item.variantId, nextId)
                  }
                }}
              >
                {group.variants.map((variant) => {
                  const inOtherRow =
                    variant.id !== item.variantId &&
                    selectedVariantIds.has(variant.id)
                  const soldOut = variant.availableQty <= 0
                  const label = `${variant.title} · ${formatMoney(variant.priceMinor, currency)}${
                    soldOut ? " · Sold out" : inOtherRow ? " · In cart" : ""
                  }`
                  return (
                    <SelectItem
                      key={variant.id}
                      id={variant.id}
                      textValue={label}
                      isDisabled={soldOut || inOtherRow}
                    >
                      {label}
                    </SelectItem>
                  )
                })}
              </Select>
            ) : null}

            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-body-medium text-text-primary tabular-nums">
                  {formatMoney(item.lineTotalMinor, currency)}
                </span>
                <span className="text-body-2-regular text-text-secondary tabular-nums">
                  {hasMultipleVariants
                    ? `${formatMoney(item.priceMinor, currency)} each · ${item.availableQty} left`
                    : `${item.variantTitle} · ${formatMoney(item.priceMinor, currency)}`}
                </span>
                {item.note?.trim() ? (
                  <span className="text-body-2-regular leading-relaxed wrap-break-word text-text-secondary">
                    Note: {item.note.trim()}
                  </span>
                ) : null}
              </div>
              <QuantityStepper
                name={`${group.productName} ${item.variantTitle}`}
                qty={item.qty}
                max={item.availableQty}
                disabled={disabled}
                onStep={(delta) =>
                  onUpdateCart(item.variantId, delta, item.availableQty)
                }
              />
            </div>
          </div>
        ))}
      </ShopSection>
    )
  })
}
