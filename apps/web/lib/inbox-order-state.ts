import {
  formatMinor,
  type Currency,
  type DeliveryZoneDto,
  type InboxProductItem,
  type OrderDraft,
} from "@hangbong/contracts"

export type FulfillmentMode = "delivery" | "pickup"
export type DraftPaymentMethod = "khqr_direct" | "aba_payway" | "cod" | "wallet"

export type DraftOrderLine =
  | {
      key: string
      kind: "catalog"
      variantId: string
      productId?: string
      title: string
      imageUrl?: string | null
      fulfillmentType: "physical" | "digital_key" | "service"
      maxQty: number
      qty: number
      unitPriceMinor: number
    }
  | {
      key: string
      kind: "custom"
      title: string
      qty: number
      unitPriceMinor: number
    }

function maxQtyForVariant(
  product: Pick<InboxProductItem, "fulfillmentType">,
  variant: InboxProductItem["variants"][number]
): number {
  if (product.fulfillmentType !== "physical") return 999
  return Math.max(0, Math.min(999, variant.availableQty))
}

export function formatVariantLineTitle(
  productName: string,
  variantTitle: string
): string {
  const cleanVariant = variantTitle.trim()
  if (!cleanVariant || cleanVariant.toLowerCase() === "default") {
    return productName.trim()
  }
  return `${productName.trim()} (${cleanVariant})`
}

export function inboxProductMatchesQuery(
  product: InboxProductItem,
  query: string
): boolean {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return true
  if (product.name.toLowerCase().includes(normalized)) return true
  if (product.nameKm.toLowerCase().includes(normalized)) return true
  return product.variants.some(
    (v) =>
      v.title.toLowerCase().includes(normalized) ||
      v.sku.toLowerCase().includes(normalized)
  )
}

export function firstAddableInboxVariant(
  products: readonly InboxProductItem[],
  query: string,
  currency: Currency
): {
  product: InboxProductItem
  variant: InboxProductItem["variants"][number]
} | null {
  for (const product of products) {
    if (!product.active) continue
    if (query.trim() && !inboxProductMatchesQuery(product, query)) continue
    for (const variant of product.variants) {
      if (variant.currency !== currency) continue
      if (product.fulfillmentType === "physical" && variant.availableQty <= 0) {
        continue
      }
      return { product, variant }
    }
  }
  return null
}

export function addVariantToDraftLines(
  lines: readonly DraftOrderLine[],
  product: InboxProductItem,
  variant: InboxProductItem["variants"][number],
  currency: Currency
): { lines: DraftOrderLine[]; error?: string } {
  if (variant.currency !== currency) {
    return {
      lines: [...lines],
      error: `Variant currency (${variant.currency}) does not match ${currency}`,
    }
  }
  const cap = maxQtyForVariant(product, variant)
  if (product.fulfillmentType === "physical" && cap <= 0) {
    return { lines: [...lines], error: `${product.name} is out of stock` }
  }

  const existingIdx = lines.findIndex(
    (line) => line.kind === "catalog" && line.variantId === variant.id
  )
  if (existingIdx >= 0) {
    const existing = lines[existingIdx]!
    if (existing.qty >= cap) {
      return {
        lines: [...lines],
        error: `Only ${cap} available for ${existing.title}`,
      }
    }
    return {
      lines: lines.map((line, idx) =>
        idx === existingIdx ? { ...line, qty: line.qty + 1 } : line
      ),
    }
  }

  return {
    lines: [
      ...lines,
      {
        key: `catalog:${variant.id}`,
        kind: "catalog",
        variantId: variant.id,
        productId: product.id,
        title: formatVariantLineTitle(product.name, variant.title),
        imageUrl: product.imageUrl,
        fulfillmentType: product.fulfillmentType,
        maxQty: cap,
        qty: 1,
        unitPriceMinor: variant.priceMinor,
      },
    ],
  }
}

export function updateDraftLineQty(
  lines: readonly DraftOrderLine[],
  key: string,
  delta: number
): DraftOrderLine[] {
  return lines.map((line) => {
    if (line.key !== key) return line
    const upper = line.kind === "catalog" ? Math.max(line.qty, line.maxQty) : 999
    const nextQty = Math.max(1, Math.min(upper, line.qty + delta))
    return { ...line, qty: nextQty }
  })
}

export function hydrateDraftLinesFromOrderDraft(
  draft: OrderDraft,
  catalogProducts: readonly InboxProductItem[]
): DraftOrderLine[] {
  const variantMeta = new Map<
    string,
    {
      product: InboxProductItem
      variant: InboxProductItem["variants"][number]
    }
  >()
  for (const product of catalogProducts) {
    for (const variant of product.variants) {
      variantMeta.set(variant.id, { product, variant })
    }
  }

  return draft.items.map((item, idx) => {
    if (item.kind === "catalog" && item.variantId) {
      const matched = variantMeta.get(item.variantId)
      const cap = matched
        ? Math.max(item.qty, maxQtyForVariant(matched.product, matched.variant))
        : 999
      return {
        key: `catalog:${item.variantId}`,
        kind: "catalog" as const,
        variantId: item.variantId,
        productId: item.productId ?? matched?.product.id,
        title: item.title,
        imageUrl: matched?.product.imageUrl ?? null,
        fulfillmentType: matched?.product.fulfillmentType ?? "physical",
        maxQty: cap,
        qty: item.qty,
        unitPriceMinor: item.unitPriceMinor,
      }
    }
    return {
      key: `custom:${draft.id}:${idx}`,
      kind: "custom" as const,
      title: item.title,
      qty: item.qty,
      unitPriceMinor: item.unitPriceMinor,
    }
  })
}

export function computeInboxDeliveryFee(input: {
  fulfillmentMode: FulfillmentMode
  freeShipping: boolean
  selectedZone?: DeliveryZoneDto | null
  manualFeeMinor: number
  subtotalMinor: number
}): { feeMinor: number; qualifiedFreeShipping: boolean } {
  if (input.fulfillmentMode === "pickup" || input.freeShipping) {
    return { feeMinor: 0, qualifiedFreeShipping: true }
  }
  if (input.selectedZone) {
    const threshold = input.selectedZone.freeShippingThresholdMinor
    if (threshold != null && input.subtotalMinor >= threshold) {
      return { feeMinor: 0, qualifiedFreeShipping: true }
    }
    return { feeMinor: input.selectedZone.feeMinor, qualifiedFreeShipping: false }
  }
  return {
    feeMinor: Math.max(0, Math.round(input.manualFeeMinor)),
    qualifiedFreeShipping: false,
  }
}

export function computeInboxOrderTotals(input: {
  lines: readonly DraftOrderLine[]
  deliveryFeeMinor: number
  paymentMethod: DraftPaymentMethod
}): {
  itemCount: number
  subtotalMinor: number
  deliveryFeeMinor: number
  totalMinor: number
  stillToCollectMinor: number
} {
  const itemCount = input.lines.reduce((sum, line) => sum + line.qty, 0)
  const subtotalMinor = input.lines.reduce(
    (sum, line) => sum + line.qty * line.unitPriceMinor,
    0
  )
  const deliveryFeeMinor = Math.max(0, Math.round(input.deliveryFeeMinor))
  const totalMinor = subtotalMinor + deliveryFeeMinor
  const stillToCollectMinor = input.paymentMethod === "wallet" ? 0 : totalMinor
  return {
    itemCount,
    subtotalMinor,
    deliveryFeeMinor,
    totalMinor,
    stillToCollectMinor,
  }
}

export function getInboxOrderBlocker(input: {
  lines: readonly DraftOrderLine[]
  paymentMethod: DraftPaymentMethod
  khqrAvailable: boolean
  walletEnabled: boolean
  locale: "en" | "km"
}): string | null {
  if (input.lines.length === 0) {
    return input.locale === "km"
      ? "សូមបន្ថែមទំនិញយ៉ាងតិច ១ មុខ"
      : "Add at least one item"
  }
  if (input.paymentMethod === "khqr_direct" && !input.khqrAvailable) {
    return input.locale === "km"
      ? "សូមកំណត់គណនី Bakong ឬ QR ជាមុនសិន"
      : "Configure Bakong KHQR in Settings before creating QR orders"
  }
  if (input.paymentMethod === "wallet" && !input.walletEnabled) {
    return input.locale === "km"
      ? "កាបូបអតិថិជនមិនទាន់បានបើកទេ"
      : "Customer wallet is not enabled for this store"
  }
  return null
}

export function buildInboxOrderChatSummary(input: {
  storeName: string
  customerName: string
  lines: readonly DraftOrderLine[]
  subtotalMinor: number
  deliveryFeeMinor: number
  courierPayableFeeMinor?: number
  totalMinor: number
  currency: Currency
  fulfillmentMode: FulfillmentMode
  phone: string
  address: string
  zoneName?: string
  providerName?: string | null
  rateName?: string | null
  note: string
  locale: "en" | "km"
}): string {
  const isKm = input.locale === "km"
  const linesText = input.lines.map(
    (line) =>
      `• ${line.qty}x ${line.title} — ${formatMinor(
        line.qty * line.unitPriceMinor,
        input.currency
      )}`
  )
  const carrierDetail = [input.providerName, input.rateName, input.zoneName]
    .filter(Boolean)
    .join(" · ")
  const courierFeeMinor = input.courierPayableFeeMinor ?? 0
  const deliveryLabel =
    input.fulfillmentMode === "pickup"
      ? isKm
        ? "ទទួលនៅហាង ($0.00)"
        : "Store pickup"
      : courierFeeMinor > 0
        ? `${carrierDetail ? `${carrierDetail} · ` : ""}${formatMinor(
            courierFeeMinor,
            input.currency
          )} (${isKm ? "ទូទាត់ឱ្យអ្នកដឹក" : "pay to courier"})`
        : input.deliveryFeeMinor === 0
          ? isKm
            ? "ដឹកជញ្ជូនឥតគិតថ្លៃ"
            : carrierDetail
              ? `${carrierDetail} · Free delivery`
              : "Free delivery"
          : `${carrierDetail ? `${carrierDetail} · ` : ""}${formatMinor(
              input.deliveryFeeMinor,
              input.currency
            )}`

  const rows = [
    isKm
      ? `សង្ខេបការបញ្ជាទិញ (${input.storeName})`
      : `Order summary — ${input.storeName}`,
    ...linesText,
    `${isKm ? "តម្លៃទំនិញ" : "Subtotal"}: ${formatMinor(
      input.subtotalMinor,
      input.currency
    )}`,
    `${isKm ? "ការដឹកជញ្ជូន" : "Delivery"}: ${deliveryLabel}`,
    `${isKm ? "សរុប" : "Total"}: ${formatMinor(
      input.totalMinor,
      input.currency
    )}`,
  ]
  if (input.phone.trim()) {
    rows.push(`${isKm ? "ទូរស័ព្ទ" : "Phone"}: ${input.phone.trim()}`)
  }
  if (input.fulfillmentMode === "delivery" && input.address.trim()) {
    rows.push(`${isKm ? "អាសយដ្ឋាន" : "Address"}: ${input.address.trim()}`)
  }
  if (input.note.trim()) {
    rows.push(`${isKm ? "ចំណាំ" : "Note"}: ${input.note.trim()}`)
  }
  return rows.join("\n")
}
