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

import { inlineRows } from "./renderer.js"
import type { BotScreen } from "./state.js"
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
  customer: Customer
): Promise<void> {
  if (ctx.chat?.id) {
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
  await renderText(ctx, `<b>📦 Your Orders</b>\n\n${body}`, inlineRows(rows))
}

export async function showWallet(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer
): Promise<void> {
  const { store, entitlement } = botCtx
  if (ctx.chat?.id) {
    await sendActionHint(ctx, "typing")
  }
  if (!entitlement.walletEnabled) {
    await renderText(
      ctx,
      "The wallet is not enabled for this store.",
      inlineRows([BACK_TO_MENU])
    )
    return
  }
  const summary = await walletSummary(store.id, customer.id, store.currency)
  const amounts =
    store.currency === "KHR" ? [20_000, 50_000, 200_000] : [500, 1000, 5000]
  const testTopup = isTestWalletTopupEnabled()
  const prefix = testTopup ? "ft:" : "t:"
  const prompt = testTopup
    ? "Tap to add free test credit:"
    : "Tap an amount to top up via KHQR:"
  await renderText(
    ctx,
    `<b>👛 Wallet</b>\nBalance: <b>${escapeHtml(summary.balanceLabel)}</b>\n\n${prompt}`,
    inlineRows([
      amounts.map((amount) => ({
        text: `+${formatMinor(amount, store.currency)}`,
        data: `${prefix}${amount}`,
      })),
      [
        { text: "📜 History", data: "m:transactions" },
        { text: "🛍 Shop", data: "m:catalog" },
      ],
      BACK_TO_MENU,
    ])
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
    inlineRows([
      [
        { text: "🛍 Browse Catalog", data: "m:catalog" },
        { text: "📜 Transactions", data: "m:transactions" },
      ],
      BACK_TO_MENU,
    ])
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
      [{ text: "🔄 Check Payment", data: `u:${payment.id}` }],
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
          { text: "🛍 Browse Catalog", data: "m:catalog" },
          { text: "📜 Transactions", data: "m:transactions" },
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
  await renderText(
    ctx,
    `<b>📜 Wallet History</b>\n\n${body}`,
    inlineRows([
      [
        { text: "◀ Wallet", data: "m:wallet" },
        { text: "← Menu", data: "m:home" },
      ],
    ])
  )
}

export async function showKeys(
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
  await renderText(
    ctx,
    `<b>🔑 Delivered Keys</b>\n\n${body}`,
    inlineRows([
      [
        { text: "◀ Orders", data: "m:orders" },
        { text: "← Menu", data: "m:home" },
      ],
    ])
  )
}
