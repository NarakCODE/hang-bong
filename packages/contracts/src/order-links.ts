/** One item named by its live code or SKU, as in a comment such as "A01 x2". */
export type OrderLinkItem = { code: string; qty: number }

/** Telegram allows 64 characters after `?start=`, from this set only. */
const START_PAYLOAD_MAX = 64
const START_CODE_RE = /^[A-Za-z0-9-]{1,40}$/
const MAX_ITEMS = 20

function toItem(code: string | undefined, qty: string | undefined) {
  const clean = code?.trim() ?? ""
  if (!clean || clean.length > 64) return null
  const parsed = qty === undefined ? 1 : Number(qty)
  if (!Number.isInteger(parsed) || parsed < 1) return null
  return { code: clean, qty: Math.min(99, parsed) }
}

/** The value of `?live=` on a shop link: `A01:2,B02:1`. */
export function formatOrderLinkItems(items: readonly OrderLinkItem[]): string {
  return items.map((item) => `${item.code}:${item.qty}`).join(",")
}

export function parseOrderLinkItems(value: string): OrderLinkItem[] {
  return value
    .split(",")
    .slice(0, MAX_ITEMS)
    .flatMap((part) => {
      const at = part.lastIndexOf(":")
      const item =
        at < 0
          ? toItem(part, undefined)
          : toItem(part.slice(0, at), part.slice(at + 1))
      return item ? [item] : []
    })
}

/**
 * The same items as a bot start payload: `l_A01-2_B02-1`. Null when a code
 * has other characters or the items do not all fit, so none is dropped
 * without the customer knowing.
 */
export function buildItemsStartPayload(
  items: readonly OrderLinkItem[]
): string | null {
  if (items.length === 0) return null
  if (items.some((item) => !START_CODE_RE.test(item.code))) return null
  const payload = `l_${items.map((item) => `${item.code}-${item.qty}`).join("_")}`
  return payload.length <= START_PAYLOAD_MAX ? payload : null
}

export function parseItemsStartPayload(payload: string): OrderLinkItem[] {
  const trimmed = payload.trim()
  if (!trimmed.startsWith("l_")) return []
  return trimmed
    .slice(2)
    .split("_")
    .flatMap((part) => {
      const at = part.lastIndexOf("-")
      if (at < 1) return []
      const item = toItem(part.slice(0, at), part.slice(at + 1))
      return item ? [item] : []
    })
}
