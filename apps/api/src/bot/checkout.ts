import type { Context } from "grammy"

import {
  ERROR_CODES,
  formatMinor,
  hasStorePermission,
  type Currency,
  type InboxConversation,
} from "@hangbong/contracts"
import type { Customer, Store } from "@hangbong/db"

import { env } from "../env.js"
import { AppError } from "../lib/errors.js"
import { escapeHtml } from "../lib/html.js"
import { handleTelegramPaymentSlipRule } from "../lib/payment-slip-guard.js"
import { resolvePaymentSlipLocale } from "../lib/payment-slip-guard-pure.js"
import { publicCatalog } from "../modules/catalog/service.js"
import {
  DIGITAL_KEY_TELEGRAM_KHQR_BLOCKED_MESSAGE,
  isDigitalKeyKhqrBlocked,
} from "../modules/orders/checkout-policy-pure.js"
import {
  attachSlip,
  cancelOrder,
  checkTier2Payment,
  createCheckout,
  decidePayment,
  latestKhqrOrder,
} from "../modules/orders/service.js"
import { memberByTelegram } from "../modules/stores/service.js"
import { walletSummary } from "../modules/wallet/service.js"

import { resolveLiveCart, showCart } from "./cart.js"
import { findVariantInCatalog } from "./catalog.js"
import { inlineRows, type BotButtonSpec } from "./renderer.js"
import { clearCart, type BotScreen } from "./state.js"
import {
  BACK_TO_MENU,
  clearKhqrMessage,
  downloadTelegramFile,
  ensureCustomer,
  formatSupportTag,
  renderText,
  sendActionHint,
  sendQr,
  type BotStoreContext,
} from "./telegram-ui.js"

export async function checkoutItems(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  items: Array<{ variantId: string; qty: number }>,
  paymentMethod: "khqr_direct" | "wallet",
  clearCartOnSuccess = false,
  screen?: BotScreen
): Promise<void> {
  const { store, entitlement } = botCtx
  if (paymentMethod === "khqr_direct" && !env.ALLOW_TELEGRAM_DIGITAL_KHQR) {
    const catalog = await publicCatalog(store.id)
    const fulfillmentTypes = items
      .map(
        (item) =>
          findVariantInCatalog(catalog, item.variantId)?.product.fulfillmentType
      )
      .filter((type): type is NonNullable<typeof type> => Boolean(type))
    if (
      isDigitalKeyKhqrBlocked({
        paymentMethod,
        fulfillmentTypes,
        channel: "telegram_bot",
        allowTelegramDigitalKhqr: env.ALLOW_TELEGRAM_DIGITAL_KHQR,
      })
    ) {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        403,
        DIGITAL_KEY_TELEGRAM_KHQR_BLOCKED_MESSAGE
      )
    }
  }
  await sendActionHint(
    ctx,
    paymentMethod === "khqr_direct" ? "upload_photo" : "typing"
  )
  const order = await createCheckout({
    store,
    entitlement,
    customer,
    items,
    paymentMethod,
    channel: "telegram_bot",
  })
  const chatId = ctx.chat?.id
  const nextScreen =
    clearCartOnSuccess && chatId
      ? await clearCart(store.id, chatId, screen)
      : screen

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
      ...(order.courierPayableFeeMinor > 0
        ? [
            `Delivery (pay to courier): <b>${escapeHtml(
              `${order.deliveryProviderName ? `${order.deliveryProviderName} · ` : ""}${formatMinor(
                order.courierPayableFeeMinor,
                order.currency as Currency
              )}`
            )}</b>`,
          ]
        : []),
    ]
    if (wallet) {
      lines.push(`Remaining balance: <b>${escapeHtml(wallet.balanceLabel)}</b>`)
    }
    await renderText(
      ctx,
      lines.join("\n"),
      inlineRows(
        [
          [
            { text: "📦 My orders", data: "m:orders", icon: "orders" },
            { text: "🛍 Keep shopping", data: "m:catalog", icon: "catalog" },
          ],
          BACK_TO_MENU,
        ],
        { config: store.botUiConfigJson }
      )
    )
    return
  }

  const isStaticImageQr =
    Boolean(order.qrBankName) ||
    (store.paymentConfigJson.mode === "static_qr" &&
      Boolean(store.paymentConfigJson.staticQrImageUrl?.trim()))
  const supportTag = formatSupportTag(store.supportHandle)
  const bankHeaderLines = order.qrBankName
    ? [
        `Bank: <b>${escapeHtml(order.qrBankName)}</b>${order.qrAccountName ? ` (${escapeHtml(order.qrAccountName)})` : ""}`,
        ...(order.qrInstructions?.trim()
          ? [escapeHtml(order.qrInstructions.trim())]
          : []),
      ]
    : []
  const qrCaptionLines = isStaticImageQr
    ? [
        `<b>💳 Pay · ${escapeHtml(order.totalLabel)}</b>`,
        `Order: <code>${escapeHtml(order.orderNumber)}</code>`,
        ...bankHeaderLines,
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
    qrCaptionLines.push(
      "",
      `💬 Payment issue? Contact ${escapeHtml(supportTag)}`
    )
  }
  const qrRows: Array<Array<BotButtonSpec>> = [
    [{ text: "📎 Send transfer slip", data: `s:${order.id}`, icon: "slip" }],
  ]
  if (!isStaticImageQr) {
    qrRows.push([{ text: "🔄 Check payment", data: `c:${order.id}`, icon: "refresh" }])
  }
  qrRows.push([
    { text: "❌ Cancel order", data: `x:${order.id}`, icon: "cross" },
    { text: "🏠 Menu", data: "m:home", icon: "home" },
  ])
  await sendQr(
    ctx,
    store.id,
    order.khqrImageUrl,
    order.khqrString,
    qrRows,
    qrCaptionLines.join("\n"),
    nextScreen
  )
}

export async function checkoutCart(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  paymentMethod: "khqr_direct" | "wallet",
  screen: BotScreen
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const { screen: liveScreen, lines } = await resolveLiveCart(
    botCtx.store.id,
    chatId,
    screen
  )
  if (lines.length === 0) {
    await ctx.answerCallbackQuery({ text: "Your cart is empty." })
    await showCart(ctx, botCtx, customer, false, liveScreen)
    return
  }
  if (
    isDigitalKeyKhqrBlocked({
      paymentMethod,
      fulfillmentTypes: lines.map((line) => line.product.fulfillmentType),
      channel: "telegram_bot",
      allowTelegramDigitalKhqr: env.ALLOW_TELEGRAM_DIGITAL_KHQR,
    })
  ) {
    await ctx.answerCallbackQuery({
      text: DIGITAL_KEY_TELEGRAM_KHQR_BLOCKED_MESSAGE.slice(0, 180),
      show_alert: true,
    })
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
    botCtx,
    customer,
    lines.map((line) => ({ variantId: line.variant.id, qty: line.qty })),
    paymentMethod,
    true,
    liveScreen
  )
}

export async function payVariant(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  variantId: string,
  paymentMethod: "khqr_direct" | "wallet",
  qty: number,
  screen?: BotScreen
): Promise<void> {
  await checkoutItems(
    ctx,
    botCtx,
    customer,
    [{ variantId, qty }],
    paymentMethod,
    false,
    screen
  )
}

export async function handleCheckOrderPayment(
  ctx: Context,
  storeId: string,
  customer: Customer,
  orderId: string,
  screen: BotScreen
): Promise<void> {
  const chat = ctx.chat?.id
  if (!chat) return
  const order = await checkTier2Payment(storeId, orderId, customer.id)
  const isPaid =
    order.status === "paid" ||
    order.status === "preparing" ||
    order.status === "shipped" ||
    order.status === "completed"
  if (isPaid) {
    await clearKhqrMessage(ctx, storeId, chat, screen)
    await ctx.answerCallbackQuery({ text: "Payment confirmed!" })
    await renderText(
      ctx,
      `<b>Payment confirmed</b>\n${escapeHtml(order.orderNumber)} · ${escapeHtml(order.totalLabel)}`,
      inlineRows([[{ text: "📦 Orders", data: "m:orders", icon: "orders" }], BACK_TO_MENU])
    )
    return
  }
  await ctx.answerCallbackQuery({
    text: `${order.orderNumber} is still ${order.status.replace(/_/g, " ")}.`,
  })
}

export async function handleCancelOrder(
  ctx: Context,
  storeId: string,
  customer: Customer,
  orderId: string,
  screen: BotScreen
): Promise<void> {
  const chat = ctx.chat?.id
  if (!chat) return
  const order = await cancelOrder(storeId, orderId, customer.id)
  if (order.status === "cancelled") {
    await clearKhqrMessage(ctx, storeId, chat, screen)
  }
  await ctx.answerCallbackQuery()
  await renderText(
    ctx,
    order.status === "cancelled"
      ? `${order.orderNumber} was cancelled.`
      : `${order.orderNumber} can no longer be cancelled.`,
    inlineRows([[{ text: "🛍 Products", data: "m:catalog", icon: "catalog" }], BACK_TO_MENU])
  )
}

export async function ingestSlip(
  ctx: Context,
  store: Store,
  screen?: BotScreen,
  preloaded?: {
    customer?: Customer
    order?: Awaited<ReturnType<typeof latestKhqrOrder>>
    image?: Buffer
    conversation?: InboxConversation | null
    connectionId?: string | null
    locale?: "en" | "km"
    caption?: string | null
    mediaGroupId?: string | null
  }
): Promise<boolean> {
  const customer = preloaded?.customer ?? (await ensureCustomer(ctx, store.id))
  if (!customer) return false
  const order =
    preloaded && "order" in preloaded
      ? preloaded.order
      : await latestKhqrOrder(store.id, customer.id)
  if (
    !order ||
    (order.paymentStatus !== "unpaid" &&
      order.paymentStatus !== "awaiting_verification" &&
      order.paymentStatus !== "rejected") ||
    order.fulfillmentStatus !== "pending"
  ) {
    return false
  }
  const sizes = ctx.message?.photo
  const fileId = sizes?.at(-1)?.file_id
  if (!fileId) return false
  let image: Buffer
  try {
    image = preloaded?.image ?? (await downloadTelegramFile(ctx, fileId))
  } catch {
    await renderText(
      ctx,
      "Could not read that photo. Please try again.",
      inlineRows([BACK_TO_MENU])
    )
    return true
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
    await clearKhqrMessage(ctx, store.id, ctx.chat.id, screen)
  }
  const slipLocale = resolvePaymentSlipLocale({
    text: preloaded?.caption,
    customerLanguageCode: customer.languageCode ?? ctx.from?.language_code,
    fallbackLocale: preloaded?.locale ?? "en",
  })
  await handleTelegramPaymentSlipRule({
    ctx,
    store,
    customer,
    conversation: preloaded?.conversation ?? null,
    connectionId: preloaded?.connectionId ?? null,
    locale: slipLocale,
    customerMessage:
      preloaded?.caption?.trim() ||
      `Payment slip attached for order ${order.orderNumber}`,
    source: "photo_order_slip",
    mediaGroupId: preloaded?.mediaGroupId ?? ctx.message?.media_group_id ?? null,
  })
  return true
}

export async function staffDecision(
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
    const order = await decidePayment(
      store.id,
      orderId,
      decision,
      undefined,
      member.userId
    )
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
