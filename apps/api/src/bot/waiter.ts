import { and, desc, eq, isNull } from "drizzle-orm"
import { Keyboard, type Context } from "grammy"

import {
  ERROR_CODES,
  formatMinor,
  type Currency,
  type OrderDraftItem,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  cancelOrderDraft,
  createOrderDraft,
  customers,
  findCustomerChannelContact,
  findLatestCustomerChannelConversation,
  getDb,
  getPublicStoreDelivery,
  getStorePaywayConfigDto,
  orderDrafts,
  recordPlannedPostVisit,
  resolvePostTokenAttribution,
  storeAcceptsKhqr,
  type Customer,
  type Store,
} from "@hangbong/db"

import { env } from "../env.js"
import { AppError } from "../lib/errors.js"
import { escapeHtml } from "../lib/html.js"
import { enqueueTelegram } from "../queues.js"
import { publicCatalog } from "../modules/catalog/service.js"
import {
  DIGITAL_KEY_TELEGRAM_KHQR_BLOCKED_MESSAGE,
  isDigitalKeyKhqrBlocked,
} from "../modules/orders/checkout-policy-pure.js"
import { createCheckout } from "../modules/orders/service.js"
import { walletSummary } from "../modules/wallet/service.js"

import { findVariantInCatalog, type CatalogSnapshot } from "./catalog.js"
import { resolveCartHandoffPhoto } from "./cart-collage.js"
import { getBotCopy, resolveBotLocale } from "./i18n.js"
import { inlineRows, welcomeText, type BotButtonSpec } from "./renderer.js"
import {
  patchScreen,
  readScreen,
  totalCartQty,
  type BotLanguage,
  type BotScreen,
  type CartEntry,
  type WaiterCheckoutState,
} from "./state.js"
import {
  BACK_TO_MENU,
  formatSupportTag,
  getCachedTelegramPhotoId,
  renderText,
  sendActionHint,
  sendQr,
  type BotStoreContext,
} from "./telegram-ui.js"
import {
  classifyCartFulfillment,
  composeWaiterHandoffMessage,
  formatWaiterCartSummaryHtml,
  formatWaiterLockedSummaryHtml,
  matchFirstUpsellRule,
  normalizePhoneInput,
  type ResolvedWaiterLine,
} from "./waiter-pure.js"

const db = getDb()

function miniAppUrlForStore(storeSlug: string, query?: string): string {
  const base = `${env.MINI_APP_BASE_URL}/s/${encodeURIComponent(storeSlug)}`
  return query ? `${base}?${query}` : base
}

function resolveLinesFromCatalog(
  catalog: CatalogSnapshot,
  items: readonly CartEntry[]
): ResolvedWaiterLine[] {
  const out: ResolvedWaiterLine[] = []
  for (const entry of items) {
    const found = findVariantInCatalog(catalog, entry.variantId)
    if (!found) continue
    out.push({
      variantId: found.variant.id,
      productId: found.product.id,
      categoryId: found.product.categoryId,
      name: found.product.name,
      nameKm: found.product.nameKm,
      variantTitle: found.variant.title,
      fulfillmentType: found.product.fulfillmentType,
      qty: entry.qty,
      unitPriceMinor: found.variant.priceMinor,
      lineTotalMinor: found.variant.priceMinor * entry.qty,
      note: entry.note,
      imageUrl: found.product.imageUrl ?? found.product.galleryUrls[0] ?? null,
    })
  }
  return out
}

function feeWithThreshold(
  subtotalMinor: number,
  feeMinor: number,
  freeShippingThresholdMinor: number | null
): number {
  if (
    freeShippingThresholdMinor !== null &&
    subtotalMinor >= freeShippingThresholdMinor
  ) {
    return 0
  }
  return Math.max(0, feeMinor)
}

function resolveDeliveryChoiceForWaiter(
  delivery: Awaited<ReturnType<typeof getPublicStoreDelivery>>,
  subtotalMinor: number,
  selectedRateId: string | null,
  selectedZoneId: string | null
): {
  deliveryFeeMinor: number
  courierPayableFeeMinor: number
  rateId: string | null
  zoneId: string | null
  freeShippingThresholdMinor: number | null
  supportsCod: boolean
} {
  const activeRates = delivery.providers.flatMap((provider) =>
    provider.rates.map((rate) => ({ provider, rate }))
  )
  const chosenRate =
    (selectedRateId
      ? activeRates.find((entry) => entry.rate.id === selectedRateId)
      : undefined) ??
    activeRates.find((entry) => entry.rate.isDefault) ??
    activeRates[0]

  if (chosenRate) {
    const threshold = chosenRate.rate.freeShippingThresholdMinor ?? null
    const baseFee = feeWithThreshold(
      subtotalMinor,
      chosenRate.rate.feeMinor,
      threshold
    )
    const isCourierPayable =
      chosenRate.rate.feeCollectionMode === "pay_to_courier"
    return {
      deliveryFeeMinor: isCourierPayable ? 0 : baseFee,
      courierPayableFeeMinor: isCourierPayable ? baseFee : 0,
      rateId: chosenRate.rate.id,
      zoneId: chosenRate.rate.zoneId ?? null,
      freeShippingThresholdMinor: threshold,
      supportsCod: chosenRate.provider.supportsCod,
    }
  }

  const chosenZone =
    (selectedZoneId
      ? delivery.zones.find((z) => z.id === selectedZoneId)
      : undefined) ?? delivery.zones[0]
  if (chosenZone) {
    const threshold = chosenZone.freeShippingThresholdMinor ?? null
    return {
      deliveryFeeMinor: feeWithThreshold(
        subtotalMinor,
        chosenZone.feeMinor,
        threshold
      ),
      courierPayableFeeMinor: 0,
      rateId: null,
      zoneId: chosenZone.id,
      freeShippingThresholdMinor: threshold,
      supportsCod: true,
    }
  }

  return {
    deliveryFeeMinor: feeWithThreshold(
      subtotalMinor,
      delivery.settings.fallbackFlatFeeMinor,
      null
    ),
    courierPayableFeeMinor: 0,
    rateId: null,
    zoneId: null,
    freeShippingThresholdMinor: null,
    supportsCod: true,
  }
}

export async function getActiveMiniAppDraft(input: {
  storeId: string
  customerId: string
}): Promise<{ draftId: string | null; items: CartEntry[] }> {
  const tgContact = await findCustomerChannelContact(
    input.storeId,
    input.customerId,
    "telegram"
  )
  const chatId = tgContact ? Number(tgContact.externalUserId) : Number.NaN
  if (Number.isSafeInteger(chatId)) {
    const screen = await readScreen(input.storeId, chatId)
    if (screen.waiter && screen.waiter.items.length > 0) {
      return {
        draftId: screen.waiter.draftId,
        items: screen.waiter.items,
      }
    }
  }

  const [latestDraft] = await db
    .select()
    .from(orderDrafts)
    .where(
      and(
        eq(orderDrafts.storeId, input.storeId),
        eq(orderDrafts.customerId, input.customerId),
        eq(orderDrafts.status, "draft")
      )
    )
    .orderBy(desc(orderDrafts.updatedAt))
    .limit(1)
  if (!latestDraft) return { draftId: null, items: [] }

  const items: CartEntry[] = []
  for (const item of latestDraft.itemsJson) {
    if (item.kind === "catalog" && item.variantId) {
      items.push({
        variantId: item.variantId,
        qty: Math.min(99, Math.max(1, item.qty)),
        ...(item.note ? { note: item.note } : {}),
      })
    }
  }
  return { draftId: latestDraft.id, items }
}

/**
 * Empties the cart the customer saved from the Mini App, so it does not load
 * again. Drafts that staff wrote for the customer stay.
 */
export async function clearMiniAppDraft(input: {
  storeId: string
  customerId: string
}): Promise<void> {
  await db
    .update(orderDrafts)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(
      and(
        eq(orderDrafts.storeId, input.storeId),
        eq(orderDrafts.customerId, input.customerId),
        eq(orderDrafts.status, "draft"),
        isNull(orderDrafts.createdByUserId)
      )
    )

  const tgContact = await findCustomerChannelContact(
    input.storeId,
    input.customerId,
    "telegram"
  )
  const chatId = tgContact ? Number(tgContact.externalUserId) : Number.NaN
  if (Number.isSafeInteger(chatId)) {
    await patchScreen(input.storeId, chatId, { waiter: null, cart: [] })
  }
}

async function persistOrderDraftRecord(input: {
  store: Store
  customer: Customer
  lines: readonly ResolvedWaiterLine[]
  fulfillmentMode: "delivery" | "pickup" | "digital"
  deliveryFeeMinor: number
  existingDraftId: string | null
  plannedPostId?: string | null
}): Promise<string | null> {
  const conversation = await findLatestCustomerChannelConversation(
    input.store.id,
    input.customer.id,
    ["telegram"]
  )
  if (!conversation) return null

  if (input.existingDraftId) {
    await cancelOrderDraft({
      storeId: input.store.id,
      draftId: input.existingDraftId,
    }).catch(() => undefined)
  }

  const draftItems: OrderDraftItem[] = input.lines.map((line) => ({
    kind: "catalog",
    variantId: line.variantId,
    productId: line.productId,
    title: `${line.name} (${line.variantTitle})`.slice(0, 200),
    qty: line.qty,
    unitPriceMinor: line.unitPriceMinor,
    lineTotalMinor: line.lineTotalMinor,
    ...(line.note ? { note: line.note } : {}),
  }))

  const created = await createOrderDraft({
    storeId: input.store.id,
    conversationId: conversation.conversationId,
    customerId: input.customer.id,
    createdByUserId: null,
    currency: input.store.currency as Currency,
    items: draftItems,
    deliveryFeeMinor: input.deliveryFeeMinor,
    fulfillmentMode:
      input.fulfillmentMode === "pickup" ? "pickup" : "delivery",
    note: null,
  })
  if (input.plannedPostId) {
    await db
      .update(orderDrafts)
      .set({ plannedPostId: input.plannedPostId, updatedAt: new Date() })
      .where(
        and(eq(orderDrafts.id, created.id), eq(orderDrafts.storeId, input.store.id))
      )
      .catch(() => undefined)
  }
  return created.id
}

async function resolveNextStageFromCart(input: {
  store: Store
  customer: Customer
  lines: readonly ResolvedWaiterLine[]
  catalog: CatalogSnapshot
  delivery: Awaited<ReturnType<typeof getPublicStoreDelivery>>
  waiter: WaiterCheckoutState
}): Promise<WaiterCheckoutState> {
  const next = { ...input.waiter, updatedAt: Date.now() }
  const kind = classifyCartFulfillment(input.lines)

  if (!next.upsellChecked) {
    const upsell = matchFirstUpsellRule({
      rules: input.store.botUiConfigJson.upsellRules ?? [],
      cartLines: input.lines,
      products: input.catalog.products,
      categories: input.catalog.categories,
    })
    next.upsellChecked = true
    if (upsell) {
      next.stage = "upsell"
      next.offeredVariantId = upsell.variant.id
      return next
    }
    next.offeredVariantId = null
  }

  if (kind === "digital_only") {
    next.fulfillmentMode = "digital"
    next.stage = "payment_lock"
    return next
  }

  if (kind === "service_only") {
    next.fulfillmentMode = "digital"
    const askPhone = input.store.uiConfigJson.checkoutFields.phone
    if (!askPhone) {
      next.stage = "payment_lock"
      return next
    }
    if (next.phone) {
      next.stage = "payment_lock"
      return next
    }
    if (input.customer.phone?.trim()) {
      next.stage = "saved_contact"
      return next
    }
    next.stage = "contact_phone"
    return next
  }

  // Physical cart
  if (next.stage === "upsell" || next.stage === "fulfillment_mode") {
    next.stage = "fulfillment_mode"
    return next
  }

  if (next.fulfillmentMode === "delivery") {
    const needsPhone = input.store.uiConfigJson.checkoutFields.phone
    const needsAddress = input.store.uiConfigJson.checkoutFields.address
    if ((!needsPhone || next.phone) && (!needsAddress || next.address)) {
      next.stage = "payment_lock"
      return next
    }
    const hasSavedPhone = Boolean(input.customer.phone?.trim())
    const hasSavedAddr = Boolean(input.customer.defaultAddress?.trim())
    if (
      next.stage !== "contact_phone" &&
      next.stage !== "contact_address" &&
      (!needsPhone || hasSavedPhone) &&
      (!needsAddress || hasSavedAddr) &&
      (hasSavedPhone || hasSavedAddr)
    ) {
      next.stage = "saved_contact"
      return next
    }
    if (needsPhone && !next.phone) {
      next.stage = "contact_phone"
      return next
    }
    if (needsAddress && !next.address) {
      next.stage = "contact_address"
      return next
    }
    next.stage = "payment_lock"
    return next
  }

  // Pickup
  const needsPhone = input.store.uiConfigJson.checkoutFields.phone
  if (!needsPhone || next.phone) {
    next.stage = "payment_lock"
    return next
  }
  if (next.stage !== "contact_phone" && input.customer.phone?.trim()) {
    next.stage = "saved_contact"
    return next
  }
  next.stage = "contact_phone"
  return next
}

async function buildPaymentLock(input: {
  store: Store
  entitlement: { walletEnabled: boolean }
  customer: Customer
  lines: readonly ResolvedWaiterLine[]
  waiter: WaiterCheckoutState
  delivery: Awaited<ReturnType<typeof getPublicStoreDelivery>>
  subtotalMinor: number
  totalMinor: number
  locale: BotLanguage
}): Promise<{ rows: BotButtonSpec[][]; note: string }> {
  const km = input.locale === "km"
  const copy = getBotCopy(input.locale)
  const [paywayConfig, khqrAvailable, wallet] = await Promise.all([
    getStorePaywayConfigDto(input.store.id),
    storeAcceptsKhqr(input.store),
    input.entitlement.walletEnabled
      ? walletSummary(
          input.store.id,
          input.customer.id,
          input.store.currency as Currency
        ).catch(() => null)
      : Promise.resolve(null),
  ])

  const deliveryInfo = resolveDeliveryChoiceForWaiter(
    input.delivery,
    input.subtotalMinor,
    input.waiter.deliveryRateId,
    input.waiter.deliveryZoneId
  )
  const isPhysical = classifyCartFulfillment(input.lines) === "physical"
  const codAllowed =
    isPhysical &&
    paywayConfig.enabledMethods.includes("cod") &&
    (input.waiter.fulfillmentMode === "pickup" || deliveryInfo.supportsCod)

  const totalLabel = formatMinor(input.totalMinor, input.store.currency as Currency)
  const rows: BotButtonSpec[][] = []
  if (khqrAvailable) {
    rows.push([
      {
        text: km ? `💳 បង់តាម KHQR · ${totalLabel}` : `💳 Pay by KHQR · ${totalLabel}`,
        data: "w:pay:khqr_direct",
      },
    ])
  }

  if (codAllowed) {
    rows.push([
      {
        text: km
          ? `💵 បង់ប្រាក់ពេលទំនិញទៅដល់ · ${totalLabel}`
          : `💵 Cash on Delivery · ${totalLabel}`,
        data: "w:pay:cod",
      },
    ])
  }

  if (wallet && wallet.balanceMinor >= input.totalMinor && input.totalMinor > 0) {
    rows.push([
      {
        text: km
          ? `👛 បង់តាមកាបូប (${wallet.balanceLabel})`
          : `👛 Pay with Wallet (${wallet.balanceLabel})`,
        data: "w:pay:wallet",
      },
    ])
  }

  const firstMethod = rows[0]?.[0]
  if (firstMethod) firstMethod.style = "primary"
  const note = firstMethod ? "" : `\n\n⚠️ ${escapeHtml(copy.noPaymentMethod)}`
  if (!firstMethod) {
    rows.push([
      { text: copy.talkToHumanButton, data: "sup:human", style: "primary" },
    ])
  }

  const editUrl = miniAppUrlForStore(input.store.slug, "editDraft=1")
  const editBtn: BotButtonSpec = editUrl.startsWith("https://")
    ? { text: km ? "✏️ កែកន្ត្រក" : "✏️ Edit Cart", webAppUrl: editUrl }
    : { text: km ? "✏️ កែកន្ត្រក" : "✏️ Edit Cart", data: "m:cart" }

  rows.push([
    editBtn,
    {
      text: km ? "✖ បោះបង់" : "✖ Cancel",
      data: "w:cancel",
    },
  ])
  return { rows, note }
}

function buildStepPromptSpec(input: {
  store: Store
  customer: Customer
  lines: readonly ResolvedWaiterLine[]
  catalog: CatalogSnapshot
  delivery: Awaited<ReturnType<typeof getPublicStoreDelivery>>
  waiter: WaiterCheckoutState
  locale: BotLanguage
}): { text: string; rows: BotButtonSpec[][]; requestContact?: boolean; requestLocation?: boolean } {
  const km = input.locale === "km"
  const subtotalMinor = input.lines.reduce((s, l) => s + l.lineTotalMinor, 0)
  const currency = input.store.currency as Currency

  if (input.waiter.stage === "upsell" && input.waiter.offeredVariantId) {
    const found = findVariantInCatalog(input.catalog, input.waiter.offeredVariantId)
    const rule = (input.store.botUiConfigJson.upsellRules ?? []).find(
      (r) => r.active && r.offerVariantId === input.waiter.offeredVariantId
    )
    if (found) {
      const priceLabel = formatMinor(found.variant.priceMinor, currency)
      const itemTitle =
        km && found.product.nameKm ? found.product.nameKm : found.product.name
      const customPitch = km ? rule?.pitchKm?.trim() : rule?.pitchEn?.trim()
      const pitch =
        customPitch ||
        (km
          ? `ចង់បន្ថែម <b>${escapeHtml(itemTitle)}</b> (${escapeHtml(found.variant.title)}) ក្នុងតម្លៃ <b>+${escapeHtml(priceLabel)}</b> ទេ?`
          : `Would you like to add <b>${escapeHtml(itemTitle)}</b> (${escapeHtml(found.variant.title)}) for <b>+${escapeHtml(priceLabel)}</b>?`)
      return {
        text: pitch,
        rows: [
          [
            {
              text: km ? `✓ បាទ/ចាស បន្ថែម (+${priceLabel})` : `✓ Yes, add (+${priceLabel})`,
              data: "w:up:yes",
              style: "primary",
            },
            {
              text: km ? "អត់ទេ អរគុណ" : "No thanks",
              data: "w:up:no",
            },
          ],
        ],
      }
    }
  }

  if (input.waiter.stage === "fulfillment_mode") {
    const info = resolveDeliveryChoiceForWaiter(
      input.delivery,
      subtotalMinor,
      null,
      null
    )
    const feeText =
      info.deliveryFeeMinor === 0
        ? km
          ? "ឥតគិតថ្លៃ!"
          : "Free!"
        : info.freeShippingThresholdMinor
          ? `${formatMinor(info.deliveryFeeMinor, currency)} · ${km ? "ឥតគិតថ្លៃលើស" : "Free over"} ${formatMinor(info.freeShippingThresholdMinor, currency)}`
          : formatMinor(info.deliveryFeeMinor, currency)
    const rows: BotButtonSpec[][] = [
      [
        {
          text: km ? `🛵 ដឹកជញ្ជូន (${feeText})` : `🛵 Delivery (${feeText})`,
          data: "w:fm:delivery",
          style: "primary",
        },
      ],
    ]
    if (input.delivery.settings.pickupEnabled) {
      rows.push([
        {
          text: km ? "🏪 មកយកផ្ទាល់នៅហាង (ឥតគិតថ្លៃ)" : "🏪 Pickup at Store (Free)",
          data: "w:fm:pickup",
        },
      ])
    }
    return {
      text: km
        ? "<b>🛵 តើអ្នកចង់ឱ្យដឹកជញ្ជូន ឬមកយកផ្ទាល់?</b>"
        : "<b>🛵 Delivery or Pickup?</b>\nChoose how you would like to receive your order.",
      rows,
    }
  }

  if (input.waiter.stage === "delivery_rate") {
    const activeRates = input.delivery.providers.flatMap((provider) =>
      provider.rates.map((rate) => ({ provider, rate }))
    )
    const rows: BotButtonSpec[][] =
      activeRates.length > 1
        ? activeRates.slice(0, 8).map((entry, idx) => {
            const fee = feeWithThreshold(
              subtotalMinor,
              entry.rate.feeMinor,
              entry.rate.freeShippingThresholdMinor ?? null
            )
            const feeStr =
              fee === 0 ? (km ? "ឥតគិតថ្លៃ" : "Free") : formatMinor(fee, currency)
            const name = km && entry.rate.nameKm ? entry.rate.nameKm : entry.rate.name
            return [{ text: `🛵 ${name} · ${feeStr}`, data: `w:rt:${idx}` }]
          })
        : input.delivery.zones.slice(0, 8).map((zone, idx) => {
            const fee = feeWithThreshold(
              subtotalMinor,
              zone.feeMinor,
              zone.freeShippingThresholdMinor ?? null
            )
            const feeStr =
              fee === 0 ? (km ? "ឥតគិតថ្លៃ" : "Free") : formatMinor(fee, currency)
            const name = km && zone.nameKm ? zone.nameKm : zone.name
            return [{ text: `📍 ${name} · ${feeStr}`, data: `w:zn:${idx}` }]
          })
    return {
      text: km
        ? "<b>📍 ជ្រើសរើសតំបន់ / សេវាដឹកជញ្ជូន</b>"
        : "<b>📍 Choose your delivery area / option</b>",
      rows,
    }
  }

  if (input.waiter.stage === "saved_contact") {
    const lines: string[] = [
      km
        ? "<b>👤 ប្រើព័ត៌មានទំនាក់ទំនងដែលបានរក្សាទុក?</b>"
        : "<b>👤 Use your saved details?</b>",
      "",
    ]
    if (input.customer.phone?.trim()) {
      lines.push(`📞 ${escapeHtml(input.customer.phone.trim())}`)
    }
    if (
      input.waiter.fulfillmentMode === "delivery" &&
      input.customer.defaultAddress?.trim()
    ) {
      lines.push(`📍 ${escapeHtml(input.customer.defaultAddress.trim())}`)
    }
    return {
      text: lines.join("\n"),
      rows: [
        [
          {
            text: km ? "✓ ប្រើព័ត៌មាននេះ" : "✓ Use Saved Info",
            data: "w:ct:use",
            style: "primary",
          },
          {
            text: km ? "✏️ កែប្រែថ្មី" : "✏️ Update",
            data: "w:ct:update",
          },
        ],
      ],
    }
  }

  if (input.waiter.stage === "contact_phone") {
    return {
      text: km
        ? "<b>📱 សូមផ្តល់លេខទូរស័ព្ទ</b>\nចុចប៊ូតុងចែករំលែកលេខទូរស័ព្ទខាងក្រោម ឬវាយលេខទូរស័ព្ទរបស់អ្នក។"
        : "<b>📱 Share your phone number</b>\nTap the button below to share your Telegram contact in 1 tap, or type your phone number.",
      rows: [],
      requestContact: true,
    }
  }

  return {
    text: km
      ? "<b>📍 អាសយដ្ឋានដឹកជញ្ជូន</b>\nចុចផ្ញើទីតាំង GPS ខាងក្រោម ឬវាយអាសយដ្ឋានរបស់អ្នក។"
      : "<b>📍 Delivery Address</b>\nTap below to share your Telegram location pin, or type your delivery address.",
    rows: [],
    requestLocation: true,
  }
}

export async function saveMiniAppDraftAndHandoff(input: {
  store: Store
  entitlement: { walletEnabled: boolean }
  customer: Customer
  items: ReadonlyArray<{ variantId: string; qty: number; note?: string }>
  postToken?: string
}): Promise<{ draftId: string | null; itemCount: number; stage: WaiterCheckoutState["stage"] }> {
  const cleanPostToken = input.postToken?.trim()
  const [catalog, delivery, tgContact, postAttribution] = await Promise.all([
    publicCatalog(input.store.id),
    getPublicStoreDelivery(input.store.id),
    findCustomerChannelContact(input.store.id, input.customer.id, "telegram"),
    cleanPostToken
      ? resolvePostTokenAttribution(input.store.id, cleanPostToken).catch(
          () => null
        )
      : Promise.resolve(null),
  ])

  if (cleanPostToken && postAttribution) {
    await recordPlannedPostVisit({
      storeId: input.store.id,
      token: cleanPostToken,
      visitorKey: `customer:${input.customer.id}`,
      customerId: input.customer.id,
    }).catch(() => undefined)
  }

  const normalizedEntries: CartEntry[] = input.items.map((i) => ({
    variantId: i.variantId,
    qty: Math.min(99, Math.max(1, i.qty)),
    ...(i.note?.trim() ? { note: i.note.trim().slice(0, 240) } : {}),
  }))
  const lines = resolveLinesFromCatalog(catalog, normalizedEntries)
  if (lines.length === 0) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "No valid available products in cart"
    )
  }

  // Soft availability check (never locks stock during draft!)
  for (const line of lines) {
    const found = findVariantInCatalog(catalog, line.variantId)
    if (!found) continue
    if (
      found.product.fulfillmentType !== "service" &&
      found.variant.availableQty < line.qty
    ) {
      throw new AppError(
        ERROR_CODES.INSUFFICIENT_STOCK,
        409,
        `Only ${found.variant.availableQty} left for ${found.product.name}`
      )
    }
  }

  const chatId = tgContact ? Number(tgContact.externalUserId) : Number.NaN
  const screen = Number.isSafeInteger(chatId)
    ? await readScreen(input.store.id, chatId)
    : null
  const subtotalMinor = lines.reduce((s, l) => s + l.lineTotalMinor, 0)
  const kind = classifyCartFulfillment(lines)
  const initialMode: "delivery" | "pickup" | "digital" =
    kind === "physical" ? "delivery" : "digital"
  const deliveryChoice = resolveDeliveryChoiceForWaiter(
    delivery,
    subtotalMinor,
    null,
    null
  )

  const draftId = await persistOrderDraftRecord({
    store: input.store,
    customer: input.customer,
    lines,
    fulfillmentMode: initialMode,
    deliveryFeeMinor:
      initialMode === "delivery" ? deliveryChoice.deliveryFeeMinor : 0,
    existingDraftId: screen?.waiter?.draftId ?? null,
    plannedPostId: postAttribution?.plannedPostId ?? null,
  })

  const baseWaiter: WaiterCheckoutState = {
    stage: "fulfillment_mode",
    draftId,
    items: normalizedEntries,
    upsellChecked: false,
    offeredVariantId: null,
    fulfillmentMode: initialMode,
    deliveryRateId: null,
    deliveryZoneId: null,
    phone: screen?.waiter?.phone ?? null,
    address: screen?.waiter?.address ?? null,
    latitude: screen?.waiter?.latitude ?? null,
    longitude: screen?.waiter?.longitude ?? null,
    updatedAt: Date.now(),
  }

  const nextWaiter = await resolveNextStageFromCart({
    store: input.store,
    customer: input.customer,
    lines,
    catalog,
    delivery,
    waiter: baseWaiter,
  })

  if (Number.isSafeInteger(chatId)) {
    await patchScreen(
      input.store.id,
      chatId,
      {
        started: true,
        cart: normalizedEntries,
        waiter: nextWaiter,
      },
      screen ?? undefined
    )

    const locale = resolveBotLocale(
      input.store.botUiConfigJson,
      screen,
      input.customer.languageCode
    )
    const cartCardHtml = formatWaiterCartSummaryHtml({
      storeName: input.store.name,
      lines,
      subtotalMinor,
      currency: input.store.currency as Currency,
      locale,
    })
    const compactCartCardHtml = formatWaiterCartSummaryHtml({
      storeName: input.store.name,
      lines,
      subtotalMinor,
      currency: input.store.currency as Currency,
      locale,
      compact: { maxItems: 5, maxTitleChars: 64 },
    })

    const [handoffPhoto, stepPayload] = await Promise.all([
      resolveCartHandoffPhoto(
        lines.map((l) => l.imageUrl),
        {
          getCachedPhotoId: (cacheKey) =>
            getCachedTelegramPhotoId(input.store.id, cacheKey),
        }
      ),
      nextWaiter.stage === "payment_lock"
        ? (async () => {
            const delivInfo =
              nextWaiter.fulfillmentMode === "delivery"
                ? resolveDeliveryChoiceForWaiter(
                    delivery,
                    subtotalMinor,
                    nextWaiter.deliveryRateId,
                    nextWaiter.deliveryZoneId
                  )
                : { deliveryFeeMinor: 0, courierPayableFeeMinor: 0 }
            const totalMinor = subtotalMinor + delivInfo.deliveryFeeMinor
            const payment = await buildPaymentLock({
              store: input.store,
              entitlement: input.entitlement,
              customer: input.customer,
              lines,
              waiter: nextWaiter,
              delivery,
              subtotalMinor,
              totalMinor,
              locale,
            })
            const summaryInput = {
              storeName: input.store.name,
              lines,
              subtotalMinor,
              deliveryFeeMinor: delivInfo.deliveryFeeMinor,
              courierPayableFeeMinor: delivInfo.courierPayableFeeMinor,
              totalMinor,
              currency: input.store.currency as Currency,
              fulfillmentMode: nextWaiter.fulfillmentMode,
              phone: nextWaiter.phone,
              address: nextWaiter.address,
              locale,
            }
            const summaryText = formatWaiterLockedSummaryHtml(summaryInput)
            const compactSummaryText = formatWaiterLockedSummaryHtml({
              ...summaryInput,
              compact: { maxItems: 5, maxTitleChars: 64 },
            })
            return {
              text: `${summaryText}${payment.note}`,
              compactText: `${compactSummaryText}${payment.note}`,
              rows: payment.rows,
            }
          })()
        : Promise.resolve({
            ...buildStepPromptSpec({
              store: input.store,
              customer: input.customer,
              lines,
              catalog,
              delivery,
              waiter: nextWaiter,
              locale,
            }),
            compactText: undefined,
          }),
    ])

    const composed = composeWaiterHandoffMessage({
      stage: nextWaiter.stage,
      cartSummaryHtml: cartCardHtml,
      compactCartSummaryHtml: compactCartCardHtml,
      stepTextHtml: stepPayload.text,
      compactStepTextHtml: stepPayload.compactText,
      hasPhoto: Boolean(handoffPhoto),
    })

    const replyRows =
      stepPayload.rows.length > 0
        ? stepPayload.rows.map((row) =>
            row.map((b) =>
              b.webAppUrl
                ? { text: b.text, webAppUrl: b.webAppUrl, style: b.style }
                : { text: b.text, callbackData: b.data ?? "q:noop", style: b.style }
            )
          )
        : undefined

    const handoffJob: TelegramOutboundJob =
      composed.kind === "photo" && handoffPhoto
        ? {
            groupKey: input.store.id,
            storeId: input.store.id,
            chatId,
            kind: "photo",
            ...(handoffPhoto.kind === "file_id"
              ? { photoFileId: handoffPhoto.photoFileId }
              : handoffPhoto.kind === "url"
                ? {
                    photoUrl: handoffPhoto.photoUrl,
                    photoCacheUrl: handoffPhoto.photoCacheUrl,
                  }
                : {
                    photoBase64: handoffPhoto.photoBase64,
                    ...(handoffPhoto.photoCacheUrl
                      ? { photoCacheUrl: handoffPhoto.photoCacheUrl }
                      : {}),
                  }),
            text: composed.text,
            parseMode: "HTML",
            ...(replyRows ? { replyRows } : {}),
          }
        : {
            groupKey: input.store.id,
            storeId: input.store.id,
            chatId,
            kind: "text",
            text: composed.text,
            parseMode: "HTML",
            ...(replyRows ? { replyRows } : {}),
          }

    await enqueueTelegram(handoffJob).catch(() => undefined)
  }

  return {
    draftId,
    itemCount: lines.reduce((s, l) => s + l.qty, 0),
    stage: nextWaiter.stage,
  }
}

export async function showCleanGreetingOrResume(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer | null,
  screen?: BotScreen,
  options?: { forceMainMenu?: boolean; locale?: BotLanguage }
): Promise<void> {
  const { store } = botCtx
  const chatId = ctx.chat?.id
  const nextScreen = chatId
    ? await patchScreen(
        store.id,
        chatId,
        {
          started: true,
          awaitingSearch: false,
          awaitingTopupAmount: false,
          searchQuery: null,
        },
        screen
      )
    : screen ?? null

  const locale =
    options?.locale ??
    resolveBotLocale(
      store.botUiConfigJson,
      nextScreen,
      customer?.languageCode ?? ctx.from?.language_code
    )
  const km = locale === "km"

  // Step 1 Active Checkout Guard: prompt Continue Order vs Main Menu instead of wiping cart!
  const hasActiveWaiter = Boolean(nextScreen?.waiter && nextScreen.waiter.items.length > 0)
  const cartQty = nextScreen ? totalCartQty(nextScreen.cart) : 0
  if (!options?.forceMainMenu && (hasActiveWaiter || cartQty > 0)) {
    const qty = hasActiveWaiter
      ? nextScreen!.waiter!.items.reduce((s, i) => s + i.qty, 0)
      : cartQty
    const text = km
      ? `<b>👋 សូមស្វាគមន៍ត្រឡប់មកកាន់ ${escapeHtml(store.name)}</b>\nអ្នកមានការកម្មង់មិនទាន់បញ្ចប់ (${qty} មុខ)។ ចង់បន្តការកម្មង់ ឬទៅម៉ឺនុយដើម?`
      : `<b>👋 Welcome back to ${escapeHtml(store.name)}</b>\nYou have an active checkout (${qty} item${qty > 1 ? "s" : ""}). Continue your order or open the main menu?`
    await renderText(
      ctx,
      text,
      inlineRows(
        [
          [
            {
              text: km ? "▶️ បន្តការកម្មង់" : "▶️ Continue Order",
              data: hasActiveWaiter ? "w:resume" : "m:cart",
              style: "primary",
            },
          ],
          [
            {
              text: km ? "🏠 ម៉ឺនុយដើម" : "🏠 Main Menu",
              data: "w:main",
            },
          ],
        ],
        { config: store.botUiConfigJson }
      )
    )
    return
  }

  // Clean column greeting buttons: View menu (Mini App only), Track My Order, Talk to Team
  const miniAppUrl = miniAppUrlForStore(store.slug)
  const rows: BotButtonSpec[][] = []
  if (miniAppUrl.startsWith("https://")) {
    rows.push([
      {
        text: km ? "📋 មើលម៉ឺនុយ" : "📋 View menu",
        webAppUrl: miniAppUrl,
        style: "primary",
      },
    ])
  }
  rows.push(
    [{ text: km ? "📦 តាមដានការកម្មង់" : "📦 Track My Order", data: "m:orders" }],
    [{ text: km ? "💬 ជជែកជាមួយបុគ្គលិក" : "💬 Talk to Team", data: "m:support" }]
  )
  if (store.botUiConfigJson.language === "both") {
    rows.push([
      {
        text: km ? "🌐 English / ខ្មែរ" : "🌐 EN / ខ្មែរ",
        data: "m:language",
      },
    ])
  }

  const heading = `<b>${escapeHtml(store.name)}</b>`
  const welcome = escapeHtml(welcomeText(store.botUiConfigJson, locale))
  await renderText(
    ctx,
    `${heading}\n${welcome}`,
    inlineRows(rows, { config: store.botUiConfigJson })
  )
}

function isCallbackPhotoMessage(ctx: Context): boolean {
  const msg = ctx.callbackQuery?.message
  return Boolean(msg && "photo" in msg && Array.isArray(msg.photo) && msg.photo.length > 0)
}

async function clearCallbackInlineButtons(ctx: Context): Promise<void> {
  if (!ctx.callbackQuery?.message) return
  await ctx
    .editMessageReplyMarkup({ reply_markup: undefined })
    .catch(() => undefined)
}

export async function renderCurrentWaiterStep(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  waiter: WaiterCheckoutState,
  screen: BotScreen,
  inPlace = Boolean(ctx.callbackQuery)
): Promise<void> {
  const { store, entitlement } = botCtx
  const fromPhoto = isCallbackPhotoMessage(ctx)
  const effectiveInPlace = inPlace && !fromPhoto
  const locale = resolveBotLocale(
    store.botUiConfigJson,
    screen,
    customer.languageCode ?? ctx.from?.language_code
  )
  const [catalog, delivery] = await Promise.all([
    publicCatalog(store.id),
    getPublicStoreDelivery(store.id),
  ])
  const lines = resolveLinesFromCatalog(catalog, waiter.items)
  if (lines.length === 0) {
    if (ctx.chat?.id) {
      await patchScreen(store.id, ctx.chat.id, { waiter: null, cart: [] }, screen)
    }
    await showCleanGreetingOrResume(ctx, botCtx, customer, screen, {
      forceMainMenu: true,
    })
    return
  }

  const subtotalMinor = lines.reduce((s, l) => s + l.lineTotalMinor, 0)
  if (waiter.stage === "payment_lock") {
    const delivInfo =
      waiter.fulfillmentMode === "delivery"
        ? resolveDeliveryChoiceForWaiter(
            delivery,
            subtotalMinor,
            waiter.deliveryRateId,
            waiter.deliveryZoneId
          )
        : { deliveryFeeMinor: 0, courierPayableFeeMinor: 0 }
    const totalMinor = subtotalMinor + delivInfo.deliveryFeeMinor
    const payment = await buildPaymentLock({
      store,
      entitlement,
      customer,
      lines,
      waiter,
      delivery,
      subtotalMinor,
      totalMinor,
      locale,
    })
    const html = formatWaiterLockedSummaryHtml({
      storeName: store.name,
      lines,
      subtotalMinor,
      deliveryFeeMinor: delivInfo.deliveryFeeMinor,
      courierPayableFeeMinor: delivInfo.courierPayableFeeMinor,
      totalMinor,
      currency: store.currency as Currency,
      fulfillmentMode: waiter.fulfillmentMode,
      phone: waiter.phone,
      address: waiter.address,
      locale,
    })
    if (fromPhoto) {
      await clearCallbackInlineButtons(ctx)
    }
    await renderText(
      ctx,
      `${html}${payment.note}`,
      inlineRows(payment.rows, { config: store.botUiConfigJson }),
      { inPlace: effectiveInPlace }
    )
    return
  }

  const spec = buildStepPromptSpec({
    store,
    customer,
    lines,
    catalog,
    delivery,
    waiter,
    locale,
  })
  if (spec.requestContact) {
    await clearCallbackInlineButtons(ctx)
    const kb = new Keyboard()
      .requestContact(
        locale === "km" ? "📱 ចែករំលែកលេខទូរស័ព្ទ" : "📱 Share Phone Number"
      )
      .resized()
      .oneTime()
    await ctx.reply(spec.text, { parse_mode: "HTML", reply_markup: kb })
    return
  }
  if (spec.requestLocation) {
    await clearCallbackInlineButtons(ctx)
    const kb = new Keyboard()
      .requestLocation(
        locale === "km" ? "📍 ផ្ញើទីតាំង GPS" : "📍 Share Location Pin"
      )
      .resized()
      .oneTime()
    await ctx.reply(spec.text, { parse_mode: "HTML", reply_markup: kb })
    return
  }

  if (fromPhoto) {
    await clearCallbackInlineButtons(ctx)
  }
  await renderText(
    ctx,
    spec.text,
    inlineRows(spec.rows, { config: store.botUiConfigJson }),
    { inPlace: effectiveInPlace }
  )
}

/** Moves the chat cart into the chat checkout, which can take COD orders. */
export async function startCartInChatCheckout(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  screen: BotScreen
): Promise<void> {
  const chatId = ctx.chat?.id
  if (!chatId) return
  const { store } = botCtx
  const [catalog, delivery] = await Promise.all([
    publicCatalog(store.id),
    getPublicStoreDelivery(store.id),
  ])
  const lines = resolveLinesFromCatalog(catalog, screen.cart)
  const waiter = await resolveNextStageFromCart({
    store,
    customer,
    lines,
    catalog,
    delivery,
    waiter: {
      stage: "fulfillment_mode",
      draftId: null,
      items: screen.cart,
      upsellChecked: false,
      offeredVariantId: null,
      fulfillmentMode:
        classifyCartFulfillment(lines) === "physical" ? "delivery" : "digital",
      deliveryRateId: null,
      deliveryZoneId: null,
      phone: null,
      address: null,
      latitude: null,
      longitude: null,
      updatedAt: Date.now(),
    },
  })
  const updated = await patchScreen(store.id, chatId, { waiter }, screen)
  await renderCurrentWaiterStep(ctx, botCtx, customer, waiter, updated)
}

export async function handleWaiterCallback(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  data: string,
  screen: BotScreen,
  answerOnce: (
    options?: Parameters<Context["answerCallbackQuery"]>[0]
  ) => Promise<boolean>
): Promise<boolean> {
  if (!data.startsWith("w:")) return false
  const chatId = ctx.chat?.id
  if (!chatId) return true
  const { store, entitlement } = botCtx

  if (data === "w:main") {
    if (!(await answerOnce())) return true
    await showCleanGreetingOrResume(ctx, botCtx, customer, screen, {
      forceMainMenu: true,
    })
    return true
  }

  const waiter = screen.waiter
  if (!waiter || waiter.items.length === 0) {
    await answerOnce({ text: "Your checkout session expired." })
    await showCleanGreetingOrResume(ctx, botCtx, customer, screen, {
      forceMainMenu: true,
    })
    return true
  }

  if (data === "w:resume") {
    if (!(await answerOnce())) return true
    await renderCurrentWaiterStep(ctx, botCtx, customer, waiter, screen)
    return true
  }

  const [catalog, delivery] = await Promise.all([
    publicCatalog(store.id),
    getPublicStoreDelivery(store.id),
  ])

  if (data === "w:up:yes" || data === "w:up:no") {
    if (!(await answerOnce())) return true
    const nextItems = [...waiter.items]
    if (data === "w:up:yes" && waiter.offeredVariantId) {
      const found = findVariantInCatalog(catalog, waiter.offeredVariantId)
      if (
        found &&
        (found.product.fulfillmentType === "service" ||
          found.variant.availableQty > 0)
      ) {
        nextItems.push({ variantId: found.variant.id, qty: 1 })
      }
    }
    const lines = resolveLinesFromCatalog(catalog, nextItems)
    const nextWaiter = await resolveNextStageFromCart({
      store,
      customer,
      lines,
      catalog,
      delivery,
      waiter: {
        ...waiter,
        items: nextItems,
        upsellChecked: true,
        offeredVariantId: null,
        stage: "fulfillment_mode",
      },
    })
    const updatedScreen = await patchScreen(
      store.id,
      chatId,
      { cart: nextItems, waiter: nextWaiter },
      screen
    )
    await renderCurrentWaiterStep(ctx, botCtx, customer, nextWaiter, updatedScreen)
    return true
  }

  if (data === "w:fm:delivery" || data === "w:fm:pickup") {
    if (!(await answerOnce())) return true
    const mode = data === "w:fm:pickup" ? "pickup" : "delivery"
    const lines = resolveLinesFromCatalog(catalog, waiter.items)
    const activeRates = delivery.providers.flatMap((p) => p.rates)
    const hasMultiChoices =
      mode === "delivery" &&
      (activeRates.length > 1 || (activeRates.length === 0 && delivery.zones.length > 1))

    let nextWaiter: WaiterCheckoutState
    if (hasMultiChoices) {
      nextWaiter = {
        ...waiter,
        fulfillmentMode: "delivery",
        stage: "delivery_rate",
        updatedAt: Date.now(),
      }
    } else {
      nextWaiter = await resolveNextStageFromCart({
        store,
        customer,
        lines,
        catalog,
        delivery,
        waiter: {
          ...waiter,
          fulfillmentMode: mode,
          stage: "saved_contact",
        },
      })
    }
    const updatedScreen = await patchScreen(
      store.id,
      chatId,
      { waiter: nextWaiter },
      screen
    )
    await renderCurrentWaiterStep(ctx, botCtx, customer, nextWaiter, updatedScreen)
    return true
  }

  if (data.startsWith("w:rt:") || data.startsWith("w:zn:")) {
    if (!(await answerOnce())) return true
    const idx = Number.parseInt(data.slice(5), 10)
    const activeRates = delivery.providers.flatMap((p) => p.rates)
    const pickedRate = data.startsWith("w:rt:") ? activeRates[idx] : undefined
    const pickedZone = data.startsWith("w:zn:") ? delivery.zones[idx] : undefined
    const lines = resolveLinesFromCatalog(catalog, waiter.items)
    const nextWaiter = await resolveNextStageFromCart({
      store,
      customer,
      lines,
      catalog,
      delivery,
      waiter: {
        ...waiter,
        fulfillmentMode: "delivery",
        deliveryRateId: pickedRate?.id ?? null,
        deliveryZoneId: pickedRate?.zoneId ?? pickedZone?.id ?? null,
        stage: "saved_contact",
      },
    })
    const updatedScreen = await patchScreen(
      store.id,
      chatId,
      { waiter: nextWaiter },
      screen
    )
    await renderCurrentWaiterStep(ctx, botCtx, customer, nextWaiter, updatedScreen)
    return true
  }

  if (data === "w:ct:use" || data === "w:ct:update") {
    if (!(await answerOnce())) return true
    const lines = resolveLinesFromCatalog(catalog, waiter.items)
    const nextWaiter = await resolveNextStageFromCart({
      store,
      customer,
      lines,
      catalog,
      delivery,
      waiter:
        data === "w:ct:use"
          ? {
              ...waiter,
              phone: customer.phone?.trim() || waiter.phone,
              address:
                waiter.fulfillmentMode === "delivery"
                  ? customer.defaultAddress?.trim() || waiter.address
                  : null,
              stage: "payment_lock",
            }
          : {
              ...waiter,
              phone: null,
              address: null,
              latitude: null,
              longitude: null,
              stage: "contact_phone",
            },
    })
    const updatedScreen = await patchScreen(
      store.id,
      chatId,
      { waiter: nextWaiter },
      screen
    )
    await renderCurrentWaiterStep(ctx, botCtx, customer, nextWaiter, updatedScreen)
    return true
  }

  if (data === "w:cancel") {
    if (!(await answerOnce())) return true
    if (waiter.draftId) {
      await cancelOrderDraft({
        storeId: store.id,
        draftId: waiter.draftId,
      }).catch(() => undefined)
    }
    const updatedScreen = await patchScreen(
      store.id,
      chatId,
      { waiter: null, cart: [] },
      screen
    )
    const locale = resolveBotLocale(
      store.botUiConfigJson,
      updatedScreen,
      customer.languageCode
    )
    const fromPhoto = isCallbackPhotoMessage(ctx)
    if (fromPhoto) {
      await clearCallbackInlineButtons(ctx)
    }
    await renderText(
      ctx,
      locale === "km"
        ? "✖ ការកម្មង់ត្រូវបានបោះបង់។ អ្នកអាចចាប់ផ្តើមថ្មីពេលណាក៏បាន!"
        : "✖ Checkout cancelled. No stock was reserved.",
      inlineRows(
        [
          [
            {
              text: locale === "km" ? "🏠 ម៉ឺនុយដើម" : "🏠 Main Menu",
              data: "w:main",
            },
          ],
        ],
        { config: store.botUiConfigJson }
      ),
      { inPlace: !fromPhoto }
    )
    return true
  }

  if (
    data === "w:pay:khqr_direct" ||
    data === "w:pay:cod" ||
    data === "w:pay:wallet"
  ) {
    const paymentMethod = data.slice("w:pay:".length) as
      | "khqr_direct"
      | "cod"
      | "wallet"
    const lines = resolveLinesFromCatalog(catalog, waiter.items)
    if (
      paymentMethod === "khqr_direct" &&
      isDigitalKeyKhqrBlocked({
        paymentMethod,
        fulfillmentTypes: lines.map((l) => l.fulfillmentType),
        channel: "telegram_bot",
        allowTelegramDigitalKhqr: env.ALLOW_TELEGRAM_DIGITAL_KHQR,
      })
    ) {
      await answerOnce({
        text: DIGITAL_KEY_TELEGRAM_KHQR_BLOCKED_MESSAGE.slice(0, 180),
        show_alert: true,
      })
      return true
    }

    await answerOnce({
      text:
        paymentMethod === "cod"
          ? "Confirming COD order..."
          : paymentMethod === "wallet"
            ? "Processing wallet payment..."
            : "Generating KHQR...",
    })
    await sendActionHint(
      ctx,
      paymentMethod === "khqr_direct" ? "upload_photo" : "typing"
    )

    const order = await createCheckout({
      store,
      entitlement,
      customer,
      items: waiter.items.map((item) => ({
        variantId: item.variantId,
        qty: item.qty,
        note: item.note,
      })),
      paymentMethod,
      fulfillmentMode:
        waiter.fulfillmentMode === "pickup" ? "pickup" : "delivery",
      deliveryRateId: waiter.deliveryRateId,
      deliveryZoneId: waiter.deliveryZoneId,
      phone: waiter.phone ?? undefined,
      address:
        waiter.fulfillmentMode === "delivery"
          ? (waiter.address ?? undefined)
          : undefined,
      channel: "telegram_bot",
    })

    if (waiter.draftId) {
      await db
        .update(orderDrafts)
        .set({
          status: "confirmed",
          confirmedOrderId: order.id,
          confirmedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(orderDrafts.id, waiter.draftId),
            eq(orderDrafts.storeId, store.id)
          )
        )
        .catch(() => undefined)
    }

    const clearedScreen = await patchScreen(
      store.id,
      chatId,
      { waiter: null, cart: [] },
      screen
    )
    const locale = resolveBotLocale(
      store.botUiConfigJson,
      clearedScreen,
      customer.languageCode
    )
    const km = locale === "km"

    const fromPhoto = isCallbackPhotoMessage(ctx)
    if (paymentMethod === "cod") {
      if (fromPhoto) await clearCallbackInlineButtons(ctx)
      const text = km
        ? `<b>✅ បានបញ្ជាក់ការកម្មង់ (#${escapeHtml(order.orderNumber)})</b>\nវិធីបង់ប្រាក់៖ ពេលទំនិញទៅដល់ (${escapeHtml(order.totalLabel)})\nហាងបានទទួលការកម្មង់របស់អ្នកហើយ យើងនឹងជូនដំណឹងរាល់ដំណាក់កាល!`
        : `<b>✅ Order Confirmed (#${escapeHtml(order.orderNumber)})</b>\nPayment: Cash on Delivery (<b>${escapeHtml(order.totalLabel)}</b>)\nThe store has been notified and will send live status updates here.`
      await renderText(
        ctx,
        text,
        inlineRows(
          [
            [{ text: km ? "📦 តាមដានការកម្មង់" : "📦 Track My Order", data: "m:orders" }],
            [{ text: km ? "🏠 ម៉ឺនុយដើម" : "🏠 Main Menu", data: "w:main" }],
          ],
          { config: store.botUiConfigJson }
        ),
        { inPlace: !fromPhoto }
      )
      return true
    }

    if (paymentMethod === "wallet") {
      if (fromPhoto) await clearCallbackInlineButtons(ctx)
      const text = km
        ? `<b>✅ បង់ប្រាក់ជោគជ័យតាមកាបូប (#${escapeHtml(order.orderNumber)})</b>\nសរុប៖ <b>${escapeHtml(order.totalLabel)}</b>`
        : `<b>✅ Order Paid via Wallet (#${escapeHtml(order.orderNumber)})</b>\nTotal: <b>${escapeHtml(order.totalLabel)}</b>`
      await renderText(
        ctx,
        text,
        inlineRows(
          [
            [{ text: km ? "📦 តាមដានការកម្មង់" : "📦 Track My Order", data: "m:orders" }],
            [{ text: km ? "🏠 ម៉ឺនុយដើម" : "🏠 Main Menu", data: "w:main" }],
          ],
          { config: store.botUiConfigJson }
        ),
        { inPlace: !fromPhoto }
      )
      return true
    }

    if (fromPhoto) await clearCallbackInlineButtons(ctx)

    // KHQR pending_payment
    const isStaticQr =
      Boolean(order.qrBankName) ||
      (store.paymentConfigJson.mode === "static_qr" &&
        Boolean(store.paymentConfigJson.staticQrImageUrl?.trim()))
    const supportTag = formatSupportTag(store.supportHandle)
    const captionLines = [
      km
        ? `<b>💳 ស្កេន KHQR ដើម្បីបង់ប្រាក់ · ${escapeHtml(order.totalLabel)}</b>`
        : `<b>💳 Pay by KHQR · ${escapeHtml(order.totalLabel)}</b>`,
      `Order: <code>${escapeHtml(order.orderNumber)}</code>`,
      "",
      km
        ? "1. ស្កេន QR នេះជាមួយកម្មវិធីធនាគារ ឬ Bakong របស់អ្នក។"
        : "1. Scan this QR in Bakong or your banking app.",
      km
        ? "2. ប្រព័ន្ធនឹងបញ្ជាក់ស្វ័យប្រវត្តិ ឬផ្ញើរូបវិក្កយបត្រនៅទីនេះ។"
        : "2. Auto-confirms via Bakong, or send your transfer slip photo in this chat.",
      ...(supportTag ? ["", `💬 ${escapeHtml(supportTag)}`] : []),
    ]
    const qrRows: BotButtonSpec[][] = [
      [{ text: km ? "📎 ផ្ញើរូបវិក្កយបត្រ" : "📎 Send transfer slip", data: `s:${order.id}` }],
      ...(!isStaticQr
        ? [[{ text: km ? "🔄 ពិនិត្យការបង់ប្រាក់" : "🔄 Check payment", data: `c:${order.id}` }]]
        : []),
      [
        { text: km ? "✖ បោះបង់" : "✖ Cancel order", data: `x:${order.id}` },
        BACK_TO_MENU[0]!,
      ],
    ]
    await sendQr(
      ctx,
      store.id,
      order.khqrImageUrl,
      order.khqrString,
      qrRows,
      captionLines.join("\n"),
      clearedScreen
    )
    return true
  }

  return false
}

export async function handleWaiterPhoneCapture(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  rawPhone: string,
  screen: BotScreen
): Promise<boolean> {
  if (screen.waiter?.stage !== "contact_phone" || !ctx.chat?.id) return false
  const phone = normalizePhoneInput(rawPhone)
  const locale = resolveBotLocale(
    botCtx.store.botUiConfigJson,
    screen,
    customer.languageCode
  )
  if (!phone) {
    await ctx.reply(
      locale === "km"
        ? "សូមបញ្ចូលលេខទូរស័ព្ទឱ្យបានត្រឹមត្រូវ (យ៉ាងតិច ៧ ខ្ទង់)។"
        : "Please enter a valid phone number (at least 7 digits), or tap Share Phone Number."
    )
    return true
  }

  await db
    .update(customers)
    .set({ phone, updatedAt: new Date() })
    .where(and(eq(customers.id, customer.id), eq(customers.storeId, botCtx.store.id)))
    .catch(() => undefined)

  const [catalog, delivery] = await Promise.all([
    publicCatalog(botCtx.store.id),
    getPublicStoreDelivery(botCtx.store.id),
  ])
  const lines = resolveLinesFromCatalog(catalog, screen.waiter.items)
  const nextWaiter = await resolveNextStageFromCart({
    store: botCtx.store,
    customer: { ...customer, phone },
    lines,
    catalog,
    delivery,
    waiter: { ...screen.waiter, phone, stage: "contact_address" },
  })
  const updatedScreen = await patchScreen(
    botCtx.store.id,
    ctx.chat.id,
    { waiter: nextWaiter },
    screen
  )
  await ctx.reply(
    locale === "km" ? `✓ បានរក្សាទុកលេខទូរស័ព្ទ៖ ${phone}` : `✓ Phone saved: ${phone}`,
    { reply_markup: { remove_keyboard: true } }
  )
  await renderCurrentWaiterStep(
    ctx,
    botCtx,
    { ...customer, phone },
    nextWaiter,
    updatedScreen
  )
  return true
}

export async function handleWaiterAddressCapture(
  ctx: Context,
  botCtx: BotStoreContext,
  customer: Customer,
  input: { address: string; latitude?: number; longitude?: number },
  screen: BotScreen
): Promise<boolean> {
  if (screen.waiter?.stage !== "contact_address" || !ctx.chat?.id) return false
  const address = input.address.trim().slice(0, 300)
  const locale = resolveBotLocale(
    botCtx.store.botUiConfigJson,
    screen,
    customer.languageCode
  )
  if (address.length < 3) {
    await ctx.reply(
      locale === "km"
        ? "សូមវាយអាសយដ្ឋានឱ្យបានច្បាស់ ឬផ្ញើទីតាំង GPS។"
        : "Please type your delivery address or tap Share Location Pin."
    )
    return true
  }

  await db
    .update(customers)
    .set({ defaultAddress: address, updatedAt: new Date() })
    .where(and(eq(customers.id, customer.id), eq(customers.storeId, botCtx.store.id)))
    .catch(() => undefined)

  const nextWaiter: WaiterCheckoutState = {
    ...screen.waiter,
    address,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    stage: "payment_lock",
    updatedAt: Date.now(),
  }
  const updatedScreen = await patchScreen(
    botCtx.store.id,
    ctx.chat.id,
    { waiter: nextWaiter },
    screen
  )
  await ctx.reply(
    locale === "km" ? "✓ បានរក្សាទុកអាសយដ្ឋានដឹកជញ្ជូន" : "✓ Delivery address saved",
    { reply_markup: { remove_keyboard: true } }
  )
  await renderCurrentWaiterStep(
    ctx,
    botCtx,
    { ...customer, defaultAddress: address },
    nextWaiter,
    updatedScreen
  )
  return true
}
