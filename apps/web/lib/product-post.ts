import {
  buildChannelCardFooter,
  buildPostCopyText,
  captionPostLines,
} from "@hangbong/contracts"

import type { Currency, ProductRecord } from "@/lib/hangbong-types"

export type ProductPostPreview = {
  /** What the Telegram channel shows, without bold text. */
  telegramText: string
  buttonText: string
  /** What the seller pastes into Facebook. */
  copyText: string
}

export function buildProductPostPreview(input: {
  product: Pick<ProductRecord, "active" | "variants">
  currency: Currency
  caption: string
  shopLink: string
}): ProductPostPreview {
  const caption = input.caption.trim()
  const footer = buildChannelCardFooter({
    active: input.product.active,
    caption,
    variants: input.product.variants.map((variant) => ({
      title: variant.title,
      priceMinor: variant.priceMinor,
      currency: input.currency,
      availableQty: Math.max(0, variant.onHand - variant.reserved),
    })),
  })
  const lines = captionPostLines(caption, footer)
  const meta = [lines.price, lines.stock].filter(Boolean).join(" · ")
  return {
    telegramText: caption
      ? [caption, "", lines.options, meta]
          .filter((line, index) => index === 1 || line)
          .join("\n")
      : "",
    buttonText: footer.buttonText,
    copyText: buildPostCopyText({
      caption,
      price: footer.price,
      shopLink: input.shopLink,
    }),
  }
}

export type ProductPickerInfo = {
  /** The price that a post would show. */
  price: string
  available: number
  state: "in_stock" | "sold_out" | "draft"
}

/** What a seller needs to know to pick a product for a post. */
export function productPickerInfo(
  product: Pick<ProductRecord, "active" | "variants">,
  currency: Currency
): ProductPickerInfo {
  const variants = product.variants.map((variant) => ({
    title: variant.title,
    priceMinor: variant.priceMinor,
    currency,
    availableQty: Math.max(0, variant.onHand - variant.reserved),
  }))
  const available = variants.reduce((sum, item) => sum + item.availableQty, 0)
  return {
    price: buildChannelCardFooter({ active: product.active, variants }).price,
    available,
    state: !product.active ? "draft" : available > 0 ? "in_stock" : "sold_out",
  }
}
