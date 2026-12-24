import type { Currency } from "@hangbong/contracts"

/** A typed amount in minor units: null when empty, NaN when not a valid price. */
export function parseMinorInput(
  raw: string,
  currency: Currency
): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const num = Number(trimmed)
  if (!Number.isFinite(num) || num < 0) return Number.NaN
  return currency === "KHR" ? Math.round(num) : Math.round(num * 100)
}
