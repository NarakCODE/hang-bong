import type { Context } from "grammy"

import { formatMinor } from "@hangbong/contracts"
import type { Customer, Store } from "@hangbong/db"

import { isTestWalletTopupEnabled } from "../env.js"
import { escapeHtml } from "../lib/html.js"
import {
  deliveredKeysForChat,
  listCustomerOrders,
} from "../modules/orders/service.js"
import {
  checkWalletTopup,
  createWalletTopup,
  creditStaticTestTopup,
  listWalletTransactions,
  walletSummary,
} from "../modules/wallet/service.js"

import { getBotCopy, resolveBotLocale } from "./i18n.js"
import {
  inlineRows,
  persistentKeyboard,
  renderBotIcon,
  resolveButtonIcon,
  type BotButtonSpec,
} from "./renderer.js"
import { patchScreen, type BotLanguage, type BotScreen } from "./state.js"
import {
  BACK_TO_MENU,
  clearKhqrMessage,
  renderText,
  sendActionHint,
  sendQr,
  type BotStoreContext,
} from "./telegram-ui.js"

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

export async function showOrders(
  ctx: Context,
  store: Store,
  customer: Customer,
  screen?: BotScreen
): Promise<void> {
  if (ctx.chat?.id) {
    await sendActionHint(ctx, "typing")
  }
  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    customer.languageCode
  )
  const copy = getBotCopy(locale)
  const [page, keyGroups] = await Promise.all([
    listCustomerOrders(store.id, customer.id, { limit: 6 }),
    deliveredKeysForChat(store.id, customer.id),
  ])
  const body =
    page.data.length === 0
      ? `<i>${copy.noOrders}</i>`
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
  const rows: Array<Array<BotButtonSpec>> = []
  const pendingOrder = page.data.find(
    (order) => order.status === "pending_payment"
  )
  if (pendingOrder) {
    rows.push([
      {
        text: copy.checkPayment,
        data: `c:${pendingOrder.id}`,
        icon: "refresh",
      },
      { text: copy.sendSlip, data: `s:${pendingOrder.id}`, icon: "slip" },
    ])
    rows.push([
      {
        text: copy.cancelOrder,
        data: `x:${pendingOrder.id}`,
        icon: "cross",
      },
    ])
  }
  if (keyGroups.length > 0) {
    rows.push([{ text: copy.keysButton, data: "m:keys", icon: "keys" }])
  }
  rows.push([
    { text: copy.shopButton, data: "m:catalog", icon: "catalog" },
    { text: copy.menuButton, data: "m:home", icon: "home" },
  ])
  await renderText(
    ctx,
    `<b>${copy.yourOrders}</b>\n\n${body}`,
    inlineRows(rows, { config: store.botUiConfigJson })
  )
}

export async function showProfile(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  screen?: BotScreen,
  inPlace = false
): Promise<void> {
  const { store, entitlement } = botCtx
  if (ctx.chat?.id) {
    await sendActionHint(ctx, "typing")
  }
  const wallet = entitlement.walletEnabled
    ? await walletSummary(store.id, customer.id, store.currency).catch(() => null)
    : null
  const username = ctx.from?.username?.trim()
  const firstName = ctx.from?.first_name?.trim()
  const userDisplay = username ? `@${username}` : firstName || "Guest"
  const telegramId = String(ctx.from?.id ?? ctx.chat?.id ?? "")
  const balanceLabel = wallet
    ? wallet.balanceLabel
    : formatMinor(0, store.currency)

  const cfg = store.botUiConfigJson
  const locale = resolveBotLocale(cfg, screen, customer.languageCode)
  const copy = getBotCopy(locale)
  const viewMode = screen?.catalogView ?? cfg.catalogView ?? "list"
  const nextView = viewMode === "image" ? "list" : "image"
  const viewLabel = viewMode === "image" ? copy.imageView : copy.listView
  const switchLabel = viewMode === "image" ? copy.listView : copy.imageView

  const iconProfile = renderBotIcon(cfg, "profile", "💼")
  const iconUser = renderBotIcon(cfg, "user", "💼")
  const iconId = renderBotIcon(cfg, "id", "✅")
  const iconBalance = renderBotIcon(cfg, "balance", "💵")

  await renderText(
    ctx,
    [
      `${iconProfile} <b>${copy.profileStatus}</b>`,
      "",
      `${iconUser} User: ${escapeHtml(userDisplay)}`,
      `${iconId} ID: <code>${escapeHtml(telegramId)}</code>`,
      `${iconBalance} Balance: <b>${escapeHtml(balanceLabel)}</b>`,
      `🛍 ${copy.productView}: <b>${viewLabel}</b>`,
      "────────────────────",
      `<i>${copy.profileThanks}</i>`,
    ].join("\n"),
    inlineRows(
      [
        [
          {
            text: copy.addFunds,
            data: "m:wallet",
            icon: "wallet",
            iconCustomEmojiId: resolveButtonIcon(cfg, "wallet"),
          },
          {
            text: copy.orderHistory,
            data: "m:orders",
            icon: "orders",
            iconCustomEmojiId: resolveButtonIcon(cfg, "orders"),
          },
        ],
        [
          {
            text: switchLabel,
            data: `cvp:${nextView}`,
            icon: nextView === "image" ? "imageView" : "listView",
          },
          { text: `🌐 ${copy.languageLabel}`, data: "m:language", icon: "language" },
        ],
        [{ text: copy.menuButton, data: "m:home", icon: "home" }],
      ],
      { config: cfg }
    ),
    { inPlace }
  )
}

export async function showLanguage(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  screen?: BotScreen,
  inPlace = false
): Promise<void> {
  const { store } = botCtx
  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    customer.languageCode
  )
  const copy = getBotCopy(locale)
  const currentLabel = locale === "km" ? "🇰🇭 ខ្មែរ (Khmer)" : "🇺🇸 English"

  await renderText(
    ctx,
    [
      `🌐 <b>${copy.languageTitle}</b>`,
      "",
      `${copy.languageCurrent}: <b>${currentLabel}</b>`,
      copy.languagePrompt,
    ].join("\n"),
    inlineRows(
      [
        [
          {
            text: `${locale === "en" ? "✓ " : ""}🇺🇸 English`,
            data: "lang:en",
            icon: locale === "en" ? "check" : "language",
            fallbackEmoji: locale === "en" ? "✓" : "",
          },
          {
            text: `${locale === "km" ? "✓ " : ""}🇰🇭 ខ្មែរ`,
            data: "lang:km",
            icon: locale === "km" ? "check" : "language",
            fallbackEmoji: locale === "km" ? "✓" : "",
          },
        ],
        [{ text: copy.menuButton, data: "m:home", icon: "home" }],
      ],
      { config: store.botUiConfigJson }
    ),
    { inPlace }
  )
}

export async function handleSelectLanguage(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  language: BotLanguage,
  screen: BotScreen
): Promise<void> {
  const { store } = botCtx
  const chatId = ctx.chat?.id
  if (!chatId) return
  const nextScreen = await patchScreen(
    store.id,
    chatId,
    { language, awaitingSearch: false, awaitingTopupAmount: false },
    screen
  )
  const copy = getBotCopy(language)
  await ctx.answerCallbackQuery({
    text: language === "km" ? "ភាសាខ្មែរ" : "English",
  })
  await ctx
    .reply(copy.languageSwitched, {
      reply_markup: persistentKeyboard(store.botUiConfigJson, language),
    })
    .catch(() => undefined)
  await showLanguage(ctx, botCtx, customer, nextScreen, false)
}

export async function showWallet(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  screen?: BotScreen
): Promise<void> {
  const { store, entitlement } = botCtx
  if (ctx.chat?.id) {
    await sendActionHint(ctx, "typing")
  }
  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    customer.languageCode
  )
  const copy = getBotCopy(locale)
  if (!entitlement.walletEnabled) {
    await renderText(
      ctx,
      "The wallet is not enabled for this store.",
      inlineRows([[{ text: copy.menuButton, data: "m:home", icon: "home" }]], {
        config: store.botUiConfigJson,
      })
    )
    return
  }
  const summary = await walletSummary(store.id, customer.id, store.currency)
  const cfg = store.botUiConfigJson
  const khqrIconId = resolveButtonIcon(cfg, "khqr")
  const testTopup = isTestWalletTopupEnabled()
  const testAmounts =
    store.currency === "KHR" ? [20_000, 50_000, 200_000] : [500, 1000, 5000]
  const rows: Array<Array<BotButtonSpec>> = [
    [
      {
        text: "💳 KHQR",
        data: "wpg:khqr",
        icon: "khqr",
        iconCustomEmojiId: khqrIconId,
        style: khqrIconId ? "primary" : undefined,
      },
    ],
  ]
  if (testTopup) {
    rows.push(
      testAmounts.map((amount) => ({
        text: `➕ ${formatMinor(amount, store.currency)} (Test)`,
        data: `ft:${amount}`,
        icon: "plus" as const,
      }))
    )
  }
  rows.push([
    { text: copy.history, data: "m:transactions", icon: "transactions" },
    { text: copy.menuButton, data: "m:home", icon: "home" },
  ])
  await renderText(
    ctx,
    [
      `${renderBotIcon(cfg, "wallet", "💵")} <b>${copy.addFundsLabel}</b>`,
      "",
      `${copy.walletBalance}: <b>${escapeHtml(summary.balanceLabel)}</b>`,
      copy.selectGateway,
    ].join("\n"),
    inlineRows(rows, { config: cfg })
  )
}

export async function showTopupAmountPrompt(
  ctx: Context,
  botCtx: BotStoreContext,
  screen: BotScreen
): Promise<void> {
  const { store, entitlement } = botCtx
  const chatId = ctx.chat?.id
  if (!chatId) return
  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    ctx.from?.language_code
  )
  const copy = getBotCopy(locale)
  if (!entitlement.walletEnabled) {
    await renderText(
      ctx,
      "The wallet is not enabled for this store.",
      inlineRows([[{ text: copy.menuButton, data: "m:home", icon: "home" }]], {
        config: store.botUiConfigJson,
      })
    )
    return
  }
  await patchScreen(
    store.id,
    chatId,
    { awaitingTopupAmount: true, awaitingSearch: false },
    screen
  )
  const minLabel = store.currency === "KHR" ? "4,000៛" : "$1.00"
  const maxLabel = store.currency === "KHR" ? "40,000,000៛" : "$10,000.00"
  await renderText(
    ctx,
    [
      `🏦 <b>${copy.enterKhqrAmount}</b>`,
      "",
      copy.minMaxDeposit(minLabel, maxLabel),
    ].join("\n"),
    inlineRows(
      [
        [{ text: copy.backButton, data: "m:wallet", icon: "back" }],
        [{ text: copy.menuButton, data: "m:home", icon: "home" }],
      ],
      { config: store.botUiConfigJson }
    )
  )
}

export async function handleTopupAmountText(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  rawText: string,
  screen: BotScreen
): Promise<void> {
  const { store } = botCtx
  const chatId = ctx.chat?.id
  if (!chatId) return
  const cleaned = rawText.replace(/[$៛,\s]/g, "")
  const parsed = Number(cleaned)
  const minMinor = store.currency === "KHR" ? 4000 : 100
  const maxMinor = store.currency === "KHR" ? 40_000_000 : 1_000_000
  const amountMinor =
    store.currency === "KHR" ? Math.round(parsed) : Math.round(parsed * 100)

  if (
    !Number.isFinite(parsed) ||
    !Number.isSafeInteger(amountMinor) ||
    amountMinor < minMinor ||
    amountMinor > maxMinor
  ) {
    const minLabel = formatMinor(minMinor, store.currency)
    const maxLabel = formatMinor(maxMinor, store.currency)
    await renderText(
      ctx,
      `Please send a valid amount between <b>${escapeHtml(minLabel)}</b> and <b>${escapeHtml(maxLabel)}</b>.`,
      inlineRows(
        [[{ text: "◀ Back", data: "m:wallet", icon: "back" }], BACK_TO_MENU],
        { config: store.botUiConfigJson }
      )
    )
    return
  }

  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    customer.languageCode
  )
  const copy = getBotCopy(locale)
  const nextScreen = await patchScreen(
    store.id,
    chatId,
    { awaitingTopupAmount: false },
    screen
  )
  await ctx
    .reply(copy.generatingKhqr)
    .catch(() => undefined)

  const payment = await createWalletTopup({
    store,
    customer,
    amountMinor,
  })
  const isStaticImageQr = !payment.khqrString
  const qrRows: Array<Array<BotButtonSpec>> = isStaticImageQr
    ? [
        [{ text: copy.sendSlip, data: `us:${payment.id}`, icon: "slip" }],
        [{ text: copy.menuButton, data: "m:home", icon: "home" }],
      ]
    : [
        [{ text: copy.checkPayment, data: `u:${payment.id}`, icon: "refresh" }],
        [{ text: copy.menuButton, data: "m:home", icon: "home" }],
      ]
  const caption = [
    `${renderBotIcon(store.botUiConfigJson, "khqr", "🏦")} <b>${copy.khqrProcessing}</b>`,
    "",
    copy.khqrCaptionLine(escapeHtml(payment.amountLabel)),
    copy.khqrOnce,
  ].join("\n")

  await sendQr(
    ctx,
    store.id,
    payment.khqrImageUrl,
    payment.khqrString,
    qrRows,
    caption,
    nextScreen
  )
}

export async function handleStaticTestTopup(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  amountMinor: number,
  screen: BotScreen
): Promise<void> {
  const chat = ctx.chat?.id
  if (!chat) return
  if (!isTestWalletTopupEnabled()) {
    await ctx.answerCallbackQuery({
      text: "Test wallet top-up is disabled.",
    })
    return
  }
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    await ctx.answerCallbackQuery({ text: "Unknown amount" })
    return
  }
  const credited = await creditStaticTestTopup({
    store: botCtx.store,
    customer,
    amountMinor,
  })
  await clearKhqrMessage(ctx, botCtx.store.id, chat, screen)
  await ctx.answerCallbackQuery({
    text: `Added ${credited.amountLabel} to wallet`,
  })
  await renderText(
    ctx,
    `<b>Top-up successful (+${escapeHtml(credited.amountLabel)})</b>\nWallet balance: <b>${escapeHtml(credited.wallet.balanceLabel)}</b>`,
    inlineRows(
      [
        [
          { text: "🛍 Products", data: "m:catalog", icon: "catalog" },
          { text: "📜 Transactions", data: "m:transactions", icon: "transactions" },
        ],
        BACK_TO_MENU,
      ],
      { config: botCtx.store.botUiConfigJson }
    )
  )
}

export async function handleKhqrTopup(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  amountMinor: number,
  screen: BotScreen
): Promise<void> {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    await ctx.answerCallbackQuery({ text: "Unknown amount" })
    return
  }
  const payment = await createWalletTopup({
    store: botCtx.store,
    customer,
    amountMinor,
  })
  await ctx.answerCallbackQuery()
  await sendQr(
    ctx,
    botCtx.store.id,
    payment.khqrImageUrl,
    payment.khqrString,
    [
      [{ text: "🔄 Check payment", data: `u:${payment.id}`, icon: "refresh" }],
      BACK_TO_MENU,
    ],
    `Top up ${payment.amountLabel}`,
    screen
  )
}

export async function handleCheckWalletTopup(
  ctx: Context,
  storeId: string,
  customer: Customer,
  paymentId: string,
  screen: BotScreen
): Promise<void> {
  const chat = ctx.chat?.id
  if (!chat) return
  const result = await checkWalletTopup(storeId, customer.id, paymentId)
  if (result.payment.status === "succeeded") {
    await clearKhqrMessage(ctx, storeId, chat, screen)
    await ctx.answerCallbackQuery({ text: "Top-up confirmed!" })
    await renderText(
      ctx,
      `<b>Top-up successful (+${escapeHtml(result.payment.amountLabel)})</b>\nWallet balance: <b>${escapeHtml(result.wallet.balanceLabel)}</b>`,
      inlineRows([
        [
          { text: "🛍 Products", data: "m:catalog", icon: "catalog" },
          { text: "📜 Transactions", data: "m:transactions", icon: "transactions" },
        ],
        BACK_TO_MENU,
      ])
    )
    return
  }
  await ctx.answerCallbackQuery({
    text: `Top-up is ${result.payment.status}.`,
  })
}

export async function showTransactions(
  ctx: Context,
  store: Store,
  customer: Customer,
  screen?: BotScreen
): Promise<void> {
  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    customer.languageCode
  )
  const copy = getBotCopy(locale)
  const page = await listWalletTransactions(store.id, customer.id, { limit: 8 })
  const body =
    page.data.length === 0
      ? `<i>${copy.noWalletTx}</i>`
      : page.data
          .map((row) => {
            const amount = formatMinor(row.amountMinor, row.currency)
            const after = formatMinor(row.balanceAfterMinor, row.currency)
            return `• ${escapeHtml(row.type)} <b>${escapeHtml(amount)}</b> → ${escapeHtml(after)}`
          })
          .join("\n")
  await renderText(
    ctx,
    `<b>${copy.walletHistory}</b>\n\n${body}`,
    inlineRows(
      [
        [
          { text: copy.walletButton, data: "m:wallet", icon: "wallet" },
          { text: copy.menuButton, data: "m:home", icon: "home" },
        ],
      ],
      { config: store.botUiConfigJson }
    )
  )
}

export async function showKeys(
  ctx: Context,
  store: Store,
  customer: Customer,
  screen?: BotScreen
): Promise<void> {
  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    customer.languageCode
  )
  const copy = getBotCopy(locale)
  const groups = await deliveredKeysForChat(store.id, customer.id)
  const body =
    groups.length === 0
      ? `<i>${copy.noKeys}</i>`
      : groups
          .flatMap((group) => [
            `<b>${escapeHtml(group.orderNumber)}</b>`,
            ...group.keys.map((k) => `<code>${escapeHtml(k)}</code>`),
            "",
          ])
          .join("\n")
          .slice(0, 3500)
  await renderText(
    ctx,
    `<b>${copy.deliveredKeys}</b>\n\n${body}`,
    inlineRows(
      [
        [
          { text: copy.ordersButton, data: "m:orders", icon: "orders" },
          { text: copy.menuButton, data: "m:home", icon: "home" },
        ],
      ],
      { config: store.botUiConfigJson }
    )
  )
}
