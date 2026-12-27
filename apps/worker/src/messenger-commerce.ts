import {
  applyCartLineDelta,
  createEmptyCommerceSession,
  formatMinor,
  markSessionSubmitted,
  parseCommercePostback,
  resolveCommerceInput,
  setCartLineQty,
  setSessionBrowseResults,
  setSessionQuote,
  type ChannelOutboundJob,
  type CommerceAction,
  type CommerceSessionQuote,
  type CommerceSessionState,
  type Currency,
  type InboxConversation,
  type InboxMessage,
  type PublicCatalogItem,
  type SessionActionContext,
} from "@hangbong/contracts"
import {
  shouldAutomateChannelConversation,
  type createChannelCheckoutWithPaymentRequest,
  type createOutboundMessageWithOutbox,
  type listActiveStoreCategories,
  type listCustomerChannelOrders,
  type priceChannelCart,
  type searchPublicCatalogItems,
} from "@hangbong/db"

import {
  COMMERCE_SESSION_TTL_SECONDS,
  sessionKeyForScope,
  type CommerceSessionDriver,
} from "./commerce-session-store.js"
import type { publishWorkerInboxFrame } from "./realtime-publish.js"

const CATALOG_RESULT_LIMIT = 3

export type MessengerCommerceDeps = {
  isEnabled: () => boolean
  searchCatalog: typeof searchPublicCatalogItems
  listCategories: typeof listActiveStoreCategories
  priceCart: typeof priceChannelCart
  createCheckout: typeof createChannelCheckoutWithPaymentRequest
  listCustomerOrders: typeof listCustomerChannelOrders
  sessionDriver: CommerceSessionDriver
  createReply: typeof createOutboundMessageWithOutbox
  enqueueOutbound: (job: ChannelOutboundJob) => Promise<void>
  publishFrame: typeof publishWorkerInboxFrame
  storefrontBaseUrl?: string
}

type OutboundReplyDraft = {
  type: "product_card" | "payment_request" | "text"
  body: string
  metadata: Record<string, unknown>
}

export function formatMessengerCatalogText(
  items: PublicCatalogItem[],
  query?: string
): string {
  if (items.length === 0) {
    return query
      ? `No active products matched "${query}". Try /products to browse all items.`
      : "No active products are available right now."
  }
  const lines = items.map((item, idx) => {
    const price =
      item.minPriceMinor === item.maxPriceMinor
        ? formatMinor(item.minPriceMinor, item.currency)
        : `${formatMinor(item.minPriceMinor, item.currency)} - ${formatMinor(item.maxPriceMinor, item.currency)}`
    const availability = item.inStock ? "In stock" : "Out of stock"
    const link = item.deepLink ? ` · ${item.deepLink}` : ""
    return `${idx + 1}. ${item.name} · ${price} (${availability})${link}`
  })
  return `${lines.join("\n")}\n\nSend /add <number> [qty] to add to cart, /search <name> to filter, or /cart to view cart.`
}

function formatCartSummaryText(
  quote: CommerceSessionQuote,
  footer = "Send /checkout to review & pay, or /remove <number>."
): string {
  const lines = quote.items.map(
    (item, idx) =>
      `${idx + 1}. ${item.name} (${item.variantTitle}) x${item.qty} = ${formatMinor(item.lineTotalMinor, quote.currency)}`
  )
  return `Your cart (${lines.length}):\n${lines.join("\n")}\nSubtotal: ${formatMinor(quote.subtotalMinor, quote.currency)}\n\n${footer}`
}

function formatQuoteReviewText(quote: CommerceSessionQuote): string {
  const lines = quote.items.map(
    (item, idx) =>
      `${idx + 1}. ${item.name} (${item.variantTitle}) x${item.qty} = ${formatMinor(item.lineTotalMinor, quote.currency)}`
  )
  const carrierLabel = quote.deliveryProviderName
    ? ` (${quote.deliveryProviderName}${quote.deliveryRateName ? ` — ${quote.deliveryRateName}` : ""})`
    : ""
  const courierPayable = quote.courierPayableFeeMinor ?? 0
  const deliveryLine =
    quote.feeCollectionMode === "pay_to_courier" && courierPayable > 0
      ? `Delivery${carrierLabel}: ${formatMinor(courierPayable, quote.currency)} (pay to courier)\n`
      : quote.deliveryFeeMinor > 0
        ? `Delivery${carrierLabel}: ${formatMinor(quote.deliveryFeeMinor, quote.currency)}\n`
        : `Delivery${carrierLabel}: Free\n`
  return `Order review:\n${lines.join("\n")}\nSubtotal: ${formatMinor(quote.subtotalMinor, quote.currency)}\n${deliveryLine}Total: ${formatMinor(quote.totalMinor, quote.currency)}\n\nReply /confirm to place this order and receive your payment link.`
}

function buildProductCardReply(item: PublicCatalogItem): OutboundReplyDraft {
  const priceLabel =
    item.minPriceMinor === item.maxPriceMinor
      ? formatMinor(item.minPriceMinor, item.currency)
      : `${formatMinor(item.minPriceMinor, item.currency)} - ${formatMinor(item.maxPriceMinor, item.currency)}`

  if (item.deepLink?.startsWith("https://")) {
    return {
      type: "product_card",
      body: `${item.name} · ${priceLabel}`,
      metadata: {
        productId: item.id,
        name: item.name,
        nameKm: item.nameKm,
        priceLabel,
        deepLink: item.deepLink,
        imageUrl: item.imageUrl,
        replyUrlButtons: [{ text: "View item", url: item.deepLink }],
      },
    }
  }

  return {
    type: "text",
    body: formatMessengerCatalogText([item]),
    metadata: {},
  }
}

function toSessionActionContext(
  session: CommerceSessionState
): SessionActionContext {
  return {
    step: session.step,
    lastVariantIds: session.lastVariantIds,
    cartVariantIds: session.cart.map((line) => line.variantId),
    pendingQuote: session.pendingQuote
      ? {
          quoteId: session.pendingQuote.quoteId,
          cartRevision: session.pendingQuote.cartRevision,
        }
      : null,
    revision: session.revision,
  }
}

async function resolveActionReply(input: {
  action: CommerceAction
  storeId: string
  conversation: InboxConversation
  message: InboxMessage
  sessionKey: string
  session: CommerceSessionState
  deps: MessengerCommerceDeps
}): Promise<OutboundReplyDraft | null> {
  const { action, storeId, conversation, message, sessionKey, session, deps } =
    input

  if (action.type === "catalog.browse" || action.type === "catalog.search") {
    const search = action.type === "catalog.search" ? action.query : undefined
    const items = await deps.searchCatalog({
      storeId,
      search,
      categoryId:
        action.type === "catalog.browse" ? action.categoryId : undefined,
      limit: CATALOG_RESULT_LIMIT,
      provider: conversation.channel,
      storefrontBaseUrl: deps.storefrontBaseUrl,
    })

    const variantIds = items
      .map(
        (item) =>
          item.variants.find((v) => v.inStock)?.id ?? item.variants[0]?.id ?? null
      )
      .filter((id): id is string => Boolean(id))

    await deps.sessionDriver.mutateCas(
      sessionKey,
      COMMERCE_SESSION_TTL_SECONDS,
      (cur) =>
        setSessionBrowseResults(cur, {
          productIds: items.map((item) => item.id),
          variantIds,
        })
    )

    if (items.length === 1 && items[0]!.deepLink?.startsWith("https://")) {
      return buildProductCardReply(items[0]!)
    }
    return {
      type: "text",
      body: formatMessengerCatalogText(items, search),
      metadata: {},
    }
  }

  if (action.type === "catalog.categories") {
    const categories = await deps.listCategories(storeId)
    if (categories.length === 0) {
      return {
        type: "text",
        body: "No categories found. Try /products.",
        metadata: {},
      }
    }
    const list = categories
      .slice(0, 10)
      .map((cat, idx) => `${idx + 1}. ${cat.name}`)
      .join("\n")
    return {
      type: "text",
      body: `Categories:\n${list}\n\nSend /products to view items.`,
      metadata: {},
    }
  }

  if (action.type === "cart.add" || action.type === "cart.setQuantity") {
    const nextQty =
      action.type === "cart.add"
        ? (session.cart.find((l) => l.variantId === action.variantId)?.qty ?? 0) +
          action.quantity
        : action.quantity

    if (nextQty > 0) {
      const check = await deps.priceCart({
        storeId,
        items: [{ variantId: action.variantId, qty: Math.min(99, nextQty) }],
      })
      if (!check.ok) {
        return { type: "text", body: check.reason, metadata: {} }
      }
    }

    const updated = await deps.sessionDriver.mutateCas(
      sessionKey,
      COMMERCE_SESSION_TTL_SECONDS,
      (cur) => {
        if (
          action.expectedRevision !== undefined &&
          String(cur.revision) !== action.expectedRevision
        ) {
          return null
        }
        return action.type === "cart.add"
          ? applyCartLineDelta(cur, {
              variantId: action.variantId,
              delta: action.quantity,
            }).session
          : setCartLineQty(cur, {
              variantId: action.variantId,
              qty: action.quantity,
            }).session
      }
    )

    if (updated.conflict || !updated.mutated) {
      return {
        type: "text",
        body: "Your cart changed concurrently. Send /cart to see your latest cart.",
        metadata: {},
      }
    }
    if (updated.state.cart.length === 0) {
      return {
        type: "text",
        body: "Your cart is now empty. Send /products to shop.",
        metadata: {},
      }
    }
    const quoted = await deps.priceCart({
      storeId,
      items: updated.state.cart,
    })
    if (!quoted.ok) {
      return { type: "text", body: quoted.reason, metadata: {} }
    }
    return {
      type: "text",
      body: formatCartSummaryText(quoted.quote),
      metadata: {},
    }
  }

  if (action.type === "cart.remove") {
    const updated = await deps.sessionDriver.mutateCas(
      sessionKey,
      COMMERCE_SESSION_TTL_SECONDS,
      (cur) =>
        setCartLineQty(cur, {
          variantId: action.variantId,
          qty: 0,
        }).session
    )
    if (updated.conflict) {
      return {
        type: "text",
        body: "Your cart changed concurrently. Send /cart to view your latest cart.",
        metadata: {},
      }
    }
    if (updated.state.cart.length === 0) {
      return {
        type: "text",
        body: "Item removed. Your cart is now empty. Send /products to browse.",
        metadata: {},
      }
    }
    const quoted = await deps.priceCart({
      storeId,
      items: updated.state.cart,
    })
    if (!quoted.ok) {
      return { type: "text", body: quoted.reason, metadata: {} }
    }
    return {
      type: "text",
      body: formatCartSummaryText(quoted.quote),
      metadata: {},
    }
  }

  if (action.type === "cart.view") {
    if (session.cart.length === 0) {
      return {
        type: "text",
        body: "Your cart is empty. Send /products to browse items.",
        metadata: {},
      }
    }
    const quoted = await deps.priceCart({ storeId, items: session.cart })
    if (!quoted.ok) {
      return { type: "text", body: quoted.reason, metadata: {} }
    }
    return {
      type: "text",
      body: formatCartSummaryText(quoted.quote),
      metadata: {},
    }
  }

  if (action.type === "checkout.review") {
    if (session.cart.length === 0) {
      return {
        type: "text",
        body: "Your cart is empty. Send /products to add items before checkout.",
        metadata: {},
      }
    }
    const quoted = await deps.priceCart({ storeId, items: session.cart })
    if (!quoted.ok) {
      return { type: "text", body: quoted.reason, metadata: {} }
    }
    const reviewed = await deps.sessionDriver.mutateCas(
      sessionKey,
      COMMERCE_SESSION_TTL_SECONDS,
      (cur) => {
        if (cur.revision !== session.revision) return null
        return setSessionQuote(cur, {
          ...quoted.quote,
          cartRevision: cur.revision,
        })
      }
    )
    if (reviewed.conflict || !reviewed.mutated || !reviewed.state.pendingQuote) {
      return {
        type: "text",
        body: "Your cart was updated. Please send /checkout again to confirm totals.",
        metadata: {},
      }
    }
    return {
      type: "text",
      body: formatQuoteReviewText(reviewed.state.pendingQuote),
      metadata: {},
    }
  }

  if (action.type === "checkout.confirm") {
    const quote = session.pendingQuote
    if (
      session.step !== "checkout_review" ||
      !quote ||
      quote.quoteId !== action.quoteId ||
      String(session.revision) !== action.expectedRevision ||
      Date.parse(quote.expiresAt) <= Date.now()
    ) {
      return {
        type: "text",
        body: "Your checkout quote expired or changed. Please send /checkout to review the latest total.",
        metadata: {},
      }
    }

    try {
      const checkout = await deps.createCheckout({
        storeId,
        customerId: conversation.customerId,
        conversationId: conversation.id,
        items: session.cart,
        idempotencyKey: `msg:${message.id}`,
        fulfillmentMode: quote.fulfillmentMode,
        deliveryRateId: quote.deliveryRateId,
        expectedQuote: {
          quoteVersion: quote.deliveryQuoteVersion ?? undefined,
          rateId: quote.deliveryRateId ?? undefined,
          rateVersion: quote.deliveryRateVersion ?? undefined,
          fulfillmentMode: quote.fulfillmentMode,
          feeCollectionMode: quote.feeCollectionMode,
          currency: quote.currency,
          chargedFeeMinor: quote.deliveryFeeMinor,
          courierPayableFeeMinor: quote.courierPayableFeeMinor,
        },
      })

      await deps.sessionDriver.mutateCas(
        sessionKey,
        COMMERCE_SESSION_TTL_SECONDS,
        (cur) => markSessionSubmitted(cur)
      )

      const totalFormatted = formatMinor(
        checkout.totalMinor,
        checkout.currency as Currency
      )
      const courierNote =
        checkout.courierPayableFeeMinor > 0
          ? ` (+${formatMinor(
              checkout.courierPayableFeeMinor,
              checkout.currency as Currency
            )} delivery due to ${checkout.deliveryProviderName ?? "courier"})`
          : ""
      const base = deps.storefrontBaseUrl?.trim().replace(/\/$/, "")
      const payUrl = base
        ? `${base}/pay/${encodeURIComponent(checkout.publicToken)}`
        : null

      if (payUrl?.startsWith("https://")) {
        return {
          type: "payment_request",
          body: `Order ${checkout.orderNumber} (${totalFormatted}${courierNote}) created. Complete payment via the link below:`,
          metadata: {
            orderId: checkout.orderId,
            orderNumber: checkout.orderNumber,
            paymentRequestId: checkout.paymentRequestId,
            publicToken: checkout.publicToken,
            amountMinor: checkout.totalMinor,
            currency: checkout.currency,
            expiresAt: checkout.expiresAt,
            payUrl,
            replyUrlButtons: [{ text: "Pay now", url: payUrl }],
          },
        }
      }

      return {
        type: "text",
        body: payUrl
          ? `Order ${checkout.orderNumber} (${totalFormatted}${courierNote}) created. Pay here: ${payUrl}`
          : `Order ${checkout.orderNumber} (${totalFormatted}${courierNote}) created. The store will send payment details shortly.`,
        metadata: {
          orderId: checkout.orderId,
          orderNumber: checkout.orderNumber,
        },
      }
    } catch (error) {
      const messageText =
        error instanceof Error && error.message
          ? error.message
          : "Unable to place order right now."
      return {
        type: "text",
        body: `${messageText} Send /cart to update your items.`,
        metadata: {},
      }
    }
  }

  if (action.type === "orders.list" || action.type === "orders.track") {
    const orders = await deps.listCustomerOrders({
      storeId,
      customerId: conversation.customerId,
      reference: action.type === "orders.track" ? action.reference : undefined,
      limit: 5,
    })
    if (orders.length === 0) {
      return {
        type: "text",
        body:
          action.type === "orders.track"
            ? `No order found matching "${action.reference}".`
            : "You have no orders yet in this store.",
        metadata: {},
      }
    }
    const lines = orders.map(
      (ord) =>
        `${ord.orderNumber} · ${formatMinor(ord.totalMinor, ord.currency)} · ${ord.status}`
    )
    return {
      type: "text",
      body: `Recent orders:\n${lines.join("\n")}`,
      metadata: {},
    }
  }

  if (action.type === "help.show") {
    return {
      type: "text",
      body: [
        "Available commands:",
        "/products — Browse products",
        "/search <name> — Search catalog",
        "/categories — View categories",
        "/add <number> [qty] — Add item to cart",
        "/cart — View cart · /checkout — Review & pay",
        "/orders — Recent order status",
        "/support — Request a staff member",
      ].join("\n"),
      metadata: {},
    }
  }

  if (action.type === "support.request") {
    return {
      type: "text",
      body: "Our team has been notified and will reply here shortly.",
      metadata: {},
    }
  }

  return null
}

export async function maybeHandleMessengerCommerceTrigger(input: {
  storeId: string
  text: string | null
  postbackPayload?: string | null
  conversation: InboxConversation
  message: InboxMessage
  deps: MessengerCommerceDeps
}): Promise<boolean> {
  const { deps, conversation } = input
  if (!deps.isEnabled()) return false
  if (!shouldAutomateChannelConversation(conversation)) return false

  const threadId = conversation.externalThreadId?.trim() || conversation.id
  const sessionKey = sessionKeyForScope({
    storeId: input.storeId,
    provider: conversation.channel,
    externalThreadId: threadId,
  })
  const session =
    (await deps.sessionDriver.read(sessionKey)) ?? createEmptyCommerceSession()
  const sessionCtx = toSessionActionContext(session)

  const action = input.postbackPayload
    ? (parseCommercePostback(input.postbackPayload, sessionCtx) ??
      resolveCommerceInput(input.text, sessionCtx, { allowPlainKeywords: true }))
    : resolveCommerceInput(input.text, sessionCtx, { allowPlainKeywords: true })
  if (!action) return false

  const reply = await resolveActionReply({
    action,
    storeId: input.storeId,
    conversation,
    message: input.message,
    sessionKey,
    session,
    deps,
  })
  if (!reply) return false

  const created = await deps.createReply({
    storeId: input.storeId,
    conversationId: conversation.id,
    senderUserId: null,
    pauseAutomation: false,
    type: reply.type,
    body: reply.body,
    metadata: {
      ...reply.metadata,
      commerceAction: action.type,
      triggerMessageId: input.message.id,
    },
    clientIdempotencyKey: `commerce:reply:${input.message.id}`,
  })

  if (!created.deduplicated) {
    await deps.enqueueOutbound({
      outboxId: created.outbox.id,
      messageId: created.message.id,
      storeId: input.storeId,
      connectionId: created.outbox.connectionId,
      conversationId: created.conversation.id,
      provider: created.conversation.channel,
    })
    await deps.publishFrame(input.storeId, {
      type: "inbox.message.created",
      storeId: input.storeId,
      conversationId: created.conversation.id,
      message: created.message,
    }).catch(() => {})
    await deps.publishFrame(input.storeId, {
      type: "inbox.conversation.updated",
      storeId: input.storeId,
      conversation: created.conversation,
    }).catch(() => {})
  }

  return true
}
