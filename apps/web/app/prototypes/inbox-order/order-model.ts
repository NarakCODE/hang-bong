/**
 * Prototype order math for the inbox DM. Money is integer USD cents.
 * This is not a schema. Production orders stay on the existing draft dialog.
 */

export type PaymentMethod = "aba" | "khqr" | "cod"
export type OrderStatus = "new" | "confirmed"
export type Fulfillment = "delivery" | "pickup"
export type AddressMode = "saved" | "new"
export type Direction = "in" | "out"

export type CatalogItem = {
  id: string
  product: string
  khmer?: string
  variant: string
  sku: string
  price: number
  stock: number
}

export type Line = {
  key: string
  variantId: string
  qty: number
  unitPrice: number
}

export type Draft = {
  name: string
  phone: string
  addressMode: AddressMode
  province: string
  district: string
  commune: string
  street: string
  lines: Line[]
  discount: string
  deliveryFee: string
  fulfillment: Fulfillment
  freeShipping: boolean
  payment: PaymentMethod
  note: string
  status: OrderStatus
}

/** Quick reactions from the Telegram-style bar. Codes are Twemoji filenames, not glyphs. */
export const QUICK_REACTIONS = [
  { id: "joy", code: "1f602", label: "Tears of joy" },
  { id: "wow", code: "1f62e", label: "Surprised" },
  { id: "handshake", code: "1f91d", label: "Handshake" },
  { id: "writing", code: "270d", label: "Writing hand" },
  { id: "party", code: "1f389", label: "Party" },
  { id: "heart", code: "2764", label: "Love" },
  { id: "pray", code: "1f64f", label: "Thank you" },
] as const

export type ReactionId = (typeof QUICK_REACTIONS)[number]["id"]

/** Twemoji 15.1 (CC-BY 4.0), saved under public/prototypes/reactions. */
export const REACTION_EMOJI_BASE = "/prototypes/reactions"

export type ChatMessage = {
  id: string
  direction: Direction
  body: string
  at: string
  replyTo?: string
  reactions?: ReactionId[]
  card?: {
    variantId: string
    title: string
    detail: string
    price: string
  }
}

export type Totals = {
  subtotal: number
  discount: number
  delivery: number
  total: number
  codDue: number
}

export const CUSTOMER = {
  name: "ស្រីមុំ ឈួន",
  handle: "@sreymom",
  phone: "+855 12 333 444",
  avatar: "https://api.dicebear.com/11.x/jonna/svg?seed=Felix",
} as const

export const SAVED_ADDRESS =
  "St 306, Boeung Keng Kang 1, Chamkar Mon, Phnom Penh"

export const ORDER_SOURCE = "Inbox · this chat"
export const FREE_OVER_LABEL = "Free over $15"
export const FREE_OVER_CENTS = 1500
export const DEFAULT_DELIVERY_FEE_CENTS = 150

export const CATALOG: readonly CatalogItem[] = [
  {
    id: "latte-reg",
    product: "Iced Khmer latte",
    khmer: "កាហ្វេទឹកដោះគោទឹកកក",
    variant: "Regular",
    sku: "RC-LAT-REG",
    price: 250,
    stock: 5,
  },
  {
    id: "latte-lg",
    product: "Iced Khmer latte",
    khmer: "កាហ្វេទឹកដោះគោទឹកកក",
    variant: "Large",
    sku: "RC-LAT-LG",
    price: 325,
    stock: 22,
  },
  {
    id: "croissant",
    product: "Butter croissant",
    variant: "Plain",
    sku: "RC-CRO",
    price: 225,
    stock: 16,
  },
  {
    id: "matcha",
    product: "Uji oat matcha",
    variant: "Regular",
    sku: "RC-MAT",
    price: 300,
    stock: 18,
  },
  {
    id: "cold-brew",
    product: "Cold brew",
    variant: "500ml",
    sku: "RC-CB-500",
    price: 400,
    stock: 0,
  },
]

const CATALOG_BY_ID = new Map(CATALOG.map((item) => [item.id, item]))

export function catalogById(id: string): CatalogItem | undefined {
  return CATALOG_BY_ID.get(id)
}

export const AREAS: Record<string, Record<string, readonly string[]>> = {
  "Phnom Penh": {
    "Chamkar Mon": ["Boeung Keng Kang 1", "Tonle Bassac"],
    "Toul Kork": ["Boeung Kak 1", "Boeung Kak 2"],
  },
  Kandal: {
    "Ta Khmau": ["Ta Khmau"],
  },
}

export const PAST_ORDERS = [
  { code: "HB-0988", status: "Completed" as const, total: 750 },
  { code: "HB-0910", status: "Cancelled" as const, total: 325 },
]

export const INITIAL_MESSAGES: readonly ChatMessage[] = [
  {
    id: "m1",
    direction: "in",
    at: "09:14",
    body: "តម្លៃកាហ្វេទឹកដោះគោទឹកកកប៉ុន្មាន?",
  },
  {
    id: "m2",
    direction: "out",
    at: "09:16",
    body: "Iced Khmer latte is $2.50 regular and $3.25 large. Delivery in Boeung Keng Kang is $1.50, free over $15.",
  },
  {
    id: "m3",
    direction: "out",
    at: "09:16",
    body: "Iced Khmer latte, Regular",
    card: {
      variantId: "latte-reg",
      title: "Iced Khmer latte",
      detail: "Regular",
      price: "$2.50",
    },
  },
  {
    id: "m4",
    direction: "in",
    at: "09:18",
    body: "យក ២ ធម្មតា។ ដឹកជញ្ជូនក្នុងបឹងកេងកងបានទេ?",
    reactions: ["heart"],
  },
]

export function provinceNames(): string[] {
  return Object.keys(AREAS)
}

export function districtNames(province: string): string[] {
  return Object.keys(AREAS[province] ?? {})
}

export function communeNames(province: string, district: string): string[] {
  return [...(AREAS[province]?.[district] ?? [])]
}

export function initialDraft(): Draft {
  return {
    name: CUSTOMER.name,
    phone: CUSTOMER.phone,
    addressMode: "saved",
    province: "Phnom Penh",
    district: "Chamkar Mon",
    commune: "Boeung Keng Kang 1",
    street: "",
    lines: [{ key: "latte-reg", variantId: "latte-reg", qty: 2, unitPrice: 250 }],
    discount: "",
    deliveryFee: centsToMoneyInput(DEFAULT_DELIVERY_FEE_CENTS),
    fulfillment: "delivery",
    freeShipping: false,
    payment: "khqr",
    note: "",
    status: "new",
  }
}

export function centsToMoneyInput(cents: number): string {
  return (Math.max(0, cents) / 100).toFixed(2)
}

export function formatMoney(cents: number): string {
  const negative = cents < 0
  const abs = Math.abs(Math.round(cents))
  const dollars = Math.floor(abs / 100)
  const frac = String(abs % 100).padStart(2, "0")
  return `${negative ? "-" : ""}$${dollars}.${frac}`
}

export function sanitizeMoney(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, "")
  const dot = cleaned.indexOf(".")
  if (dot === -1) return cleaned
  const whole = cleaned.slice(0, dot)
  const frac = cleaned.slice(dot + 1).replace(/\./g, "").slice(0, 2)
  return `${whole}.${frac}`
}

/** Whole dollars, or dollars with 1–2 decimals. A trailing dot counts as the whole amount. */
export function parseDollarsLoose(raw: string): number | null {
  const trimmed = raw.trim()
  if (trimmed === "" || trimmed === ".") return null
  const normalized = trimmed.endsWith(".") ? trimmed.slice(0, -1) : trimmed
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  const [whole, frac = ""] = normalized.split(".")
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"))
  if (!Number.isSafeInteger(cents)) return null
  return cents
}

export function filterCatalog(query: string): CatalogItem[] {
  const trimmed = query.trim()
  if (!trimmed) return [...CATALOG]
  const q = trimmed.toLowerCase()
  return CATALOG.filter((item) => {
    return (
      item.product.toLowerCase().includes(q) ||
      item.variant.toLowerCase().includes(q) ||
      item.sku.toLowerCase().includes(q) ||
      (item.khmer?.includes(trimmed) ?? false)
    )
  })
}

export function addableFromQuery(query: string): CatalogItem | null {
  const pool = query.trim() ? filterCatalog(query) : CATALOG
  return pool.find((item) => item.stock > 0) ?? null
}

export function discountCents(raw: string, subtotal: number): number {
  const parsed = parseDollarsLoose(raw)
  if (parsed === null) return 0
  return Math.min(parsed, Math.max(0, subtotal))
}

export function computeTotals(draft: Draft): Totals {
  const subtotal = draft.lines.reduce(
    (sum, line) => sum + line.qty * line.unitPrice,
    0
  )
  const discount = discountCents(draft.discount, subtotal)
  const listed = parseDollarsLoose(draft.deliveryFee) ?? 0
  const delivery =
    draft.fulfillment === "pickup" || draft.freeShipping ? 0 : listed
  const total = Math.max(0, subtotal - discount + delivery)
  const codDue = draft.payment === "cod" ? total : 0
  return { subtotal, discount, delivery, total, codDue }
}

export function sendBlocker(draft: Draft): string | null {
  if (draft.lines.length === 0) return "Add a product first"
  if (
    draft.fulfillment === "delivery" &&
    draft.addressMode === "new" &&
    draft.street.trim() === ""
  ) {
    return "Add a street for delivery"
  }
  return null
}

export function applyProvince(draft: Draft, province: string): Draft {
  const district = districtNames(province)[0] ?? ""
  const commune = communeNames(province, district)[0] ?? ""
  return { ...draft, province, district, commune }
}

export function applyDistrict(draft: Draft, district: string): Draft {
  const commune = communeNames(draft.province, district)[0] ?? ""
  return { ...draft, district, commune }
}

export function applyAdd(
  draft: Draft,
  variantId: string
): { draft: Draft; notice: string | null } {
  const item = catalogById(variantId)
  if (!item || item.stock <= 0) return { draft, notice: "Out of stock" }
  const existing = draft.lines.find((line) => line.variantId === variantId)
  if (existing) {
    if (existing.qty >= item.stock) {
      return { draft, notice: `Only ${item.stock} in stock` }
    }
    return {
      draft: mapLine(draft, existing.key, (line) => ({
        ...line,
        qty: line.qty + 1,
      })),
      notice: null,
    }
  }
  return {
    draft: {
      ...draft,
      lines: [
        ...draft.lines,
        {
          key: item.id,
          variantId: item.id,
          qty: 1,
          unitPrice: item.price,
        },
      ],
    },
    notice: null,
  }
}

export function applyQty(
  draft: Draft,
  key: string,
  rawQty: number
): { draft: Draft; notice: string | null } {
  const line = draft.lines.find((item) => item.key === key)
  if (!line) return { draft, notice: null }
  const stock = catalogById(line.variantId)?.stock ?? 1
  if (!Number.isFinite(rawQty)) return { draft, notice: null }
  const floored = Math.floor(rawQty)
  if (floored > stock) {
    return {
      draft: mapLine(draft, key, (item) => ({ ...item, qty: stock })),
      notice: `Only ${stock} in stock`,
    }
  }
  return {
    draft: mapLine(draft, key, (item) => ({
      ...item,
      qty: Math.max(1, floored),
    })),
    notice: null,
  }
}

export function applyPrice(draft: Draft, key: string, cents: number): Draft {
  if (!Number.isSafeInteger(cents) || cents < 0) return draft
  return mapLine(draft, key, (line) => ({ ...line, unitPrice: cents }))
}

export function applyRemove(draft: Draft, key: string): Draft {
  return { ...draft, lines: draft.lines.filter((line) => line.key !== key) }
}

function payLabel(method: PaymentMethod): string {
  if (method === "aba") return "ABA PayWay"
  if (method === "khqr") return "KHQR"
  return "cash on delivery"
}

export function buildSummary(draft: Draft): string {
  const totals = computeTotals(draft)
  const lines = draft.lines.map((line) => {
    const item = catalogById(line.variantId)
    const name = item?.product ?? "Item"
    const variant = item?.variant ?? ""
    return `${line.qty} × ${name}, ${variant} — ${formatMoney(line.qty * line.unitPrice)}`
  })
  const deliveryLine =
    draft.fulfillment === "pickup"
      ? "Pickup at BKK1 — $0.00"
      : draft.freeShipping
        ? "Delivery — free"
        : `Delivery — ${formatMoney(totals.delivery)}`
  const parts = [
    `Order for ${draft.name.trim() || CUSTOMER.name}`,
    ...lines,
    deliveryLine,
    totals.discount > 0 ? `Discount — ${formatMoney(totals.discount)}` : null,
    `Total — ${formatMoney(totals.total)}`,
    `Pay with ${payLabel(draft.payment)}`,
    draft.note.trim() ? `Note: ${draft.note.trim()}` : null,
  ]
  return parts.filter((part) => part !== null).join("\n")
}

export function buildPaymentMessage(draft: Draft): string {
  const amount = formatMoney(computeTotals(draft).total)
  if (draft.payment === "cod") {
    return `Cash on delivery: ${amount} due when the order arrives.`
  }
  if (draft.payment === "aba") {
    return `Pay ${amount} with ABA PayWay: https://pay.hangbong.test/aba/srey-latte`
  }
  return `Pay ${amount} with KHQR: https://pay.hangbong.test/khqr/srey-latte`
}

export function nextStamp(messageCount: number): string {
  const minute = 20 + messageCount
  const hour = 9 + Math.floor(minute / 60)
  const mm = minute % 60
  return `${String(hour).padStart(2, "0")}:${String(mm).padStart(2, "0")}`
}

export function pushOutbound(
  messages: readonly ChatMessage[],
  body: string,
  replyTo?: string
): ChatMessage[] {
  return [
    ...messages,
    {
      id: `m${messages.length + 1}`,
      direction: "out",
      body,
      at: nextStamp(messages.length),
      ...(replyTo ? { replyTo } : {}),
    },
  ]
}

function mapLine(draft: Draft, key: string, update: (line: Line) => Line): Draft {
  return {
    ...draft,
    lines: draft.lines.map((line) => (line.key === key ? update(line) : line)),
  }
}
