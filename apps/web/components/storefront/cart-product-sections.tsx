"use client"

import {
  Cell,
  IconButton,
  Section,
  Select,
  Text,
} from "@telegram-apps/telegram-ui"
import { triggerHaptic } from "@/components/storefront/telegram-webapp"
import type { ProductRecord } from "@/lib/api/schemas"
import { formatMoney, type Currency } from "@/lib/hangbong-types"
import {
  groupCartItemsByProduct,
  type CartSummaryItem,
} from "@/lib/storefront-helpers"
import { HugeiconsIcon } from "@hugeicons/react";
import { MinusSignIcon, Add01Icon } from "@hugeicons/core-free-icons";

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
  const groups = groupCartItemsByProduct(items, products)

  return (
    <>
      {groups.map((group) => {
        const selectedVariantIds = new Set(
          group.items.map((item) => item.variantId)
        )
        const hasMultipleVariants = group.variants.length > 1

        return (
          <Section key={group.productId} header={group.productName}>
            {group.items.flatMap((item) => {
              const rows: React.ReactElement[] = []

              if (hasMultipleVariants) {
                rows.push(
                  <Select
                    key={`${item.variantId}-select`}
                    aria-label={`Variant for ${group.productName}`}
                    value={item.variantId}
                    disabled={disabled}
                    onChange={(event) => {
                      const nextId = event.target.value
                      if (nextId && nextId !== item.variantId) {
                        triggerHaptic("selection")
                        onSwitchVariant(item.variantId, nextId)
                      }
                    }}
                  >
                    {group.variants.map((variant) => {
                      const takenByOtherRow =
                        variant.id !== item.variantId &&
                        selectedVariantIds.has(variant.id)
                      const outOfStock = variant.availableQty <= 0
                      const suffix = outOfStock
                        ? " · Sold out"
                        : takenByOtherRow
                          ? " · In cart"
                          : ""
                      return (
                        <option
                          key={variant.id}
                          value={variant.id}
                          disabled={outOfStock || takenByOtherRow}
                        >
                          {variant.title} ·{" "}
                          {formatMoney(variant.priceMinor, currency)}
                          {suffix}
                        </option>
                      )
                    })}
                  </Select>
                )
              }

              rows.push(
                <Cell
                  key={`${item.variantId}-row`}
                  Component="div"
                  readOnly
                  multiline
                  subtitle={
                    <div className="flex flex-col gap-0.5">
                      <span className="tabular-nums">
                        {hasMultipleVariants
                          ? `${formatMoney(item.priceMinor, currency)} each · ${item.availableQty} left`
                          : `${item.variantTitle} · ${formatMoney(item.priceMinor, currency)}`}
                      </span>
                      {item.note?.trim() ? (
                        <span className="text-text-secondary">
                          Note: {item.note.trim()}
                        </span>
                      ) : null}
                    </div>
                  }
                  after={
                    <div className="flex items-center gap-1.5">
                      <IconButton
                        type="button"
                        mode="gray"
                        size="s"
                        disabled={disabled}
                        aria-label={`Decrease ${group.productName} ${item.variantTitle}`}
                        onClick={() => {
                          triggerHaptic("light")
                          onUpdateCart(item.variantId, -1, item.availableQty)
                        }}
                      >
                        <HugeiconsIcon icon={MinusSignIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                      </IconButton>
                      <Text
                        weight="2"
                        className="min-w-5 text-center tabular-nums"
                      >
                        {item.qty}
                      </Text>
                      <IconButton
                        type="button"
                        mode="bezeled"
                        size="s"
                        disabled={disabled || item.qty >= item.availableQty}
                        aria-label={`Increase ${group.productName} ${item.variantTitle}`}
                        onClick={() => {
                          triggerHaptic("light")
                          onUpdateCart(item.variantId, 1, item.availableQty)
                        }}
                      >
                        <HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                      </IconButton>
                    </div>
                  }
                >
                  <Text weight="2" className="tabular-nums">
                    {formatMoney(item.lineTotalMinor, currency)}
                  </Text>
                </Cell>
              )

              return rows
            })}
          </Section>
        )
      })}
    </>
  )
}
