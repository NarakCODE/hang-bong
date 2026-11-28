import { GrammyError, InputFile, type Bot, type Context, type InlineKeyboard } from "grammy"

import {
  formatMinor,
  hasStorePermission,
  parseProductDeepLink,
  type BotMenuAction,
} from "@hangbong/contracts"
import { CommerceError, type Customer, type Store } from "@hangbong/db"

import { env } from "../env.js"
import { AppError } from "../lib/errors.js"
import { readLocalMedia, uploadMedia } from "../lib/media.js"
import { redis } from "../lib/redis.js"
import { publicCatalog } from "../modules/catalog/service.js"
import {
  updateCustomerAvatar,
  upsertTelegramCustomer,
} from "../modules/customers/service.js"
import {
  attachSlip,
  cancelOrder,
  checkTier2Payment,
  createCheckout,
  decidePayment,
  deliveredKeysForChat,
  latestKhqrOrder,
  listCustomerOrders,
} from "../modules/orders/service.js"
import {
  bindStaffLink,
  loadStore,
  memberByTelegram,
} from "../modules/stores/service.js"
import {
  checkWalletTopup,
  createWalletTopup,
  creditStaticTestTopup,
  listWalletTransactions,
  walletSummary,
} from "../modules/wallet/service.js"

import {
  homeInlineKeyboard,
  inlineRows,
  miniAppKeyboard,
  persistentKeyboard,
  welcomeText,
} from "./renderer.js"
import {
  clearCart,
  patchScreen,
  readScreen,
  totalCartQty,
  updateCartItem,
  writeScreen,
  type CartEntry,
} from "./state.js"

const BACK_TO_MENU = [{ text: "← Menu", data: "m:home" }]
const CATALOG_PAGE_SIZE = 10

type CatalogSnapshot = Awaited<ReturnType<typeof publicCatalog>>
type CatalogProduct = CatalogSnapshot["products"][number]
type CatalogVariant = CatalogProduct["variants"][number]

export function registerBotHandlers(bot: Bot, store: Store): void {
  bot.command("start", async (ctx) => {
    if (!isPrivate(ctx)) return
    await handleStart(ctx, store)
  })
  bot.command("catalog", async (ctx) => {
    if (!isPrivate(ctx)) return
    if (!(await requireStarted(ctx, store))) return
    await openAction(ctx, store, "catalog")
  })
  bot.command("search", async (ctx) => {
    if (!isPrivate(ctx)) return
    if (!(await requireStarted(ctx, store))) return
    const query = typeof ctx.match === "string" ? ctx.match.trim() : ""
    if (!query) {
      await showSearchPrompt(ctx, store)
      return
    }
    const customer = await ensureCustomer(ctx, store.id)
    if (!customer || !ctx.chat) return
    await patchScreen(store.id, ctx.chat.id, {
      searchQuery: query.slice(0, 80),
      awaitingSearch: false,
      categoryId: null,
      page: 0,
    })
    await showCatalog(ctx, store, customer)
  })
  bot.command("cart", async (ctx) => {
    if (!isPrivate(ctx)) return
    if (!(await requireStarted(ctx, store))) return
    const customer = await ensureCustomer(ctx, store.id)
    if (!customer) return
    await showCart(ctx, store, customer, false)
  })
  bot.command("orders", async (ctx) => {
    if (!isPrivate(ctx)) return
    if (!(await requireStarted(ctx, store))) return
    await openAction(ctx, store, "orders")
  })
  bot.command("wallet", async (ctx) => {
    if (!isPrivate(ctx)) return
    if (!(await requireStarted(ctx, store))) return
    await openAction(ctx, store, "wallet")
  })
  bot.command("transactions", async (ctx) => {
    if (!isPrivate(ctx)) return
    if (!(await requireStarted(ctx, store))) return
    await openAction(ctx, store, "transactions")
  })
  bot.command("keys", async (ctx) => {
    if (!isPrivate(ctx)) return
    if (!(await requireStarted(ctx, store))) return
    await openAction(ctx, store, "keys")
  })
  bot.command("support", async (ctx) => {
    if (!isPrivate(ctx)) return
    if (!(await requireStarted(ctx, store))) return
    await openAction(ctx, store, "support")
  })

  bot.on("message:text", async (ctx) => {
    if (!isPrivate(ctx)) return
    const text = ctx.message.text.trim()
    if (!text || text.startsWith("/")) return
    if (!(await requireStarted(ctx, store))) return
    const item = store.botUiConfigJson.persistentMenu.find(
      (entry) => entry.label === text
    )
    if (item) {
      await openAction(ctx, store, item.action)
      return
    }
    const customer = await ensureCustomer(ctx, store.id)
    if (!customer || !ctx.chat) return
    await patchScreen(store.id, ctx.chat.id, {
      searchQuery: text.slice(0, 80),
      awaitingSearch: false,
      categoryId: null,
      page: 0,
    })
    await showCatalog(ctx, store, customer)
  })

  bot.on("message:photo", async (ctx) => {
    if (!isPrivate(ctx)) return
    if (!(await requireStarted(ctx, store))) return
    await ingestSlip(ctx, store)
  })

  bot.on("callback_query:data", async (ctx) => {
    if (!isPrivate(ctx)) {
      await ctx.answerCallbackQuery()
      return
    }
    await onCallback(ctx, store)
  })
}

async function requireStarted(ctx: Context, store: Store): Promise<boolean> {
  const chatId = ctx.chat?.id
  if (!chatId) return false
  const screen = await readScreen(store.id, chatId)
  if (screen.started) return true
  if (ctx.callbackQuery) {
    await ctx.answerCallbackQuery({
      text: "Send /start first to begin.",
    })
  }
  await renderAnchorText(
    ctx,
    store,
    "Please send /start to start the bot.",
    inlineRows([])
  )
  return false
}

async function handleStart(ctx: Context, store: Store): Promise<void> {
  const chat = ctx.chat?.id
  const payload = typeof ctx.match === "string" ? ctx.match.trim() : ""
  // Keep the user's /start message so Telegram clients dismiss the fixed bottom START button.
  if (chat) {
    await patchScreen(store.id, chat, { started: true })
    await ensureCustomer(ctx, store.id)
  }
  if (chat && payload.startsWith("link_")) {
    try {
      await bindStaffLink({
        storeId: store.id,
        token: payload.slice("link_".length),
        telegramChatId: chat,
        telegramUsername: ctx.from?.username,
      })
      await renderAnchorText(
        ctx,
        store,
        "This chat will receive staff alerts for the store.",
        inlineRows([BACK_TO_MENU]),
        { forceNew: true, preservePrevious: true }
      )
      return
    } catch (error) {
      const message =
        error instanceof AppError ? error.message : "Could not link Telegram."
      await renderAnchorText(
        ctx,
        store,
        message,
        inlineRows([BACK_TO_MENU]),
        { forceNew: true, preservePrevious: true }
      )
      return
    }
  }
  if (chat) {
    const firstName = ctx.from?.first_name?.trim()
    const greeting = firstName
      ? `👋 Hi <b>${escapeHtml(firstName)}</b>! Quick menu is ready below.`
      : `👋 Welcome to <b>${escapeHtml(store.name)}</b>! Quick menu is ready below.`
    await ctx
      .reply(greeting, {
        parse_mode: "HTML",
        reply_markup: persistentKeyboard(store.botUiConfigJson),
      })
      .catch(() => undefined)
  }
  const deepLinkedProductId = parseProductDeepLink(payload)
  if (deepLinkedProductId) {
    await showProduct(ctx, store, deepLinkedProductId)
    return
  }
  if (payload === "catalog") {
    await openAction(ctx, store, "catalog")
    return
  }
  const customer = await ensureCustomer(ctx, store.id)
  if (customer && chat) {
    await patchScreen(store.id, chat, {
      categoryId: null,
      searchQuery: null,
      awaitingSearch: false,
      page: 0,
    })
    await showCatalog(ctx, store, customer, false)
    return
  }
  await showHome(ctx, store, true)
}

async function showHome(
  ctx: Context,
  store: Store,
  forceNew = false
): Promise<void> {
  const chatId = ctx.chat?.id
  if (chatId) {
    await patchScreen(store.id, chatId, {
      awaitingSearch: false,
      searchQuery: null,
    })
  }
  const customer = await ensureCustomer(ctx, store.id)
  const [catalog, loaded, screen] = await Promise.all([
    publicCatalog(store.id),
    loadStore(store.id),
    chatId ? readScreen(store.id, chatId) : Promise.resolve(null),
  ])
  const wallet =
    customer && loaded.entitlement.walletEnabled
      ? await walletSummary(store.id, customer.id, store.currency).catch(
          () => null
        )
      : null
  const count = screen ? totalCartQty(screen.cart) : 0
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
  await renderAnchorText(ctx, store, bodyLines.join("\n"), keyboard, {
    forceNew,
  })
}

async function showSearchPrompt(ctx: Context, store: Store): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const [catalog] = await Promise.all([
    publicCatalog(store.id),
    patchScreen(store.id, chatId, { awaitingSearch: true }),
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
  await renderAnchorText(
    ctx,
    store,
    `<b>🔍 Search ${escapeHtml(store.name)}</b>\n\nSend a product name, keyword, or SKU in this chat — or pick a category below.`,
    inlineRows(rows),
    { forceNew: true }
  )
}

async function openAction(
  ctx: Context,
  store: Store,
  action: BotMenuAction
): Promise<void> {
  if (!isPrivate(ctx)) return
  const customer = await ensureCustomer(ctx, store.id)
  if (!customer || !ctx.chat) return
  if (action === "catalog") {
    await patchScreen(store.id, ctx.chat.id, {
      categoryId: null,
      searchQuery: null,
      awaitingSearch: false,
      page: 0,
    })
    await showCatalog(ctx, store, customer, Boolean(ctx.callbackQuery))
    return
  }
  if (action === "orders") {
    await showOrders(ctx, store, customer)
    return
  }
  if (action === "wallet") {
    await showWallet(ctx, store, customer)
    return
  }
  if (action === "transactions") {
    await showTransactions(ctx, store, customer)
    return
  }
  if (action === "keys") {
    await showKeys(ctx, store, customer)
    return
  }
  if (action === "miniapp") {
    const miniAppUrl = `${env.MINI_APP_BASE_URL}/s/${store.slug}`
    if (miniAppUrl.startsWith("https://")) {
      await renderAnchorText(
        ctx,
        store,
        "Open the shop.",
        miniAppKeyboard(store.botUiConfigJson.menuButtonText, miniAppUrl)
      )
    } else {
      await patchScreen(store.id, ctx.chat.id, {
        categoryId: null,
        searchQuery: null,
        awaitingSearch: false,
        page: 0,
      })
      await showCatalog(ctx, store, customer)
    }
    return
  }
  const supportHandle = store.supportHandle?.trim()
  const supportLines = [
    "<b>💬 Support</b>",
    "",
    escapeHtml(
      store.botUiConfigJson.supportText ||
        "Send a message here and the store will reply in this chat."
    ),
  ]
  if (supportHandle) {
    const normalized = supportHandle.startsWith("@")
      ? supportHandle
      : `@${supportHandle}`
    supportLines.push("", `Direct contact: ${escapeHtml(normalized)}`)
  }
  await renderAnchorText(
    ctx,
    store,
    supportLines.join("\n"),
    inlineRows([[{ text: "🛍 Browse shop", data: "m:catalog" }], BACK_TO_MENU])
  )
}

async function onCallback(ctx: Context, store: Store): Promise<void> {
  const data = ctx.callbackQuery?.data ?? ""
  const chat = ctx.chat?.id
  if (!chat) return
  if (data.startsWith("ord:approve:") || data.startsWith("ord:reject:")) {
    await staffDecision(ctx, store, data)
    return
  }
  if (!(await requireStarted(ctx, store))) return
  const customer = await ensureCustomer(ctx, store.id)
  if (!customer) {
    await ctx.answerCallbackQuery()
    return
  }
  try {
    if (data === "m:home") {
      await showHome(ctx, store, false)
    } else if (data === "m:cart") {
      await showCart(ctx, store, customer, false)
    } else if (data === "m:search") {
      await showSearchPrompt(ctx, store)
    } else if (data === "sc:clear") {
      await patchScreen(store.id, chat, {
        searchQuery: null,
        awaitingSearch: false,
        categoryId: null,
        page: 0,
      })
      await showCatalog(ctx, store, customer, true)
    } else if (data === "q:page") {
      const [catalog, screen] = await Promise.all([
        publicCatalog(store.id),
        readScreen(store.id, chat),
      ])
      const filtered = filterCatalogProducts(catalog, screen)
      const pageCount = Math.max(1, Math.ceil(filtered.length / CATALOG_PAGE_SIZE))
      const current = Math.min(screen.page, pageCount - 1) + 1
      await ctx.answerCallbackQuery({
        text: `Page ${current} of ${pageCount} (${filtered.length} products)`,
      })
      return
    } else if (data.startsWith("m:")) {
      const action = data.slice(2) as BotMenuAction
      await openAction(ctx, store, action)
    } else if (data.startsWith("g:")) {
      const categoryId = data.slice(2) === "all" ? null : data.slice(2)
      await patchScreen(store.id, chat, {
        categoryId,
        awaitingSearch: false,
        page: 0,
      })
      await showCatalog(ctx, store, customer, true)
    } else if (data.startsWith("n:")) {
      const screen = await readScreen(store.id, chat)
      const page = Number(data.slice(2))
      await writeScreen(store.id, chat, {
        categoryId: screen.categoryId,
        page: Number.isInteger(page) && page >= 0 ? page : 0,
      })
      await showCatalog(ctx, store, customer, true)
    } else if (data.startsWith("ac:")) {
      await handleFeedCartDelta(ctx, store, data.slice(3), 1)
      return
    } else if (data.startsWith("dc:")) {
      await handleFeedCartDelta(ctx, store, data.slice(3), -1)
      return
    } else if (data.startsWith("pa:")) {
      const parts = data.slice(3).split(":")
      const variantId = parts[0] ?? ""
      const parsedQty = parts[1] ? Number.parseInt(parts[1], 10) : 1
      const qty =
        Number.isInteger(parsedQty) && parsedQty >= 1 && parsedQty <= 20
          ? parsedQty
          : 1
      await handleProductAddToCart(ctx, store, variantId, qty)
      return
    } else if (data.startsWith("bn:")) {
      await handleFeedBuyNow(ctx, store, customer, data.slice(3))
      return
    } else if (data.startsWith("pv:c:") || data.startsWith("pv:b:")) {
      const intent = data.startsWith("pv:b:") ? "buy" : "cart"
      await showInlineVariantPicker(ctx, store, data.slice(5), intent)
      return
    } else if (data.startsWith("pb:")) {
      await restoreFeedCardMarkup(ctx, store, data.slice(3))
      return
    } else if (data === "q:oos") {
      await ctx.answerCallbackQuery({ text: "This item is currently out of stock." })
      return
    } else if (data.startsWith("ci:")) {
      await handleCartItemAdjust(ctx, store, customer, data.slice(3))
      return
    } else if (data === "co:wallet" || data === "co:khqr") {
      const method = data === "co:wallet" ? "wallet" : "khqr_direct"
      await checkoutCart(ctx, store, customer, method)
      return
    } else if (data === "co:clear") {
      await clearCart(store.id, chat)
      await ctx.answerCallbackQuery({ text: "Cart cleared" })
      await showCart(ctx, store, customer, true)
      return
    } else if (data.startsWith("p:")) {
      await showProduct(ctx, store, data.slice(2))
    } else if (data.startsWith("v:")) {
      await updateProductSelection(ctx, store, { variantId: data.slice(2) })
      return
    } else if (data === "q:-") {
      await updateProductSelection(ctx, store, { qtyDelta: -1 })
      return
    } else if (data === "q:+") {
      await updateProductSelection(ctx, store, { qtyDelta: 1 })
      return
    } else if (data === "q:noop") {
      const screen = await readScreen(store.id, chat)
      await ctx.answerCallbackQuery({ text: `Quantity: ${screen.qty}` })
      return
    } else if (data.startsWith("b:")) {
      await showCatalog(ctx, store, customer, true)
    } else if (data.startsWith("k:") || data.startsWith("w:")) {
      const method = data.startsWith("k:") ? "khqr_direct" : "wallet"
      const parts = data.slice(2).split(":")
      const variantId = parts[0] ?? ""
      const parsedQty = parts[1] ? Number.parseInt(parts[1], 10) : 1
      const qty =
        Number.isInteger(parsedQty) && parsedQty >= 1 && parsedQty <= 99
          ? parsedQty
          : 1
      await payVariant(ctx, store, customer, variantId, method, qty)
    } else if (data.startsWith("s:")) {
      await ctx.answerCallbackQuery({
        text: "Send the transfer slip as a photo in this chat.",
      })
      return
    } else if (data.startsWith("c:")) {
      const order = await checkTier2Payment(
        store.id,
        data.slice(2),
        customer.id
      )
      const isPaid =
        order.status === "paid" ||
        order.status === "preparing" ||
        order.status === "shipped" ||
        order.status === "completed"
      if (isPaid) {
        await clearKhqrMessage(ctx, store, chat)
        await ctx.answerCallbackQuery({ text: "Payment confirmed!" })
        await renderAnchorText(
          ctx,
          store,
          `<b>Payment confirmed</b>\n${escapeHtml(order.orderNumber)} · ${escapeHtml(order.totalLabel)}`,
          inlineRows([[{ text: "Orders", data: "m:orders" }], BACK_TO_MENU]),
          true
        )
      } else {
        await ctx.answerCallbackQuery({
          text: `${order.orderNumber} is still ${order.status.replace(/_/g, " ")}.`,
        })
      }
      return
    } else if (data.startsWith("x:")) {
      const order = await cancelOrder(store.id, data.slice(2), customer.id)
      if (order.status === "cancelled") {
        await clearKhqrMessage(ctx, store, chat)
      }
      await ctx.answerCallbackQuery()
      await renderAnchorText(
        ctx,
        store,
        order.status === "cancelled"
          ? `${order.orderNumber} was cancelled.`
          : `${order.orderNumber} can no longer be cancelled.`,
        inlineRows([[{ text: "Catalog", data: "m:catalog" }], BACK_TO_MENU]),
        true
      )
      return
    } else if (data.startsWith("ft:")) {
      const amountMinor = Number(data.slice(3))
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        await ctx.answerCallbackQuery({ text: "Unknown amount" })
        return
      }
      const loaded = await loadStore(store.id)
      const credited = await creditStaticTestTopup({
        store: loaded.store,
        customer,
        amountMinor,
      })
      await clearKhqrMessage(ctx, store, chat)
      await ctx.answerCallbackQuery({
        text: `Added ${credited.amountLabel} to wallet`,
      })
      await renderAnchorText(
        ctx,
        store,
        `<b>Top-up successful (+${escapeHtml(credited.amountLabel)})</b>\nWallet balance: <b>${escapeHtml(credited.wallet.balanceLabel)}</b>`,
        inlineRows([
          [
            { text: "🛍 Browse Catalog", data: "m:catalog" },
            { text: "📜 Transactions", data: "m:transactions" },
          ],
          BACK_TO_MENU,
        ]),
        true
      )
      return
    } else if (data.startsWith("t:")) {
      const amountMinor = Number(data.slice(2))
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        await ctx.answerCallbackQuery({ text: "Unknown amount" })
        return
      }
      const loaded = await loadStore(store.id)
      const payment = await createWalletTopup({
        store: loaded.store,
        customer,
        amountMinor,
      })
      await ctx.answerCallbackQuery()
      await sendQr(
        ctx,
        store,
        payment.khqrImageUrl,
        payment.khqrString,
        [
          [{ text: "🔄 Check Payment", data: `u:${payment.id}` }],
          BACK_TO_MENU,
        ],
        `Top up ${payment.amountLabel}`
      )
      return
    } else if (data.startsWith("u:")) {
      const result = await checkWalletTopup(
        store.id,
        customer.id,
        data.slice(2)
      )
      if (result.payment.status === "succeeded") {
        await clearKhqrMessage(ctx, store, chat)
        await ctx.answerCallbackQuery({
          text: "Top-up confirmed!",
        })
        await renderAnchorText(
          ctx,
          store,
          `<b>Top-up successful (+${escapeHtml(result.payment.amountLabel)})</b>\nWallet balance: <b>${escapeHtml(result.wallet.balanceLabel)}</b>`,
          inlineRows([
            [
              { text: "🛍 Browse Catalog", data: "m:catalog" },
              { text: "📜 Transactions", data: "m:transactions" },
            ],
            BACK_TO_MENU,
          ]),
          true
        )
      } else {
        await ctx.answerCallbackQuery({
          text: `Top-up is ${result.payment.status}.`,
        })
      }
      return
    } else {
      await ctx.answerCallbackQuery()
      return
    }
    await ctx.answerCallbackQuery()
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
      const actionRows: Array<Array<{ text: string; data: string }>> = []
      if (fallbackKhqrData) {
        actionRows.push([
          { text: "💳 Pay with KHQR instead", data: fallbackKhqrData },
        ])
      }
      actionRows.push([{ text: "👛 Top up Wallet", data: "m:wallet" }])
      actionRows.push([
        { text: "🛍 Shop", data: "m:catalog" },
        { text: "← Menu", data: "m:home" },
      ])
      await ctx.answerCallbackQuery({ text: "Not enough wallet credit." })
      await renderAnchorText(
        ctx,
        store,
        neededLabel
          ? `<b>Not enough wallet balance</b>\nBalance: <b>${escapeHtml(balanceLabel)}</b> · Order total: <b>${escapeHtml(neededLabel)}</b>\n\nPay with KHQR right away or top up your wallet below.`
          : `<b>Not enough wallet balance</b>\nBalance: <b>${escapeHtml(balanceLabel)}</b>\n\nPay with KHQR right away or top up your wallet below.`,
        inlineRows(actionRows),
        { forceNew: true }
      )
      return
    }
    const message =
      error instanceof AppError || error instanceof CommerceError
        ? error.message
        : "That action failed."
    await ctx.answerCallbackQuery({ text: message.slice(0, 180) })
  }
}

async function staffDecision(
  ctx: Context,
  store: Store,
  data: string
): Promise<void> {
  const chat = ctx.chat?.id
  if (!chat) return
  const orderId = data.slice(data.lastIndexOf(":") + 1)
  const member = await memberByTelegram(store.id, chat)
  if (!member || !hasStorePermission(member.role, "payment:verify")) {
    await ctx.answerCallbackQuery({ text: "You cannot verify this payment." })
    return
  }
  const decision = data.startsWith("ord:approve:") ? "approve" : "reject"
  try {
    const order = await decidePayment(store.id, orderId, decision)
    await ctx.answerCallbackQuery({
      text: decision === "approve" ? "Confirmed" : "Rejected",
    })
    const caption =
      decision === "approve"
        ? `${order.orderNumber} confirmed.`
        : `${order.orderNumber} rejected.`
    try {
      await ctx.editMessageCaption({ caption })
    } catch {
      try {
        await ctx.editMessageText(caption)
      } catch {
        await ctx.reply(caption)
      }
    }
  } catch (error) {
    const message =
      error instanceof AppError ? error.message : "Could not update the order."
    await ctx.answerCallbackQuery({ text: message.slice(0, 180) })
  }
}

function buildFeedCardRows(
  product: CatalogProduct,
  cart: readonly CartEntry[]
): Array<Array<{ text: string; data: string }>> {
  const inStock = product.variants.filter((v) => v.availableQty > 0)
  const rows: Array<Array<{ text: string; data: string }>> = []

  if (inStock.length === 0) {
    rows.push([{ text: "Out of stock", data: "q:oos" }])
  } else if (inStock.length === 1) {
    const variant = inStock[0]!
    const inCartQty =
      cart.find((entry) => entry.variantId === variant.id)?.qty ?? 0
    if (inCartQty > 0) {
      rows.push([
        { text: "➖", data: `dc:${variant.id}` },
        { text: `🛒 ${inCartQty} in cart`, data: "m:cart" },
        { text: "➕", data: `ac:${variant.id}` },
      ])
      rows.push([
        { text: "⚡ Buy now", data: `bn:${variant.id}` },
        { text: `🛒 Checkout (${totalCartQty(cart)})`, data: "m:cart" },
      ])
    } else {
      rows.push([
        { text: "🛒 Add to cart", data: `ac:${variant.id}` },
        { text: "⚡ Buy now", data: `bn:${variant.id}` },
      ])
    }
  } else {
    const productCartQty = inStock.reduce(
      (sum, variant) =>
        sum + (cart.find((entry) => entry.variantId === variant.id)?.qty ?? 0),
      0
    )
    rows.push([
      {
        text:
          productCartQty > 0
            ? `🛒 Add (${productCartQty} in cart)`
            : "🛒 Add to cart",
        data: `pv:c:${product.id}`,
      },
      { text: "⚡ Buy now", data: `pv:b:${product.id}` },
    ])
    if (productCartQty > 0) {
      rows.push([
        { text: `🛒 View cart (${totalCartQty(cart)})`, data: "m:cart" },
      ])
    }
  }

  const galleryCount = new Set(
    [product.imageUrl, ...(product.galleryUrls ?? [])].filter(
      (url): url is string => Boolean(url && url.trim())
    )
  ).size
  if (galleryCount >= 2) {
    rows.push([
      { text: `🖼 Gallery (${galleryCount} photos)`, data: `p:${product.id}` },
    ])
  }

  return rows
}

function buildInPlaceCatalogKeyboard(input: {
  product: CatalogProduct
  catalog: CatalogSnapshot
  screen: {
    categoryId: string | null
    searchQuery: string | null
    page: number
    cart: readonly CartEntry[]
  }
  index: number
  totalCount: number
}): InlineKeyboard {
  const rows = buildFeedCardRows(input.product, input.screen.cart)

  if (input.totalCount > 1) {
    const prevIdx =
      input.index > 0 ? input.index - 1 : input.totalCount - 1
    const nextIdx =
      input.index + 1 < input.totalCount ? input.index + 1 : 0
    rows.push([
      { text: "◀ Prev", data: `n:${prevIdx}` },
      { text: `${input.index + 1} / ${input.totalCount}`, data: "q:page" },
      { text: "Next ▶", data: `n:${nextIdx}` },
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

function filterCatalogProducts(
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

async function sendActionHint(
  ctx: Context,
  action: "typing" | "upload_photo"
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  await ctx.api.sendChatAction(chatId, action).catch(() => undefined)
}

function findVariantInCatalog(
  catalog: CatalogSnapshot,
  variantId: string
): { product: CatalogProduct; variant: CatalogVariant } | null {
  for (const product of catalog.products) {
    const variant = product.variants.find((item) => item.id === variantId)
    if (variant) return { product, variant }
  }
  return null
}

async function handleFeedCartDelta(
  ctx: Context,
  store: Store,
  variantId: string,
  delta: 1 | -1
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const catalog = await publicCatalog(store.id)
  const match = findVariantInCatalog(catalog, variantId)
  if (!match || (delta > 0 && match.variant.availableQty <= 0)) {
    await ctx.answerCallbackQuery({
      text: "This item is no longer available.",
    })
    await ctx
      .editMessageReplyMarkup({
        reply_markup: inlineRows([[{ text: "Unavailable", data: "q:oos" }]]),
      })
      .catch(() => undefined)
    return
  }

  const { cart, itemQty, clamped } = await updateCartItem(
    store.id,
    chatId,
    match.variant.id,
    delta,
    match.variant.availableQty
  )

  const screen = await readScreen(store.id, chatId)
  const filtered = filterCatalogProducts(catalog, screen)
  const index = Math.max(
    0,
    filtered.findIndex((item) => item.id === match.product.id)
  )
  const keyboard = buildInPlaceCatalogKeyboard({
    product: match.product,
    catalog,
    screen: { ...screen, cart },
    index,
    totalCount: Math.max(1, filtered.length),
  })
  await ctx
    .editMessageReplyMarkup({ reply_markup: keyboard })
    .catch(() => undefined)
  const toastText =
    delta < 0
      ? itemQty === 0
        ? `Removed ${match.product.name} from cart`
        : `${match.product.name} · ${itemQty} in cart`
      : clamped
        ? `Max stock (${match.variant.availableQty}) already in cart`
        : `Added ${match.product.name} (${itemQty} in cart)`
  await ctx.answerCallbackQuery({
    text: toastText.slice(0, 180),
  })
}

async function handleProductAddToCart(
  ctx: Context,
  store: Store,
  variantId: string,
  qty: number
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const [catalog, loaded] = await Promise.all([
    publicCatalog(store.id),
    loadStore(store.id),
  ])
  const match = findVariantInCatalog(catalog, variantId)
  if (!match || match.variant.availableQty <= 0) {
    await ctx.answerCallbackQuery({ text: "This item is out of stock." })
    return
  }
  const { cart, itemQty, clamped } = await updateCartItem(
    store.id,
    chatId,
    match.variant.id,
    qty,
    match.variant.availableQty
  )
  const screen = await readScreen(store.id, chatId)
  const keyboard = buildProductKeyboard({
    variants: match.product.variants,
    selectedVariantId: match.variant.id,
    qty: screen.qty,
    walletEnabled: loaded.entitlement.walletEnabled,
    cartQty: totalCartQty(cart),
  })
  await ctx
    .editMessageReplyMarkup({ reply_markup: keyboard })
    .catch(() => undefined)
  await ctx.answerCallbackQuery({
    text: (clamped
      ? `Max stock (${match.variant.availableQty}) in cart`
      : `Added ${match.product.name} (${itemQty} in cart)`
    ).slice(0, 180),
  })
}

async function handleFeedBuyNow(
  ctx: Context,
  store: Store,
  customer: Customer,
  variantId: string
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const [catalog, loaded] = await Promise.all([
    publicCatalog(store.id),
    loadStore(store.id),
  ])
  const match = findVariantInCatalog(catalog, variantId)
  if (!match || match.variant.availableQty <= 0) {
    await ctx.answerCallbackQuery({
      text: "This item is no longer available.",
    })
    await ctx
      .editMessageReplyMarkup({
        reply_markup: inlineRows([
          [{ text: "Unavailable", data: "q:oos" }],
        ]),
      })
      .catch(() => undefined)
    return
  }

  if (loaded.entitlement.walletEnabled) {
    const wallet = await walletSummary(
      store.id,
      customer.id,
      store.currency
    ).catch(() => null)
    const priceLabel = formatMinor(
      match.variant.priceMinor,
      match.variant.currency
    )
    const walletLabel = wallet
      ? `👛 Wallet (Bal: ${wallet.balanceLabel})`.slice(0, 34)
      : `👛 Wallet (${priceLabel})`
    const rows: Array<Array<{ text: string; data: string }>> = [
      [
        {
          text: walletLabel,
          data: `w:${match.variant.id}:1`,
        },
        {
          text: `💳 KHQR (${priceLabel})`,
          data: `k:${match.variant.id}:1`,
        },
      ],
      [
        { text: "🛒 Add to cart", data: `ac:${match.variant.id}` },
        { text: "← Back", data: `pb:${match.product.id}` },
      ],
    ]
    await ctx
      .editMessageReplyMarkup({ reply_markup: inlineRows(rows) })
      .catch(() => undefined)
    await ctx.answerCallbackQuery({
      text: `Choose payment method (${priceLabel})`,
    })
    return
  }

  await ctx.answerCallbackQuery({ text: "Creating KHQR order..." })
  await sendActionHint(ctx, "upload_photo")
  await payVariant(ctx, store, customer, match.variant.id, "khqr_direct", 1)
}

async function showInlineVariantPicker(
  ctx: Context,
  store: Store,
  productId: string,
  intent: "cart" | "buy"
): Promise<void> {
  const catalog = await publicCatalog(store.id)
  const product = catalog.products.find((item) => item.id === productId)
  if (!product) {
    await ctx.answerCallbackQuery({ text: "This item is no longer published." })
    await ctx
      .editMessageReplyMarkup({
        reply_markup: inlineRows([[{ text: "Unavailable", data: "q:oos" }]]),
      })
      .catch(() => undefined)
    return
  }
  const inStock = product.variants.filter((v) => v.availableQty > 0)
  if (inStock.length === 0) {
    await ctx.answerCallbackQuery({ text: "This item is out of stock." })
    await ctx
      .editMessageReplyMarkup({
        reply_markup: inlineRows([[{ text: "Out of stock", data: "q:oos" }]]),
      })
      .catch(() => undefined)
    return
  }
  const prefix = intent === "buy" ? "bn:" : "ac:"
  const rows: Array<Array<{ text: string; data: string }>> = []
  for (let i = 0; i < Math.min(inStock.length, 6); i += 2) {
    rows.push(
      inStock.slice(i, i + 2).map((variant) => ({
        text: `${variant.title} · ${formatMinor(variant.priceMinor, variant.currency)}`.slice(
          0,
          30
        ),
        data: `${prefix}${variant.id}`,
      }))
    )
  }
  rows.push([{ text: "← Back", data: `pb:${product.id}` }])
  await ctx
    .editMessageReplyMarkup({ reply_markup: inlineRows(rows) })
    .catch(() => undefined)
  await ctx.answerCallbackQuery({
    text:
      intent === "buy"
        ? "Select option to buy"
        : "Select option to add to cart",
  })
}

async function restoreFeedCardMarkup(
  ctx: Context,
  store: Store,
  productId: string
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const [catalog, screen] = await Promise.all([
    publicCatalog(store.id),
    readScreen(store.id, chatId),
  ])
  const product = catalog.products.find((item) => item.id === productId)
  if (!product) {
    await ctx.answerCallbackQuery({ text: "This item is no longer published." })
    return
  }
  const filtered = filterCatalogProducts(catalog, screen)
  const index = Math.max(
    0,
    filtered.findIndex((item) => item.id === product.id)
  )
  await ctx
    .editMessageReplyMarkup({
      reply_markup: buildInPlaceCatalogKeyboard({
        product,
        catalog,
        screen,
        index,
        totalCount: Math.max(1, filtered.length),
      }),
    })
    .catch(() => undefined)
  await ctx.answerCallbackQuery()
}

type ResolvedCartLine = {
  product: CatalogProduct
  variant: CatalogVariant
  qty: number
  lineTotalMinor: number
}

async function resolveLiveCart(
  storeId: string,
  chatId: number
): Promise<{
  lines: ResolvedCartLine[]
  subtotalMinor: number
  pruned: boolean
}> {
  const [catalog, screen] = await Promise.all([
    publicCatalog(storeId),
    readScreen(storeId, chatId),
  ])
  const lines: ResolvedCartLine[] = []
  const cleaned: CartEntry[] = []
  let pruned = false

  for (const entry of screen.cart) {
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

  if (pruned) {
    await patchScreen(storeId, chatId, { cart: cleaned })
  }
  const subtotalMinor = lines.reduce((sum, line) => sum + line.lineTotalMinor, 0)
  return { lines, subtotalMinor, pruned }
}

async function showCart(
  ctx: Context,
  store: Store,
  customer: Customer,
  inPlace = false
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const [{ lines, subtotalMinor, pruned }, loaded] = await Promise.all([
    resolveLiveCart(store.id, chatId),
    loadStore(store.id),
  ])

  if (lines.length === 0) {
    await renderAnchorText(
      ctx,
      store,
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

  const wallet = loaded.entitlement.walletEnabled
    ? await walletSummary(store.id, customer.id, store.currency).catch(
        () => null
      )
    : null
  const deliveryFeeMinor = loaded.store.paymentConfigJson.deliveryFeeMinor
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
    bodyLines.push("\n<i>Some unavailable items were adjusted to live stock.</i>")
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
  if (loaded.entitlement.walletEnabled) {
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

  await renderAnchorText(
    ctx,
    store,
    `<b>🛒 Your Cart</b>\n\n${bodyLines.join("\n")}`,
    inlineRows(rows),
    { inPlace }
  )
}

async function handleCartItemAdjust(
  ctx: Context,
  store: Store,
  customer: Customer,
  payload: string
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const [indexStr, op] = payload.split(":")
  const index = Number.parseInt(indexStr ?? "", 10)
  const delta = op === "+" ? 1 : op === "-" ? -1 : 0
  if (!Number.isInteger(index) || index < 0 || delta === 0) {
    await ctx.answerCallbackQuery()
    return
  }
  const { lines } = await resolveLiveCart(store.id, chatId)
  const target = lines[index]
  if (!target) {
    await ctx.answerCallbackQuery({ text: "Cart updated" })
    await showCart(ctx, store, customer, true)
    return
  }
  const { clamped } = await updateCartItem(
    store.id,
    chatId,
    target.variant.id,
    delta,
    target.variant.availableQty
  )
  await ctx.answerCallbackQuery({
    text: clamped
      ? `Only ${target.variant.availableQty} in stock`
      : undefined,
  })
  await showCart(ctx, store, customer, true)
}

async function checkoutCart(
  ctx: Context,
  store: Store,
  customer: Customer,
  paymentMethod: "khqr_direct" | "wallet"
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const { lines } = await resolveLiveCart(store.id, chatId)
  if (lines.length === 0) {
    await ctx.answerCallbackQuery({ text: "Your cart is empty." })
    await showCart(ctx, store, customer, false)
    return
  }
  await ctx.answerCallbackQuery({
    text:
      paymentMethod === "wallet"
        ? "Processing wallet payment..."
        : "Generating KHQR...",
  })
  await checkoutItems(
    ctx,
    store,
    customer,
    lines.map((line) => ({ variantId: line.variant.id, qty: line.qty })),
    paymentMethod,
    true
  )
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

  // Up to 10 products per page, 2 buttons per row (5 rows)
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

async function showCatalog(
  ctx: Context,
  store: Store,
  _customer: Customer,
  inPlace = false
): Promise<void> {
  const chat = ctx.chat?.id
  if (!chat) return
  const [catalog, screen] = await Promise.all([
    publicCatalog(store.id),
    readScreen(store.id, chat),
  ])
  const products = filterCatalogProducts(catalog, screen)

  if (products.length === 0) {
    const emptyFooter = buildCatalogFooterKeyboard({
      categories: catalog.categories,
      activeCategoryId: screen.categoryId,
      searchQuery: screen.searchQuery,
      page: 0,
      pageCount: 1,
      cartQty: totalCartQty(screen.cart),
    })
    const emptyMessage = screen.searchQuery
      ? `<b>🔍 No results for "${escapeHtml(screen.searchQuery)}"</b>\n\n<i>Try another keyword, clear the search, or browse a category below.</i>`
      : `<b>🛍 ${escapeHtml(store.name)}</b>\n\n<i>No published products in this view yet.</i>`
    await renderAnchorText(ctx, store, emptyMessage, emptyFooter, { inPlace })
    return
  }

  const pageCount = Math.max(1, Math.ceil(products.length / CATALOG_PAGE_SIZE))
  const page = Math.max(0, Math.min(screen.page, pageCount - 1))
  const start = page * CATALOG_PAGE_SIZE
  const slice = products.slice(start, start + CATALOG_PAGE_SIZE)

  const text = buildCatalogListText({
    storeName: store.name,
    searchQuery: screen.searchQuery,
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
    screen,
    page,
    pageCount,
  })

  const callbackMessage = ctx.callbackQuery?.message
  const callbackMsgId = callbackMessage?.message_id ?? null
  const callbackHasPhoto = Boolean(
    callbackMessage && "photo" in callbackMessage && callbackMessage.photo
  )

  if (inPlace && callbackMsgId && callbackHasPhoto) {
    const sent = await ctx.reply(text, {
      parse_mode: "HTML",
      reply_markup: keyboard,
    })
    await ctx.api.deleteMessage(chat, callbackMsgId).catch(() => undefined)
    await patchScreen(store.id, chat, {
      anchorMessageId: sent.message_id,
      anchorKind: "text",
      page,
    })
    return
  }

  await renderAnchorText(ctx, store, text, keyboard, { inPlace })
  await patchScreen(store.id, chat, { page })
}

function buildProductKeyboard(input: {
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
}) {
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

async function updateProductSelection(
  ctx: Context,
  store: Store,
  change: { variantId?: string; qtyDelta?: number }
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const screen = await readScreen(store.id, chatId)
  if (!screen.productId) {
    await ctx.answerCallbackQuery({ text: "Open a product first." })
    return
  }
  const catalog = await publicCatalog(store.id)
  const loaded = await loadStore(store.id)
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

  await patchScreen(store.id, chatId, {
    productId: product.id,
    variantId: nextVariant.id,
    qty: nextQty,
  })

  const keyboard = buildProductKeyboard({
    variants: product.variants,
    selectedVariantId: nextVariant.id,
    qty: nextQty,
    walletEnabled: loaded.entitlement.walletEnabled,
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

async function showProduct(
  ctx: Context,
  store: Store,
  productId: string
): Promise<void> {
  const chatId = ctx.chat?.id
  if (chatId) {
    await sendActionHint(ctx, "upload_photo")
  }
  const [catalog, loaded, screen] = await Promise.all([
    publicCatalog(store.id),
    loadStore(store.id),
    chatId ? readScreen(store.id, chatId) : Promise.resolve(null),
  ])
  const product = catalog.products.find((item) => item.id === productId)
  if (!product) {
    await renderAnchorText(
      ctx,
      store,
      "That product is no longer listed.",
      inlineRows([[{ text: "◀ Shop", data: "b:0" }], BACK_TO_MENU]),
      { forceNew: true }
    )
    return
  }
  const firstInStock =
    product.variants.find((v) => v.availableQty > 0) ??
    product.variants[0] ??
    null
  if (chatId) {
    await patchScreen(store.id, chatId, {
      productId: product.id,
      variantId: firstInStock?.id ?? null,
      qty: 1,
    })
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
  ].filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1] !== ""))
  const keyboard = buildProductKeyboard({
    variants: product.variants,
    selectedVariantId: firstInStock?.id ?? null,
    qty: 1,
    walletEnabled: loaded.entitlement.walletEnabled,
    cartQty: screen ? totalCartQty(screen.cart) : 0,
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
      await renderAnchorAlbum(
        ctx,
        store,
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
      await renderAnchorPhoto(
        ctx,
        store,
        resolvedSources[0]!,
        text.slice(0, 1000),
        keyboard
      )
      return
    } catch {
      // Fall back to text view if Telegram rejects the photo
    }
  }
  await renderAnchorText(ctx, store, text, keyboard)
}

async function checkoutItems(
  ctx: Context,
  store: Store,
  customer: Customer,
  items: Array<{ variantId: string; qty: number }>,
  paymentMethod: "khqr_direct" | "wallet",
  clearCartOnSuccess = false
): Promise<void> {
  await sendActionHint(
    ctx,
    paymentMethod === "khqr_direct" ? "upload_photo" : "typing"
  )
  const loaded = await loadStore(store.id)
  const order = await createCheckout({
    store: loaded.store,
    entitlement: loaded.entitlement,
    customer,
    items,
    paymentMethod,
  })
  const chatId = ctx.chat?.id
  if (clearCartOnSuccess && chatId) {
    await clearCart(store.id, chatId)
  }
  if (paymentMethod === "wallet") {
    const wallet = await walletSummary(
      store.id,
      customer.id,
      store.currency
    ).catch(() => null)
    const itemSummary = order.items
      .slice(0, 6)
      .map((item) => `• ${escapeHtml(item.name)} × ${item.quantity}`)
      .join("\n")
    const lines = [
      `<b>✅ Order paid (${escapeHtml(order.orderNumber)})</b>`,
      "",
      itemSummary,
      "",
      `Paid from wallet: <b>${escapeHtml(order.totalLabel)}</b>`,
    ]
    if (wallet) {
      lines.push(`Remaining balance: <b>${escapeHtml(wallet.balanceLabel)}</b>`)
    }
    await renderAnchorText(
      ctx,
      store,
      lines.join("\n"),
      inlineRows([
        [
          { text: "📦 My Orders", data: "m:orders" },
          { text: "🛍 Keep shopping", data: "m:catalog" },
        ],
        BACK_TO_MENU,
      ]),
      { forceNew: true, preservePrevious: true }
    )
    return
  }
  const isStaticImageQr =
    store.paymentConfigJson.mode === "static_qr" &&
    Boolean(store.paymentConfigJson.staticQrImageUrl?.trim())
  const supportRaw = store.supportHandle?.trim()
  const supportTag = supportRaw
    ? supportRaw.startsWith("@")
      ? supportRaw
      : `@${supportRaw}`
    : null
  const qrCaptionLines = isStaticImageQr
    ? [
        `<b>💳 Pay · ${escapeHtml(order.totalLabel)}</b>`,
        `Order: <code>${escapeHtml(order.orderNumber)}</code>`,
        "",
        `1. Scan this QR in your banking app and pay <b>${escapeHtml(order.totalLabel)}</b>.`,
        "2. Send your transfer slip photo in this chat so the shop can confirm.",
      ]
    : [
        `<b>💳 Pay with KHQR · ${escapeHtml(order.totalLabel)}</b>`,
        `Order: <code>${escapeHtml(order.orderNumber)}</code>`,
        "",
        "1. Scan this QR in your Bakong / bank app.",
        "2. Send your transfer slip photo here or tap <b>Check Payment</b>.",
      ]
  if (supportTag) {
    qrCaptionLines.push("", `💬 Payment issue? Contact ${escapeHtml(supportTag)}`)
  }
  const qrCaption = qrCaptionLines.join("\n")
  const qrRows: Array<Array<{ text: string; data: string }>> = [
    [{ text: "📎 Send Transfer Slip", data: `s:${order.id}` }],
  ]
  if (!isStaticImageQr) {
    qrRows.push([{ text: "🔄 Check Payment", data: `c:${order.id}` }])
  }
  qrRows.push([
    { text: "❌ Cancel", data: `x:${order.id}` },
    { text: "← Menu", data: "m:home" },
  ])
  await sendQr(
    ctx,
    store,
    order.khqrImageUrl,
    order.khqrString,
    qrRows,
    qrCaption
  )
}

function formatOrderStatusLabel(status: string): string {
  switch (status) {
    case "pending_payment":
      return "⏳ Waiting payment"
    case "awaiting_verification":
      return "🧾 Reviewing slip"
    case "paid":
      return "✅ Paid"
    case "preparing":
      return "📦 Preparing"
    case "shipped":
      return "🚚 Shipped"
    case "completed":
      return "🎉 Completed"
    case "cancelled":
      return "❌ Cancelled"
    default:
      return status.replace(/_/g, " ")
  }
}

async function payVariant(
  ctx: Context,
  store: Store,
  customer: Customer,
  variantId: string,
  paymentMethod: "khqr_direct" | "wallet",
  qty = 1
): Promise<void> {
  await checkoutItems(
    ctx,
    store,
    customer,
    [{ variantId, qty }],
    paymentMethod,
    false
  )
}

async function showOrders(
  ctx: Context,
  store: Store,
  customer: Customer
): Promise<void> {
  const chatId = ctx.chat?.id
  if (chatId) {
    await sendActionHint(ctx, "typing")
  }
  const [page, keyGroups] = await Promise.all([
    listCustomerOrders(store.id, customer.id, { limit: 6 }),
    deliveredKeysForChat(store.id, customer.id),
  ])
  const body =
    page.data.length === 0
      ? "<i>You have no orders yet. Browse the shop to place your first order.</i>"
      : page.data
          .map((order) => {
            const summary = order.items
              .slice(0, 2)
              .map((item) => `${item.name} ×${item.quantity}`)
              .join(", ")
            const extra =
              order.items.length > 2 ? ` +${order.items.length - 2} more` : ""
            const itemLine = summary
              ? `\n   ${escapeHtml(summary)}${extra}`
              : ""
            return `<code>${escapeHtml(order.orderNumber)}</code> · ${formatOrderStatusLabel(order.status)} · <b>${escapeHtml(order.totalLabel)}</b>${itemLine}`
          })
          .join("\n\n")
  const rows: Array<Array<{ text: string; data: string }>> = []
  const pendingOrder = page.data.find(
    (order) => order.status === "pending_payment"
  )
  if (pendingOrder) {
    rows.push([
      {
        text: `🔄 Check ${pendingOrder.orderNumber}`,
        data: `c:${pendingOrder.id}`,
      },
      { text: "📎 Send slip", data: `s:${pendingOrder.id}` },
    ])
    rows.push([
      {
        text: `❌ Cancel ${pendingOrder.orderNumber}`,
        data: `x:${pendingOrder.id}`,
      },
    ])
  }
  if (keyGroups.length > 0) {
    rows.push([{ text: "🔑 My Keys", data: "m:keys" }])
  }
  rows.push([
    { text: "🛍 Shop", data: "m:catalog" },
    { text: "← Menu", data: "m:home" },
  ])
  await renderAnchorText(
    ctx,
    store,
    `<b>📦 Your Orders</b>\n\n${body}`,
    inlineRows(rows)
  )
}

async function showWallet(
  ctx: Context,
  store: Store,
  customer: Customer
): Promise<void> {
  const chatId = ctx.chat?.id
  if (chatId) {
    await sendActionHint(ctx, "typing")
  }
  const loaded = await loadStore(store.id)
  if (!loaded.entitlement.walletEnabled) {
    await renderAnchorText(
      ctx,
      store,
      "The wallet is not enabled for this store.",
      inlineRows([BACK_TO_MENU])
    )
    return
  }
  const summary = await walletSummary(store.id, customer.id, store.currency)
  const amounts =
    store.currency === "KHR"
      ? [20_000, 50_000, 200_000]
      : [500, 1000, 5000]
  await renderAnchorText(
    ctx,
    store,
    `<b>👛 Wallet</b>\nBalance: <b>${escapeHtml(summary.balanceLabel)}</b>\n\nTap to add free test credit:`,
    inlineRows([
      amounts.map((amount) => ({
        text: `+${formatMinor(amount, store.currency)}`,
        data: `ft:${amount}`,
      })),
      [
        { text: "📜 History", data: "m:transactions" },
        { text: "🛍 Shop", data: "m:catalog" },
      ],
      BACK_TO_MENU,
    ])
  )
}

async function showTransactions(
  ctx: Context,
  store: Store,
  customer: Customer
): Promise<void> {
  const page = await listWalletTransactions(store.id, customer.id, { limit: 8 })
  const body =
    page.data.length === 0
      ? "<i>No wallet transactions yet.</i>"
      : page.data
          .map((row) => {
            const amount = formatMinor(row.amountMinor, row.currency)
            const after = formatMinor(row.balanceAfterMinor, row.currency)
            return `• ${escapeHtml(row.type)} <b>${escapeHtml(amount)}</b> → ${escapeHtml(after)}`
          })
          .join("\n")
  await renderAnchorText(
    ctx,
    store,
    `<b>📜 Wallet History</b>\n\n${body}`,
    inlineRows([
      [
        { text: "◀ Wallet", data: "m:wallet" },
        { text: "← Menu", data: "m:home" },
      ],
    ])
  )
}

async function showKeys(
  ctx: Context,
  store: Store,
  customer: Customer
): Promise<void> {
  const groups = await deliveredKeysForChat(store.id, customer.id)
  const body =
    groups.length === 0
      ? "<i>No delivered keys yet.</i>"
      : groups
          .flatMap((group) => [
            `<b>${escapeHtml(group.orderNumber)}</b>`,
            ...group.keys.map((k) => `<code>${escapeHtml(k)}</code>`),
            "",
          ])
          .join("\n")
          .slice(0, 3500)
  await renderAnchorText(
    ctx,
    store,
    `<b>🔑 Delivered Keys</b>\n\n${body}`,
    inlineRows([
      [
        { text: "◀ Orders", data: "m:orders" },
        { text: "← Menu", data: "m:home" },
      ],
    ]),
    { forceNew: true, preservePrevious: true }
  )
}

async function ingestSlip(ctx: Context, store: Store): Promise<void> {
  const customer = await ensureCustomer(ctx, store.id)
  if (!customer) return
  const order = await latestKhqrOrder(store.id, customer.id)
  if (!order || order.status !== "pending_payment") {
    await renderAnchorText(
      ctx,
      store,
      "There is no order waiting for a transfer slip.",
      inlineRows([BACK_TO_MENU])
    )
    return
  }
  const sizes = ctx.message?.photo
  const fileId = sizes?.at(-1)?.file_id
  if (!fileId) return
  let image: Buffer
  try {
    image = await downloadTelegramFile(ctx, fileId)
  } catch {
    await renderAnchorText(
      ctx,
      store,
      "Could not read that photo. Please try again.",
      inlineRows([BACK_TO_MENU])
    )
    return
  }
  await attachSlip({
    storeId: store.id,
    orderId: order.id,
    customerId: customer.id,
    image,
    contentType: "image/jpeg",
    telegramFileId: fileId,
  })
  if (ctx.chat?.id) {
    await clearKhqrMessage(ctx, store, ctx.chat.id)
  }
  const slipSupportRaw = store.supportHandle?.trim()
  const slipSupportTag = slipSupportRaw
    ? slipSupportRaw.startsWith("@")
      ? slipSupportRaw
      : `@${slipSupportRaw}`
    : null
  const slipReceivedText = [
    `<b>🧾 Transfer slip received</b>`,
    `Order: <code>${escapeHtml(order.orderNumber)}</code>`,
    "",
    "The store has been notified and will confirm your payment shortly.",
    ...(slipSupportTag
      ? ["", `💬 Need help? Contact ${escapeHtml(slipSupportTag)}`]
      : []),
  ].join("\n")
  await renderAnchorText(
    ctx,
    store,
    slipReceivedText,
    inlineRows([
      [
        { text: "📦 My Orders", data: "m:orders" },
        { text: "🛍 Shop", data: "m:catalog" },
      ],
      BACK_TO_MENU,
    ]),
    { forceNew: true, preservePrevious: true }
  )
}

async function clearKhqrMessage(
  ctx: Context,
  store: Store,
  chatId: number
): Promise<void> {
  const screen = await readScreen(store.id, chatId)
  if (!screen.khqrMessageId) return
  await ctx.api
    .deleteMessage(chatId, screen.khqrMessageId)
    .catch(() => undefined)
  await patchScreen(store.id, chatId, { khqrMessageId: null })
}

async function sendQr(
  ctx: Context,
  store: Store,
  imageUrl: string | null,
  payload: string | null,
  rows: Array<Array<{ text: string; data: string }>>,
  caption: string
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  await clearKhqrMessage(ctx, store, chatId)
  const source = await photoSource(imageUrl)
  const markup = inlineRows(rows)
  if (source) {
    const sent = await ctx.replyWithPhoto(source, {
      caption,
      parse_mode: "HTML",
      reply_markup: markup,
    })
    await patchScreen(store.id, chatId, { khqrMessageId: sent.message_id })
    return
  }
  const sent = await ctx.reply(
    payload
      ? `${caption}\n\n${payload}`
      : `${caption}\n\nThe QR image is not ready yet.`,
    { parse_mode: "HTML", reply_markup: markup }
  )
  await patchScreen(store.id, chatId, { khqrMessageId: sent.message_id })
}

async function renderAnchorAlbum(
  ctx: Context,
  store: Store,
  sources: Array<string | InputFile>,
  caption: string,
  actionText: string,
  keyboard: InlineKeyboard
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return

  const media = sources.slice(0, 10).map((source, index) => ({
    type: "photo" as const,
    media: source,
    ...(index === 0 ? { caption, parse_mode: "HTML" as const } : {}),
  }))
  const sentAlbum = await ctx.replyWithMediaGroup(media)
  const sentAction = await ctx.reply(actionText, {
    parse_mode: "HTML",
    reply_markup: keyboard,
  })
  await patchScreen(store.id, chatId, {
    anchorMessageId: sentAction.message_id,
    anchorKind: "text",
    albumMessageIds: sentAlbum.map((msg) => msg.message_id),
  })
}

async function renderAnchorText(
  ctx: Context,
  store: Store,
  text: string,
  keyboard: InlineKeyboard,
  options:
    | boolean
    | { forceNew?: boolean; preservePrevious?: boolean; inPlace?: boolean } = false
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const inPlace =
    typeof options === "object" && Boolean(options.inPlace)
  const callbackMsgId = ctx.callbackQuery?.message?.message_id ?? null

  if (inPlace && callbackMsgId) {
    try {
      await ctx.api.editMessageText(chatId, callbackMsgId, text, {
        parse_mode: "HTML",
        reply_markup: keyboard,
      })
      await patchScreen(store.id, chatId, {
        anchorMessageId: callbackMsgId,
        anchorKind: "text",
      })
      return
    } catch (error) {
      if (
        error instanceof GrammyError &&
        error.description.includes("message is not modified")
      ) {
        return
      }
    }
  }

  const sent = await ctx.reply(text, {
    parse_mode: "HTML",
    reply_markup: keyboard,
  })
  await patchScreen(store.id, chatId, {
    anchorMessageId: sent.message_id,
    anchorKind: "text",
  })
}

async function renderAnchorPhoto(
  ctx: Context,
  store: Store,
  source: string | InputFile,
  caption: string,
  keyboard: InlineKeyboard
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const sent = await ctx.replyWithPhoto(source, {
    caption,
    parse_mode: "HTML",
    reply_markup: keyboard,
  })
  await patchScreen(store.id, chatId, {
    anchorMessageId: sent.message_id,
    anchorKind: "photo",
  })
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

async function ensureCustomer(
  ctx: Context,
  storeId: string
): Promise<Customer | null> {
  const from = ctx.from
  if (!from) return null
  const customer = await upsertTelegramCustomer({
    storeId,
    telegramUserId: from.id,
    username: from.username ?? null,
    firstName: from.first_name ?? null,
    lastName: from.last_name ?? null,
    languageCode: from.language_code ?? null,
  })
  void syncCustomerAvatar(ctx, storeId, customer)
  return customer
}

async function syncCustomerAvatar(
  ctx: Context,
  storeId: string,
  customer: Customer
): Promise<void> {
  const cacheKey = `custavatar:${storeId}:${customer.telegramUserId}`
  try {
    const acquired = await redis.set(cacheKey, "1", "EX", 86_400, "NX")
    if (!acquired) return
    const result = await ctx.api.getUserProfilePhotos(
      customer.telegramUserId,
      { limit: 1 }
    )
    const sizes = result.photos[0]
    const chosen = sizes?.[1] ?? sizes?.[0]
    if (!chosen?.file_id) {
      if (customer.avatarUrl !== null) {
        await updateCustomerAvatar(customer.id, null)
      }
      return
    }
    const bytes = await downloadTelegramFile(ctx, chosen.file_id)
    const stored = await uploadMedia(
      `stores/${storeId}/customers/${customer.telegramUserId}.jpg`,
      bytes,
      "image/jpeg"
    )
    const normalized = stored.includes("/media/stores/")
      ? `/media/${stored.slice(stored.indexOf("/media/") + "/media/".length)}`
      : stored
    await updateCustomerAvatar(customer.id, normalized)
  } catch {
    // Non-fatal: avatar falls back to initials when unavailable or private.
  }
}

async function downloadTelegramFile(
  ctx: Context,
  fileId: string
): Promise<Buffer> {
  const file = await ctx.api.getFile(fileId)
  if (!file.file_path) throw new Error("Telegram file path missing")
  let response: Response
  try {
    response = await fetch(
      `https://api.telegram.org/file/bot${ctx.api.token}/${file.file_path}`,
      { signal: AbortSignal.timeout(15_000) }
    )
  } catch {
    throw new Error("Telegram file download failed")
  }
  if (!response.ok) throw new Error("Telegram file download failed")
  return Buffer.from(await response.arrayBuffer())
}

async function photoSource(
  url: string | null
): Promise<string | InputFile | null> {
  if (!url) return null
  if (/api\.telegram\.org\/file\/bot|bot\d{5,}:[A-Za-z0-9_-]{15,}/i.test(url)) {
    return null
  }
  const mediaMatch = url.match(/\/media\/(stores\/.+)$/)
  if (
    mediaMatch?.[1] &&
    (url.startsWith("/media/") ||
      url.startsWith(`${env.API_PUBLIC_URL}/media/`) ||
      url.startsWith("http://localhost:") ||
      url.startsWith("http://127.0.0.1:") ||
      /^https:\/\/[^/]+\.ngrok(?:-free)?\.app\/media\//i.test(url))
  ) {
    const key = decodeURIComponent(mediaMatch[1])
    const buffer = await readLocalMedia(key)
    const filename = key.split("/").pop() || "image.jpg"
    return buffer ? new InputFile(buffer, filename) : null
  }
  if (url.startsWith("https://")) return url
  return null
}

function isPrivate(ctx: Context): boolean {
  return ctx.chat?.type === "private"
}
