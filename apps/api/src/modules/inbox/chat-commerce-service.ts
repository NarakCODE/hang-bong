import { randomBytes, randomInt, randomUUID } from "node:crypto"
import { and, asc, desc, eq, exists, ilike, inArray, or, sql } from "drizzle-orm"

import {
  ERROR_CODES,
  buildChannelProductCard,
  buildProductDeepLink,
  formatMinor,
  type ConfirmOrderDraftBody,
  type ConfirmPaymentRequestStaffBody,
  type CreateOrderDraftBody,
  type CreatePaymentRequestBody,
  type Currency,
  type InboxConversation,
  type InboxMessage,
  type InboxProductItem,
  type InboxProductSearchQuery,
  type OrderDraft,
  type PaymentRequest,
  type PaymentRequestListMeta,
  type PaymentRequestListQuery,
  type PaywayCheckoutResponse,
  type PaywayMethod,
  type PublicPaymentRequest,
  type RejectPaymentRequestStaffBody,
  type SendProductCardBody,
  type SubmitOrderPaymentProofBody,
  type TelegramOutboundJob,
  type UpdateOrderDraftBody,
} from "@hangbong/contracts"
import {
  ChatCommerceError,
  cancelOrderDraft,
  checkTransactionByMd5,
  confirmOrderDraftWithOrder,
  createOrderDraft,
  createOrderPaymentProof,
  createOutboundMessage,
  createOutboundMessageWithOutbox,
  createPaymentRequest,
  customerChatId,
  customers,
  deriveUnifiedOrderStatus,
  getActiveTelegramConnection,
  getDb,
  getPublicPaymentRequestByToken,
  getStoreConversation,
  getStoreOrderDraft,
  getStorePaymentRequest,
  getStorePaywayConfigDto,
  getStorePaywayCredentials,
  listConversationOrderDrafts,
  listStorePaymentRequests,
  markOutboxEventProcessed,
  markPaymentRequestReviewRequired,
  orderHasDigitalFulfillment,
  orderItems,
  orders,
  paymentRequests,
  paymentTransactions,
  productVariants,
  products,
  recordOutboxEventFailure,
  rejectPaymentRequestAtomically,
  resolveStoreQrAccount,
  storeBotTokenCiphertext,
  updateMessageDeliveryStatus,
  updateOrderDraft,
  verifyPaymentRequestAtomically,
  type OutboxEventDto,
  type ProductVariant,
} from "@hangbong/db"

import { enqueueOrderChannelSync } from "../../bot/channel.js"
import { getCachedTelegramPhotoId } from "../../bot/telegram-ui.js"
import { env } from "../../env.js"
import { likeContains } from "../../lib/cursor.js"
import { AppError, toAppError } from "../../lib/errors.js"
import { generateKhqr } from "../../lib/khqr.js"
import { renderKhqrCard, renderManualQrCard } from "../../lib/khqr-card.js"
import {
  resolveLocalMediaBuffer,
  resolveMediaUrlSync,
  uploadMedia,
  uploadPrivateMedia,
} from "../../lib/media.js"
import { publishStoreOrderEvent } from "../../lib/order-events.js"
import { publishInboxEvent } from "../../lib/ws-hub.js"
import { enqueueTelegram } from "../../queues.js"
import { invalidatePublicCatalog } from "../catalog/service.js"
import {
  resolveAuthorizedOutboundConnection,
  safeEnqueueChannelOutbound,
} from "../channels/service.js"
import { defaultChannelRegistry } from "../channels/registry.js"
import { calculateStoreDeliveryQuoteForOrder } from "../delivery/service.js"
import { initiatePaywayCheckout } from "../finance/service.js"
import { normalizeUploadedImage } from "../manual-qr/service.js"
import { emitStoreNotifications } from "../notifications/service.js"
import { isDigitalKeyKhqrBlocked, DIGITAL_KEY_TELEGRAM_KHQR_BLOCKED_MESSAGE } from "../orders/checkout-policy-pure.js"
import {
  createOrderFromDraftInTx,
  finalizeCreatedOrder,
} from "../orders/service.js"
import { loadStore } from "../stores/service.js"

import {
  buildProductCardPriceLabel,
  buildPublicPayUrl,
  canCheckTier2PaymentRequest,
  formatPaymentRequestTelegramHtml,
  resolveOrderDraftConfirmAction,
  resolveOrderDraftItems,
  resolvePaymentRequestAmounts,
  validateDraftCheckoutPolicy,
  type CatalogVariantLookupRow,
} from "./chat-commerce-pure.js"
import { normalizeEntryKitBotUsername } from "./handover-pure.js"

const db = getDb()
const MAX_INLINE_PHOTO_BASE64_LENGTH = 8_000_000

function mapChatCommerceError(error: unknown): never {
  if (error instanceof ChatCommerceError) {
    if (error.code === "NOT_FOUND") {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, error.message, error.details)
    }
    if (error.code === "CONFLICT") {
      throw new AppError(ERROR_CODES.CONFLICT, 409, error.message, error.details)
    }
    if (error.code === "VALIDATION_ERROR" || error.code === "BAD_REQUEST") {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        error.message,
        error.details
      )
    }
    throw new AppError(ERROR_CODES.INTERNAL, 500, error.message, error.details)
  }
  throw error
}

function presentPaymentRequest(pr: PaymentRequest): PaymentRequest {
  return {
    ...pr,
    khqrImageUrl: resolveMediaUrlSync(pr.khqrImageUrl),
  }
}

function presentPublicPaymentRequest(
  pr: PublicPaymentRequest
): PublicPaymentRequest {
  return {
    ...pr,
    khqrImageUrl: resolveMediaUrlSync(pr.khqrImageUrl),
    store: {
      ...pr.store,
      logoUrl: resolveMediaUrlSync(pr.store.logoUrl),
    },
  }
}

async function resolveOutboundPhotoPayload(
  storeId: string,
  rawUrl: string | null,
  resolvedUrl: string | null
): Promise<
  | {
      kind: "photo"
      photoFileId?: string
      photoUrl?: string
      photoBase64?: string
      photoCacheUrl?: string
    }
  | { kind: "text" }
> {
  if (!rawUrl && !resolvedUrl) return { kind: "text" }
  const cacheUrl = resolvedUrl ?? rawUrl
  if (cacheUrl) {
    const cachedFileId = await getCachedTelegramPhotoId(storeId, cacheUrl)
    if (cachedFileId) {
      return {
        kind: "photo",
        photoFileId: cachedFileId,
        photoCacheUrl: cacheUrl,
      }
    }
  }
  const local = await resolveLocalMediaBuffer(rawUrl ?? resolvedUrl)
  if (local) {
    const base64 = local.buffer.toString("base64")
    if (base64.length <= MAX_INLINE_PHOTO_BASE64_LENGTH) {
      return {
        kind: "photo",
        photoBase64: base64,
        ...(cacheUrl ? { photoCacheUrl: cacheUrl } : {}),
      }
    }
  }
  if (resolvedUrl && resolvedUrl.startsWith("https://")) {
    return {
      kind: "photo",
      photoUrl: resolvedUrl,
      photoCacheUrl: resolvedUrl,
    }
  }
  return { kind: "text" }
}

export async function searchInboxProducts(
  storeId: string,
  query: InboxProductSearchQuery
): Promise<InboxProductItem[]> {
  const [{ store }, activeTelegram] = await Promise.all([
    loadStore(storeId),
    getActiveTelegramConnection(storeId),
  ])
  const botUsername = normalizeEntryKitBotUsername(
    activeTelegram?.connection.handle ?? null
  )
  const trimmedSearch = query.search?.trim()
  const pattern = trimmedSearch ? likeContains(trimmedSearch) : null

  const searchFilter = pattern
    ? or(
        ilike(products.name, pattern),
        ilike(products.nameKm, pattern),
        exists(
          db
            .select({ one: sql`1` })
            .from(productVariants)
            .where(
              and(
                eq(productVariants.storeId, storeId),
                eq(productVariants.productId, products.id),
                ilike(productVariants.sku, pattern)
              )
            )
        )
      )
    : undefined

  const productRows = await db
    .select()
    .from(products)
    .where(
      and(
        eq(products.storeId, storeId),
        eq(products.active, true),
        searchFilter
      )
    )
    .orderBy(asc(products.name), asc(products.id))
    .limit(query.limit)

  if (productRows.length === 0) return []

  const variantRows = await db
    .select()
    .from(productVariants)
    .where(
      and(
        eq(productVariants.storeId, storeId),
        inArray(
          productVariants.productId,
          productRows.map((product) => product.id)
        )
      )
    )
    .orderBy(asc(productVariants.createdAt), asc(productVariants.id))

  const variantsByProduct = new Map<string, ProductVariant[]>()
  for (const variant of variantRows) {
    const list = variantsByProduct.get(variant.productId) ?? []
    list.push(variant)
    variantsByProduct.set(variant.productId, list)
  }

  return productRows.map((product) => {
    const pVariants = variantsByProduct.get(product.id) ?? []
    const mappedVariants = pVariants.map((variant) => ({
      id: variant.id,
      title: variant.title,
      sku: variant.sku,
      priceMinor: variant.priceMinor,
      currency: variant.currency,
      stockQty: variant.stockQty,
      reservedQty: variant.reservedQty,
      availableQty: Math.max(0, variant.stockQty - variant.reservedQty),
    }))
    const prices = mappedVariants.map((variant) => variant.priceMinor)
    const minPriceMinor = prices.length > 0 ? Math.min(...prices) : 0
    const maxPriceMinor = prices.length > 0 ? Math.max(...prices) : 0
    const totalAvailableQty = mappedVariants.reduce(
      (sum, variant) => sum + variant.availableQty,
      0
    )
    const rawImage = product.imageUrl ?? product.galleryUrlsJson?.[0] ?? null

    return {
      id: product.id,
      name: product.name,
      nameKm: product.nameKm,
      description: product.description,
      fulfillmentType: product.fulfillmentType,
      active: product.active,
      imageUrl: resolveMediaUrlSync(rawImage),
      currency: mappedVariants[0]?.currency ?? store.currency,
      minPriceMinor,
      maxPriceMinor,
      totalAvailableQty,
      deepLink: botUsername
        ? buildProductDeepLink(botUsername, product.id)
        : null,
      variants: mappedVariants,
    }
  })
}

export function resolveProductCardDeepLink(input: {
  channel: string
  botUsername: string | null
  productId: string
  storeSlug: string
  miniAppBaseUrl: string
}): string {
  if (input.channel === "telegram" && input.botUsername) {
    return buildProductDeepLink(input.botUsername, input.productId)
  }
  return `${input.miniAppBaseUrl}/s/${input.storeSlug}`
}

export async function sendInboxProductCard(
  storeId: string,
  conversationId: string,
  senderUserId: string,
  body: SendProductCardBody
): Promise<{ conversation: InboxConversation; message: InboxMessage }> {
  const { store } = await loadStore(storeId)
  const existingConv = await getStoreConversation({ storeId, conversationId })
  if (!existingConv) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }
  const adapterEnabled =
    existingConv.channel !== "telegram" ||
    env.OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED
  const authorizedConn = adapterEnabled
    ? await resolveAuthorizedOutboundConnection({
        store,
        conversation: existingConv,
        messageKind: "text",
        isProductCard: true,
      })
    : null

  const isTelegram = existingConv.channel === "telegram"
  const activeTelegram =
    isTelegram && !authorizedConn
      ? await getActiveTelegramConnection(storeId)
      : null
  const botUsername = isTelegram
    ? normalizeEntryKitBotUsername(
        authorizedConn?.connection.handle ??
          activeTelegram?.connection.handle ??
          null
      )
    : null
  if (isTelegram && !adapterEnabled && (!activeTelegram || !botUsername)) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Connect a Telegram bot before sending product cards"
    )
  }

  const [[product], variants] = await Promise.all([
    db
      .select()
      .from(products)
      .where(and(eq(products.id, body.productId), eq(products.storeId, storeId)))
      .limit(1),
    db
      .select()
      .from(productVariants)
      .where(
        and(
          eq(productVariants.productId, body.productId),
          eq(productVariants.storeId, storeId)
        )
      )
      .orderBy(asc(productVariants.createdAt), asc(productVariants.id)),
  ])

  if (!product) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Product not found")
  }

  const card =
    isTelegram && botUsername
      ? buildChannelProductCard({
          botUsername,
          productId: product.id,
          name: product.name,
          nameKm: product.nameKm,
          description: product.description,
          active: product.active,
          variants: variants.map((variant) => ({
            title: variant.title,
            priceMinor: variant.priceMinor,
            currency: variant.currency,
            availableQty: Math.max(0, variant.stockQty - variant.reservedQty),
          })),
        })
      : null

  const deepLink = resolveProductCardDeepLink({
    channel: existingConv.channel,
    botUsername,
    productId: product.id,
    storeSlug: store.slug,
    miniAppBaseUrl: env.MINI_APP_BASE_URL,
  })
  const rawPhotoUrl = product.imageUrl ?? product.galleryUrlsJson?.[0] ?? null
  const imageUrl = resolveMediaUrlSync(rawPhotoUrl)
  const priceLabel = buildProductCardPriceLabel(
    variants.map((variant) => ({
      priceMinor: variant.priceMinor,
      currency: variant.currency,
      availableQty: Math.max(0, variant.stockQty - variant.reservedQty),
    })),
    store.currency
  )
  const displayName =
    body.locale === "km" && product.nameKm.trim()
      ? product.nameKm.trim()
      : product.name.trim()

  if (adapterEnabled) {
    const created = await createOutboundMessageWithOutbox({
      storeId,
      conversationId,
      senderUserId,
      type: "product_card",
      body: `${displayName} · ${priceLabel}`,
      metadata: {
        productId: product.id,
        name: displayName,
        nameKm: product.nameKm,
        priceLabel,
        deepLink,
        imageUrl,
        rawPhotoUrl,
        ...(card ? { captionHtml: card.captionHtml } : {}),
        replyUrlButtons: [{ text: "View item", url: deepLink, iconKey: "catalog" as const }],
      },
    }).catch((error) => {
      if (error instanceof Error && error.name === "InboxError") {
        throw new AppError(ERROR_CODES.NOT_FOUND, 404, error.message)
      }
      throw error
    })

    await safeEnqueueChannelOutbound({
      outboxId: created.outbox.id,
      messageId: created.message.id,
      storeId,
      connectionId: created.outbox.connectionId,
      conversationId: created.conversation.id,
      provider: created.conversation.channel,
    })

    publishInboxEvent(storeId, {
      type: "inbox.message.created",
      storeId,
      conversationId: created.conversation.id,
      message: created.message,
    })
    publishInboxEvent(storeId, {
      type: "inbox.conversation.updated",
      storeId,
      conversation: created.conversation,
    })

    return {
      conversation: created.conversation,
      message: created.message,
    }
  }

  const created = await createOutboundMessage({
    storeId,
    conversationId,
    senderUserId,
    type: "product_card",
    body: `${displayName} · ${priceLabel}`,
    metadata: {
      productId: product.id,
      name: displayName,
      nameKm: product.nameKm,
      priceLabel,
      deepLink,
      imageUrl,
    },
  }).catch((error) => {
    if (error instanceof Error && error.name === "InboxError") {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, error.message)
    }
    throw error
  })

  const productCardChatId = Number(created.conversation.externalThreadId)
  if (!Number.isSafeInteger(productCardChatId)) {
    await updateMessageDeliveryStatus({
      storeId,
      messageId: created.message.id,
      deliveryStatus: "failed",
      deliveryError: "Conversation has no Telegram chat target",
    }).catch(() => undefined)
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Conversation does not support Telegram delivery"
    )
  }

  const photoPayload = await resolveOutboundPhotoPayload(
    storeId,
    rawPhotoUrl,
    imageUrl
  )

  const job: TelegramOutboundJob = {
    groupKey: storeId,
    storeId,
    chatId: productCardChatId,
    ...photoPayload,
    text: card?.captionHtml ?? `${displayName} · ${priceLabel}`,
    productId: product.id,
    inboxMessageId: created.message.id,
    conversationId: created.conversation.id,
    replyUrlButtons: [{ text: "View item", url: deepLink, iconKey: "catalog" as const }],
  }

  try {
    await enqueueTelegram(job)
  } catch (error) {
    await updateMessageDeliveryStatus({
      storeId,
      messageId: created.message.id,
      deliveryStatus: "failed",
      deliveryError: "Failed to queue product card for delivery",
    }).catch(() => undefined)
    throw error
  }

  publishInboxEvent(storeId, {
    type: "inbox.message.created",
    storeId,
    conversationId: created.conversation.id,
    message: created.message,
  })
  publishInboxEvent(storeId, {
    type: "inbox.conversation.updated",
    storeId,
    conversation: created.conversation,
  })

  return created
}

export async function listConversationOrderDraftsForInbox(
  storeId: string,
  conversationId: string
): Promise<OrderDraft[]> {
  const conv = await getStoreConversation({ storeId, conversationId })
  if (!conv) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }
  return listConversationOrderDrafts({ storeId, conversationId })
}

async function resolveDraftItemsForStore(input: {
  storeId: string
  storeCurrency: Currency
  requestedCurrency?: Currency
  items: CreateOrderDraftBody["items"]
}) {
  const catalogVariantIds = Array.from(
    new Set(
      input.items
        .filter((item) => item.kind === "catalog")
        .map((item) => item.variantId)
    )
  )

  const catalogLookup = new Map<string, CatalogVariantLookupRow>()
  if (catalogVariantIds.length > 0) {
    const rows = await db
      .select({
        variantId: productVariants.id,
        variantTitle: productVariants.title,
        priceMinor: productVariants.priceMinor,
        currency: productVariants.currency,
        productId: products.id,
        productName: products.name,
        productActive: products.active,
      })
      .from(productVariants)
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(
        and(
          eq(productVariants.storeId, input.storeId),
          eq(products.storeId, input.storeId),
          inArray(productVariants.id, catalogVariantIds)
        )
      )

    for (const row of rows) {
      catalogLookup.set(row.variantId, row)
    }
  }

  return resolveOrderDraftItems({
    storeCurrency: input.storeCurrency,
    requestedCurrency: input.requestedCurrency,
    items: input.items,
    catalogLookup,
  })
}

export async function createInboxOrderDraft(
  storeId: string,
  conversationId: string,
  createdByUserId: string,
  body: CreateOrderDraftBody,
  options?: { canOverrideDeliveryFee?: boolean }
): Promise<OrderDraft> {
  const [{ store }, conv, paywayCreds] = await Promise.all([
    loadStore(storeId),
    getStoreConversation({ storeId, conversationId }),
    getStorePaywayCredentials(storeId),
  ])
  if (!conv) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }

  const { currency, items } = await resolveDraftItemsForStore({
    storeId,
    storeCurrency: store.currency,
    requestedCurrency: body.currency,
    items: body.items,
  })
  const subtotalMinor = items.reduce((sum, item) => sum + item.lineTotalMinor, 0)
  const hasManualOverrideRequest = Boolean(
    body.freeShipping ||
      (body.manualDeliveryFeeMinor !== undefined &&
        body.manualDeliveryFeeMinor !== null)
  )
  const { quote } = await calculateStoreDeliveryQuoteForOrder(db, {
    storeId,
    orderCurrency: currency,
    subtotalMinor,
    usdToKhrRate: paywayCreds.usdToKhrRate,
    fulfillmentMode: body.fulfillmentMode,
    providerId: body.deliveryProviderId,
    rateId: body.deliveryRateId,
    zoneId: body.deliveryZoneId,
    useStoreDefaultRate:
      body.fulfillmentMode === "delivery" &&
      !body.deliveryRateId &&
      !body.deliveryZoneId &&
      !body.deliveryProviderId &&
      !hasManualOverrideRequest,
    staffOverride: hasManualOverrideRequest
      ? {
          freeShipping: body.freeShipping,
          manualFeeMinor: body.manualDeliveryFeeMinor,
          canOverridePermission: Boolean(options?.canOverrideDeliveryFee),
        }
      : null,
    expectedQuote: body.deliveryQuote,
  })

  try {
    return await createOrderDraft({
      storeId,
      conversationId,
      customerId: conv.customerId,
      createdByUserId,
      currency,
      items,
      deliveryFeeMinor: quote.chargedFeeMinor,
      courierPayableFeeMinor: quote.courierPayableFeeMinor,
      fulfillmentMode: quote.fulfillmentMode,
      deliveryProviderId: quote.providerId,
      deliveryRateId: quote.rateId,
      deliveryZoneId: quote.zoneId,
      deliveryRateVersion: quote.rateVersion,
      deliveryQuoteVersion: quote.quoteVersion,
      deliveryFeeCollectionMode: quote.feeCollectionMode,
      deliveryFeeSource: quote.feeSource,
      freeShippingOverride: Boolean(body.freeShipping),
      manualDeliveryFeeMinor: body.manualDeliveryFeeMinor ?? null,
      note: body.note ?? null,
    })
  } catch (error) {
    mapChatCommerceError(error)
  }
}

export async function updateInboxOrderDraft(
  storeId: string,
  draftId: string,
  body: UpdateOrderDraftBody,
  options?: { canOverrideDeliveryFee?: boolean }
): Promise<OrderDraft> {
  const [{ store }, existing, paywayCreds] = await Promise.all([
    loadStore(storeId),
    getStoreOrderDraft({ storeId, draftId }),
    getStorePaywayCredentials(storeId),
  ])
  if (!existing) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order draft not found")
  }

  const { currency, items } = await resolveDraftItemsForStore({
    storeId,
    storeCurrency: store.currency,
    requestedCurrency: body.currency ?? existing.currency,
    items: body.items,
  })
  const subtotalMinor = items.reduce((sum, item) => sum + item.lineTotalMinor, 0)
  const hasManualOverrideRequest = Boolean(
    body.freeShipping ||
      (body.manualDeliveryFeeMinor !== undefined &&
        body.manualDeliveryFeeMinor !== null)
  )
  const { quote } = await calculateStoreDeliveryQuoteForOrder(db, {
    storeId,
    orderCurrency: currency,
    subtotalMinor,
    usdToKhrRate: paywayCreds.usdToKhrRate,
    fulfillmentMode: body.fulfillmentMode,
    providerId: body.deliveryProviderId,
    rateId: body.deliveryRateId,
    zoneId: body.deliveryZoneId,
    useStoreDefaultRate:
      body.fulfillmentMode === "delivery" &&
      !body.deliveryRateId &&
      !body.deliveryZoneId &&
      !body.deliveryProviderId &&
      !hasManualOverrideRequest,
    staffOverride: hasManualOverrideRequest
      ? {
          freeShipping: body.freeShipping,
          manualFeeMinor: body.manualDeliveryFeeMinor,
          canOverridePermission: Boolean(options?.canOverrideDeliveryFee),
        }
      : null,
    expectedQuote: body.deliveryQuote,
  })

  try {
    const updated = await updateOrderDraft({
      storeId,
      draftId,
      currency,
      items,
      deliveryFeeMinor: quote.chargedFeeMinor,
      courierPayableFeeMinor: quote.courierPayableFeeMinor,
      fulfillmentMode: quote.fulfillmentMode,
      deliveryProviderId: quote.providerId,
      deliveryRateId: quote.rateId,
      deliveryZoneId: quote.zoneId,
      deliveryRateVersion: quote.rateVersion,
      deliveryQuoteVersion: quote.quoteVersion,
      deliveryFeeCollectionMode: quote.feeCollectionMode,
      deliveryFeeSource: quote.feeSource,
      freeShippingOverride: Boolean(body.freeShipping),
      manualDeliveryFeeMinor: body.manualDeliveryFeeMinor ?? null,
      note: body.note ?? null,
    })
    if (!updated) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order draft not found")
    }
    return updated
  } catch (error) {
    mapChatCommerceError(error)
  }
}

export async function cancelInboxOrderDraft(
  storeId: string,
  draftId: string
): Promise<OrderDraft> {
  try {
    const cancelled = await cancelOrderDraft({ storeId, draftId })
    if (!cancelled) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order draft not found")
    }
    return cancelled
  } catch (error) {
    mapChatCommerceError(error)
  }
}

export async function confirmInboxOrderDraft(
  storeId: string,
  draftId: string,
  confirmedByUserId: string,
  body: ConfirmOrderDraftBody,
  options?: { canOverrideDeliveryFee?: boolean }
): Promise<{
  draft: OrderDraft
  orderId: string
  alreadyConfirmed: boolean
}> {
  const existing = await getStoreOrderDraft({ storeId, draftId })
  if (!existing) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order draft not found")
  }

  const action = resolveOrderDraftConfirmAction(existing)
  if (action.action === "return_existing") {
    return {
      draft: existing,
      orderId: action.orderId,
      alreadyConfirmed: true,
    }
  }

  const [{ store, entitlement }, paywayCreds] = await Promise.all([
    loadStore(storeId),
    getStorePaywayCredentials(storeId),
  ])

  const catalogVariantIds = existing.items
    .filter(
      (item): item is OrderDraft["items"][number] & { variantId: string } =>
        item.kind === "catalog" && Boolean(item.variantId)
    )
    .map((item) => item.variantId)

  const fulfillmentTypes: Array<"physical" | "digital_key" | "service"> =
    existing.items.some((item) => item.kind === "custom") ? ["service"] : []

  if (catalogVariantIds.length > 0) {
    const rows = await db
      .select({ fulfillmentType: products.fulfillmentType })
      .from(productVariants)
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(
        and(
          eq(productVariants.storeId, storeId),
          inArray(productVariants.id, catalogVariantIds)
        )
      )
    fulfillmentTypes.push(...rows.map((row) => row.fulfillmentType))
  }

  const paywayConfigured = !(
    paywayCreds.environment === "production" &&
    (!paywayCreds.merchantId || !paywayCreds.apiKey)
  )

  validateDraftCheckoutPolicy({
    storeStatus: store.status,
    paymentMethod: body.paymentMethod,
    walletEnabled: entitlement.walletEnabled,
    paywayConfigured,
    paymentConfig: store.paymentConfigJson,
    fulfillmentTypes,
    allowTelegramDigitalKhqr: env.ALLOW_TELEGRAM_DIGITAL_KHQR,
  })

  let result: { draft: OrderDraft; orderId: string; alreadyConfirmed: boolean }
  try {
    result = await confirmOrderDraftWithOrder({
      storeId,
      draftId,
      confirmedByUserId,
      createOrderFn: async (tx, lockedDraft) =>
        createOrderFromDraftInTx(tx, {
          store,
          entitlement,
          draft: lockedDraft,
          paymentMethod: body.paymentMethod,
          fulfillmentMode: body.fulfillmentMode,
          deliveryProviderId: body.deliveryProviderId,
          deliveryRateId: body.deliveryRateId,
          deliveryZoneId: body.deliveryZoneId,
          freeShipping: body.freeShipping,
          manualDeliveryFeeMinor: body.manualDeliveryFeeMinor,
          deliveryQuote: body.deliveryQuote,
          canOverrideDeliveryFee: Boolean(options?.canOverrideDeliveryFee),
          exchangeRateKhr: paywayCreds.usdToKhrRate,
          phone: body.phone,
          address: body.address,
          note: body.note,
        }),
    })
  } catch (error) {
    mapChatCommerceError(error)
  }

  if (!result.alreadyConfirmed) {
    if (body.paymentMethod === "aba_payway") {
      await initiatePaywayCheckout(storeId, {
        orderId: result.orderId,
        paymentOption: "abapay_khqr",
        txType: "full",
      })
    }
    const [[order], [customer]] = await Promise.all([
      db
        .select()
        .from(orders)
        .where(and(eq(orders.id, result.orderId), eq(orders.storeId, storeId)))
        .limit(1),
      db
        .select()
        .from(customers)
        .where(
          and(
            eq(customers.id, result.draft.customerId),
            eq(customers.storeId, storeId)
          )
        )
        .limit(1),
    ])
    if (order && customer) {
      await finalizeCreatedOrder(store, order, customer)
    }
  }

  return result
}

export async function listInboxPaymentRequests(
  storeId: string,
  query: PaymentRequestListQuery
): Promise<{ data: PaymentRequest[]; meta: PaymentRequestListMeta }> {
  try {
    const res = await listStorePaymentRequests({ storeId, query })
    return {
      data: res.data.map(presentPaymentRequest),
      meta: res.meta,
    }
  } catch (error) {
    mapChatCommerceError(error)
  }
}

export async function createInboxPaymentRequest(
  storeId: string,
  createdByUserId: string,
  body: CreatePaymentRequestBody
): Promise<{
  paymentRequest: PaymentRequest
  message: InboxMessage | null
  conversation: InboxConversation | null
}> {
  const { store } = await loadStore(storeId)
  if (store.status !== "active") {
    throw new AppError(
      ERROR_CODES.STORE_NOT_SHOPPABLE,
      403,
      "This store is not accepting payments"
    )
  }

  const paymentConfig = store.paymentConfigJson
  let selectedStoreQr = null
  const wantsStoreQr =
    Boolean(body.qrAccountId) ||
    paymentConfig.mode === "static_qr" ||
    paymentConfig.bakongAccountId.trim().length === 0
  if (wantsStoreQr) {
    try {
      selectedStoreQr = await resolveStoreQrAccount(db, storeId, {
        qrAccountId: body.qrAccountId ?? null,
        currency: (body.currency ?? store.currency) as Currency,
      })
    } catch (error) {
      const mapped = toAppError(error)
      if (mapped) throw mapped
      throw error
    }
  }
  const staticQrImageUrl =
    selectedStoreQr?.qrImageUrl ??
    (paymentConfig.mode === "static_qr"
      ? paymentConfig.staticQrImageUrl?.trim() || null
      : null)

  if (!staticQrImageUrl && paymentConfig.bakongAccountId.trim().length === 0) {
    throw new AppError(
      ERROR_CODES.PAYMENT_NOT_CONFIGURED,
      409,
      "Add a reusable bank QR account or configure Bakong before creating payment requests"
    )
  }

  const conv = body.conversationId
    ? await getStoreConversation({ storeId, conversationId: body.conversationId })
    : null
  if (body.conversationId && !conv) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Conversation not found")
  }
  const useChannelAdapter =
    conv !== null &&
    (conv.channel !== "telegram" || env.OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED)

  if (conv && !useChannelAdapter) {
    const activeTelegram = await getActiveTelegramConnection(storeId)
    if (!activeTelegram) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "Connect a Telegram bot before sending payment requests to chat"
      )
    }
    const convChatId = Number(conv.externalThreadId)
    if (!Number.isSafeInteger(convChatId)) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "Conversation does not support Telegram delivery"
      )
    }
  } else if (conv && useChannelAdapter) {
    defaultChannelRegistry.get(conv.channel)
  }

  let orderRow:
    | {
        id: string
        customerId: string
        status: string
        totalMinor: number
        currency: "USD" | "KHR"
      }
    | null = null

  if (body.orderId) {
    const [foundOrder] = await db
      .select({
        id: orders.id,
        customerId: orders.customerId,
        paymentStatus: orders.paymentStatus,
        fulfillmentStatus: orders.fulfillmentStatus,
        totalMinor: orders.totalMinor,
        currency: orders.currency,
      })
      .from(orders)
      .where(and(eq(orders.id, body.orderId), eq(orders.storeId, storeId)))
      .limit(1)
    if (!foundOrder) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order not found")
    }
    orderRow = {
      id: foundOrder.id,
      customerId: foundOrder.customerId,
      status: deriveUnifiedOrderStatus(
        foundOrder.paymentStatus,
        foundOrder.fulfillmentStatus
      ),
      totalMinor: foundOrder.totalMinor,
      currency: foundOrder.currency,
    }

    if (body.conversationId) {
      const items = await db
        .select({ fulfillmentType: orderItems.fulfillmentType })
        .from(orderItems)
        .where(eq(orderItems.orderId, foundOrder.id))
      if (
        isDigitalKeyKhqrBlocked({
          paymentMethod: "khqr_direct",
          fulfillmentTypes: items.map((item) => item.fulfillmentType),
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
  }

  const { amountMinor, currency, customerId } = resolvePaymentRequestAmounts({
    storeCurrency: store.currency,
    requestedAmountMinor: body.amountMinor,
    requestedCurrency: body.currency,
    order: orderRow,
    conversationCustomerId: conv?.customerId ?? null,
  })

  const publicToken = randomBytes(18).toString("base64url")
  const expiresAt = new Date(Date.now() + body.expiresInMinutes * 60 * 1000)

  let khqrString: string | null = null
  let khqrMd5: string | null = null
  let rawKhqrImageUrl: string | null = staticQrImageUrl

  if (staticQrImageUrl && selectedStoreQr) {
    try {
      const qrMedia = await resolveLocalMediaBuffer(selectedStoreQr.qrImageUrl)
      if (qrMedia) {
        const cardPng = await renderManualQrCard({
          qrImageBuffer: qrMedia.buffer,
          bankName: selectedStoreQr.bankName,
          accountName: selectedStoreQr.accountName,
          accountNumberMasked: selectedStoreQr.accountNumberMasked,
          amountLabel: formatMinor(amountMinor, currency),
          subtitle: selectedStoreQr.instructions || body.title,
        })
        rawKhqrImageUrl = await uploadMedia(
          `stores/${storeId}/payment-requests/${publicToken}.png`,
          cardPng,
          "image/png"
        )
      }
    } catch {
      rawKhqrImageUrl = selectedStoreQr.qrImageUrl
    }
  } else if (!staticQrImageUrl) {
    const billNumber = `PR-${randomInt(0, 36 ** 6)
      .toString(36)
      .toUpperCase()
      .padStart(6, "0")}`
    try {
      const khqr = generateKhqr({
        config: paymentConfig,
        amountMinor,
        currency,
        billNumber,
        storeLabel: store.slug,
      })
      khqrString = khqr.qr
      khqrMd5 = khqr.md5
    } catch (error) {
      throw new AppError(
        ERROR_CODES.PAYMENT_QR_FAILED,
        502,
        error instanceof Error ? error.message : "KHQR generation failed"
      )
    }

    const cardPng = await renderKhqrCard({
      payload: khqrString,
      merchantName: paymentConfig.merchantName || store.name,
      amountLabel: formatMinor(amountMinor, currency),
    })
    rawKhqrImageUrl = await uploadMedia(
      `stores/${storeId}/payment-requests/${publicToken}.png`,
      cardPng,
      "image/png"
    )
  }

  let createdPr: PaymentRequest
  try {
    createdPr = await createPaymentRequest({
      storeId,
      conversationId: body.conversationId ?? null,
      customerId,
      orderId: body.orderId ?? null,
      createdByUserId,
      publicToken,
      amountMinor,
      currency,
      title: body.title.trim(),
      note: body.note ?? null,
      khqrTier: staticQrImageUrl ? "tier1" : paymentConfig.tier,
      recipientBakongAccountId:
        paymentConfig.bakongAccountId.trim() || "static_qr",
      recipientMerchantName: paymentConfig.merchantName.trim() || store.name,
      recipientMerchantCity: paymentConfig.merchantCity.trim() || "Phnom Penh",
      khqrString,
      khqrMd5,
      khqrImageUrl: rawKhqrImageUrl,
      qrAccountId: selectedStoreQr?.id ?? null,
      qrBankName: selectedStoreQr?.bankName ?? null,
      qrAccountName: selectedStoreQr?.accountName ?? null,
      qrAccountNumberMasked: selectedStoreQr?.accountNumberMasked ?? null,
      qrInstructions: selectedStoreQr?.instructions ?? null,
      expiresAt,
    })
  } catch (error) {
    mapChatCommerceError(error)
  }

  const paymentRequest = presentPaymentRequest(createdPr)
  const payUrl = buildPublicPayUrl(env.MINI_APP_BASE_URL, paymentRequest.publicToken)

  let sentMessage: InboxMessage | null = null
  let updatedConversation: InboxConversation | null = null

  if (conv && useChannelAdapter) {
    let canSendChatMessage = true
    try {
      await resolveAuthorizedOutboundConnection({
        store,
        conversation: conv,
        messageKind: "text",
      })
    } catch (error) {
      if (
        error instanceof AppError &&
        (error.code === ERROR_CODES.CHANNEL_WINDOW_CLOSED ||
          error.code === ERROR_CODES.CHANNEL_POLICY_BLOCKED ||
          error.code === ERROR_CODES.CHANNEL_DISCONNECTED ||
          error.code === ERROR_CODES.CHANNEL_REAUTH_REQUIRED)
      ) {
        canSendChatMessage = false
      } else {
        throw error
      }
    }

    if (canSendChatMessage) {
      const captionHtml = formatPaymentRequestTelegramHtml({
        title: paymentRequest.title,
        amountMinor: paymentRequest.amountMinor,
        currency: paymentRequest.currency,
        note: paymentRequest.note,
        bankName: selectedStoreQr?.bankName ?? null,
        accountName: selectedStoreQr?.accountName ?? null,
        accountNumberMasked: selectedStoreQr?.accountNumberMasked ?? null,
        instructions: selectedStoreQr?.instructions ?? null,
      })
      const createdMsg = await createOutboundMessageWithOutbox({
        storeId,
        conversationId: conv.id,
        senderUserId: createdByUserId,
        type: "payment_request",
        body: `${paymentRequest.title} · ${formatMinor(paymentRequest.amountMinor, paymentRequest.currency)}`,
        metadata: {
          paymentRequestId: paymentRequest.id,
          publicToken: paymentRequest.publicToken,
          orderId: paymentRequest.orderId,
          amountMinor: paymentRequest.amountMinor,
          currency: paymentRequest.currency,
          title: paymentRequest.title,
          status: paymentRequest.status,
          khqrTier: paymentRequest.khqrTier,
          khqrImageUrl: paymentRequest.khqrImageUrl,
          rawPhotoUrl: rawKhqrImageUrl,
          khqrString: paymentRequest.khqrString,
          qrAccountId: selectedStoreQr?.id ?? null,
          qrBankName: selectedStoreQr?.bankName ?? null,
          qrAccountName: selectedStoreQr?.accountName ?? null,
          qrAccountNumberMasked: selectedStoreQr?.accountNumberMasked ?? null,
          qrInstructions: selectedStoreQr?.instructions ?? null,
          expiresAt: paymentRequest.expiresAt,
          payUrl,
          captionHtml,
          replyUrlButtons: [{ text: "Pay & upload slip", url: payUrl, iconKey: "khqr" as const }],
        },
      })

      sentMessage = createdMsg.message
      updatedConversation = createdMsg.conversation

      await safeEnqueueChannelOutbound({
        outboxId: createdMsg.outbox.id,
        messageId: createdMsg.message.id,
        storeId,
        connectionId: createdMsg.outbox.connectionId,
        conversationId: conv.id,
        provider: createdMsg.conversation.channel,
      })

      publishInboxEvent(storeId, {
        type: "inbox.message.created",
        storeId,
        conversationId: conv.id,
        message: sentMessage,
      })
      publishInboxEvent(storeId, {
        type: "inbox.conversation.updated",
        storeId,
        conversation: updatedConversation,
      })
    }
  } else if (conv && Number.isSafeInteger(Number(conv.externalThreadId))) {
    const externalChatId = Number(conv.externalThreadId)
    const createdMsg = await createOutboundMessage({
      storeId,
      conversationId: conv.id,
      senderUserId: createdByUserId,
      type: "payment_request",
      body: `${paymentRequest.title} · ${formatMinor(paymentRequest.amountMinor, paymentRequest.currency)}`,
      metadata: {
        paymentRequestId: paymentRequest.id,
        publicToken: paymentRequest.publicToken,
        orderId: paymentRequest.orderId,
        amountMinor: paymentRequest.amountMinor,
        currency: paymentRequest.currency,
        title: paymentRequest.title,
        status: paymentRequest.status,
        khqrTier: paymentRequest.khqrTier,
        khqrImageUrl: paymentRequest.khqrImageUrl,
        khqrString: paymentRequest.khqrString,
        expiresAt: paymentRequest.expiresAt,
        payUrl,
      },
    })

    sentMessage = createdMsg.message
    updatedConversation = createdMsg.conversation

    const photoPayload = await resolveOutboundPhotoPayload(
      storeId,
      rawKhqrImageUrl,
      paymentRequest.khqrImageUrl
    )

    const job: TelegramOutboundJob = {
      groupKey: storeId,
      storeId,
      chatId: externalChatId,
      ...photoPayload,
      text: formatPaymentRequestTelegramHtml({
        title: paymentRequest.title,
        amountMinor: paymentRequest.amountMinor,
        currency: paymentRequest.currency,
        note: paymentRequest.note,
        bankName: selectedStoreQr?.bankName ?? null,
        accountName: selectedStoreQr?.accountName ?? null,
        accountNumberMasked: selectedStoreQr?.accountNumberMasked ?? null,
        instructions: selectedStoreQr?.instructions ?? null,
      }),
      inboxMessageId: sentMessage.id,
      conversationId: conv.id,
      replyUrlButtons: [{ text: "Pay & upload slip", url: payUrl, iconKey: "khqr" as const }],
    }

    try {
      await enqueueTelegram(job)
    } catch (error) {
      await updateMessageDeliveryStatus({
        storeId,
        messageId: sentMessage.id,
        deliveryStatus: "failed",
        deliveryError: "Failed to queue payment request for delivery",
      }).catch(() => undefined)
      throw error
    }

    publishInboxEvent(storeId, {
      type: "inbox.message.created",
      storeId,
      conversationId: conv.id,
      message: sentMessage,
    })
    publishInboxEvent(storeId, {
      type: "inbox.conversation.updated",
      storeId,
      conversation: updatedConversation,
    })
  }

  publishInboxEvent(storeId, {
    type: "inbox.payment_request.updated",
    storeId,
    paymentRequest,
  })

  return {
    paymentRequest,
    message: sentMessage,
    conversation: updatedConversation,
  }
}

export async function dispatchOutboxEventsForPayment(
  events: ReadonlyArray<OutboxEventDto>
): Promise<void> {
  for (const event of events) {
    try {
      const payload = event.payload as {
        paymentRequest?: PaymentRequest
        conversation?: InboxConversation | null
        receiptMessage?: InboxMessage | null
      }
      const rawPr = payload.paymentRequest
      if (!rawPr) {
        await markOutboxEventProcessed(event.id)
        continue
      }

      const paymentRequest = presentPaymentRequest(rawPr)
      const storeId = paymentRequest.storeId

      publishInboxEvent(storeId, {
        type: "payment.verified",
        storeId,
        paymentRequest,
        conversationId: paymentRequest.conversationId,
      })
      publishInboxEvent(storeId, {
        type: "inbox.payment_request.updated",
        storeId,
        paymentRequest,
      })

      if (payload.receiptMessage && payload.conversation) {
        publishInboxEvent(storeId, {
          type: "inbox.message.created",
          storeId,
          conversationId: payload.conversation.id,
          message: payload.receiptMessage,
        })
        publishInboxEvent(storeId, {
          type: "inbox.conversation.updated",
          storeId,
          conversation: payload.conversation,
        })
      }

      if (paymentRequest.orderId) {
        const [order] = await db
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.id, paymentRequest.orderId),
              eq(orders.storeId, storeId)
            )
          )
          .limit(1)
        if (order) {
          publishStoreOrderEvent(storeId, {
            type: "updated",
            orderId: order.id,
            orderNumber: order.orderNumber,
            status: deriveUnifiedOrderStatus(
              order.paymentStatus,
              order.fulfillmentStatus
            ),
          })
          await invalidatePublicCatalog(storeId)
          await enqueueOrderChannelSync(storeId, order.id)
          await emitStoreNotifications({
            storeId,
            permission: "orders:view",
            type: "order.paid",
            severity: "success",
            title: `Payment received · ${order.orderNumber}`,
            body: `${formatMinor(order.totalMinor, order.currency)} verified.`,
            href: "/dashboard/orders",
            entityType: "order",
            entityId: order.id,
            metadata: {
              orderId: order.id,
              orderNumber: order.orderNumber,
              totalMinor: order.totalMinor,
              currency: order.currency,
            },
            dedupeKey: `order:paid:${order.id}`,
          }).catch(() => undefined)
        }
      }

      const chatId =
        payload.conversation?.externalChatId ??
        (paymentRequest.customerId
          ? await customerChatId(paymentRequest.customerId)
          : null)
      if (chatId !== null) {
        const botCiphertext = await storeBotTokenCiphertext(storeId)
        if (botCiphertext) {
          await enqueueTelegram({
            groupKey: storeId,
            storeId,
            chatId,
            kind: "text",
            text: `Payment verified: ${paymentRequest.title} (${formatMinor(paymentRequest.amountMinor, paymentRequest.currency)}).`,
          })
          if (
            paymentRequest.orderId &&
            (await orderHasDigitalFulfillment(paymentRequest.orderId))
          ) {
            await enqueueTelegram({
              groupKey: storeId,
              storeId,
              chatId,
              kind: "digital_keys",
              orderId: paymentRequest.orderId,
            })
          }
        }
      }

      await markOutboxEventProcessed(event.id)
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Failed to dispatch payment outbox event"
      await recordOutboxEventFailure(event.id, msg).catch(() => undefined)
    }
  }
}

export async function confirmPaymentRequestStaff(
  storeId: string,
  paymentRequestId: string,
  actorUserId: string,
  body: ConfirmPaymentRequestStaffBody
): Promise<{
  applied: boolean
  alreadyVerified: boolean
  paymentRequest: PaymentRequest
}> {
  let result: Awaited<ReturnType<typeof verifyPaymentRequestAtomically>>
  try {
    result = await verifyPaymentRequestAtomically({
      storeId,
      paymentRequestId,
      source: "staff_confirmed",
      actorUserId,
      auditNote: body.auditNote,
      slipAttachmentId: body.slipAttachmentId,
      providerTxRef: body.transactionRef,
    })
  } catch (error) {
    mapChatCommerceError(error)
  }

  if (result.applied && result.outboxEvents.length > 0) {
    await dispatchOutboxEventsForPayment(result.outboxEvents)
  }

  return {
    applied: result.applied,
    alreadyVerified: result.alreadyVerified,
    paymentRequest: presentPaymentRequest(result.paymentRequest),
  }
}

export async function rejectPaymentRequestStaff(
  storeId: string,
  paymentRequestId: string,
  actorUserId: string,
  body: RejectPaymentRequestStaffBody
): Promise<{ paymentRequest: PaymentRequest }> {
  let result: Awaited<ReturnType<typeof rejectPaymentRequestAtomically>>
  try {
    result = await rejectPaymentRequestAtomically({
      storeId,
      paymentRequestId,
      actorUserId,
      reason: body.reason,
    })
  } catch (error) {
    mapChatCommerceError(error)
  }

  const presented = presentPaymentRequest(result.paymentRequest)
  publishInboxEvent(storeId, {
    type: "inbox.payment_request.updated",
    storeId,
    paymentRequest: presented,
  })

  if (result.orderId) {
    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, result.orderId), eq(orders.storeId, storeId)))
      .limit(1)
    if (order) {
      publishStoreOrderEvent(storeId, {
        type: "updated",
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: deriveUnifiedOrderStatus(
          order.paymentStatus,
          order.fulfillmentStatus
        ),
      })
    }
  }

  if (presented.conversationId) {
    const conv = await getStoreConversation({
      storeId,
      conversationId: presented.conversationId,
    })
    if (conv) {
      const text = `Payment proof for ${presented.title} (${formatMinor(presented.amountMinor, presented.currency)}) could not be confirmed. Reason: ${body.reason.trim()}. Please upload a clear transfer slip or reference.`
      const useChannelAdapter =
        conv.channel !== "telegram" || env.OMNICHANNEL_TELEGRAM_ADAPTER_ENABLED
      if (useChannelAdapter) {
        const created = await createOutboundMessageWithOutbox({
          storeId,
          conversationId: conv.id,
          senderUserId: actorUserId,
          type: "text",
          body: text,
        }).catch(() => null)
        if (created) {
          await safeEnqueueChannelOutbound({
            outboxId: created.outbox.id,
            messageId: created.message.id,
            storeId,
            connectionId: created.outbox.connectionId,
            conversationId: conv.id,
            provider: created.conversation.channel,
          }).catch(() => undefined)
          publishInboxEvent(storeId, {
            type: "inbox.message.created",
            storeId,
            conversationId: conv.id,
            message: created.message,
          })
        }
      } else if (Number.isSafeInteger(Number(conv.externalThreadId))) {
        await enqueueTelegram({
          groupKey: storeId,
          storeId,
          chatId: Number(conv.externalThreadId),
          kind: "text",
          text,
        }).catch(() => undefined)
      }
    }
  }

  return { paymentRequest: presented }
}

async function runTier2CheckAndVerify(
  pr: PaymentRequest
): Promise<PaymentRequest> {
  if (!canCheckTier2PaymentRequest(pr) || !pr.khqrMd5) {
    return presentPaymentRequest(pr)
  }

  const check = await checkTransactionByMd5({
    md5: pr.khqrMd5,
    expectedAmountMinor: pr.amountMinor,
    expectedCurrency: pr.currency,
    token: env.BAKONG_API_TOKEN,
    baseUrl: env.BAKONG_API_BASE_URL,
  })

  if (check.state === "mismatch") {
    const updated = await markPaymentRequestReviewRequired({
      paymentRequestId: pr.id,
      storeId: pr.storeId,
      providerRaw: check.raw,
    })
    if (updated) {
      const presented = presentPaymentRequest(updated)
      publishInboxEvent(pr.storeId, {
        type: "inbox.payment_request.updated",
        storeId: pr.storeId,
        paymentRequest: presented,
      })
      return presented
    }
    return presentPaymentRequest(pr)
  }

  if (check.state === "settled") {
    const verified = await verifyPaymentRequestAtomically({
      storeId: pr.storeId,
      paymentRequestId: pr.id,
      source: "provider_verified",
      providerTxRef: check.hash,
      providerRaw: check.raw,
    })
    if (verified.applied && verified.outboxEvents.length > 0) {
      await dispatchOutboxEventsForPayment(verified.outboxEvents)
    }
    return presentPaymentRequest(verified.paymentRequest)
  }

  return presentPaymentRequest(pr)
}

export async function checkInboxPaymentRequest(
  storeId: string,
  paymentRequestId: string
): Promise<PaymentRequest> {
  const pr = await getStorePaymentRequest({ storeId, paymentRequestId })
  if (!pr) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment request not found")
  }
  try {
    return await runTier2CheckAndVerify(pr)
  } catch (error) {
    mapChatCommerceError(error)
  }
}

export type EnrichedPublicPaymentRequest = PublicPaymentRequest & {
  usdToKhrRate: number
  enabledMethods: PaywayMethod[]
  abapayDeeplink: string | null
  checkoutUrl: string | null
  paidMinor: number
  refundedMinor: number
}

export async function getPublicPaymentRequest(
  token: string
): Promise<EnrichedPublicPaymentRequest> {
  const [row] = await db
    .select({
      id: paymentRequests.id,
      storeId: paymentRequests.storeId,
      orderId: paymentRequests.orderId,
    })
    .from(paymentRequests)
    .where(eq(paymentRequests.publicToken, token))
    .limit(1)

  if (!row) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment request not found")
  }

  const [pr, paywayConfig, orderRow, txRow] = await Promise.all([
    getPublicPaymentRequestByToken(token),
    getStorePaywayConfigDto(row.storeId),
    row.orderId
      ? db
          .select({
            paidMinor: orders.paidMinor,
            refundedMinor: orders.refundedMinor,
          })
          .from(orders)
          .where(eq(orders.id, row.orderId))
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
    db
      .select({
        abapayDeeplink: paymentTransactions.abapayDeeplink,
        checkoutUrl: paymentTransactions.checkoutUrl,
      })
      .from(paymentTransactions)
      .where(
        and(
          eq(paymentTransactions.storeId, row.storeId),
          eq(paymentTransactions.provider, "aba_payway"),
          row.orderId
            ? or(
                eq(paymentTransactions.orderId, row.orderId),
                sql`${paymentTransactions.rawJson}->>'paymentRequestId' = ${row.id}`
              )
            : sql`${paymentTransactions.rawJson}->>'paymentRequestId' = ${row.id}`
        )
      )
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(1)
      .then((rows) => rows[0] ?? null),
  ])

  if (!pr) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment request not found")
  }

  return {
    ...presentPublicPaymentRequest(pr),
    usdToKhrRate: paywayConfig.usdToKhrRate,
    enabledMethods: paywayConfig.enabledMethods,
    abapayDeeplink: txRow?.abapayDeeplink ?? null,
    checkoutUrl: txRow?.checkoutUrl ?? null,
    paidMinor: orderRow?.paidMinor ?? 0,
    refundedMinor: orderRow?.refundedMinor ?? 0,
  }
}

export async function initiatePublicPaywayCheckout(
  token: string,
  paymentOption: "abapay_khqr" | "abapay_deeplink" | "cards"
): Promise<PaywayCheckoutResponse> {
  const [row] = await db
    .select()
    .from(paymentRequests)
    .where(eq(paymentRequests.publicToken, token))
    .limit(1)

  if (!row) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment request not found")
  }
  if (row.status !== "pending") {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      `Payment request is ${row.status}`
    )
  }
  if (row.expiresAt.getTime() <= Date.now()) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Payment request has expired"
    )
  }

  const checkout = await initiatePaywayCheckout(
    row.storeId,
    {
      orderId: row.orderId ?? undefined,
      paymentOption,
      txType: "full",
      amountMinor: row.amountMinor,
    },
    {
      paymentRequestId: row.id,
      amountMinorOverride: row.amountMinor,
      currencyOverride: row.currency as Currency,
      customerIdOverride: row.customerId,
    }
  )

  if (checkout.khqrString) {
    await db
      .update(paymentRequests)
      .set({ khqrString: checkout.khqrString, updatedAt: new Date() })
      .where(eq(paymentRequests.id, row.id))
  }

  return checkout
}

export async function checkPublicPaymentRequest(
  token: string
): Promise<EnrichedPublicPaymentRequest> {
  const [row] = await db
    .select({
      id: paymentRequests.id,
      storeId: paymentRequests.storeId,
    })
    .from(paymentRequests)
    .where(eq(paymentRequests.publicToken, token))
    .limit(1)

  if (!row) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment request not found")
  }

  const pr = await getStorePaymentRequest({
    storeId: row.storeId,
    paymentRequestId: row.id,
  })
  if (pr) {
    try {
      await runTier2CheckAndVerify(pr)
    } catch (error) {
      mapChatCommerceError(error)
    }
  }

  return getPublicPaymentRequest(token)
}

export async function submitPublicPaymentRequestProof(
  token: string,
  body: SubmitOrderPaymentProofBody
): Promise<EnrichedPublicPaymentRequest> {
  const [row] = await db
    .select()
    .from(paymentRequests)
    .where(eq(paymentRequests.publicToken, token))
    .limit(1)

  if (!row) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment request not found")
  }
  if (
    row.status !== "pending" &&
    row.status !== "review_required" &&
    row.status !== "rejected"
  ) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      `Payment request is ${row.status} and cannot accept proof`
    )
  }
  if (row.expiresAt.getTime() <= Date.now()) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Payment request has expired"
    )
  }

  let slipObjectKey: string | null = null
  let slipHashSha256: string | null = null

  if (body.imageBase64 && body.contentType) {
    const normalized = await normalizeUploadedImage({
      imageBase64: body.imageBase64,
      contentType: body.contentType,
    })
    slipObjectKey = await uploadPrivateMedia(
      `private/orders/${row.storeId}/slips/${randomUUID()}.${normalized.ext}`,
      normalized.buffer,
      normalized.contentType
    )
    slipHashSha256 = normalized.sha256
  }

  try {
    await createOrderPaymentProof({
      storeId: row.storeId,
      orderId: row.orderId,
      paymentRequestId: row.id,
      qrAccountId: body.qrAccountId ?? row.qrAccountId ?? null,
      submittedByType: "customer",
      senderBankName: body.senderBankName ?? row.qrBankName ?? null,
      transactionRef: body.transactionRef ?? null,
      claimedAmountMinor: body.claimedAmountMinor ?? row.amountMinor,
      currency: row.currency as Currency,
      transferredAt: body.transferredAt ? new Date(body.transferredAt) : null,
      slipObjectKey,
      slipHashSha256,
    })
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }

  const updated = await getStorePaymentRequest({
    storeId: row.storeId,
    paymentRequestId: row.id,
  })
  if (updated) {
    const presented = presentPaymentRequest(updated)
    publishInboxEvent(row.storeId, {
      type: "inbox.payment_request.updated",
      storeId: row.storeId,
      paymentRequest: presented,
    })
  }

  if (row.orderId) {
    const [order] = await db
      .select()
      .from(orders)
      .where(and(eq(orders.id, row.orderId), eq(orders.storeId, row.storeId)))
      .limit(1)
    if (order) {
      publishStoreOrderEvent(row.storeId, {
        type: "updated",
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: deriveUnifiedOrderStatus(
          order.paymentStatus,
          order.fulfillmentStatus
        ),
      })
    }
  }

  await emitStoreNotifications({
    storeId: row.storeId,
    permission: "orders:verify_payment",
    type: "payment_proof.submitted",
    severity: "warning",
    title: `Payment proof received · ${row.title}`,
    body: `${formatMinor(row.amountMinor, row.currency as Currency)}${body.transactionRef ? ` · Ref ${body.transactionRef.trim()}` : ""} awaiting review.`,
    href: row.orderId ? "/dashboard/orders" : "/dashboard/inbox",
    entityType: row.orderId ? "order" : "payment_request",
    entityId: row.orderId ?? row.id,
    metadata: {
      paymentRequestId: row.id,
      orderId: row.orderId,
      transactionRef: body.transactionRef ?? null,
    },
    dedupeKey: `pr:proof:${row.id}:${Date.now()}`,
  }).catch(() => undefined)

  return getPublicPaymentRequest(token)
}
