import { formatMinor, type Currency } from "./money.js"

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Random letters and digits; the longest link stays under Telegram's 64. */
const POST_TOKEN_RE = /^[A-Za-z0-9]{8,24}$/

export type ChannelProductVariantSnapshot = {
  title: string
  priceMinor: number
  currency: Currency
  availableQty: number
}

export type ChannelProductCardInput = {
  botUsername: string
  productId: string
  name: string
  nameKm?: string | null
  description?: string | null
  active: boolean
  variants: ChannelProductVariantSnapshot[]
  /** Marks the button, so a tap can be traced back to this post. */
  postToken?: string | null
}

export type ChannelProductCard = {
  captionHtml: string
  buttonText: string
  buttonUrl: string
  soldOut: boolean
}

export function normalizeBotUsername(username: string): string {
  return username.trim().replace(/^@+/, "")
}

export function buildProductDeepLink(
  botUsername: string,
  productId: string,
  postToken?: string | null
): string {
  const clean = normalizeBotUsername(botUsername)
  const suffix = postToken ? `_${postToken}` : ""
  return `https://t.me/${clean}?start=p_${productId}${suffix}`
}

export function buildCatalogDeepLink(
  botUsername: string,
  postToken?: string | null
): string {
  const clean = normalizeBotUsername(botUsername)
  const suffix = postToken ? `_${postToken}` : ""
  return `https://t.me/${clean}?start=catalog${suffix}`
}

export function parseProductDeepLink(payload: string): string | null {
  const match = /^p_([^_]+)(?:_(.+))?$/.exec(payload.trim())
  if (!match?.[1] || !UUID_RE.test(match[1])) return null
  if (match[2] !== undefined && !POST_TOKEN_RE.test(match[2])) return null
  return match[1]
}

export function isCatalogDeepLink(payload: string): boolean {
  const trimmed = payload.trim()
  return (
    trimmed === "products" ||
    trimmed === "catalog" ||
    (trimmed.startsWith("catalog_") &&
      POST_TOKEN_RE.test(trimmed.slice("catalog_".length)))
  )
}

/** The channel post a `/start` payload came from, when its button named one. */
export function parsePostToken(payload: string): string | null {
  const match = /^(?:catalog|p_[^_]+)_(.+)$/.exec(payload.trim())
  return match?.[1] && POST_TOKEN_RE.test(match[1]) ? match[1] : null
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

/**
 * Formats a Telegram channel product card that stays safely under Telegram's
 * 1,024-character photo caption limit.
 */
export function buildChannelProductCard(
  input: ChannelProductCardInput
): ChannelProductCard {
  const inStock = input.variants.filter((v) => v.availableQty > 0)
  const totalAvailable = inStock.reduce((sum, v) => sum + v.availableQty, 0)
  const soldOut = !input.active || totalAvailable <= 0

  const pricePool = inStock.length > 0 ? inStock : input.variants
  const currency = pricePool[0]?.currency ?? "USD"
  let priceLine = ""
  if (pricePool.length > 0) {
    const prices = pricePool.map((v) => v.priceMinor)
    const min = Math.min(...prices)
    const max = Math.max(...prices)
    priceLine =
      min === max
        ? `<b>${escapeHtml(formatMinor(min, currency))}</b>`
        : `<b>${escapeHtml(formatMinor(min, currency))} – ${escapeHtml(formatMinor(max, currency))}</b>`
  }

  const stockBadge = !input.active
    ? "⏸ Currently unavailable"
    : totalAvailable <= 0
      ? "❌ Out of stock"
      : totalAvailable <= 5
        ? `🔥 Only ${totalAvailable} left`
        : `✅ ${totalAvailable} in stock`

  const name = input.name.trim()
  const nameKm = input.nameKm?.trim() ?? ""
  const titleLine =
    nameKm && nameKm !== name
      ? `<b>${escapeHtml(name)}</b> · ${escapeHtml(nameKm)}`
      : `<b>${escapeHtml(name)}</b>`

  const optionNames =
    inStock.length > 1
      ? inStock
          .slice(0, 5)
          .map((v) => v.title.trim())
          .filter(Boolean)
          .join(", ")
      : ""
  const optionSuffix = inStock.length > 5 ? ` +${inStock.length - 5}` : ""

  const footerLines: string[] = []
  if (optionNames) {
    footerLines.push(`<i>Options: ${escapeHtml(optionNames)}${optionSuffix}</i>`)
  }
  const meta = [priceLine, stockBadge].filter(Boolean).join(" · ")
  if (meta) footerLines.push(meta)

  const headerAndFooter = [titleLine, ...footerLines].join("\n")
  const rawDesc = input.description?.trim() ?? ""
  const lines: string[] = [titleLine]

  if (rawDesc) {
    // Reserve space for header, footer, newlines, and ellipsis within 1000 chars
    const maxDescLen = Math.max(0, 980 - headerAndFooter.length)
    if (maxDescLen >= 24) {
      const clipped =
        rawDesc.length > maxDescLen
          ? `${rawDesc.slice(0, maxDescLen - 1).trimEnd()}…`
          : rawDesc
      lines.push("", escapeHtml(clipped))
    }
  }
  if (footerLines.length > 0) {
    lines.push("", ...footerLines)
  }

  const captionHtml = lines.join("\n").slice(0, 1020)

  if (soldOut) {
    return {
      captionHtml,
      buttonText: input.active
        ? "❌ Out of Stock · Browse Shop"
        : "🛍 Browse Shop",
      buttonUrl: buildCatalogDeepLink(input.botUsername, input.postToken),
      soldOut: true,
    }
  }

  return {
    captionHtml,
    buttonText: "🛒 Order Now",
    buttonUrl: buildProductDeepLink(
      input.botUsername,
      input.productId,
      input.postToken
    ),
    soldOut: false,
  }
}
