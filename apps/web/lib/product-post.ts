import {
  buildChannelCardFooter,
  captionPostLines,
} from "@hangbong/contracts"

import type { Currency, ProductRecord } from "@/lib/hangbong-types"

const KHMER_RE = /[\u1780-\u17ff]/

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
  const orderLabel = KHMER_RE.test(caption) ? "បញ្ជាទិញនៅទីនេះ៖" : "Order here:"
  return {
    telegramText: caption
      ? [caption, "", lines.options, meta]
          .filter((line, index) => index === 1 || line)
          .join("\n")
      : "",
    buttonText: footer.buttonText,
    // Stock is left out: a copied post does not follow later changes.
    copyText: [
      caption,
      "",
      ...(footer.price ? [footer.price] : []),
      `${orderLabel} ${input.shopLink}`,
    ].join("\n"),
  }
}
