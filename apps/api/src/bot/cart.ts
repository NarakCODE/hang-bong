import type { Context } from "grammy"

import {
  calculateOrderDeliveryFee,
  formatMinor,
  type Currency,
} from "@hangbong/contracts"
import {
  getDb,
  getStorePaywayCredentials,
  loadDeliveryCalculationEntities,
  storeAcceptsKhqr,
  type Customer,
} from "@hangbong/db"

import { escapeHtml } from "../lib/html.js"
import { publicCatalog } from "../modules/catalog/service.js"
import { walletSummary } from "../modules/wallet/service.js"

import {
  buildProductKeyboard,
  findVariantInCatalog,
  type CatalogProduct,
  type CatalogVariant,
} from "./catalog.js"
import { getBotCopy, localizedName, resolveBotLocale } from "./i18n.js"
import { inlineRows, type BotButtonSpec } from "./renderer.js"
import {
  patchScreen,
  readScreen,
  totalCartQty,
  updateCartItem,
  type BotScreen,
  type CartEntry,
} from "./state.js"
import { editMarkupSafe, renderText, type BotStoreContext } from "./telegram-ui.js"
import { classifyCartFulfillment } from "./waiter-pure.js"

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
  const [{ lines, subtotalMinor, pruned }, paywayCreds, deliveryEntities, khqrAvailable] =
    await Promise.all([
      resolveLiveCart(store.id, chatId, screen),
      getStorePaywayCredentials(store.id).catch(() => null),
      loadDeliveryCalculationEntities(getDb(), {
        storeId: store.id,
        useStoreDefaultRate: true,
      }).catch(() => null),
      storeAcceptsKhqr(store),
    ])
  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    customer.languageCode
  )
  const copy = getBotCopy(locale)

  if (lines.length === 0) {
    await renderText(
      ctx,
      `<b>${copy.yourCart}</b>\n\n<i>${copy.emptyCart}</i>`,
      inlineRows(
        [
          [
            { text: copy.browseShop, data: "m:catalog", icon: "catalog" },
            { text: copy.searchButton, data: "m:search", icon: "search" },
          ],
          [{ text: copy.menuButton, data: "m:home", icon: "home" }],
        ],
        { config: store.botUiConfigJson }
      ),
      { inPlace }
    )
    return
  }

  const deliveryQuote = deliveryEntities
    ? calculateOrderDeliveryFee({
        orderCurrency: store.currency as Currency,
        subtotalMinor,
        usdToKhrRate: paywayCreds?.usdToKhrRate ?? 4100,
        fulfillmentMode: "delivery",
        settings: {
          pickupEnabled: deliveryEntities.settings.pickupEnabled,
          allowStaffManualOverride:
            deliveryEntities.settings.allowStaffManualOverride,
          fallbackFlatFeeMinor: deliveryEntities.settings.fallbackFlatFeeMinor,
          fallbackCurrency:
            deliveryEntities.settings.fallbackCurrency as Currency,
          quoteVersion: deliveryEntities.settings.quoteVersion,
        },
        provider: deliveryEntities.provider
          ? {
              id: deliveryEntities.provider.id,
              code: deliveryEntities.provider.code,
              name: deliveryEntities.provider.name,
              nameKm: deliveryEntities.provider.nameKm,
              supportsCod: deliveryEntities.provider.supportsCod,
              active: deliveryEntities.provider.active,
              archivedAt: deliveryEntities.provider.archivedAt
                ? deliveryEntities.provider.archivedAt.toISOString()
                : null,
            }
          : null,
        rate: deliveryEntities.rate
          ? {
              id: deliveryEntities.rate.id,
              providerId: deliveryEntities.rate.providerId,
              zoneId: deliveryEntities.rate.zoneId,
              name: deliveryEntities.rate.name,
              nameKm: deliveryEntities.rate.nameKm,
              currency: deliveryEntities.rate.currency as Currency,
              feeMinor: deliveryEntities.rate.feeMinor,
              freeShippingThresholdMinor:
                deliveryEntities.rate.freeShippingThresholdMinor,
              feeCollectionMode: deliveryEntities.rate.feeCollectionMode,
              version: deliveryEntities.rate.version,
              active: deliveryEntities.rate.active,
              archivedAt: deliveryEntities.rate.archivedAt
                ? deliveryEntities.rate.archivedAt.toISOString()
                : null,
            }
          : null,
        zone: deliveryEntities.zone
          ? {
              id: deliveryEntities.zone.id,
              name: deliveryEntities.zone.name,
              nameKm: deliveryEntities.zone.nameKm,
              currency:
                (deliveryEntities.zone.currency as Currency | null) ?? null,
              feeMinor: deliveryEntities.zone.feeMinor,
              freeShippingThresholdMinor:
                deliveryEntities.zone.freeShippingThresholdMinor,
              active: deliveryEntities.zone.active,
              archivedAt: deliveryEntities.zone.archivedAt
                ? deliveryEntities.zone.archivedAt.toISOString()
                : null,
            }
          : null,
      })
    : null

  const deliveryFeeMinor =
    deliveryQuote?.chargedFeeMinor ?? store.paymentConfigJson.deliveryFeeMinor
  const courierPayableFeeMinor = deliveryQuote?.courierPayableFeeMinor ?? 0
  const totalMinor = subtotalMinor + deliveryFeeMinor
  const totalLabel = formatMinor(totalMinor, store.currency)

  const bodyLines = lines.map((line, index) => {
    const variantSuffix =
      line.product.variants.length > 1 ? ` (${line.variant.title})` : ""
    const name = localizedName(line.product, locale)
    return `${index + 1}. <b>${escapeHtml(name)}</b>${escapeHtml(variantSuffix)} × ${line.qty} — <b>${escapeHtml(formatMinor(line.lineTotalMinor, line.variant.currency))}</b>`
  })
  bodyLines.push("")
  bodyLines.push(
    `${copy.subtotal}: ${escapeHtml(formatMinor(subtotalMinor, store.currency))}`
  )
  const carrierLabel = deliveryQuote?.providerName
    ? ` (${
        locale === "km" && deliveryQuote.providerNameKm
          ? deliveryQuote.providerNameKm
          : deliveryQuote.providerName
      }${deliveryQuote.rateName ? ` — ${deliveryQuote.rateName}` : ""})`
    : ""
  if (courierPayableFeeMinor > 0) {
    bodyLines.push(
      `${copy.delivery}${escapeHtml(carrierLabel)}: ${escapeHtml(
        formatMinor(courierPayableFeeMinor, store.currency)
      )} (${locale === "km" ? "ទូទាត់ឱ្យអ្នកដឹក" : "pay to courier"})`
    )
  } else if (deliveryFeeMinor > 0) {
    bodyLines.push(
      `${copy.delivery}${escapeHtml(carrierLabel)}: ${escapeHtml(
        formatMinor(deliveryFeeMinor, store.currency)
      )}`
    )
  } else {
    bodyLines.push(`${copy.delivery}${escapeHtml(carrierLabel)}: ${copy.free}`)
  }
  if (
    deliveryQuote?.freeShippingRemainingMinor !== null &&
    deliveryQuote?.freeShippingRemainingMinor !== undefined &&
    deliveryQuote.freeShippingRemainingMinor > 0
  ) {
    bodyLines.push(
      `<i>${
        locale === "km"
          ? `បន្ថែម ${escapeHtml(
              formatMinor(
                deliveryQuote.freeShippingRemainingMinor,
                store.currency
              )
            )} ទៀតដើម្បីទទួលបានដឹកឥតគិតថ្លៃ`
          : `Add ${escapeHtml(
              formatMinor(
                deliveryQuote.freeShippingRemainingMinor,
                store.currency
              )
            )} more for free shipping`
      }</i>`
    )
  }
  bodyLines.push(`${copy.total}: <b>${escapeHtml(totalLabel)}</b>`)
  if (pruned) {
    bodyLines.push(`\n<i>${copy.cartAdjusted}</i>`)
  }

  const payRows: Array<Array<BotButtonSpec>> = []
  if (khqrAvailable) {
    payRows.push([{ text: copy.payWithKhqr, data: "co:khqr", icon: "khqr" }])
  } else {
    const wallet = entitlement.walletEnabled
      ? await walletSummary(store.id, customer.id, store.currency).catch(
          () => null
        )
      : null
    if (wallet && totalMinor > 0 && wallet.balanceMinor >= totalMinor) {
      payRows.push([
        { text: copy.payWithWallet, data: "co:wallet", icon: "wallet" },
      ])
    }
    // The chat checkout asks for the address and confirms COD for the courier.
    const codPossible =
      classifyCartFulfillment(
        lines.map((line) => ({
          fulfillmentType: line.product.fulfillmentType,
        }))
      ) === "physical" &&
      Boolean(paywayCreds?.enabledMethods.includes("cod")) &&
      ((deliveryEntities?.settings.pickupEnabled ?? true) ||
        (deliveryEntities?.provider?.supportsCod ?? true))
    if (codPossible) {
      payRows.push([{ text: copy.payCashOnDelivery, data: "co:cod" }])
    }
    if (payRows.length === 0) {
      bodyLines.push(`\n⚠️ ${copy.noPaymentMethod}`)
      payRows.push([
        { text: copy.talkToHumanButton, data: "sup:human", icon: "support" },
      ])
    }
  }

  const rows: Array<Array<BotButtonSpec>> = []
  lines.slice(0, 6).forEach((line, index) => {
    const label = localizedName(line.product, locale).slice(0, 18)
    rows.push([
      { text: "➖", data: `ci:${index}:-`, icon: "minus" },
      { text: `${label} (${line.qty})`, data: "q:noop", icon: "qty", fallbackEmoji: "" },
      { text: "➕", data: `ci:${index}:+`, icon: "plus" },
    ])
  })

  rows.push(...payRows)
  rows.push([
    { text: copy.keepShopping, data: "m:catalog", icon: "catalog" },
    { text: copy.clearCart, data: "co:clear", icon: "trash" },
  ])
  rows.push([{ text: copy.menuButton, data: "m:home", icon: "home" }])

  await renderText(
    ctx,
    `<b>${copy.yourCart}</b>\n\n${bodyLines.join("\n")}`,
    inlineRows(rows, { config: store.botUiConfigJson }),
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
  const { store } = botCtx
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
  const locale = resolveBotLocale(
    store.botUiConfigJson,
    updated.screen,
    ctx.from?.language_code
  )
  const keyboard = buildProductKeyboard({
    config: store.botUiConfigJson,
    variants: match.product.variants,
    selectedVariantId: match.variant.id,
    qty: updated.screen.qty,
    cartQty: totalCartQty(updated.cart),
    locale,
    khqrAvailable: await storeAcceptsKhqr(store),
  })
  await editMarkupSafe(ctx, keyboard)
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
