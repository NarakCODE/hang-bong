export const CURRENCIES = ["USD", "KHR"] as const
export type Currency = (typeof CURRENCIES)[number]

/**
 * Money is always an integer in minor units.
 * USD minor units are cents. KHR minor units are riels (KHR has no subunit).
 */
export function assertMinor(amountMinor: number, currency: Currency): void {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new Error(`Amount for ${currency} must be a safe integer minor unit`)
  }
}

export function formatMinor(amountMinor: number, currency: Currency): string {
  assertMinor(amountMinor, currency)
  if (currency === "KHR") {
    return `${amountMinor.toLocaleString("en-US")}៛`
  }
  const sign = amountMinor < 0 ? "-" : ""
  const absolute = Math.abs(amountMinor)
  const dollars = Math.trunc(absolute / 100)
  const cents = absolute % 100
  return `${sign}$${dollars}.${cents.toString().padStart(2, "0")}`
}

/** Decimal amount required by the KHQR SDK. Storage stays in minor units. */
export function minorToKhqrAmount(
  amountMinor: number,
  currency: Currency
): number {
  assertMinor(amountMinor, currency)
  if (amountMinor < 0) {
    throw new Error("KHQR amount cannot be negative")
  }
  if (currency === "KHR") return amountMinor
  const dollars = Math.trunc(amountMinor / 100)
  const cents = amountMinor % 100
  return Number(`${dollars}.${cents.toString().padStart(2, "0")}`)
}

export function khqrAmountToMinor(amount: number, currency: Currency): number {
  if (!Number.isFinite(amount)) {
    throw new Error("Bakong amount is not a finite number")
  }
  if (currency === "KHR") return Math.round(amount)
  return Math.round(amount * 100)
}
