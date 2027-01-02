import {
  formatMinor,
  type Currency,
  type UpsellRule,
} from "@hangbong/contracts"

import { escapeHtml } from "../lib/html.js"

import type { BotLanguage } from "./state-pure.js"

const GREETING_RE =
  /^(hi+|hey+|hello+|yo|menu|shop|order|start|សួស្តី|សួស្ដី|ជម្រាបសួរ|ម៉ឺនុយ)[!?.។\s]*$/i

export function isGreetingTriggerText(text: string | null | undefined): boolean {
  const trimmed = text?.trim() ?? ""
  if (!trimmed || trimmed.length > 32) return false
  return GREETING_RE.test(trimmed)
}

export type ResolvedWaiterLine = {
  variantId: string
  productId: string
  categoryId: string | null
  name: string
  nameKm: string
  variantTitle: string
  fulfillmentType: "physical" | "digital_key" | "service"
  qty: number
  unitPriceMinor: number
  lineTotalMinor: number
  note?: string
  imageUrl?: string | null
}

export type CartFulfillmentKind = "digital_only" | "service_only" | "physical"

export function classifyCartFulfillment(
  lines: ReadonlyArray<Pick<ResolvedWaiterLine, "fulfillmentType">>
): CartFulfillmentKind {
  if (lines.length === 0) return "physical"
  if (lines.every((l) => l.fulfillmentType === "digital_key")) {
    return "digital_only"
  }
  if (
    lines.every(
      (l) => l.fulfillmentType === "service" || l.fulfillmentType === "digital_key"
    )
  ) {
    return "service_only"
  }
  return "physical"
}

export type UpsellCatalogProduct = {
  id: string
  categoryId: string | null
  name: string
  nameKm: string
  fulfillmentType: "physical" | "digital_key" | "service"
  variants: ReadonlyArray<{
    id: string
    title: string
    priceMinor: number
    availableQty: number
  }>
}

export type UpsellCatalogCategory = {
  id: string
  parentId: string | null
}

export type MatchedUpsellOffer = {
  rule: UpsellRule
  product: UpsellCatalogProduct
  variant: UpsellCatalogProduct["variants"][number]
}

export function matchFirstUpsellRule(input: {
  rules: readonly UpsellRule[]
  cartLines: readonly ResolvedWaiterLine[]
  products: readonly UpsellCatalogProduct[]
  categories: readonly UpsellCatalogCategory[]
}): MatchedUpsellOffer | null {
  if (input.rules.length === 0 || input.cartLines.length === 0) return null
  const inCartVariants = new Set(input.cartLines.map((l) => l.variantId))
  const inCartProducts = new Set(input.cartLines.map((l) => l.productId))
  const parentByCat = new Map(
    input.categories.map((c) => [c.id, c.parentId ?? null])
  )
  const inCartCategories = new Set<string>()
  for (const line of input.cartLines) {
    if (!line.categoryId) continue
    inCartCategories.add(line.categoryId)
    const parentId = parentByCat.get(line.categoryId)
    if (parentId) inCartCategories.add(parentId)
  }

  for (const rule of input.rules) {
    if (!rule.active) continue
    if (inCartVariants.has(rule.offerVariantId)) continue
    let matches = false
    if (rule.triggerType === "any") {
      matches = true
    } else if (rule.triggerType === "category") {
      matches = rule.triggerIds.some((id) => inCartCategories.has(id))
    } else if (rule.triggerType === "product") {
      matches = rule.triggerIds.some((id) => inCartProducts.has(id))
    }
    if (!matches) continue

    for (const product of input.products) {
      const variant = product.variants.find((v) => v.id === rule.offerVariantId)
      if (!variant) continue
      const inStock =
        product.fulfillmentType === "service" || variant.availableQty > 0
      if (!inStock) break
      return { rule, product, variant }
    }
  }
  return null
}

export function normalizePhoneInput(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, " ")
  const digits = cleaned.replace(/\D/g, "")
  if (digits.length < 7 || digits.length > 15) return null
  return cleaned.slice(0, 32)
}

function truncatePlain(value: string, maxChars: number): string {
  const trimmed = value.trim()
  if (trimmed.length <= maxChars) return trimmed
  return `${trimmed.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`
}

export function renderedTelegramHtmlLength(html: string): number {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&(?:amp|lt|gt|quot|#39|#x27);/g, "x").length
}

function formatCartLineRows(input: {
  lines: readonly ResolvedWaiterLine[]
  currency: Currency
  locale: BotLanguage
  boldPrice: boolean
  compact?: { maxItems?: number; maxTitleChars?: number }
}): string[] {
  const km = input.locale === "km"
  const maxItems = input.compact?.maxItems ?? input.lines.length
  const maxTitleChars = input.compact?.maxTitleChars
  const visible = input.lines.slice(0, maxItems)
  const hiddenCount = Math.max(0, input.lines.length - visible.length)

  const rows = visible.map((line) => {
    const rawLabel = km && line.nameKm ? line.nameKm : line.name
    const rawFull = line.variantTitle ? `${rawLabel} (${line.variantTitle})` : rawLabel
    const displayTitle = maxTitleChars
      ? truncatePlain(rawFull, maxTitleChars)
      : rawFull
    const priceText = escapeHtml(formatMinor(line.lineTotalMinor, input.currency))
    const formattedPrice = input.boldPrice ? `<b>${priceText}</b>` : priceText
    const row = `• ${escapeHtml(displayTitle)} × ${line.qty} — ${formattedPrice}`
    return !input.compact && line.note
      ? `${row}\n  <i>📝 ${escapeHtml(line.note)}</i>`
      : row
  })

  if (hiddenCount > 0) {
    rows.push(
      km
        ? `<i>• … និង ${hiddenCount} មុខទៀត</i>`
        : `<i>• … and ${hiddenCount} more item${hiddenCount > 1 ? "s" : ""}</i>`
    )
  }
  return rows
}

export function formatWaiterCartSummaryHtml(input: {
  storeName: string
  lines: readonly ResolvedWaiterLine[]
  subtotalMinor: number
  currency: Currency
  locale: BotLanguage
  compact?: { maxItems?: number; maxTitleChars?: number }
}): string {
  const km = input.locale === "km"
  const heading = km
    ? `<b>🛒 កន្ត្រករបស់អ្នក — ${escapeHtml(input.storeName)}</b>`
    : `<b>🛒 Your Cart — ${escapeHtml(input.storeName)}</b>`
  const itemLines = formatCartLineRows({
    lines: input.lines,
    currency: input.currency,
    locale: input.locale,
    boldPrice: true,
    compact: input.compact,
  })
  const subLabel = km ? "សរុបបឋម" : "Subtotal"
  return [
    heading,
    "",
    ...itemLines,
    "",
    `${subLabel}: <b>${escapeHtml(formatMinor(input.subtotalMinor, input.currency))}</b>`,
  ].join("\n")
}

export function formatWaiterLockedSummaryHtml(input: {
  storeName: string
  lines: readonly ResolvedWaiterLine[]
  subtotalMinor: number
  deliveryFeeMinor: number
  courierPayableFeeMinor: number
  totalMinor: number
  currency: Currency
  fulfillmentMode: "delivery" | "pickup" | "digital"
  phone?: string | null
  address?: string | null
  locale: BotLanguage
  compact?: { maxItems?: number; maxTitleChars?: number }
}): string {
  const km = input.locale === "km"
  const heading = km
    ? `<b>🔒 សង្ខេបការកម្មង់ — ${escapeHtml(input.storeName)}</b>`
    : `<b>🔒 Order Summary — ${escapeHtml(input.storeName)}</b>`
  const itemLines = formatCartLineRows({
    lines: input.lines,
    currency: input.currency,
    locale: input.locale,
    boldPrice: false,
    compact: input.compact,
  })
  const meta: string[] = []
  if (input.fulfillmentMode === "pickup") {
    meta.push(km ? "🏪 វិធីទទួល៖ មកយកផ្ទាល់នៅហាង" : "🏪 Fulfillment: Store Pickup")
  } else if (input.fulfillmentMode === "delivery") {
    meta.push(km ? "🛵 វិធីទទួល៖ ដឹកជញ្ជូន" : "🛵 Fulfillment: Delivery")
  } else {
    meta.push(km ? "⚡ វិធីទទួល៖ ឌីជីថល / សេវាកម្ម" : "⚡ Fulfillment: Digital / Service")
  }
  if (input.phone) {
    meta.push(`${km ? "📞 ទូរស័ព្ទ" : "📞 Phone"}: ${escapeHtml(input.phone)}`)
  }
  if (input.fulfillmentMode === "delivery" && input.address) {
    meta.push(`${km ? "📍 អាសយដ្ឋាន" : "📍 Address"}: ${escapeHtml(input.address)}`)
  }

  const totals: string[] = [
    `${km ? "សរុបបឋម" : "Subtotal"}: ${escapeHtml(formatMinor(input.subtotalMinor, input.currency))}`,
  ]
  if (input.fulfillmentMode === "delivery") {
    const feeLabel =
      input.deliveryFeeMinor > 0
        ? formatMinor(input.deliveryFeeMinor, input.currency)
        : input.courierPayableFeeMinor > 0
          ? `${formatMinor(input.courierPayableFeeMinor, input.currency)} (${km ? "បង់ជូនអ្នកដឹក" : "pay courier"})`
          : km
            ? "ឥតគិតថ្លៃ"
            : "Free"
    totals.push(`${km ? "ថ្លៃដឹកជញ្ជូន" : "Delivery"}: ${escapeHtml(feeLabel)}`)
  }
  totals.push(
    `<b>${km ? "សរុបចុងក្រោយ" : "Total"}: ${escapeHtml(formatMinor(input.totalMinor, input.currency))}</b>`
  )

  return [heading, "", ...itemLines, "", ...meta, "", ...totals].join("\n")
}

export const TELEGRAM_PHOTO_CAPTION_LIMIT = 1024

export function composeWaiterHandoffMessage(input: {
  stage: "upsell" | "fulfillment_mode" | "delivery_rate" | "saved_contact" | "contact_phone" | "contact_address" | "payment_lock"
  cartSummaryHtml: string
  compactCartSummaryHtml?: string
  stepTextHtml: string
  compactStepTextHtml?: string
  hasPhoto: boolean
}): { kind: "photo" | "text"; text: string } {
  const fullText =
    input.stage === "payment_lock"
      ? input.stepTextHtml
      : `${input.cartSummaryHtml}\n\n${input.stepTextHtml}`

  if (!input.hasPhoto) {
    return { kind: "text", text: fullText }
  }

  if (renderedTelegramHtmlLength(fullText) <= TELEGRAM_PHOTO_CAPTION_LIMIT) {
    return { kind: "photo", text: fullText }
  }

  const compactText =
    input.stage === "payment_lock"
      ? input.compactStepTextHtml
      : input.compactCartSummaryHtml
        ? `${input.compactCartSummaryHtml}\n\n${input.stepTextHtml}`
        : undefined

  if (
    compactText &&
    renderedTelegramHtmlLength(compactText) <= TELEGRAM_PHOTO_CAPTION_LIMIT
  ) {
    return { kind: "photo", text: compactText }
  }

  return { kind: "text", text: fullText }
}
