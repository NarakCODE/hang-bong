import { redis } from "../lib/redis.js"

export type AnchorKind = "text" | "photo"

export type CartEntry = {
  variantId: string
  qty: number
}

export type BotScreen = {
  started: boolean
  categoryId: string | null
  searchQuery: string | null
  awaitingSearch: boolean
  page: number
  anchorMessageId: number | null
  anchorKind: AnchorKind
  catalogFooterMessageId: number | null
  albumMessageIds: number[]
  feedMessageIds: number[]
  khqrMessageId: number | null
  productId: string | null
  variantId: string | null
  qty: number
  cart: CartEntry[]
}

const DEFAULT_SCREEN: BotScreen = {
  started: false,
  categoryId: null,
  searchQuery: null,
  awaitingSearch: false,
  page: 0,
  anchorMessageId: null,
  anchorKind: "text",
  catalogFooterMessageId: null,
  albumMessageIds: [],
  feedMessageIds: [],
  khqrMessageId: null,
  productId: null,
  variantId: null,
  qty: 1,
  cart: [],
}

function key(storeId: string, chatId: number): string {
  return `botstate:${storeId}:${chatId}`
}

function sanitizeIdList(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (id): id is number =>
      typeof id === "number" && Number.isInteger(id) && id > 0
  )
}

function sanitizeCart(value: unknown): CartEntry[] {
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

export function totalCartQty(cart: readonly CartEntry[]): number {
  return cart.reduce((sum, entry) => sum + entry.qty, 0)
}

export async function readScreen(
  storeId: string,
  chatId: number
): Promise<BotScreen> {
  const raw = await redis.get(key(storeId, chatId))
  if (!raw) return { ...DEFAULT_SCREEN, cart: [] }
  try {
    const parsed = JSON.parse(raw) as Partial<BotScreen>
    const page =
      typeof parsed.page === "number" &&
      Number.isInteger(parsed.page) &&
      parsed.page >= 0
        ? parsed.page
        : 0
    const anchorMessageId =
      typeof parsed.anchorMessageId === "number" &&
      Number.isInteger(parsed.anchorMessageId) &&
      parsed.anchorMessageId > 0
        ? parsed.anchorMessageId
        : null
    const catalogFooterMessageId =
      typeof parsed.catalogFooterMessageId === "number" &&
      Number.isInteger(parsed.catalogFooterMessageId) &&
      parsed.catalogFooterMessageId > 0
        ? parsed.catalogFooterMessageId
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
    return {
      started: Boolean(parsed.started),
      categoryId:
        typeof parsed.categoryId === "string" ? parsed.categoryId : null,
      searchQuery:
        typeof parsed.searchQuery === "string" && parsed.searchQuery.trim()
          ? parsed.searchQuery.trim().slice(0, 80)
          : null,
      awaitingSearch: Boolean(parsed.awaitingSearch),
      page,
      anchorMessageId,
      anchorKind: parsed.anchorKind === "photo" ? "photo" : "text",
      catalogFooterMessageId,
      albumMessageIds: sanitizeIdList(parsed.albumMessageIds),
      feedMessageIds: sanitizeIdList(parsed.feedMessageIds),
      khqrMessageId,
      productId: typeof parsed.productId === "string" ? parsed.productId : null,
      variantId: typeof parsed.variantId === "string" ? parsed.variantId : null,
      qty,
      cart: sanitizeCart(parsed.cart),
    }
  } catch {
    return { ...DEFAULT_SCREEN, cart: [] }
  }
}

export async function patchScreen(
  storeId: string,
  chatId: number,
  patch: Partial<BotScreen>
): Promise<BotScreen> {
  const current = await readScreen(storeId, chatId)
  const next: BotScreen = {
    ...current,
    ...patch,
    cart: patch.cart !== undefined ? sanitizeCart(patch.cart) : current.cart,
  }
  await redis.set(key(storeId, chatId), JSON.stringify(next), "EX", 86_400)
  return next
}

export async function writeScreen(
  storeId: string,
  chatId: number,
  screen: Pick<BotScreen, "categoryId" | "page">
): Promise<void> {
  await patchScreen(storeId, chatId, screen)
}

export async function updateCartItem(
  storeId: string,
  chatId: number,
  variantId: string,
  delta: number,
  maxQty: number
): Promise<{ cart: CartEntry[]; itemQty: number; clamped: boolean }> {
  const screen = await readScreen(storeId, chatId)
  const nextCart = screen.cart.map((entry) => ({ ...entry }))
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

  const saved = await patchScreen(storeId, chatId, { cart: nextCart })
  return { cart: saved.cart, itemQty: nextQty, clamped }
}

export async function clearCart(
  storeId: string,
  chatId: number
): Promise<void> {
  await patchScreen(storeId, chatId, { cart: [] })
}
