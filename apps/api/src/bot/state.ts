import { redis } from "../lib/redis.js"

import {
  AI_SUPPORT_SESSION_TTL_MS,
  DEFAULT_SCREEN,
  applyCartDelta,
  isAiSupportSessionActive,
  sanitizeCart,
  sanitizeScreen,
  sanitizeWaiterState,
  totalCartQty,
  type BotLanguage,
  type BotScreen,
  type CartEntry,
  type WaiterCheckoutState,
  type WaiterStage,
} from "./state-pure.js"

export {
  AI_SUPPORT_SESSION_TTL_MS,
  DEFAULT_SCREEN,
  applyCartDelta,
  isAiSupportSessionActive,
  sanitizeCart,
  sanitizeScreen,
  sanitizeWaiterState,
  totalCartQty,
  type BotLanguage,
  type BotScreen,
  type CartEntry,
  type WaiterCheckoutState,
  type WaiterStage,
}

const SCREEN_TTL_SECONDS = 86_400

function key(storeId: string, chatId: number): string {
  return `botstate:${storeId}:${chatId}`
}

export async function readScreen(
  storeId: string,
  chatId: number
): Promise<BotScreen> {
  const raw = await redis.get(key(storeId, chatId))
  if (!raw) return { ...DEFAULT_SCREEN, cart: [] }
  try {
    return sanitizeScreen(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_SCREEN, cart: [] }
  }
}

export async function saveScreen(
  storeId: string,
  chatId: number,
  screen: BotScreen
): Promise<BotScreen> {
  await redis.set(
    key(storeId, chatId),
    JSON.stringify(screen),
    "EX",
    SCREEN_TTL_SECONDS
  )
  return screen
}

export async function patchScreen(
  storeId: string,
  chatId: number,
  patch: Partial<BotScreen>,
  existing?: BotScreen
): Promise<BotScreen> {
  const current = existing ?? (await readScreen(storeId, chatId))
  const next: BotScreen = {
    ...current,
    ...patch,
    cart: patch.cart !== undefined ? sanitizeCart(patch.cart) : current.cart,
    waiter:
      patch.waiter !== undefined
        ? sanitizeWaiterState(patch.waiter)
        : current.waiter,
  }
  return saveScreen(storeId, chatId, next)
}

export async function updateCartItem(
  storeId: string,
  chatId: number,
  variantId: string,
  delta: number,
  maxQty: number,
  existing?: BotScreen
): Promise<{
  screen: BotScreen
  cart: CartEntry[]
  itemQty: number
  clamped: boolean
}> {
  const current = existing ?? (await readScreen(storeId, chatId))
  const applied = applyCartDelta(current.cart, variantId, delta, maxQty)
  const screen = await saveScreen(storeId, chatId, {
    ...current,
    cart: applied.cart,
  })
  return {
    screen,
    cart: screen.cart,
    itemQty: applied.itemQty,
    clamped: applied.clamped,
  }
}

export async function clearCart(
  storeId: string,
  chatId: number,
  existing?: BotScreen
): Promise<BotScreen> {
  return patchScreen(storeId, chatId, { cart: [] }, existing)
}
