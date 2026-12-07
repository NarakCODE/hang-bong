import type { CatalogViewMode } from "@hangbong/contracts"

export type CartEntry = {
  variantId: string
  qty: number
}

export type BotLanguage = "en" | "km"

export const AI_SUPPORT_SESSION_TTL_MS = 15 * 60 * 1000

export type BotScreen = {
  started: boolean
  categoryId: string | null
  searchQuery: string | null
  awaitingSearch: boolean
  awaitingTopupAmount: boolean
  aiSupportActiveUntil: number | null
  catalogView: CatalogViewMode | null
  language: BotLanguage | null
  imageIndex: number
  albumMessageIds: number[]
  page: number
  khqrMessageId: number | null
  productId: string | null
  variantId: string | null
  qty: number
  cart: CartEntry[]
}

export const DEFAULT_SCREEN: BotScreen = {
  started: false,
  categoryId: null,
  searchQuery: null,
  awaitingSearch: false,
  awaitingTopupAmount: false,
  aiSupportActiveUntil: null,
  catalogView: null,
  language: null,
  imageIndex: 0,
  albumMessageIds: [],
  page: 0,
  khqrMessageId: null,
  productId: null,
  variantId: null,
  qty: 1,
  cart: [],
}

export function sanitizeCart(value: unknown): CartEntry[] {
  if (!Array.isArray(value)) return []
  const byVariant = new Map<string, number>()
  for (const item of value) {
    if (!item || typeof item !== "object") continue
    const candidate = item as { variantId?: unknown; qty?: unknown }
    if (typeof candidate.variantId !== "string" || !candidate.variantId) {
      continue
    }
    const qty =
      typeof candidate.qty === "number" &&
      Number.isInteger(candidate.qty) &&
      candidate.qty >= 1
        ? Math.min(99, candidate.qty)
        : 0
    if (qty <= 0) continue
    byVariant.set(
      candidate.variantId,
      Math.min(99, (byVariant.get(candidate.variantId) ?? 0) + qty)
    )
  }
  return Array.from(byVariant.entries()).map(([variantId, qty]) => ({
    variantId,
    qty,
  }))
}

export function sanitizeScreen(raw: unknown): BotScreen {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_SCREEN, cart: [] }
  }
  const parsed = raw as Partial<BotScreen>
  const page =
    typeof parsed.page === "number" &&
    Number.isInteger(parsed.page) &&
    parsed.page >= 0
      ? parsed.page
      : 0
  const imageIndex =
    typeof parsed.imageIndex === "number" &&
    Number.isInteger(parsed.imageIndex) &&
    parsed.imageIndex >= 0
      ? parsed.imageIndex
      : 0
  const albumMessageIds = Array.isArray(parsed.albumMessageIds)
    ? Array.from(
        new Set(
          parsed.albumMessageIds.filter(
            (id): id is number =>
              typeof id === "number" && Number.isInteger(id) && id > 0
          )
        )
      ).slice(0, 10)
    : []
  const catalogView: CatalogViewMode | null =
    parsed.catalogView === "list" || parsed.catalogView === "image"
      ? parsed.catalogView
      : null
  const language: BotLanguage | null =
    parsed.language === "en" || parsed.language === "km"
      ? parsed.language
      : null
  const khqrMessageId =
    typeof parsed.khqrMessageId === "number" &&
    Number.isInteger(parsed.khqrMessageId) &&
    parsed.khqrMessageId > 0
      ? parsed.khqrMessageId
      : null
  const qty =
    typeof parsed.qty === "number" &&
    Number.isInteger(parsed.qty) &&
    parsed.qty >= 1 &&
    parsed.qty <= 99
      ? parsed.qty
      : 1
  const aiSupportActiveUntil =
    typeof parsed.aiSupportActiveUntil === "number" &&
    Number.isFinite(parsed.aiSupportActiveUntil) &&
    parsed.aiSupportActiveUntil > 0
      ? Math.trunc(parsed.aiSupportActiveUntil)
      : null
  return {
    started: Boolean(parsed.started),
    categoryId:
      typeof parsed.categoryId === "string" ? parsed.categoryId : null,
    searchQuery:
      typeof parsed.searchQuery === "string" && parsed.searchQuery.trim()
        ? parsed.searchQuery.trim().slice(0, 80)
        : null,
    awaitingSearch: Boolean(parsed.awaitingSearch),
    awaitingTopupAmount: Boolean(parsed.awaitingTopupAmount),
    aiSupportActiveUntil,
    catalogView,
    language,
    imageIndex,
    albumMessageIds,
    page,
    khqrMessageId,
    productId: typeof parsed.productId === "string" ? parsed.productId : null,
    variantId: typeof parsed.variantId === "string" ? parsed.variantId : null,
    qty,
    cart: sanitizeCart(parsed.cart),
  }
}

export function isAiSupportSessionActive(
  screen: Pick<BotScreen, "aiSupportActiveUntil"> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  return (
    typeof screen?.aiSupportActiveUntil === "number" &&
    screen.aiSupportActiveUntil > nowMs
  )
}

export function totalCartQty(cart: readonly CartEntry[]): number {
  return cart.reduce((sum, entry) => sum + entry.qty, 0)
}

export function applyCartDelta(
  cart: readonly CartEntry[],
  variantId: string,
  delta: number,
  maxQty: number
): { cart: CartEntry[]; itemQty: number; clamped: boolean } {
  const nextCart = cart.map((entry) => ({ ...entry }))
  const index = nextCart.findIndex((entry) => entry.variantId === variantId)
  const currentQty = index >= 0 ? nextCart[index]!.qty : 0
  const cap = Math.max(0, Math.min(99, maxQty))
  const rawNext = currentQty + delta
  const clamped = delta > 0 && rawNext > cap
  const nextQty = Math.max(0, Math.min(cap, rawNext))

  if (nextQty <= 0) {
    if (index >= 0) nextCart.splice(index, 1)
  } else if (index >= 0) {
    nextCart[index]!.qty = nextQty
  } else {
    nextCart.push({ variantId, qty: nextQty })
  }

  return { cart: sanitizeCart(nextCart), itemQty: nextQty, clamped }
}
