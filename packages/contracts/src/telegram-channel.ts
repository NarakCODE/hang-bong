import { applyBotButtonIcon } from "./bot-icons.js"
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
  /** The seller's own words, shown in place of the name and description. */
  caption?: string | null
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

const KHMER_RE = /[\u1780-\u17ff]/

const FOOTER_LABELS = {
  en: {
    unavailable: "⏸ Currently unavailable",
    soldOut: "❌ Out of stock",
    low: (qty: number) => `🔥 Only ${qty} left`,
    inStock: (qty: number) => `✅ ${qty} in stock`,
    options: "Options",
    order: "🛒 Order Now",
    browseSoldOut: "❌ Out of Stock · Browse Shop",
    browse: "🛍 Browse Shop",
  },
  km: {
    unavailable: "⏸ មិនមានលក់នៅពេលនេះ",
    soldOut: "❌ អស់ស្តុក",
    low: (qty: number) => `🔥 នៅសល់តែ ${qty} ប៉ុណ្ណោះ`,
    inStock: (qty: number) => `✅ មានស្តុក ${qty}`,
    options: "ជម្រើស",
    order: "🛒 បញ្ជាទិញឥឡូវនេះ",
    browseSoldOut: "❌ អស់ស្តុក · មើលហាង",
    browse: "🛍 មើលហាង",
  },
} as const

export type ChannelCardFooter = {
  options: string
  price: string
  stock: string
  buttonText: string
  soldOut: boolean
}

/**
 * The lines under a channel post that always follow the live price and stock.
 * A post with a Khmer caption gets them in Khmer.
 */
export function buildChannelCardFooter(
  input: Pick<ChannelProductCardInput, "active" | "variants" | "caption">
): ChannelCardFooter {
  const labels = FOOTER_LABELS[KHMER_RE.test(input.caption ?? "") ? "km" : "en"]
  const inStock = input.variants.filter((v) => v.availableQty > 0)
  const totalAvailable = inStock.reduce((sum, v) => sum + v.availableQty, 0)
  const soldOut = !input.active || totalAvailable <= 0

  const pricePool = inStock.length > 0 ? inStock : input.variants
  const currency = pricePool[0]?.currency ?? "USD"
  let price = ""
  if (pricePool.length > 0) {
    const prices = pricePool.map((v) => v.priceMinor)
    const min = Math.min(...prices)
    const max = Math.max(...prices)
    price =
      min === max
        ? formatMinor(min, currency)
        : `${formatMinor(min, currency)} – ${formatMinor(max, currency)}`
  }

  const stock = !input.active
    ? labels.unavailable
    : totalAvailable <= 0
      ? labels.soldOut
      : totalAvailable <= 5
        ? labels.low(totalAvailable)
        : labels.inStock(totalAvailable)

  const optionNames =
    inStock.length > 1
      ? inStock
          .slice(0, 5)
          .map((v) => v.title.trim())
          .filter(Boolean)
          .join(", ")
      : ""
  const optionSuffix = inStock.length > 5 ? ` +${inStock.length - 5}` : ""

  return {
    options: optionNames
      ? `${labels.options}: ${optionNames}${optionSuffix}`
      : "",
    price,
    stock,
    buttonText: !soldOut
      ? labels.order
      : input.active
        ? labels.browseSoldOut
        : labels.browse,
    soldOut,
  }
}

/** Telegram counts the text it shows, so tags and escapes are left out. */
const TELEGRAM_CAPTION_LIMIT = 1024

/** A post with the seller's own caption. The caption itself is never cut. */
export function captionPostLines(
  caption: string,
  footer: ChannelCardFooter
): { caption: string; options: string; price: string; stock: string } {
  const text = caption.trim()
  const meta = [footer.price, footer.stock].filter(Boolean).join(" · ")
  const withOptions =
    text.length + footer.options.length + meta.length + 3 <=
    TELEGRAM_CAPTION_LIMIT
  return {
    caption: text,
    options: withOptions ? footer.options : "",
    price: footer.price,
    stock: footer.stock,
  }
}

function buildCaptionHtml(
  input: ChannelProductCardInput,
  footer: ChannelCardFooter
): string {
  const caption = input.caption?.trim()
  const meta = [
    footer.price ? `<b>${escapeHtml(footer.price)}</b>` : "",
    footer.stock,
  ]
    .filter(Boolean)
    .join(" · ")

  if (caption) {
    const lines = captionPostLines(caption, footer)
    return [
      escapeHtml(lines.caption),
      "",
      ...(lines.options ? [`<i>${escapeHtml(lines.options)}</i>`] : []),
      meta,
    ].join("\n")
  }

  const name = input.name.trim()
  const nameKm = input.nameKm?.trim() ?? ""
  const titleLine =
    nameKm && nameKm !== name
      ? `<b>${escapeHtml(name)}</b> · ${escapeHtml(nameKm)}`
      : `<b>${escapeHtml(name)}</b>`

  const footerLines: string[] = []
  if (footer.options) {
    footerLines.push(`<i>${escapeHtml(footer.options)}</i>`)
  }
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
  return lines.join("\n").slice(0, 1020)
}

/**
 * Formats a Telegram channel product card that stays safely under Telegram's
 * 1,024-character photo caption limit.
 */
export function buildChannelProductCard(
  input: ChannelProductCardInput
): ChannelProductCard {
  const footer = buildChannelCardFooter(input)
  return {
    captionHtml: buildCaptionHtml(input, footer),
    buttonText: footer.buttonText,
    buttonUrl: footer.soldOut
      ? buildCatalogDeepLink(input.botUsername, input.postToken)
      : buildProductDeepLink(
          input.botUsername,
          input.productId,
          input.postToken
        ),
    soldOut: footer.soldOut,
  }
}

/**
 * The button under a new channel post. Channels show custom emoji only for
 * Fragment usernames, so it uses plain ones.
 */
export function buildChannelPostKeyboard(
  card: ChannelProductCard,
  active: boolean
) {
  return {
    inline_keyboard: [
      [
        applyBotButtonIcon(
          { text: card.buttonText, url: card.buttonUrl },
          {
            icon: !card.soldOut ? "cart" : active ? "cross" : "catalog",
            allowCustomEmoji: false,
          }
        ),
      ],
    ],
  }
}

/** The text to paste into a network that HangBong cannot post to. */
export function buildPostCopyText(input: {
  caption: string
  price: string
  shopLink: string
}): string {
  const caption = input.caption.trim()
  const orderLabel = KHMER_RE.test(caption) ? "បញ្ជាទិញនៅទីនេះ៖" : "Order here:"
  // Stock is left out: a copied post does not follow later changes.
  return [
    caption,
    "",
    ...(input.price ? [input.price] : []),
    `${orderLabel} ${input.shopLink}`,
  ].join("\n")
}

export function hasKhmer(text: string): boolean {
  return KHMER_RE.test(text)
}
