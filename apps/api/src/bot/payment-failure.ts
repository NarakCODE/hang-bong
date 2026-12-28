import type { Context } from "grammy"

import type { Customer } from "@hangbong/db"

import { escapeHtml } from "../lib/html.js"

import { showCart } from "./cart.js"
import { getBotCopy, resolveBotLocale } from "./i18n.js"
import { paymentErrorText } from "./payment-error.js"
import { inlineRows } from "./renderer.js"
import { readScreen, type BotScreen } from "./state.js"
import { renderText, type BotStoreContext } from "./telegram-ui.js"
import { renderCurrentWaiterStep } from "./waiter.js"

/**
 * Tells the customer in the chat why a payment button failed, then shows the
 * cart or checkout step again with only the methods the shop can take now.
 */
export async function sendPaymentFailure(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  data: string,
  error: unknown,
  screen: BotScreen
): Promise<void> {
  const { store } = botCtx
  const chatId = ctx.chat?.id
  if (!chatId) return
  const copy = getBotCopy(
    resolveBotLocale(
      store.botUiConfigJson,
      screen,
      customer.languageCode ?? ctx.from?.language_code
    )
  )
  const text = `⚠️ ${escapeHtml(paymentErrorText(copy, error))}`

  if (data.startsWith("co:")) {
    await renderText(ctx, text)
    const live = await readScreen(store.id, chatId)
    await showCart(ctx, botCtx, customer, false, live)
    return
  }
  if (data.startsWith("w:pay:")) {
    await renderText(ctx, text)
    const live = await readScreen(store.id, chatId)
    if (live.waiter) {
      await renderCurrentWaiterStep(
        ctx,
        botCtx,
        customer,
        live.waiter,
        live,
        false
      )
    }
    return
  }

  await renderText(
    ctx,
    text,
    inlineRows(
      [
        [{ text: copy.talkToHumanButton, data: "sup:human", icon: "support" }],
        [{ text: copy.menuButton, data: "m:home", icon: "home" }],
      ],
      { config: store.botUiConfigJson }
    )
  )
}
