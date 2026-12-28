"use client"

import * as React from "react"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { cx } from "@workspace/ui/utils/cx"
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

interface ExitingCartEntry {
  item: CartSummaryItem
  productName: string
  variants: readonly ProductRecord["variants"][number][]
  productOrder: number
  itemOrder: number
}

const ROW_TRANSITION =
  "grid transition-[grid-template-rows,opacity,padding] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity"

export function CartProductSections({
  items,
  products,
  currency,
  disabled = false,
  onUpdateCart,
  onSwitchVariant,
}: CartProductSectionsProps) {
  const [prevItems, setPrevItems] =
    React.useState<readonly CartSummaryItem[]>(items)
  const [prevProducts, setPrevProducts] =
    React.useState<readonly ProductRecord[]>(products)
  const [exitingByVariant, setExitingByVariant] = React.useState<
    Record<string, ExitingCartEntry>
  >({})

  if (prevItems !== items || prevProducts !== products) {
    const prevGroups = groupCartItemsByProduct(prevItems, prevProducts)
    const activeVariantIds = new Set(items.map((item) => item.variantId))
    let nextExiting = exitingByVariant
    let changed = false

    for (const variantId of Object.keys(nextExiting)) {
      if (activeVariantIds.has(variantId)) {
        if (!changed) {
          nextExiting = { ...nextExiting }
          changed = true
        }
        delete nextExiting[variantId]
      }
    }

    prevGroups.forEach((group, productOrder) => {
      group.items.forEach((item, itemOrder) => {
        if (!activeVariantIds.has(item.variantId)) {
          if (!changed) {
            nextExiting = { ...nextExiting }
            changed = true
          }
          nextExiting[item.variantId] = {
            item,
            productName: group.productName,
            variants: group.variants,
            productOrder,
            itemOrder,
          }
        }
      })
    })

    setPrevItems(items)
    setPrevProducts(products)
    if (changed) {
      setExitingByVariant(nextExiting)
    }
  }

  const removeExiting = React.useCallback((variantId: string) => {
    setExitingByVariant((prev) => {
      if (!prev[variantId]) return prev
      const next = { ...prev }
      delete next[variantId]
      return next
    })
  }, [])

  const exitingKeys = Object.keys(exitingByVariant)
  const exitingSignature = exitingKeys.join(",")

  React.useEffect(() => {
    if (!exitingSignature) return
    const timer = window.setTimeout(() => {
      setExitingByVariant((prev) => {
        const keys = exitingSignature.split(",")
        let mutated = false
        const next = { ...prev }
        for (const key of keys) {
          if (key && next[key]) {
            delete next[key]
            mutated = true
          }
        }
        return mutated ? next : prev
      })
    }, 240)
    return () => window.clearTimeout(timer)
  }, [exitingSignature])

  const activeGroups = groupCartItemsByProduct(items, products)

  type RenderItem = {
    item: CartSummaryItem
    exiting: boolean
    order: number
  }
  type RenderGroup = {
    productId: string
    productName: string
    variants: readonly ProductRecord["variants"][number][]
    order: number
    items: RenderItem[]
  }

  const mergedGroups = new Map<string, RenderGroup>()

  activeGroups.forEach((group, idx) => {
    mergedGroups.set(group.productId, {
      productId: group.productId,
      productName: group.productName,
      variants: group.variants,
      order: idx,
      items: group.items.map((item, itemIdx) => ({
        item,
        exiting: false,
        order: itemIdx,
      })),
    })
  })

  for (const entry of Object.values(exitingByVariant)) {
    const existing = mergedGroups.get(entry.item.productId)
    if (existing) {
      existing.items.push({
        item: entry.item,
        exiting: true,
        order: entry.itemOrder,
      })
    } else {
      mergedGroups.set(entry.item.productId, {
        productId: entry.item.productId,
        productName: entry.productName,
        variants: entry.variants,
        order: entry.productOrder,
        items: [
          {
            item: entry.item,
            exiting: true,
            order: entry.itemOrder,
          },
        ],
      })
    }
  }

  const orderedGroups = [...mergedGroups.values()].sort(
    (a, b) => a.order - b.order
  )
  const lastActiveGroupIndex = orderedGroups.reduce(
    (last, group, index) =>
      group.items.some((entry) => !entry.exiting) ? index : last,
    -1
  )

  return (
    <div className="flex flex-col">
      {orderedGroups.map((group, groupIndex) => {
        const sortedItems = [...group.items].sort((a, b) => a.order - b.order)
        const groupExiting = sortedItems.every((entry) => entry.exiting)
        const isLastActive = groupIndex === lastActiveGroupIndex
        const selectedVariantIds = new Set(
          sortedItems
            .filter((entry) => !entry.exiting)
            .map((entry) => entry.item.variantId)
        )
        const hasMultipleVariants = group.variants.length > 1

        return (
          <div
            key={group.productId}
            aria-hidden={groupExiting || undefined}
            inert={groupExiting || undefined}
            onTransitionEnd={(event) => {
              if (
                groupExiting &&
                event.target === event.currentTarget &&
                (event.propertyName === "grid-template-rows" ||
                  event.propertyName === "opacity")
              ) {
                for (const entry of sortedItems) {
                  removeExiting(entry.item.variantId)
                }
              }
            }}
            className={cx(
              ROW_TRANSITION,
              groupExiting
                ? "pointer-events-none grid-rows-[0fr] pb-0 opacity-0 select-none"
                : cx(
                    "grid-rows-[1fr] opacity-100",
                    isLastActive ? "pb-0" : "pb-5"
                  )
            )}
          >
            <div className="min-h-0 overflow-hidden">
              <ShopSection title={group.productName}>
                {sortedItems.map(({ item, exiting }) => (
                  <div
                    key={item.variantId}
                    aria-hidden={exiting || undefined}
                    inert={exiting || undefined}
                    onTransitionEnd={(event) => {
                      if (
                        exiting &&
                        !groupExiting &&
                        event.target === event.currentTarget &&
                        (event.propertyName === "grid-template-rows" ||
                          event.propertyName === "opacity")
                      ) {
                        removeExiting(item.variantId)
                      }
                    }}
                    className={cx(
                      ROW_TRANSITION,
                      exiting
                        ? "pointer-events-none grid-rows-[0fr] opacity-0 select-none"
                        : "grid-rows-[1fr] opacity-100"
                    )}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <div className="flex flex-col gap-3 px-4 py-3">
                        {hasMultipleVariants ? (
                          <Select
                            aria-label={`Variant for ${group.productName}`}
                            selectedKey={item.variantId}
                            isDisabled={disabled || exiting}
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
                                soldOut
                                  ? " · Sold out"
                                  : inOtherRow
                                    ? " · In cart"
                                    : ""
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
                            disabled={disabled || exiting}
                            onStep={(delta) =>
                              onUpdateCart(
                                item.variantId,
                                delta,
                                item.availableQty
                              )
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </ShopSection>
            </div>
          </div>
        )
      })}
    </div>
  )
}
