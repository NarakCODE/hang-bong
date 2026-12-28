import {
  buildItemsStartPayload,
  parseOrderLinkItems,
  type OrderLinkItem,
} from "@hangbong/contracts"

import type { ProductRecord } from "@/lib/api/schemas"

/** What a link to the shop asks for, matched against what the shop sells. */
export interface ShopLinkTarget {
  /** Items to put in the cart, by variant id. */
  cart: Record<string, number>
  /** A product to open, when the customer still has to choose an option. */
  productId: string | null
  /** Something in the link is sold out or no longer sold. */
  hasMissing: boolean
}

type Variant = ProductRecord["variants"][number]
type Match = { product: ProductRecord; variant: Variant }

function findByCode(products: readonly ProductRecord[], code: string): Match[] {
  const wanted = code.trim().toUpperCase()
  const pick = (read: (variant: Variant) => string | null | undefined) =>
    products.flatMap((product) =>
      product.variants
        .filter((variant) => read(variant)?.trim().toUpperCase() === wanted)
        .map((variant) => ({ product, variant }))
    )
  const byLiveCode = pick((variant) => variant.liveCode)
  return byLiveCode.length > 0 ? byLiveCode : pick((variant) => variant.sku)
}

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ""
}

/** Reads `?live=A01:2,B02:1` and `?product=<id>`. */
export function resolveShopLink(
  products: readonly ProductRecord[],
  query: Record<string, string | string[] | undefined>
): ShopLinkTarget | null {
  const target: ShopLinkTarget = {
    cart: {},
    productId: null,
    hasMissing: false,
  }
  const items = parseOrderLinkItems(first(query.live))

  for (const item of items) {
    const matches = findByCode(products, item.code)
    const available = matches.filter(({ variant }) => variant.availableQty > 0)
    const match = available[0]
    if (!match) {
      target.hasMissing = true
      continue
    }
    // Options can share one code, and only the customer knows which they want.
    if (matches.length > 1) {
      target.productId ??= match.product.id
      continue
    }
    const id = match.variant.id
    const wanted = (target.cart[id] ?? 0) + item.qty
    if (wanted > match.variant.availableQty) target.hasMissing = true
    target.cart[id] = Math.min(match.variant.availableQty, wanted)
  }
  if (items.length > 0) return target

  const productId = first(query.product)
  if (!productId) return null
  if (products.some((product) => product.id === productId)) {
    target.productId = productId
  } else {
    target.hasMissing = true
  }
  return target
}

/** A code that leads back to exactly this variant. */
function codeFor(
  products: readonly ProductRecord[],
  variantId: string
): string | null {
  const variant = products
    .flatMap((product) => product.variants)
    .find((item) => item.id === variantId)
  for (const code of [variant?.liveCode, variant?.sku]) {
    if (!code?.trim()) continue
    const matches = findByCode(products, code)
    if (matches.length === 1 && matches[0]?.variant.id === variantId) {
      return code.trim()
    }
  }
  return null
}

/**
 * The bot link for someone in a normal browser, where ordering is not
 * possible. It carries the cart, or else the product they are looking at.
 */
export function buildContinueInTelegramLink(input: {
  botHandle: string
  products: readonly ProductRecord[]
  cart: Record<string, number>
  productId: string | null
}): { url: string; carriesCart: boolean } {
  const base = `https://t.me/${input.botHandle}?start=`
  const lines = Object.entries(input.cart).filter(([, qty]) => qty > 0)
  const items = lines.flatMap<OrderLinkItem>(([variantId, qty]) => {
    const code = codeFor(input.products, variantId)
    return code ? [{ code, qty }] : []
  })
  const payload =
    items.length === lines.length ? buildItemsStartPayload(items) : null
  if (payload) return { url: base + payload, carriesCart: true }
  if (lines.length === 0 && input.productId) {
    return { url: `${base}p_${input.productId}`, carriesCart: false }
  }
  return { url: `${base}shop`, carriesCart: false }
}
