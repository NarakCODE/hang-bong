import type { Context, InlineKeyboard, InputFile } from "grammy"

import { formatMinor } from "@hangbong/contracts"
import type { Customer } from "@hangbong/db"

import { escapeHtml } from "../lib/html.js"
import {
  publicCatalog,
  publicProductById,
} from "../modules/catalog/service.js"
import { walletSummary } from "../modules/wallet/service.js"

import {
  buildCatalogImagePageKeyboard,
  buildCatalogImagePageText,
  CATALOG_IMAGE_MAX_PAGE_SIZE,
  CATALOG_PAGE_SIZE,
  formatProductPriceSummary,
  paginateCatalogItems,
  resolveCatalogPageSize,
  resolveCatalogViewPageSize,
  truncateRaw,
} from "./catalog-pure.js"
import { getBotCopy, localizedName, resolveBotLocale, type BotCopy } from "./i18n.js"
import {
  inlineRows,
  renderBotIcon,
  resolveButtonIcon,
  welcomeText,
} from "./renderer.js"
import {
  patchScreen,
  readScreen,
  totalCartQty,
  type BotLanguage,
  type BotScreen,
  type CartEntry,
} from "./state.js"
import {
  cacheTelegramPhotoId,
  clearCachedTelegramFileId,
  photoSource,
  renderAlbum,
  renderPhoto,
  renderText,
  sendActionHint,
  type BotStoreContext,
} from "./telegram-ui.js"

function fitEscapedRaw(raw: string, maxEscapedLen: number): string {
  let limit = Math.min(raw.trim().length, maxEscapedLen)
  while (limit > 0) {
    const candidate = escapeHtml(truncateRaw(raw, limit))
    if (candidate.length <= maxEscapedLen) return candidate
    limit = Math.floor(limit * 0.8)
  }
  return ""
}

export {
  buildCatalogImagePageKeyboard,
  buildCatalogImagePageText,
  CATALOG_IMAGE_MAX_PAGE_SIZE,
  CATALOG_PAGE_SIZE,
  paginateCatalogItems,
  resolveCatalogPageSize,
  resolveCatalogViewPageSize,
}

async function clearAlbumMessages(
  ctx: Context,
  chatId: number,
  messageIds: readonly number[]
): Promise<void> {
  if (messageIds.length === 0) return
  await Promise.all(
    messageIds.map((messageId) =>
      ctx.api.deleteMessage(chatId, messageId).catch(() => undefined)
    )
  )
}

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
  const [nextScreen, wallet] = await Promise.all([
    chatId
      ? patchScreen(
          store.id,
          chatId,
          { awaitingSearch: false, awaitingTopupAmount: false, searchQuery: null },
          screen
        )
      : Promise.resolve(null),
    customer && entitlement.walletEnabled
      ? walletSummary(store.id, customer.id, store.currency).catch(() => null)
      : Promise.resolve(null),
  ])
  const count = nextScreen ? totalCartQty(nextScreen.cart) : 0
  const username = ctx.from?.username?.trim()
  const firstName = ctx.from?.first_name?.trim()
  const userMention = username
    ? `@${username}`
    : firstName || "Guest"
  const telegramId = String(
    ctx.from?.id ?? customer?.telegramUserId ?? chatId ?? ""
  )
  const balanceLabel = wallet
    ? wallet.balanceLabel
    : formatMinor(0, store.currency)

  const cfg = store.botUiConfigJson
  const locale = resolveBotLocale(
    cfg,
    nextScreen,
    customer?.languageCode ?? ctx.from?.language_code
  )
  const copy = getBotCopy(locale)
  const iconBrand = renderBotIcon(cfg, "brand", "🛍")
  const iconId = renderBotIcon(cfg, "id", "✅")
  const iconUser = renderBotIcon(cfg, "user", "💼")
  const iconBalance = renderBotIcon(cfg, "balance", "💵")
  const iconCatalog = renderBotIcon(cfg, "catalog", "🛒")
  const iconWallet = renderBotIcon(cfg, "wallet", "💼")
  const iconProfile = renderBotIcon(cfg, "profile", "👤")
  const iconOrders = renderBotIcon(cfg, "orders", "📦")
  const iconLanguage = renderBotIcon(cfg, "language", "🌐")
  const iconSupport = renderBotIcon(cfg, "support", "💬")

  const bodyLines = [
    `${iconBrand} <b>${copy.welcomeHeading} ${escapeHtml(store.name)}</b> — ${escapeHtml(userMention)}!`,
    escapeHtml(welcomeText(cfg, locale)),
    "",
    "────────────────────",
    "",
    `${iconBrand} <b>${copy.accountInfo}</b>`,
    `${iconId} ID: <code>${escapeHtml(telegramId)}</code>`,
    `${iconUser} User: ${escapeHtml(userMention)}`,
    `${iconBalance} Balance: <b>${escapeHtml(balanceLabel)}</b>`,
    "",
    "────────────────────",
    "",
    `${iconBrand} <b>${copy.features}</b>`,
    `${iconCatalog} ${copy.productsLabel}`,
    `${iconWallet} ${copy.addFundsLabel} · ${iconProfile} ${copy.profileLabel}`,
    `${iconOrders} ${copy.ordersLabel} · ${iconLanguage} ${copy.languageLabel}`,
    `${iconSupport} ${copy.supportLabel}`,
  ]

  const keyboard =
    chatId && count > 0
      ? inlineRows([[{ text: `${copy.viewCart} (${count})`, data: "m:cart" }]])
      : undefined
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
  const [catalog, currentScreen] = await Promise.all([
    publicCatalog(store.id),
    patchScreen(store.id, chatId, { awaitingSearch: true }, screen),
  ])
  const locale = resolveBotLocale(
    store.botUiConfigJson,
    currentScreen,
    ctx.from?.language_code
  )
  const copy = getBotCopy(locale)
  const rows: Array<Array<{ text: string; data: string }>> = []
  const topCats = catalog.categories.slice(0, 4)
  if (topCats.length > 0) {
    for (let i = 0; i < topCats.length; i += 2) {
      rows.push(
        topCats.slice(i, i + 2).map((category) => ({
          text: `🏷 ${localizedName(category, locale)}`.slice(0, 26),
          data: `g:${category.id}`,
        }))
      )
    }
  }
  rows.push([{ text: copy.showAllProducts, data: "sc:clear" }])
  rows.push([{ text: copy.menuButton, data: "m:home" }])
  await renderText(
    ctx,
    `<b>🔍 ${copy.searchHeading} ${escapeHtml(store.name)}</b>\n\n${copy.searchPrompt}`,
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
  const locale = resolveBotLocale(
    store.botUiConfigJson,
    currentScreen,
    ctx.from?.language_code
  )
  const copy = getBotCopy(locale)
  const products = filterCatalogProducts(catalog, currentScreen)

  if (products.length === 0) {
    const emptyFooter = buildCatalogFooterKeyboard({
      categories: catalog.categories,
      activeCategoryId: currentScreen.categoryId,
      searchQuery: currentScreen.searchQuery,
      page: 0,
      pageCount: 1,
      cartQty: totalCartQty(currentScreen.cart),
      locale,
      copy,
    })
    const emptyMessage = currentScreen.searchQuery
      ? `<b>🔍 ${escapeHtml(copy.noResultsFor(currentScreen.searchQuery))}</b>\n\n<i>${copy.noResultsHint}</i>`
      : `<b>🛍 ${escapeHtml(store.name)}</b>\n\n<i>${copy.noProductsYet}</i>`
    const callbackMsg = ctx.callbackQuery?.message
    const callbackHasPhoto = Boolean(
      callbackMsg && "photo" in callbackMsg && callbackMsg.photo
    )
    if (inPlace && callbackMsg?.message_id && callbackHasPhoto) {
      await ctx.reply(emptyMessage, {
        parse_mode: "HTML",
        reply_markup: emptyFooter,
      })
      await ctx.api
        .deleteMessage(chat, callbackMsg.message_id)
        .catch(() => undefined)
    } else {
      await renderText(ctx, emptyMessage, emptyFooter, { inPlace })
    }
    if (currentScreen.albumMessageIds.length > 0) {
      await clearAlbumMessages(ctx, chat, currentScreen.albumMessageIds)
      await patchScreen(store.id, chat, { albumMessageIds: [] }, currentScreen)
    }
    return
  }

  const viewMode =
    currentScreen.catalogView ?? store.botUiConfigJson.catalogView ?? "list"
  if (viewMode === "image") {
    await showCatalogImageView(
      ctx,
      botCtx,
      catalog,
      products,
      currentScreen,
      inPlace,
      locale,
      copy
    )
    return
  }

  const pageSize = resolveCatalogViewPageSize("list", store.botUiConfigJson)
  const { page, pageCount, items: slice } = paginateCatalogItems(
    products,
    currentScreen.page,
    pageSize
  )

  const text = buildCatalogListText({
    config: store.botUiConfigJson,
    searchQuery: currentScreen.searchQuery,
    page,
    pageCount,
    totalCount: products.length,
    copy,
  })
  const keyboard = buildCatalogListKeyboard({
    config: store.botUiConfigJson,
    items: slice,
    catalog,
    screen: currentScreen,
    page,
    pageCount,
    locale,
    copy,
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
  const screenPatch: Partial<BotScreen> = {}
  if (page !== currentScreen.page) {
    screenPatch.page = page
  }
  if (currentScreen.albumMessageIds.length > 0) {
    await clearAlbumMessages(ctx, chat, currentScreen.albumMessageIds)
    screenPatch.albumMessageIds = []
  }
  if (Object.keys(screenPatch).length > 0) {
    await patchScreen(store.id, chat, screenPatch, currentScreen)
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
  const locale = resolveBotLocale(
    store.botUiConfigJson,
    currentScreen,
    ctx.from?.language_code
  )
  const copy = getBotCopy(locale)
  const product = catalog.products.find((item) => item.id === productId)
  if (!product) {
    await renderText(
      ctx,
      copy.productUnlisted,
      inlineRows([[{ text: copy.shopButton, data: "b:0" }], [{ text: copy.menuButton, data: "m:home" }]])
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
  const productDisplayName = localizedName(product, locale)
  const singleVariant = product.variants.length === 1
  const variantLines = product.variants.slice(0, 8).map((variant) => {
    const price = formatMinor(variant.priceMinor, variant.currency)
    const label = singleVariant ? "" : `${escapeHtml(variant.title)} · `
    const stockText =
      variant.availableQty === 0
        ? copy.outOfStock
        : variant.availableQty <= 5
          ? copy.onlyLeft(variant.availableQty)
          : copy.inStock(variant.availableQty)
    return `${label}<b>${escapeHtml(price)}</b> · ${stockText}`
  })
  const titleHtml = `<b>${escapeHtml(truncateRaw(productDisplayName, 140))}</b>`
  const variantsBlock = variantLines.join("\n")
  const descBudget = Math.min(
    750,
    Math.max(0, 1000 - titleHtml.length - variantsBlock.length - 4)
  )
  const descHtml = product.description
    ? fitEscapedRaw(product.description, descBudget)
    : ""
  const text = [titleHtml, descHtml, "", variantsBlock]
    .filter(
      (line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1] !== "")
    )
    .join("\n")
  const keyboard = buildProductKeyboard({
    variants: product.variants,
    selectedVariantId: firstInStock?.id ?? null,
    qty: 1,
    walletEnabled: entitlement.walletEnabled,
    cartQty: currentScreen ? totalCartQty(currentScreen.cart) : 0,
    locale,
  })
  const allUrls = [
    ...new Set(
      [product.imageUrl, ...(product.galleryUrls ?? [])].filter(
        (u): u is string => Boolean(u && u.trim())
      )
    ),
  ].slice(0, 10)
  const resolvedEntries = (
    await Promise.all(
      allUrls.map(async (url) => ({
        url,
        source: await photoSource(url, store.id),
      }))
    )
  ).filter(
    (entry): entry is { url: string; source: string | InputFile } =>
      entry.source !== null
  )

  if (resolvedEntries.length >= 2) {
    try {
      const sentAlbum = await renderAlbum(
        ctx,
        resolvedEntries.map((entry) => entry.source),
        text,
        `<b>${escapeHtml(truncateRaw(productDisplayName, 140))}</b> — ${copy.adjustQtyPrompt}`,
        keyboard
      )
      await Promise.all(
        sentAlbum.map((msg, idx) =>
          cacheTelegramPhotoId(
            store.id,
            resolvedEntries[idx]?.url ?? null,
            "photo" in msg ? msg.photo : undefined
          )
        )
      )
      return
    } catch {
      await Promise.all(
        resolvedEntries
          .filter((entry) => typeof entry.source === "string")
          .map((entry) => clearCachedTelegramFileId(store.id, entry.url))
      )
      // Fall back to single photo or text
    }
  }
  const firstEntry = resolvedEntries[0]
  if (firstEntry) {
    try {
      const sent = await renderPhoto(ctx, firstEntry.source, text, keyboard)
      await cacheTelegramPhotoId(store.id, firstEntry.url, sent?.photo)
      return
    } catch {
      if (typeof firstEntry.source === "string") {
        await clearCachedTelegramFileId(store.id, firstEntry.url)
        const fresh = await photoSource(firstEntry.url)
        if (fresh && fresh !== firstEntry.source) {
          try {
            const sent = await renderPhoto(ctx, fresh, text, keyboard)
            await cacheTelegramPhotoId(store.id, firstEntry.url, sent?.photo)
            return
          } catch {
            // Fall back to text view if Telegram rejects the photo
          }
        }
      }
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
  const product = await publicProductById(store.id, screen.productId)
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

  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    ctx.from?.language_code
  )
  const keyboard = buildProductKeyboard({
    variants: product.variants,
    selectedVariantId: nextVariant.id,
    qty: nextQty,
    walletEnabled: entitlement.walletEnabled,
    cartQty: totalCartQty(screen.cart),
    locale,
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
  locale?: BotLanguage
}): InlineKeyboard {
  const copy = getBotCopy(input.locale ?? "en")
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
            text: `${isSelected ? "✓ " : "🏷 "}${variant.title}`.slice(0, 28),
            data: `v:${variant.id}`,
          }
        })
      )
    }
  }

  if (selected) {
    const safeQty = Math.max(1, Math.min(selected.availableQty, input.qty))
    rows.push([
      { text: "➖", data: "q:-" },
      { text: `📦 ${copy.qtyLabel}: ${safeQty}`, data: "q:noop" },
      { text: "➕", data: "q:+" },
    ])
    const cartRow: Array<{ text: string; data: string }> = [
      {
        text: copy.addToCart,
        data: `pa:${selected.id}:${safeQty}`,
      },
    ]
    if ((input.cartQty ?? 0) > 0) {
      cartRow.push({ text: copy.viewCart, data: "m:cart" })
    }
    rows.push(cartRow)
    const payRow: Array<{ text: string; data: string }> = []
    if (input.walletEnabled) {
      payRow.push({
        text: copy.payWithWallet,
        data: `w:${selected.id}:${safeQty}`,
      })
    }
    payRow.push({
      text: copy.payWithKhqr,
      data: `k:${selected.id}:${safeQty}`,
    })
    rows.push(payRow)
  }

  rows.push([
    { text: copy.shopButton, data: "b:0" },
    { text: copy.menuButton, data: "m:home" },
  ])
  return inlineRows(rows)
}

function buildCatalogListText(input: {
  config: BotStoreContext["store"]["botUiConfigJson"]
  searchQuery: string | null
  page: number
  pageCount: number
  totalCount: number
  copy: BotCopy
}): string {
  const iconCatalog = renderBotIcon(input.config, "catalog", "🛒")
  if (input.searchQuery) {
    return [
      `<b>🔍 "${escapeHtml(input.searchQuery)}"</b> · ${input.totalCount}`,
      input.copy.chooseOption,
    ].join("\n")
  }
  const pageSuffix =
    input.totalCount > 0
      ? ` (${input.copy.pageLabel} ${input.page + 1}/${input.pageCount} · ${input.totalCount})`
      : ""
  return [
    `${iconCatalog} <b>${input.copy.availableProducts}</b>${pageSuffix}`,
    input.copy.chooseOption,
  ].join("\n")
}

function buildCatalogListKeyboard(input: {
  config: BotStoreContext["store"]["botUiConfigJson"]
  items: CatalogProduct[]
  catalog: CatalogSnapshot
  screen: {
    categoryId: string | null
    searchQuery: string | null
    cart: readonly CartEntry[]
  }
  page: number
  pageCount: number
  locale: BotLanguage
  copy: BotCopy
}): InlineKeyboard {
  const rows: Array<
    Array<{
      text: string
      data: string
      iconCustomEmojiId?: string
      style?: "primary" | "success" | "danger"
    }>
  > = []

  const categories = input.catalog.categories.slice(0, 6)
  if (categories.length > 0) {
    for (let i = 0; i < categories.length; i += 2) {
      rows.push(
        categories.slice(i, i + 2).map((category) => ({
          text: `${input.screen.categoryId === category.id ? "✓ " : "🏷 "}${localizedName(category, input.locale)}`.slice(
            0,
            26
          ),
          data: `g:${category.id}`,
        }))
      )
    }
    if (input.screen.categoryId !== null) {
      rows.push([{ text: input.copy.showAllCategories, data: "g:all" }])
    }
  }

  const crossIconId = resolveButtonIcon(input.config, "cross")
  const productIconId = resolveButtonIcon(input.config, "catalog")
  for (const product of input.items) {
    const totalAvailable = product.variants.reduce(
      (sum, v) => sum + Math.max(0, v.availableQty),
      0
    )
    const price = formatProductPriceSummary(product)
    const isOos = totalAvailable <= 0
    const displayName = localizedName(product, input.locale)
    const label = isOos
      ? `❌ ${displayName}`
      : price
        ? `🛍 ${displayName} - ${price}`
        : `🛍 ${displayName}`
    rows.push([
      {
        text: label.slice(0, 60),
        data: `p:${product.id}`,
        iconCustomEmojiId: isOos ? crossIconId : productIconId,
      },
    ])
  }

  if (input.pageCount > 1) {
    const prevPage = input.page > 0 ? input.page - 1 : input.pageCount - 1
    const nextPage = input.page + 1 < input.pageCount ? input.page + 1 : 0
    rows.push([
      { text: input.copy.prevButton, data: `n:${prevPage}` },
      { text: `📄 ${input.page + 1} / ${input.pageCount}`, data: "q:page" },
      { text: input.copy.nextButton, data: `n:${nextPage}` },
    ])
  } else if (input.items.length > 0) {
    rows.push([{ text: `📄 1 / 1`, data: "q:page" }])
  }

  const refreshIconId = resolveButtonIcon(input.config, "refresh")
  const footerRow: Array<{
    text: string
    data: string
    iconCustomEmojiId?: string
  }> = [
    {
      text: input.copy.refresh,
      data: `b:${input.page}`,
      iconCustomEmojiId: refreshIconId,
    },
    { text: input.copy.imageView, data: "cv:image" },
  ]
  rows.push(footerRow)

  const navRow: Array<{ text: string; data: string }> = []
  const cartQty = totalCartQty(input.screen.cart)
  if (cartQty > 0) {
    navRow.push({ text: `${input.copy.viewCart} (${cartQty})`, data: "m:cart" })
  }
  navRow.push({ text: input.copy.menuButton, data: "m:home" })
  rows.push(navRow)

  if (input.screen.searchQuery) {
    rows.push([{ text: input.copy.clearSearch, data: "sc:clear" }])
  }

  return inlineRows(rows)
}

async function showCatalogImageView(
  ctx: Context,
  botCtx: BotStoreContext,
  catalog: CatalogSnapshot,
  products: CatalogProduct[],
  currentScreen: BotScreen,
  inPlace: boolean,
  locale: BotLanguage,
  copy: BotCopy
): Promise<void> {
  const { store } = botCtx
  const chat = ctx.chat?.id
  if (!chat) return

  const pageSize = resolveCatalogViewPageSize("image", store.botUiConfigJson)
  const { page, pageCount, start, items: slice } = paginateCatalogItems(
    products,
    currentScreen.page,
    pageSize
  )

  const callbackMessage = ctx.callbackQuery?.message
  const callbackMsgId = callbackMessage?.message_id ?? null
  const callbackHasPhoto = Boolean(
    callbackMessage && "photo" in callbackMessage && callbackMessage.photo
  )

  if (slice.length === 1) {
    const product = slice[0]!
    const firstInStock =
      product.variants.find((v) => v.availableQty > 0) ?? null
    const price = formatProductPriceSummary(product)
    const totalAvailable = product.variants.reduce(
      (sum, v) => sum + Math.max(0, v.availableQty),
      0
    )
    const stockLabel =
      totalAvailable <= 0
        ? copy.outOfStock
        : totalAvailable <= 5
          ? copy.onlyLeft(totalAvailable)
          : copy.inStock(totalAvailable)
    const priceLine = price ? `<b>${escapeHtml(price)}</b> · ` : ""
    const displayName = localizedName(product, locale)
    const headerLine = `${renderBotIcon(store.botUiConfigJson, "catalog", "🖼")} <b>${escapeHtml(truncateRaw(displayName, 140))}</b> (${start + 1}/${products.length})`
    const metaLine = `${priceLine}${stockLabel}`
    const descBudget = Math.min(
      240,
      Math.max(0, 1000 - headerLine.length - metaLine.length - 4)
    )
    const escapedDesc = product.description
      ? fitEscapedRaw(product.description, descBudget)
      : ""
    const caption = escapedDesc
      ? `${headerLine}\n${metaLine}\n\n${escapedDesc}`
      : `${headerLine}\n${metaLine}`

    const keyboard = buildCatalogImageKeyboard({
      catalog,
      product,
      firstInStock,
      screen: currentScreen,
      page,
      pageCount,
      locale,
      copy,
    })

    const imageUrl =
      product.imageUrl?.trim() || product.galleryUrls?.[0]?.trim() || null
    const source = await photoSource(imageUrl, store.id)

    let inPlaceEditFailed = false
    if (
      inPlace &&
      callbackMsgId &&
      callbackHasPhoto &&
      typeof source === "string" &&
      currentScreen.albumMessageIds.length === 0
    ) {
      try {
        const edited = await ctx.api.editMessageMedia(
          chat,
          callbackMsgId,
          {
            type: "photo",
            media: source,
            caption,
            parse_mode: "HTML",
          },
          { reply_markup: keyboard }
        )
        if (typeof edited === "object" && "photo" in edited) {
          await cacheTelegramPhotoId(store.id, imageUrl, edited.photo)
        }
        if (page !== currentScreen.page) {
          await patchScreen(store.id, chat, { page }, currentScreen)
        }
        return
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.includes("message is not modified")
        ) {
          return
        }
        inPlaceEditFailed = true
        if (imageUrl) {
          await clearCachedTelegramFileId(store.id, imageUrl)
        }
      }
    }

    const sendSource =
      inPlaceEditFailed && imageUrl ? await photoSource(imageUrl) : source

    if (sendSource) {
      let delivered = false
      try {
        await sendActionHint(ctx, "upload_photo")
        const sent = await renderPhoto(ctx, sendSource, caption, keyboard)
        await cacheTelegramPhotoId(store.id, imageUrl, sent?.photo)
        delivered = true
      } catch {
        if (typeof sendSource === "string" && imageUrl) {
          await clearCachedTelegramFileId(store.id, imageUrl)
          const fresh = await photoSource(imageUrl)
          if (fresh && fresh !== sendSource) {
            try {
              const sent = await renderPhoto(ctx, fresh, caption, keyboard)
              await cacheTelegramPhotoId(store.id, imageUrl, sent?.photo)
              delivered = true
            } catch {
              delivered = false
            }
          }
        }
      }
      if (delivered) {
        if (inPlace && callbackMsgId) {
          await ctx.api.deleteMessage(chat, callbackMsgId).catch(() => undefined)
        }
      } else if (inPlace && callbackMsgId && callbackHasPhoto) {
        await ctx.reply(caption, {
          parse_mode: "HTML",
          reply_markup: keyboard,
        })
        await ctx.api.deleteMessage(chat, callbackMsgId).catch(() => undefined)
      } else {
        await renderText(ctx, caption, keyboard, { inPlace })
      }
    } else if (inPlace && callbackMsgId && callbackHasPhoto) {
      await ctx.reply(caption, {
        parse_mode: "HTML",
        reply_markup: keyboard,
      })
      await ctx.api.deleteMessage(chat, callbackMsgId).catch(() => undefined)
    } else {
      await renderText(ctx, caption, keyboard, { inPlace })
    }

    const singlePatch: Partial<BotScreen> = {}
    if (page !== currentScreen.page) {
      singlePatch.page = page
    }
    if (currentScreen.albumMessageIds.length > 0) {
      await clearAlbumMessages(ctx, chat, currentScreen.albumMessageIds)
      singlePatch.albumMessageIds = []
    }
    if (Object.keys(singlePatch).length > 0) {
      await patchScreen(store.id, chat, singlePatch, currentScreen)
    }
    return
  }

  const resolvedEntries = (
    await Promise.all(
      slice.map(async (product) => {
        const url =
          product.imageUrl?.trim() || product.galleryUrls?.[0]?.trim() || null
        if (!url) return null
        const source = await photoSource(url, store.id)
        return source ? { url, source } : null
      })
    )
  ).filter(
    (entry): entry is { url: string; source: string | InputFile } =>
      entry !== null
  )

  const caption = buildCatalogImagePageText({
    config: store.botUiConfigJson,
    items: slice,
    searchQuery: currentScreen.searchQuery,
    start,
    page,
    pageCount,
    totalCount: products.length,
    locale,
    copy,
  })
  const actionText = buildCatalogListText({
    config: store.botUiConfigJson,
    searchQuery: currentScreen.searchQuery,
    page,
    pageCount,
    totalCount: products.length,
    copy,
  })
  const keyboard = buildCatalogImagePageKeyboard({
    config: store.botUiConfigJson,
    categories: catalog.categories,
    items: slice,
    screen: currentScreen,
    start,
    page,
    pageCount,
    locale,
    copy,
  })

  let deliveredVisual = false
  let nextAlbumIds: number[] = []

  if (resolvedEntries.length >= 2) {
    await sendActionHint(ctx, "upload_photo")
    const sendAlbumEntries = async (
      entries: Array<{ url: string; source: string | InputFile }>
    ) => {
      const sentAlbum = await renderAlbum(
        ctx,
        entries.map((entry) => entry.source),
        caption,
        actionText,
        keyboard
      )
      await Promise.all(
        sentAlbum.map((msg, idx) =>
          cacheTelegramPhotoId(
            store.id,
            entries[idx]?.url ?? null,
            "photo" in msg ? msg.photo : undefined
          )
        )
      )
      nextAlbumIds = sentAlbum.map((msg) => msg.message_id)
      deliveredVisual = true
    }

    try {
      await sendAlbumEntries(resolvedEntries)
    } catch {
      await Promise.all(
        resolvedEntries
          .filter((entry) => typeof entry.source === "string")
          .map((entry) => clearCachedTelegramFileId(store.id, entry.url))
      )
      const freshEntries = (
        await Promise.all(
          resolvedEntries.map(async (entry) => {
            const source = await photoSource(entry.url)
            return source ? { url: entry.url, source } : null
          })
        )
      ).filter(
        (entry): entry is { url: string; source: string | InputFile } =>
          entry !== null
      )
      if (freshEntries.length >= 2) {
        try {
          await sendAlbumEntries(freshEntries)
        } catch {
          deliveredVisual = false
        }
      }
      if (!deliveredVisual && freshEntries[0]) {
        try {
          await sendActionHint(ctx, "upload_photo")
          const sent = await renderPhoto(
            ctx,
            freshEntries[0].source,
            caption,
            keyboard
          )
          await cacheTelegramPhotoId(store.id, freshEntries[0].url, sent?.photo)
          deliveredVisual = true
        } catch {
          deliveredVisual = false
        }
      }
    }
  } else if (resolvedEntries.length === 1) {
    const entry = resolvedEntries[0]!
    try {
      await sendActionHint(ctx, "upload_photo")
      const sent = await renderPhoto(ctx, entry.source, caption, keyboard)
      await cacheTelegramPhotoId(store.id, entry.url, sent?.photo)
      deliveredVisual = true
    } catch {
      if (typeof entry.source === "string") {
        await clearCachedTelegramFileId(store.id, entry.url)
        const fresh = await photoSource(entry.url)
        if (fresh && fresh !== entry.source) {
          try {
            const sent = await renderPhoto(ctx, fresh, caption, keyboard)
            await cacheTelegramPhotoId(store.id, entry.url, sent?.photo)
            deliveredVisual = true
          } catch {
            deliveredVisual = false
          }
        }
      }
    }
  }

  let usedInPlaceTextEdit = false
  if (!deliveredVisual) {
    if (inPlace && callbackMsgId && callbackHasPhoto) {
      await ctx.reply(caption, {
        parse_mode: "HTML",
        reply_markup: keyboard,
      })
    } else {
      usedInPlaceTextEdit = Boolean(inPlace && callbackMsgId && !callbackHasPhoto)
      await renderText(ctx, caption, keyboard, { inPlace })
    }
  }

  if (currentScreen.albumMessageIds.length > 0) {
    await clearAlbumMessages(ctx, chat, currentScreen.albumMessageIds)
  }
  if (inPlace && callbackMsgId && !usedInPlaceTextEdit) {
    await ctx.api.deleteMessage(chat, callbackMsgId).catch(() => undefined)
  }

  const albumChanged =
    nextAlbumIds.length !== currentScreen.albumMessageIds.length ||
    nextAlbumIds.some((id, idx) => currentScreen.albumMessageIds[idx] !== id)
  if (page !== currentScreen.page || albumChanged) {
    await patchScreen(
      store.id,
      chat,
      {
        ...(page !== currentScreen.page ? { page } : {}),
        ...(albumChanged ? { albumMessageIds: nextAlbumIds } : {}),
      },
      currentScreen
    )
  }
}

function buildCatalogImageKeyboard(input: {
  catalog: CatalogSnapshot
  product: CatalogProduct
  firstInStock: CatalogVariant | null
  screen: {
    categoryId: string | null
    searchQuery: string | null
    cart: readonly CartEntry[]
  }
  page: number
  pageCount: number
  locale: BotLanguage
  copy: BotCopy
}): InlineKeyboard {
  const rows: Array<Array<{ text: string; data: string }>> = []

  const categories = input.catalog.categories.slice(0, 6)
  if (categories.length > 0) {
    for (let i = 0; i < categories.length; i += 2) {
      rows.push(
        categories.slice(i, i + 2).map((category) => ({
          text: `${input.screen.categoryId === category.id ? "✓ " : "🏷 "}${localizedName(category, input.locale)}`.slice(
            0,
            26
          ),
          data: `g:${category.id}`,
        }))
      )
    }
    if (input.screen.categoryId !== null) {
      rows.push([{ text: input.copy.showAllCategories, data: "g:all" }])
    }
  }

  if (input.firstInStock) {
    rows.push([
      { text: input.copy.viewOptions, data: `p:${input.product.id}` },
      { text: input.copy.addToCart, data: `pa:${input.firstInStock.id}:1` },
    ])
  } else {
    rows.push([
      { text: input.copy.viewDetails, data: `p:${input.product.id}` },
      { text: input.copy.outOfStock, data: "q:oos" },
    ])
  }

  if (input.pageCount > 1) {
    const prevPage = input.page > 0 ? input.page - 1 : input.pageCount - 1
    const nextPage = input.page + 1 < input.pageCount ? input.page + 1 : 0
    rows.push([
      { text: input.copy.prevButton, data: `n:${prevPage}` },
      { text: `🖼 ${input.page + 1} / ${input.pageCount}`, data: "q:imgpage" },
      { text: input.copy.nextButton, data: `n:${nextPage}` },
    ])
  }

  const footerRow: Array<{ text: string; data: string }> = [
    { text: input.copy.listView, data: "cv:list" },
  ]
  const cartQty = totalCartQty(input.screen.cart)
  if (cartQty > 0) {
    footerRow.push({
      text: `${input.copy.viewCart} (${cartQty})`,
      data: "m:cart",
    })
  }
  footerRow.push({ text: input.copy.menuButton, data: "m:home" })
  rows.push(footerRow)

  if (input.screen.searchQuery) {
    rows.push([{ text: input.copy.clearSearch, data: "sc:clear" }])
  }

  return inlineRows(rows)
}

function buildCatalogFooterKeyboard(input: {
  categories: CatalogSnapshot["categories"]
  activeCategoryId: string | null
  searchQuery: string | null
  page: number
  pageCount: number
  cartQty: number
  locale: BotLanguage
  copy: BotCopy
}): InlineKeyboard {
  const rows: Array<Array<{ text: string; data: string }>> = []
  if (input.cartQty > 0) {
    rows.push([
      { text: `${input.copy.viewCart} (${input.cartQty})`, data: "m:cart" },
    ])
  }
  if (input.pageCount > 1) {
    const nav: Array<{ text: string; data: string }> = []
    if (input.page > 0) {
      nav.push({ text: input.copy.prevButton, data: `n:${input.page - 1}` })
    }
    nav.push({
      text: `📄 ${input.page + 1} / ${input.pageCount}`,
      data: "q:page",
    })
    if (input.page + 1 < input.pageCount) {
      nav.push({ text: input.copy.nextButton, data: `n:${input.page + 1}` })
    }
    rows.push(nav)
  }

  if (input.searchQuery) {
    rows.push([
      { text: input.copy.clearSearch, data: "sc:clear" },
      { text: input.copy.searchAgain, data: "m:search" },
    ])
  } else {
    rows.push([{ text: input.copy.searchProducts, data: "m:search" }])
  }

  const cats = input.categories.slice(0, 3).map((category) => ({
    text: `${input.activeCategoryId === category.id ? "✓ " : "🏷 "}${localizedName(category, input.locale)}`.slice(
      0,
      20
    ),
    data: `g:${category.id}`,
  }))
  if (cats.length > 0) {
    rows.push([
      ...cats,
      {
        text:
          input.activeCategoryId === null
            ? `✓ ${input.copy.allCategories}`
            : `🏷 ${input.copy.allCategories}`,
        data: "g:all",
      },
    ])
  }
  rows.push([{ text: input.copy.menuButton, data: "m:home" }])
  return inlineRows(rows)
}
