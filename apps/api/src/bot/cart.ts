import type { Context } from "grammy"

import { formatMinor } from "@hangbong/contracts"
import type { Customer } from "@hangbong/db"

import { escapeHtml } from "../lib/html.js"
import { publicCatalog } from "../modules/catalog/service.js"
import { walletSummary } from "../modules/wallet/service.js"

import {
  buildProductKeyboard,
  findVariantInCatalog,
  type CatalogProduct,
  type CatalogVariant,
} from "./catalog.js"
import { inlineRows } from "./renderer.js"
import {
  patchScreen,
  readScreen,
  totalCartQty,
  updateCartItem,
  type BotScreen,
  type CartEntry,
} from "./state.js"
import { BACK_TO_MENU, renderText, type BotStoreContext } from "./telegram-ui.js"

export type ResolvedCartLine = {
  product: CatalogProduct
  variant: CatalogVariant
  qty: number
  lineTotalMinor: number
}

export async function resolveLiveCart(
  storeId: string,
  chatId: number,
  screen?: BotScreen
): Promise<{
  screen: BotScreen
  lines: ResolvedCartLine[]
  subtotalMinor: number
  pruned: boolean
}> {
  const [catalog, currentScreen] = await Promise.all([
    publicCatalog(storeId),
    screen ? Promise.resolve(screen) : readScreen(storeId, chatId),
  ])
  const lines: ResolvedCartLine[] = []
  const cleaned: CartEntry[] = []
  let pruned = false

  for (const entry of currentScreen.cart) {
    const match = findVariantInCatalog(catalog, entry.variantId)
    if (!match || match.variant.availableQty <= 0) {
      pruned = true
      continue
    }
    const clampedQty = Math.min(entry.qty, match.variant.availableQty)
    if (clampedQty !== entry.qty) pruned = true
    cleaned.push({ variantId: match.variant.id, qty: clampedQty })
    lines.push({
      product: match.product,
      variant: match.variant,
      qty: clampedQty,
      lineTotalMinor: match.variant.priceMinor * clampedQty,
    })
  }

  const nextScreen = pruned
    ? await patchScreen(storeId, chatId, { cart: cleaned }, currentScreen)
    : currentScreen
  const subtotalMinor = lines.reduce(
    (sum, line) => sum + line.lineTotalMinor,
    0
  )
  return { screen: nextScreen, lines, subtotalMinor, pruned }
}

export async function showCart(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  inPlace = false,
  screen?: BotScreen
): Promise<void> {
  const { store, entitlement } = botCtx
  const chatId = ctx.chat?.id
  if (!chatId) return
  const [{ lines, subtotalMinor, pruned }, wallet] = await Promise.all([
    resolveLiveCart(store.id, chatId, screen),
    entitlement.walletEnabled
      ? walletSummary(store.id, customer.id, store.currency).catch(() => null)
      : Promise.resolve(null),
  ])

  if (lines.length === 0) {
    await renderText(
      ctx,
      `<b>🛒 Your Cart</b>\n\n<i>Your cart is empty. Browse products or type a keyword to search.</i>`,
      inlineRows([
        [
          { text: "🛍 Browse shop", data: "m:catalog" },
          { text: "🔍 Search", data: "m:search" },
        ],
        BACK_TO_MENU,
      ]),
      { inPlace }
    )
    return
  }

  const deliveryFeeMinor = store.paymentConfigJson.deliveryFeeMinor
  const totalMinor = subtotalMinor + deliveryFeeMinor
  const totalLabel = formatMinor(totalMinor, store.currency)

  const bodyLines = lines.map((line, index) => {
    const variantSuffix =
      line.product.variants.length > 1 ? ` (${line.variant.title})` : ""
    return `${index + 1}. <b>${escapeHtml(line.product.name)}</b>${escapeHtml(variantSuffix)} × ${line.qty} — <b>${escapeHtml(formatMinor(line.lineTotalMinor, line.variant.currency))}</b>`
  })
  bodyLines.push("")
  if (deliveryFeeMinor > 0) {
    bodyLines.push(
      `Subtotal: ${escapeHtml(formatMinor(subtotalMinor, store.currency))}`
    )
    bodyLines.push(
      `Delivery: ${escapeHtml(formatMinor(deliveryFeeMinor, store.currency))}`
    )
  } else {
    bodyLines.push("Delivery: Free")
  }
  bodyLines.push(`Total: <b>${escapeHtml(totalLabel)}</b>`)
  if (wallet) {
    bodyLines.push(`Wallet balance: <b>${escapeHtml(wallet.balanceLabel)}</b>`)
  }
  if (pruned) {
    bodyLines.push(
      "\n<i>Some unavailable items were adjusted to live stock.</i>"
    )
  }

  const rows: Array<Array<{ text: string; data: string }>> = []
  lines.slice(0, 6).forEach((line, index) => {
    const label = line.product.name.slice(0, 18)
    rows.push([
      { text: "➖", data: `ci:${index}:-` },
      { text: `${label} (${line.qty})`, data: "q:noop" },
      { text: "➕", data: `ci:${index}:+` },
    ])
  })

  const checkoutRow: Array<{ text: string; data: string }> = []
  if (entitlement.walletEnabled) {
    checkoutRow.push({
      text: `👛 Wallet (${totalLabel})`,
      data: "co:wallet",
    })
  }
  checkoutRow.push({
    text: `💳 KHQR (${totalLabel})`,
    data: "co:khqr",
  })
  rows.push(checkoutRow)
  rows.push([
    { text: "🛍 Keep shopping", data: "m:catalog" },
    { text: "🗑 Clear", data: "co:clear" },
  ])
  rows.push(BACK_TO_MENU)

  await renderText(
    ctx,
    `<b>🛒 Your Cart</b>\n\n${bodyLines.join("\n")}`,
    inlineRows(rows),
    { inPlace }
  )
}

export async function handleProductAddToCart(
  ctx: Context,
  botCtx: BotStoreContext,
  variantId: string,
  qty: number,
  screen: BotScreen
): Promise<void> {
  const { store, entitlement } = botCtx
  const chatId = ctx.chat?.id
  if (!chatId) return
  const catalog = await publicCatalog(store.id)
  const match = findVariantInCatalog(catalog, variantId)
  if (!match || match.variant.availableQty <= 0) {
    await ctx.answerCallbackQuery({ text: "This item is out of stock." })
    return
  }
  const updated = await updateCartItem(
    store.id,
    chatId,
    match.variant.id,
    qty,
    match.variant.availableQty,
    screen
  )
  const keyboard = buildProductKeyboard({
    variants: match.product.variants,
    selectedVariantId: match.variant.id,
    qty: updated.screen.qty,
    walletEnabled: entitlement.walletEnabled,
    cartQty: totalCartQty(updated.cart),
  })
  await ctx
    .editMessageReplyMarkup({ reply_markup: keyboard })
    .catch(() => undefined)
  await ctx.answerCallbackQuery({
    text: (updated.clamped
      ? `Max stock (${match.variant.availableQty}) in cart`
      : `Added ${match.product.name} (${updated.itemQty} in cart)`
    ).slice(0, 180),
  })
}

export async function handleCartItemAdjust(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  payload: string,
  screen: BotScreen
): Promise<void> {
  const { store } = botCtx
  const chatId = ctx.chat?.id
  if (!chatId) return
  const [indexStr, op] = payload.split(":")
  const index = Number.parseInt(indexStr ?? "", 10)
  const delta = op === "+" ? 1 : op === "-" ? -1 : 0
  if (!Number.isInteger(index) || index < 0 || delta === 0) {
    await ctx.answerCallbackQuery()
    return
  }
  const { screen: liveScreen, lines } = await resolveLiveCart(
    store.id,
    chatId,
    screen
  )
  const target = lines[index]
  if (!target) {
    await ctx.answerCallbackQuery({ text: "Cart updated" })
    await showCart(ctx, botCtx, customer, true, liveScreen)
    return
  }
  const updated = await updateCartItem(
    store.id,
    chatId,
    target.variant.id,
    delta,
    target.variant.availableQty,
    liveScreen
  )
  await ctx.answerCallbackQuery({
    text: updated.clamped
      ? `Only ${target.variant.availableQty} in stock`
      : undefined,
  })
  await showCart(ctx, botCtx, customer, true, updated.screen)
}
