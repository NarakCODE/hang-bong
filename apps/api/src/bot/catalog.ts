import type { Context, InlineKeyboard, InputFile } from "grammy"

import { formatMinor } from "@hangbong/contracts"
import type { Customer } from "@hangbong/db"

import { env } from "../env.js"
import { escapeHtml } from "../lib/html.js"
import { publicCatalog } from "../modules/catalog/service.js"
import { walletSummary } from "../modules/wallet/service.js"

import { homeInlineKeyboard, inlineRows, welcomeText } from "./renderer.js"
import {
  patchScreen,
  readScreen,
  totalCartQty,
  type BotScreen,
  type CartEntry,
} from "./state.js"
import {
  BACK_TO_MENU,
  photoSource,
  renderAlbum,
  renderPhoto,
  renderText,
  sendActionHint,
  type BotStoreContext,
} from "./telegram-ui.js"

export const CATALOG_PAGE_SIZE = 10

export type CatalogSnapshot = Awaited<ReturnType<typeof publicCatalog>>
export type CatalogProduct = CatalogSnapshot["products"][number]
export type CatalogVariant = CatalogProduct["variants"][number]

export function findVariantInCatalog(
  catalog: CatalogSnapshot,
  variantId: string
): { product: CatalogProduct; variant: CatalogVariant } | null {
  for (const product of catalog.products) {
    const variant = product.variants.find((item) => item.id === variantId)
    if (variant) return { product, variant }
  }
  return null
}

export function filterCatalogProducts(
  catalog: CatalogSnapshot,
  screen: { categoryId: string | null; searchQuery: string | null }
): CatalogProduct[] {
  const categoryNameById = new Map(
    catalog.categories.map((cat) => [
      cat.id,
      `${cat.name} ${cat.nameKm}`.toLowerCase(),
    ])
  )
  const tokens = (screen.searchQuery ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)

  return catalog.products.filter((product) => {
    if (screen.categoryId && product.categoryId !== screen.categoryId) {
      return false
    }
    if (tokens.length === 0) return true
    const haystack = [
      product.name,
      product.nameKm,
      product.description,
      product.categoryId ? (categoryNameById.get(product.categoryId) ?? "") : "",
      ...product.variants.flatMap((v) => [v.title, v.sku]),
    ]
      .join(" ")
      .toLowerCase()
    return tokens.every((token) => haystack.includes(token))
  })
}

export async function showHome(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer | null,
  screen?: BotScreen
): Promise<void> {
  const { store, entitlement } = botCtx
  const chatId = ctx.chat?.id
  const [catalog, nextScreen, wallet] = await Promise.all([
    publicCatalog(store.id),
    chatId
      ? patchScreen(
          store.id,
          chatId,
          { awaitingSearch: false, searchQuery: null },
          screen
        )
      : Promise.resolve(null),
    customer && entitlement.walletEnabled
      ? walletSummary(store.id, customer.id, store.currency).catch(() => null)
      : Promise.resolve(null),
  ])
  const count = nextScreen ? totalCartQty(nextScreen.cart) : 0
  const statsParts: string[] = []
  if (catalog.products.length > 0) {
    statsParts.push(
      `🛍 ${catalog.products.length} ${catalog.products.length === 1 ? "item" : "items"}`
    )
  }
  if (wallet) {
    statsParts.push(`👛 Wallet: <b>${escapeHtml(wallet.balanceLabel)}</b>`)
  }
  if (count > 0) {
    statsParts.push(`🛒 Cart: <b>${count}</b>`)
  }

  const miniAppUrl = `${env.MINI_APP_BASE_URL}/s/${store.slug}`
  const bodyLines = [
    `<b>${escapeHtml(store.name)}</b>`,
    "",
    escapeHtml(welcomeText(store.botUiConfigJson)),
  ]
  if (statsParts.length > 0) {
    bodyLines.push("", statsParts.join(" · "))
  }
  bodyLines.push("", "<i>Tip: type any product name in chat to search.</i>")

  const keyboard = homeInlineKeyboard(store.botUiConfigJson, miniAppUrl)
  if (chatId) {
    keyboard.row().text("🔍 Search", "m:search")
    if (count > 0) {
      keyboard.text(`🛒 Cart (${count})`, "m:cart")
    }
  }
  await renderText(ctx, bodyLines.join("\n"), keyboard)
}

export async function showSearchPrompt(
  ctx: Context,
  botCtx: BotStoreContext,
  screen?: BotScreen
): Promise<void> {
  const { store } = botCtx
  const chatId = ctx.chat?.id
  if (!chatId) return
  const [catalog] = await Promise.all([
    publicCatalog(store.id),
    patchScreen(store.id, chatId, { awaitingSearch: true }, screen),
  ])
  const rows: Array<Array<{ text: string; data: string }>> = []
  const topCats = catalog.categories.slice(0, 4)
  if (topCats.length > 0) {
    for (let i = 0; i < topCats.length; i += 2) {
      rows.push(
        topCats.slice(i, i + 2).map((category) => ({
          text: `🏷 ${category.name}`.slice(0, 26),
          data: `g:${category.id}`,
        }))
      )
    }
  }
  rows.push([{ text: "🛍 Show all products", data: "sc:clear" }])
  rows.push(BACK_TO_MENU)
  await renderText(
    ctx,
    `<b>🔍 Search ${escapeHtml(store.name)}</b>\n\nSend a product name, keyword, or SKU in this chat — or pick a category below.`,
    inlineRows(rows)
  )
}

export async function showCatalog(
  ctx: Context,
  botCtx: BotStoreContext,
  inPlace = false,
  screen?: BotScreen
): Promise<void> {
  const { store } = botCtx
  const chat = ctx.chat?.id
  if (!chat) return
  const [catalog, currentScreen] = await Promise.all([
    publicCatalog(store.id),
    screen ? Promise.resolve(screen) : readScreen(store.id, chat),
  ])
  const products = filterCatalogProducts(catalog, currentScreen)

  if (products.length === 0) {
    const emptyFooter = buildCatalogFooterKeyboard({
      categories: catalog.categories,
      activeCategoryId: currentScreen.categoryId,
      searchQuery: currentScreen.searchQuery,
      page: 0,
      pageCount: 1,
      cartQty: totalCartQty(currentScreen.cart),
    })
    const emptyMessage = currentScreen.searchQuery
      ? `<b>🔍 No results for "${escapeHtml(currentScreen.searchQuery)}"</b>\n\n<i>Try another keyword, clear the search, or browse a category below.</i>`
      : `<b>🛍 ${escapeHtml(store.name)}</b>\n\n<i>No published products in this view yet.</i>`
    await renderText(ctx, emptyMessage, emptyFooter, { inPlace })
    return
  }

  const pageCount = Math.max(1, Math.ceil(products.length / CATALOG_PAGE_SIZE))
  const page = Math.max(0, Math.min(currentScreen.page, pageCount - 1))
  const start = page * CATALOG_PAGE_SIZE
  const slice = products.slice(start, start + CATALOG_PAGE_SIZE)

  const text = buildCatalogListText({
    storeName: store.name,
    searchQuery: currentScreen.searchQuery,
    products: slice,
    start,
    page,
    pageCount,
    totalCount: products.length,
  })
  const keyboard = buildCatalogListKeyboard({
    items: slice,
    start,
    catalog,
    screen: currentScreen,
    page,
    pageCount,
  })

  const callbackMessage = ctx.callbackQuery?.message
  const callbackMsgId = callbackMessage?.message_id ?? null
  const callbackHasPhoto = Boolean(
    callbackMessage && "photo" in callbackMessage && callbackMessage.photo
  )

  if (inPlace && callbackMsgId && callbackHasPhoto) {
    await ctx.reply(text, {
      parse_mode: "HTML",
      reply_markup: keyboard,
    })
    await ctx.api.deleteMessage(chat, callbackMsgId).catch(() => undefined)
  } else {
    await renderText(ctx, text, keyboard, { inPlace })
  }
  if (page !== currentScreen.page) {
    await patchScreen(store.id, chat, { page }, currentScreen)
  }
}

export async function showProduct(
  ctx: Context,
  botCtx: BotStoreContext,
  productId: string,
  screen?: BotScreen
): Promise<void> {
  const { store, entitlement } = botCtx
  const chatId = ctx.chat?.id
  if (chatId) {
    await sendActionHint(ctx, "upload_photo")
  }
  const [catalog, currentScreen] = await Promise.all([
    publicCatalog(store.id),
    screen
      ? Promise.resolve(screen)
      : chatId
        ? readScreen(store.id, chatId)
        : Promise.resolve(null),
  ])
  const product = catalog.products.find((item) => item.id === productId)
  if (!product) {
    await renderText(
      ctx,
      "That product is no longer listed.",
      inlineRows([[{ text: "◀ Shop", data: "b:0" }], BACK_TO_MENU])
    )
    return
  }
  const firstInStock =
    product.variants.find((v) => v.availableQty > 0) ??
    product.variants[0] ??
    null
  if (chatId) {
    await patchScreen(
      store.id,
      chatId,
      {
        productId: product.id,
        variantId: firstInStock?.id ?? null,
        qty: 1,
      },
      currentScreen ?? undefined
    )
  }
  const singleVariant = product.variants.length === 1
  const lines = [
    `<b>${escapeHtml(product.name)}</b>`,
    product.description ? escapeHtml(product.description.slice(0, 750)) : "",
    "",
    ...product.variants.slice(0, 8).map((variant) => {
      const price = formatMinor(variant.priceMinor, variant.currency)
      const label = singleVariant ? "" : `${escapeHtml(variant.title)} · `
      const stockText =
        variant.availableQty === 0
          ? "Out of stock"
          : variant.availableQty <= 5
            ? `Only ${variant.availableQty} left`
            : `${variant.availableQty} in stock`
      return `${label}<b>${escapeHtml(price)}</b> · ${stockText}`
    }),
  ].filter(
    (line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1] !== "")
  )
  const keyboard = buildProductKeyboard({
    variants: product.variants,
    selectedVariantId: firstInStock?.id ?? null,
    qty: 1,
    walletEnabled: entitlement.walletEnabled,
    cartQty: currentScreen ? totalCartQty(currentScreen.cart) : 0,
  })
  const text = lines.join("\n")
  const allUrls = [
    ...new Set(
      [product.imageUrl, ...(product.galleryUrls ?? [])].filter(
        (u): u is string => Boolean(u && u.trim())
      )
    ),
  ].slice(0, 10)
  const resolvedSources = (
    await Promise.all(allUrls.map((url) => photoSource(url)))
  ).filter((item): item is string | InputFile => item !== null)

  if (resolvedSources.length >= 2) {
    try {
      await renderAlbum(
        ctx,
        resolvedSources,
        text.slice(0, 1000),
        `<b>${escapeHtml(product.name)}</b> — adjust quantity and checkout below:`,
        keyboard
      )
      return
    } catch {
      // Fall back to single photo or text
    }
  }
  if (resolvedSources.length === 1) {
    try {
      await renderPhoto(ctx, resolvedSources[0]!, text.slice(0, 1000), keyboard)
      return
    } catch {
      // Fall back to text view if Telegram rejects the photo
    }
  }
  await renderText(ctx, text, keyboard)
}

export async function updateProductSelection(
  ctx: Context,
  botCtx: BotStoreContext,
  change: { variantId?: string; qtyDelta?: number },
  screen: BotScreen
): Promise<void> {
  const { store, entitlement } = botCtx
  const chatId = ctx.chat?.id
  if (!chatId) return
  if (!screen.productId) {
    await ctx.answerCallbackQuery({ text: "Open a product first." })
    return
  }
  const catalog = await publicCatalog(store.id)
  const product = catalog.products.find((item) => item.id === screen.productId)
  if (!product) {
    await ctx.answerCallbackQuery({ text: "Product is no longer listed." })
    return
  }
  const inStock = product.variants.filter((v) => v.availableQty > 0)
  const nextVariant =
    inStock.find((v) => v.id === (change.variantId ?? screen.variantId)) ??
    inStock[0] ??
    null
  if (!nextVariant) {
    await ctx.answerCallbackQuery({ text: "Out of stock." })
    return
  }
  const maxQty = Math.min(20, nextVariant.availableQty)
  const rawQty =
    change.variantId !== undefined
      ? 1
      : screen.qty + (change.qtyDelta ?? 0)
  const nextQty = Math.max(1, Math.min(maxQty, rawQty))

  await patchScreen(
    store.id,
    chatId,
    {
      productId: product.id,
      variantId: nextVariant.id,
      qty: nextQty,
    },
    screen
  )

  const keyboard = buildProductKeyboard({
    variants: product.variants,
    selectedVariantId: nextVariant.id,
    qty: nextQty,
    walletEnabled: entitlement.walletEnabled,
    cartQty: totalCartQty(screen.cart),
  })
  try {
    await ctx.editMessageReplyMarkup({ reply_markup: keyboard })
  } catch {
    // Message markup already matches
  }
  await ctx.answerCallbackQuery({
    text:
      rawQty > maxQty
        ? `Only ${nextVariant.availableQty} in stock`
        : `${nextVariant.title} · Qty ${nextQty}`,
  })
}

export function buildProductKeyboard(input: {
  variants: Array<{
    id: string
    title: string
    priceMinor: number
    currency: "USD" | "KHR"
    availableQty: number
  }>
  selectedVariantId: string | null
  qty: number
  walletEnabled: boolean
  cartQty?: number
}): InlineKeyboard {
  const inStock = input.variants.filter((v) => v.availableQty > 0)
  const selected =
    inStock.find((v) => v.id === input.selectedVariantId) ?? inStock[0] ?? null
  const rows: Array<Array<{ text: string; data: string }>> = []

  if (inStock.length > 1) {
    for (let i = 0; i < Math.min(inStock.length, 6); i += 2) {
      rows.push(
        inStock.slice(i, i + 2).map((variant) => {
          const isSelected = variant.id === selected?.id
          return {
            text: `${isSelected ? "✓ " : ""}${variant.title}`.slice(0, 28),
            data: `v:${variant.id}`,
          }
        })
      )
    }
  }

  if (selected) {
    const safeQty = Math.max(1, Math.min(selected.availableQty, input.qty))
    const totalLabel = formatMinor(
      selected.priceMinor * safeQty,
      selected.currency
    )
    rows.push([
      { text: "➖", data: "q:-" },
      { text: `Qty: ${safeQty}`, data: "q:noop" },
      { text: "➕", data: "q:+" },
    ])
    const cartRow: Array<{ text: string; data: string }> = [
      {
        text: `🛒 Add ${safeQty} to cart (${totalLabel})`.slice(0, 42),
        data: `pa:${selected.id}:${safeQty}`,
      },
    ]
    if ((input.cartQty ?? 0) > 0) {
      cartRow.push({ text: `View cart (${input.cartQty})`, data: "m:cart" })
    }
    rows.push(cartRow)
    const payRow: Array<{ text: string; data: string }> = []
    if (input.walletEnabled) {
      payRow.push({
        text: `👛 Wallet · ${safeQty}× (${totalLabel})`.slice(0, 60),
        data: `w:${selected.id}:${safeQty}`,
      })
    }
    payRow.push({
      text: `💳 KHQR · ${safeQty}× (${totalLabel})`.slice(0, 60),
      data: `k:${selected.id}:${safeQty}`,
    })
    rows.push(payRow)
  }

  rows.push([
    { text: "◀ Shop", data: "b:0" },
    { text: "← Menu", data: "m:home" },
  ])
  return inlineRows(rows)
}

function formatProductPriceSummary(product: CatalogProduct): string {
  const inStock = product.variants.filter((v) => v.availableQty > 0)
  const pool = inStock.length > 0 ? inStock : product.variants
  if (pool.length === 0) return ""
  const currency = pool[0]?.currency ?? "USD"
  const prices = pool.map((v) => v.priceMinor)
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  return min === max
    ? formatMinor(min, currency)
    : `${formatMinor(min, currency)}–${formatMinor(max, currency)}`
}

function buildCatalogListText(input: {
  storeName: string
  searchQuery: string | null
  products: CatalogProduct[]
  start: number
  page: number
  pageCount: number
  totalCount: number
}): string {
  const end = input.start + input.products.length
  const header = input.searchQuery
    ? `<b>🔍 "${escapeHtml(input.searchQuery)}"</b> · ${input.start + 1}–${end} of ${input.totalCount} (Page ${input.page + 1}/${input.pageCount})`
    : `<b>🛍 ${escapeHtml(input.storeName)}</b> · ${input.start + 1}–${end} of ${input.totalCount} (Page ${input.page + 1}/${input.pageCount})`

  const lines = input.products.map((product, idx) => {
    const num = input.start + idx + 1
    const totalAvailable = product.variants.reduce(
      (sum, v) => sum + Math.max(0, v.availableQty),
      0
    )
    const price = formatProductPriceSummary(product)
    const stock =
      totalAvailable <= 0
        ? "Out of stock"
        : totalAvailable <= 5
          ? `Only ${totalAvailable} left`
          : `${totalAvailable} in stock`
    const pricePart = price ? ` — <b>${escapeHtml(price)}</b>` : ""
    return `${num}. <b>${escapeHtml(product.name)}</b>${pricePart} · ${stock}`
  })

  return [
    header,
    "",
    ...lines,
    "",
    "<i>Tap any product below to view photo, pick options, or buy.</i>",
  ].join("\n")
}

function buildCatalogListKeyboard(input: {
  items: CatalogProduct[]
  start: number
  catalog: CatalogSnapshot
  screen: {
    categoryId: string | null
    searchQuery: string | null
    cart: readonly CartEntry[]
  }
  page: number
  pageCount: number
}): InlineKeyboard {
  const rows: Array<Array<{ text: string; data: string }>> = []

  for (let i = 0; i < input.items.length; i += 2) {
    const pair = input.items.slice(i, i + 2).map((product, offset) => {
      const num = input.start + i + offset + 1
      const price = formatProductPriceSummary(product)
      const label = price
        ? `${num}. ${product.name} · ${price}`
        : `${num}. ${product.name}`
      return {
        text: label.slice(0, 30),
        data: `p:${product.id}`,
      }
    })
    rows.push(pair)
  }

  if (input.pageCount > 1) {
    const prevPage = input.page > 0 ? input.page - 1 : input.pageCount - 1
    const nextPage = input.page + 1 < input.pageCount ? input.page + 1 : 0
    rows.push([
      { text: "◀ Prev", data: `n:${prevPage}` },
      { text: `Page ${input.page + 1} / ${input.pageCount}`, data: "q:page" },
      { text: "Next ▶", data: `n:${nextPage}` },
    ])
  }

  const cats = input.catalog.categories.slice(0, 3).map((category) => ({
    text: `${input.screen.categoryId === category.id ? "✓ " : ""}${category.name}`.slice(
      0,
      18
    ),
    data: `g:${category.id}`,
  }))
  if (cats.length > 0) {
    rows.push([
      {
        text: input.screen.categoryId === null ? "✓ All" : "All",
        data: "g:all",
      },
      ...cats,
    ])
  }

  const utilRow: Array<{ text: string; data: string }> = []
  if (input.screen.searchQuery) {
    const label =
      input.screen.searchQuery.length > 12
        ? `${input.screen.searchQuery.slice(0, 11)}…`
        : input.screen.searchQuery
    utilRow.push({ text: `✖ ${label}`, data: "sc:clear" })
  } else {
    utilRow.push({ text: "🔍 Search", data: "m:search" })
  }
  const cartQty = totalCartQty(input.screen.cart)
  if (cartQty > 0) {
    utilRow.push({ text: `🛒 Cart (${cartQty})`, data: "m:cart" })
  }
  utilRow.push({ text: "← Menu", data: "m:home" })
  rows.push(utilRow)

  return inlineRows(rows)
}

function buildCatalogFooterKeyboard(input: {
  categories: CatalogSnapshot["categories"]
  activeCategoryId: string | null
  searchQuery: string | null
  page: number
  pageCount: number
  cartQty: number
}): InlineKeyboard {
  const rows: Array<Array<{ text: string; data: string }>> = []
  if (input.cartQty > 0) {
    rows.push([{ text: `🛒 View cart (${input.cartQty})`, data: "m:cart" }])
  }
  if (input.pageCount > 1) {
    const nav: Array<{ text: string; data: string }> = []
    if (input.page > 0) {
      nav.push({ text: "◀ Prev", data: `n:${input.page - 1}` })
    }
    nav.push({
      text: `Page ${input.page + 1} / ${input.pageCount}`,
      data: "q:page",
    })
    if (input.page + 1 < input.pageCount) {
      nav.push({ text: "Next ▶", data: `n:${input.page + 1}` })
    }
    rows.push(nav)
  }

  if (input.searchQuery) {
    const label =
      input.searchQuery.length > 16
        ? `${input.searchQuery.slice(0, 15)}…`
        : input.searchQuery
    rows.push([
      { text: `✖ Clear "${label}"`, data: "sc:clear" },
      { text: "🔍 Search again", data: "m:search" },
    ])
  } else {
    rows.push([{ text: "🔍 Search products", data: "m:search" }])
  }

  const cats = input.categories.slice(0, 3).map((category) => ({
    text: `${input.activeCategoryId === category.id ? "✓ " : ""}${category.name}`.slice(
      0,
      20
    ),
    data: `g:${category.id}`,
  }))
  if (cats.length > 0) {
    rows.push([
      ...cats,
      {
        text: input.activeCategoryId === null ? "✓ All" : "All",
        data: "g:all",
      },
    ])
  }
  rows.push(BACK_TO_MENU)
  return inlineRows(rows)
}
