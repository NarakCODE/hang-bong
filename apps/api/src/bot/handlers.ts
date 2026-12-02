import { randomUUID } from "node:crypto"
import type { Bot, Context } from "grammy"

import {
  formatMinor,
  parseProductDeepLink,
  type BotMenuAction,
} from "@hangbong/contracts"
import {
  CommerceError,
  type Customer,
  type Store,
  type StoreEntitlement,
} from "@hangbong/db"

import { env } from "../env.js"
import { AppError } from "../lib/errors.js"
import { escapeHtml } from "../lib/html.js"
import { redis } from "../lib/redis.js"
import { publicCatalog } from "../modules/catalog/service.js"
import { bindStaffLink } from "../modules/stores/service.js"

import {
  handleCheckWalletTopup,
  handleKhqrTopup,
  handleSelectLanguage,
  handleStaticTestTopup,
  handleTopupAmountText,
  showKeys,
  showLanguage,
  showOrders,
  showProfile,
  showTopupAmountPrompt,
  showTransactions,
  showWallet,
} from "./account.js"
import { handleCartItemAdjust, handleProductAddToCart, showCart } from "./cart.js"
import {
  filterCatalogProducts,
  resolveCatalogPageSize,
  resolveCatalogViewPageSize,
  showCatalog,
  showHome,
  showProduct,
  showSearchPrompt,
  updateProductSelection,
} from "./catalog.js"
import {
  checkoutCart,
  handleCancelOrder,
  handleCheckOrderPayment,
  ingestSlip,
  payVariant,
  staffDecision,
} from "./checkout.js"
import {
  getBotCopy,
  resolveBotLocale,
  resolvePersistentActionFromText,
} from "./i18n.js"
import { inlineRows, miniAppKeyboard, persistentKeyboard } from "./renderer.js"
import {
  clearCart,
  patchScreen,
  readScreen,
  type BotScreen,
} from "./state.js"
import {
  BACK_TO_MENU,
  ensureCustomer,
  formatSupportTag,
  isPrivate,
  renderText,
  type BotStoreContext,
} from "./telegram-ui.js"
import { isExpiredCallbackError } from "./update-guard.js"

export function registerBotHandlers(
  bot: Bot,
  store: Store,
  entitlement: StoreEntitlement
): void {
  const botCtx: BotStoreContext = { store, entitlement }

  bot.command("start", async (ctx) => {
    if (!isPrivate(ctx)) return
    await handleStart(ctx, botCtx)
  })
  bot.command(["products", "catalog"], async (ctx) => {
    if (!isPrivate(ctx)) return
    const screen = await requireStarted(ctx, store.id)
    if (!screen) return
    const customer = await ensureCustomer(ctx, store.id)
    if (customer) await openAction(ctx, botCtx, "catalog", customer, screen)
  })
  bot.command("search", async (ctx) => {
    if (!isPrivate(ctx)) return
    const screen = await requireStarted(ctx, store.id)
    if (!screen || !ctx.chat) return
    const query = typeof ctx.match === "string" ? ctx.match.trim() : ""
    if (!query) {
      await showSearchPrompt(ctx, botCtx, screen)
      return
    }
    const [customer, nextScreen] = await Promise.all([
      ensureCustomer(ctx, store.id),
      patchScreen(
        store.id,
        ctx.chat.id,
        {
          searchQuery: query.slice(0, 80),
          awaitingSearch: false,
          categoryId: null,
          imageIndex: 0,
          page: 0,
        },
        screen
      ),
    ])
    if (!customer) return
    await showCatalog(ctx, botCtx, false, nextScreen)
  })
  bot.command("cart", async (ctx) => {
    if (!isPrivate(ctx)) return
    const screen = await requireStarted(ctx, store.id)
    if (!screen) return
    const customer = await ensureCustomer(ctx, store.id)
    if (customer) await showCart(ctx, botCtx, customer, false, screen)
  })
  for (const cmd of [
    "orders",
    "wallet",
    "profile",
    "language",
    "transactions",
    "keys",
    "support",
  ] as const) {
    bot.command(cmd, async (ctx) => {
      if (!isPrivate(ctx)) return
      const screen = await requireStarted(ctx, store.id)
      if (!screen) return
      const customer = await ensureCustomer(ctx, store.id)
      if (customer) await openAction(ctx, botCtx, cmd, customer, screen)
    })
  }

  bot.on("message:text", async (ctx) => {
    if (!isPrivate(ctx)) return
    const text = ctx.message.text.trim()
    if (!text || text.startsWith("/")) return
    const screen = await requireStarted(ctx, store.id)
    if (!screen || !ctx.chat) return
    const customer = await ensureCustomer(ctx, store.id)
    if (!customer) return
    const action = resolvePersistentActionFromText(store.botUiConfigJson, text)
    if (action) {
      await openAction(ctx, botCtx, action, customer, screen)
      return
    }
    if (screen.awaitingTopupAmount) {
      await handleTopupAmountText(ctx, botCtx, customer, text, screen)
      return
    }
    const nextScreen = await patchScreen(
      store.id,
      ctx.chat.id,
      {
        searchQuery: text.slice(0, 80),
        awaitingSearch: false,
        categoryId: null,
        imageIndex: 0,
        page: 0,
      },
      screen
    )
    await showCatalog(ctx, botCtx, false, nextScreen)
  })

  bot.on("message:photo", async (ctx) => {
    if (!isPrivate(ctx)) return
    const screen = await requireStarted(ctx, store.id)
    if (!screen) return
    await ingestSlip(ctx, store, screen)
  })

  bot.on("callback_query:data", async (ctx) => {
    if (!isPrivate(ctx)) {
      await ctx.answerCallbackQuery()
      return
    }
    await onCallback(ctx, botCtx)
  })
}

async function requireStarted(
  ctx: Context,
  storeId: string
): Promise<BotScreen | null> {
  const chatId = ctx.chat?.id
  if (!chatId) return null
  const screen = await readScreen(storeId, chatId)
  if (screen.started) return screen
  if (ctx.callbackQuery) {
    await ctx.answerCallbackQuery({
      text: "Send /start first to begin.",
    })
  }
  await renderText(ctx, "Please send /start to start the bot.", inlineRows([]))
  return null
}

async function handleStart(
  ctx: Context,
  botCtx: BotStoreContext
): Promise<void> {
  const { store } = botCtx
  const chat = ctx.chat?.id
  const payload = typeof ctx.match === "string" ? ctx.match.trim() : ""

  const [customer, screen] = await Promise.all([
    chat ? ensureCustomer(ctx, store.id) : Promise.resolve(null),
    chat
      ? patchScreen(store.id, chat, {
          started: true,
          categoryId: null,
          searchQuery: null,
          awaitingSearch: false,
          awaitingTopupAmount: false,
          page: 0,
        })
      : Promise.resolve(null),
  ])

  if (chat && payload.startsWith("link_")) {
    try {
      await bindStaffLink({
        storeId: store.id,
        token: payload.slice("link_".length),
        telegramChatId: chat,
        telegramUsername: ctx.from?.username,
      })
      await renderText(
        ctx,
        "This chat will receive staff alerts for the store.",
        inlineRows([BACK_TO_MENU])
      )
      return
    } catch (error) {
      const message =
        error instanceof AppError ? error.message : "Could not link Telegram."
      await renderText(ctx, message, inlineRows([BACK_TO_MENU]))
      return
    }
  }

  if (chat) {
    const locale = resolveBotLocale(
      store.botUiConfigJson,
      screen,
      customer?.languageCode
    )
    const copy = getBotCopy(locale)
    await ctx
      .reply(copy.interfaceSynced, {
        reply_markup: persistentKeyboard(store.botUiConfigJson, locale),
      })
      .catch(() => undefined)
  }

  const deepLinkedProductId = parseProductDeepLink(payload)
  if (deepLinkedProductId) {
    await showProduct(ctx, botCtx, deepLinkedProductId, screen ?? undefined)
    return
  }
  if ((payload === "products" || payload === "catalog") && customer && screen) {
    await showCatalog(ctx, botCtx, false, screen)
    return
  }
  await showHome(ctx, botCtx, customer, screen ?? undefined)
}

async function openAction(
  ctx: Context,
  botCtx: BotStoreContext,
  action: BotMenuAction,
  customer: Customer,
  screen: BotScreen
): Promise<void> {
  const { store } = botCtx
  const chat = ctx.chat?.id
  if (!isPrivate(ctx) || !chat) return

  if (action === "catalog") {
    const nextScreen = await patchScreen(
      store.id,
      chat,
      {
        categoryId: null,
        searchQuery: null,
        awaitingSearch: false,
        awaitingTopupAmount: false,
        imageIndex: 0,
        page: 0,
      },
      screen
    )
    await showCatalog(ctx, botCtx, Boolean(ctx.callbackQuery), nextScreen)
    return
  }
  if (action === "orders") {
    await showOrders(ctx, store, customer, screen)
    return
  }
  if (action === "wallet") {
    await showWallet(ctx, botCtx, customer, screen)
    return
  }
  if (action === "profile") {
    await showProfile(ctx, botCtx, customer, screen)
    return
  }
  if (action === "language") {
    await showLanguage(ctx, botCtx, customer, screen)
    return
  }
  if (action === "transactions") {
    await showTransactions(ctx, store, customer, screen)
    return
  }
  if (action === "keys") {
    await showKeys(ctx, store, customer, screen)
    return
  }
  if (action === "miniapp") {
    const miniAppUrl = `${env.MINI_APP_BASE_URL}/s/${store.slug}`
    if (miniAppUrl.startsWith("https://")) {
      await renderText(
        ctx,
        "Open the shop.",
        miniAppKeyboard(store.botUiConfigJson.menuButtonText, miniAppUrl)
      )
    } else {
      const nextScreen = await patchScreen(
        store.id,
        chat,
        {
          categoryId: null,
          searchQuery: null,
          awaitingSearch: false,
          page: 0,
        },
        screen
      )
      await showCatalog(ctx, botCtx, false, nextScreen)
    }
    return
  }

  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    customer.languageCode
  )
  const copy = getBotCopy(locale)
  const supportTag = formatSupportTag(store.supportHandle)
  const supportLines = [
    `<b>${copy.supportTitle}</b>`,
    "",
    escapeHtml(store.botUiConfigJson.supportText || copy.supportDefault),
  ]
  if (supportTag) {
    supportLines.push("", `${copy.directContact}: ${escapeHtml(supportTag)}`)
  }
  await renderText(
    ctx,
    supportLines.join("\n"),
    inlineRows([
      [{ text: copy.browseShop, data: "m:catalog" }],
      [{ text: copy.menuButton, data: "m:home" }],
    ])
  )
}

async function onCallback(
  ctx: Context,
  botCtx: BotStoreContext
): Promise<void> {
  const { store } = botCtx
  const data = ctx.callbackQuery?.data ?? ""
  const chat = ctx.chat?.id
  if (!chat) return

  if (data.startsWith("ord:approve:") || data.startsWith("ord:reject:")) {
    await staffDecision(ctx, store, data)
    return
  }

  const screen = await requireStarted(ctx, store.id)
  if (!screen) return

  const customer = await ensureCustomer(ctx, store.id)
  if (!customer) {
    await ctx.answerCallbackQuery()
    return
  }

  let answered = false
  let expiredCallback = false
  const answerOnce = async (
    options?: Parameters<Context["answerCallbackQuery"]>[0]
  ): Promise<boolean> => {
    if (answered) return !expiredCallback
    answered = true
    try {
      await ctx.answerCallbackQuery(options)
      return true
    } catch (error) {
      if (isExpiredCallbackError(error)) {
        expiredCallback = true
        return false
      }
      return true
    }
  }

  const lockKey = `botlock:${store.id}:${chat}`
  const lockToken = randomUUID()
  const acquired = await redis
    .set(lockKey, lockToken, "PX", 10_000, "NX")
    .catch(() => "OK")
  if (acquired !== "OK") {
    await answerOnce({ text: "Updating..." })
    return
  }

  try {
    if (data === "m:home") {
      if (!(await answerOnce())) return
      await showHome(ctx, botCtx, customer, screen)
    } else if (data === "m:cart") {
      if (!(await answerOnce())) return
      await showCart(ctx, botCtx, customer, false, screen)
    } else if (data === "m:search") {
      if (!(await answerOnce())) return
      await showSearchPrompt(ctx, botCtx, screen)
    } else if (data === "sc:clear") {
      if (!(await answerOnce())) return
      const nextScreen = await patchScreen(
        store.id,
        chat,
        {
          searchQuery: null,
          awaitingSearch: false,
          categoryId: null,
          imageIndex: 0,
          page: 0,
        },
        screen
      )
      await showCatalog(ctx, botCtx, true, nextScreen)
    } else if (data === "lang:en" || data === "lang:km") {
      await handleSelectLanguage(
        ctx,
        botCtx,
        customer,
        data === "lang:km" ? "km" : "en",
        screen
      )
      return
    } else if (data === "cv:list" || data === "cv:image") {
      if (!(await answerOnce())) return
      const catalogView = data === "cv:image" ? "image" : "list"
      const nextScreen = await patchScreen(
        store.id,
        chat,
        { catalogView, imageIndex: 0, page: 0 },
        screen
      )
      await showCatalog(ctx, botCtx, true, nextScreen)
    } else if (data === "cvp:list" || data === "cvp:image") {
      const catalogView = data === "cvp:image" ? "image" : "list"
      const nextScreen = await patchScreen(
        store.id,
        chat,
        { catalogView, imageIndex: 0, page: 0 },
        screen
      )
      await ctx.answerCallbackQuery({
        text:
          catalogView === "image"
            ? "Switched to Image view"
            : "Switched to List view",
      })
      await showProfile(ctx, botCtx, customer, nextScreen, true)
      return
    } else if (data.startsWith("iv:")) {
      if (!(await answerOnce())) return
      const parsed = Number.parseInt(data.slice(3), 10)
      const nextScreen = await patchScreen(
        store.id,
        chat,
        {
          page: Number.isInteger(parsed) && parsed >= 0 ? parsed : 0,
          imageIndex: 0,
        },
        screen
      )
      await showCatalog(ctx, botCtx, true, nextScreen)
    } else if (data === "q:imgpage") {
      const catalog = await publicCatalog(store.id)
      const filtered = filterCatalogProducts(catalog, screen)
      const pageSize = resolveCatalogViewPageSize("image", store.botUiConfigJson)
      const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
      const current = Math.min(screen.page, pageCount - 1) + 1
      await ctx.answerCallbackQuery({
        text: `Page ${current} of ${pageCount} (${filtered.length} products)`,
      })
      return
    } else if (data === "q:page") {
      const catalog = await publicCatalog(store.id)
      const filtered = filterCatalogProducts(catalog, screen)
      const pageSize = resolveCatalogPageSize(store.botUiConfigJson)
      const pageCount = Math.max(
        1,
        Math.ceil(filtered.length / pageSize)
      )
      const current = Math.min(screen.page, pageCount - 1) + 1
      await ctx.answerCallbackQuery({
        text: `Page ${current} of ${pageCount} (${filtered.length} products)`,
      })
      return
    } else if (data === "q:oos") {
      await ctx.answerCallbackQuery({
        text: "This item is currently out of stock.",
      })
      return
    } else if (data === "q:noop") {
      await ctx.answerCallbackQuery({ text: `Quantity: ${screen.qty}` })
      return
    } else if (data === "q:-") {
      await updateProductSelection(ctx, botCtx, { qtyDelta: -1 }, screen)
      return
    } else if (data === "q:+") {
      await updateProductSelection(ctx, botCtx, { qtyDelta: 1 }, screen)
      return
    } else if (data.startsWith("m:")) {
      if (!(await answerOnce())) return
      await openAction(
        ctx,
        botCtx,
        data.slice(2) as BotMenuAction,
        customer,
        screen
      )
    } else if (data.startsWith("g:")) {
      if (!(await answerOnce())) return
      const categoryId = data.slice(2) === "all" ? null : data.slice(2)
      const nextScreen = await patchScreen(
        store.id,
        chat,
        { categoryId, awaitingSearch: false, imageIndex: 0, page: 0 },
        screen
      )
      await showCatalog(ctx, botCtx, true, nextScreen)
    } else if (data.startsWith("n:")) {
      if (!(await answerOnce())) return
      const page = Number(data.slice(2))
      const nextScreen = await patchScreen(
        store.id,
        chat,
        { page: Number.isInteger(page) && page >= 0 ? page : 0 },
        screen
      )
      await showCatalog(ctx, botCtx, true, nextScreen)
    } else if (data.startsWith("pa:")) {
      const parts = data.slice(3).split(":")
      const variantId = parts[0] ?? ""
      const parsedQty = parts[1] ? Number.parseInt(parts[1], 10) : 1
      const qty =
        Number.isInteger(parsedQty) && parsedQty >= 1 && parsedQty <= 20
          ? parsedQty
          : 1
      await handleProductAddToCart(ctx, botCtx, variantId, qty, screen)
      return
    } else if (data.startsWith("ci:")) {
      await handleCartItemAdjust(ctx, botCtx, customer, data.slice(3), screen)
      return
    } else if (data === "co:wallet" || data === "co:khqr") {
      const method = data === "co:wallet" ? "wallet" : "khqr_direct"
      await checkoutCart(ctx, botCtx, customer, method, screen)
      return
    } else if (data === "co:clear") {
      const cleared = await clearCart(store.id, chat, screen)
      await ctx.answerCallbackQuery({ text: "Cart cleared" })
      await showCart(ctx, botCtx, customer, true, cleared)
      return
    } else if (data.startsWith("p:")) {
      if (!(await answerOnce())) return
      await showProduct(ctx, botCtx, data.slice(2), screen)
    } else if (data.startsWith("v:")) {
      await updateProductSelection(ctx, botCtx, { variantId: data.slice(2) }, screen)
      return
    } else if (data.startsWith("b:")) {
      if (!(await answerOnce())) return
      await showCatalog(ctx, botCtx, true, screen)
    } else if (data.startsWith("k:") || data.startsWith("w:")) {
      const method = data.startsWith("k:") ? "khqr_direct" : "wallet"
      const parts = data.slice(2).split(":")
      const variantId = parts[0] ?? ""
      const parsedQty = parts[1] ? Number.parseInt(parts[1], 10) : 1
      const qty =
        Number.isInteger(parsedQty) && parsedQty >= 1 && parsedQty <= 99
          ? parsedQty
          : 1
      await payVariant(ctx, botCtx, customer, variantId, method, qty, screen)
    } else if (data.startsWith("s:")) {
      await ctx.answerCallbackQuery({
        text: "Send the transfer slip as a photo in this chat.",
      })
      return
    } else if (data.startsWith("c:")) {
      await handleCheckOrderPayment(ctx, store.id, customer, data.slice(2), screen)
      return
    } else if (data.startsWith("x:")) {
      await handleCancelOrder(ctx, store.id, customer, data.slice(2), screen)
      return
    } else if (data === "wpg:khqr") {
      await showTopupAmountPrompt(ctx, botCtx, screen)
      return
    } else if (data.startsWith("us:")) {
      await ctx.answerCallbackQuery({
        text: "Send your transfer slip photo in this chat.",
      })
      return
    } else if (data.startsWith("ft:")) {
      await handleStaticTestTopup(ctx, botCtx, customer, Number(data.slice(3)), screen)
      return
    } else if (data.startsWith("t:")) {
      await handleKhqrTopup(ctx, botCtx, customer, Number(data.slice(2)), screen)
      return
    } else if (data.startsWith("u:")) {
      await handleCheckWalletTopup(ctx, store.id, customer, data.slice(2), screen)
      return
    } else {
      await answerOnce()
      return
    }
    await answerOnce()
  } catch (error) {
    if (error instanceof CommerceError && error.code === "INSUFFICIENT_WALLET") {
      const details = error.details as
        | { balanceMinor?: number; amountMinor?: number }
        | undefined
      const balanceLabel =
        typeof details?.balanceMinor === "number"
          ? formatMinor(details.balanceMinor, store.currency)
          : formatMinor(0, store.currency)
      const neededLabel =
        typeof details?.amountMinor === "number"
          ? formatMinor(details.amountMinor, store.currency)
          : null
      const fallbackKhqrData = data.startsWith("w:")
        ? `k:${data.slice(2)}`
        : data === "co:wallet"
          ? "co:khqr"
          : null
      const locale = resolveBotLocale(
        store.botUiConfigJson,
        screen,
        customer.languageCode
      )
      const copy = getBotCopy(locale)
      const actionRows: Array<Array<{ text: string; data: string }>> = []
      if (fallbackKhqrData) {
        actionRows.push([
          { text: copy.payKhqrShort, data: fallbackKhqrData },
        ])
      }
      actionRows.push([{ text: copy.topUpWallet, data: "m:wallet" }])
      actionRows.push([
        { text: copy.shopButton, data: "m:catalog" },
        { text: copy.menuButton, data: "m:home" },
      ])
      await answerOnce({ text: copy.notEnoughWalletTitle })
      await renderText(
        ctx,
        neededLabel
          ? `<b>${copy.notEnoughWalletTitle}</b>\n${copy.walletBalance}: <b>${escapeHtml(balanceLabel)}</b> · ${copy.total}: <b>${escapeHtml(neededLabel)}</b>`
          : `<b>${copy.notEnoughWalletTitle}</b>\n${copy.walletBalance}: <b>${escapeHtml(balanceLabel)}</b>`,
        inlineRows(actionRows)
      )
      return
    }
    const message =
      error instanceof AppError || error instanceof CommerceError
        ? error.message
        : "That action failed."
    await answerOnce({ text: message.slice(0, 180) })
  } finally {
    await redis
      .eval(
        "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
        1,
        lockKey,
        lockToken
      )
      .catch(() => undefined)
  }
}
