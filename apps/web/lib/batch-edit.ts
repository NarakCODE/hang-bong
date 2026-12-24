import type { Currency, ProductVariant } from "@/lib/hangbong-types"

export type BatchPriceMode = "raise_pct" | "lower_pct" | "set_price"
export type BatchStockMode = "add_stock" | "remove_stock" | "set_stock"
export type BatchEditMode = BatchPriceMode | BatchStockMode

export function isStockMode(mode: BatchEditMode): mode is BatchStockMode {
  return mode === "add_stock" || mode === "remove_stock" || mode === "set_stock"
}

export interface BatchEditResult {
  priceMinor: number
  onHand: number
  /** False when the variant would end up as it already is. */
  changed: boolean
}

/** True when the number makes sense for the mode, so the change can be saved. */
export function isBatchValueValid(mode: BatchEditMode, value: number): boolean {
  if (!Number.isFinite(value) || value < 0) return false
  if (mode === "set_price") return true
  if (mode === "set_stock") return Number.isInteger(value)
  if (value === 0) return false
  if (mode === "lower_pct") return value <= 100
  return isStockMode(mode) ? Number.isInteger(value) : true
}

/**
 * What a variant's price and stock become. `value` is a percentage, a price in
 * dollars or riel, or a number of units, depending on the mode. Neither the
 * price nor the stock goes below zero.
 */
export function applyBatchEdit(
  variant: Pick<ProductVariant, "priceMinor" | "onHand">,
  mode: BatchEditMode,
  value: number,
  currency: Currency
): BatchEditResult {
  let { priceMinor, onHand } = variant
  if (isBatchValueValid(mode, value)) {
    switch (mode) {
      case "raise_pct":
        priceMinor = Math.round((priceMinor * (100 + value)) / 100)
        break
      case "lower_pct":
        priceMinor = Math.round((priceMinor * (100 - value)) / 100)
        break
      case "set_price":
        priceMinor = Math.round(currency === "KHR" ? value : value * 100)
        break
      case "add_stock":
        onHand += value
        break
      case "remove_stock":
        onHand = Math.max(0, onHand - value)
        break
      case "set_stock":
        onHand = value
        break
    }
  }
  return {
    priceMinor,
    onHand,
    changed: priceMinor !== variant.priceMinor || onHand !== variant.onHand,
  }
}
