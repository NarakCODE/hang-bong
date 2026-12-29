import { randomBytes, randomInt, randomUUID } from "node:crypto"
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, or, sql } from "drizzle-orm"

import {
  ERROR_CODES,
  formatMinor,
  type Currency,
  type DeliveryQuoteExpectation,
  type OrderDraft as OrderDraftDto,
  type OrderFulfillmentMode,
  type StructuredLocationInputDto,
  type StructuredLocationSnapshotDto,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  LocationValidationError,
  validateStructuredLocation,
} from "@hangbong/location"
import {
  RESERVATION_TTL_MS,
  channelConnections,
  channelContacts,
  channelPosts,
  checkTransactionByMd5,
  commitOrderPayment,
  commitOrderReservations,
  createOrderPaymentProof,
  createOutboundMessageWithOutbox,
  createPaywayTransaction,
  customers,
  debitWallet,
  decryptSecret,
  deliveryProviders,
  deriveUnifiedOrderStatus,
  digitalStockItems,
  ensureWallet,
  findCustomerChannelContact,
  findLatestCustomerChannelConversation,
  findOrderChannelPostId,
  findOrderPlannedPostId,
  getDb,
  getStorePaywayCredentials,
  insertOrderItems,
  insertReservations,
  listOrderPaymentProofs,
  markOrderPaymentProofsReviewed,
  markPaymentRaw,
  orderDrafts,
  orderItems,
  orders,
  paymentTransactions,
  plannedPosts,
  productVariants,
  products,
  recordOrderStatusEvent,
  recordPlannedPostVisit,
  releaseOrder,
  reserveLines,
  resolveOrderPaymentToken,
  resolvePaywayClient,
  resolvePostTokenAttribution,
  resolveStoreQrAccount,
  settleTier2Payment,
  stockReservations,
  stores,
  toOrderPaymentProofDto,
  transferLiveDraftReservationsToOrder,
  withTenantTx,
  type Customer,
  type Order,
  type OrderItem,
  type PaymentTransaction,
  type Store,
  type StoreEntitlement,
  type StoreQrAccount,
  type Transaction,
} from "@hangbong/db"

import { enqueueOrderChannelSync } from "../../bot/channel.js"
import { env } from "../../env.js"
import { decodeCursor, encodeCursor } from "../../lib/cursor.js"
import { AppError, pgErrorCode, toAppError } from "../../lib/errors.js"
import { generateKhqr } from "../../lib/khqr.js"
import { renderKhqrCard, renderManualQrCard } from "../../lib/khqr-card.js"
import {
  resolveLocalMediaBuffer,
  resolveMediaUrl,
  uploadMedia,
  uploadPrivateMedia,
} from "../../lib/media.js"
import { publishStoreOrderEvent } from "../../lib/order-events.js"
import { publishInboxEvent } from "../../lib/ws-hub.js"
import { enqueueTelegram, enqueueTelegramBulk } from "../../queues.js"
import { invalidatePublicCatalog } from "../catalog/service.js"
import { safeEnqueueChannelOutbound } from "../channels/service.js"
import { dispatchStoreWebhookEvent } from "../growth/service.js"
import { emitStoreNotifications } from "../notifications/service.js"
import {
  buildOrderDeliverySnapshotColumns,
  resolveOrderFulfillmentTracking,
} from "../delivery/service-pure.js"
import { calculateStoreDeliveryQuoteForOrder } from "../delivery/service.js"
import {
  buildOrderProofImagePath,
  normalizeUploadedImage,
} from "../manual-qr/service.js"
import { sendDeduplicatedOrderStatusAlert } from "./status-alerts.js"
import { alertRecipients } from "../stores/service.js"

import {
  DIGITAL_KEY_TELEGRAM_KHQR_BLOCKED_MESSAGE,
  isDigitalKeyKhqrBlocked,
  type CheckoutChannel,
} from "./checkout-policy-pure.js"

const db = getDb()

export async function getStoreAnalytics(
  storeId: string,
  range: "today" | "7d" | "30d"
) {
  const now = new Date()
  let since: Date
  if (range === "today") {
    since = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    )
  } else if (range === "7d") {
    since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  } else {
    since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  }

  const [stats] = await db
    .select({
      totalOrderCount: sql<number>`count(*)::int`,
      paidOrderCount: sql<number>`count(*) filter (where ${orders.paymentStatus} in ('paid', 'partially_refunded'))::int`,
      paidRevenueMinor: sql<string>`coalesce(sum(${orders.totalMinor} - ${orders.refundedMinor}) filter (where ${orders.paymentStatus} in ('paid', 'partially_refunded')), 0)::bigint`,
      awaitingVerificationCount: sql<number>`count(*) filter (where ${orders.paymentStatus} = 'awaiting_verification')::int`,
    })
    .from(orders)
    .where(and(eq(orders.storeId, storeId), gte(orders.createdAt, since)))

  const totalOrderCount = stats?.totalOrderCount ?? 0
  const paidOrderCount = stats?.paidOrderCount ?? 0
  const paidRevenueMinor = Number(stats?.paidRevenueMinor ?? 0)
  const awaitingVerificationCount = stats?.awaitingVerificationCount ?? 0
  const conversionRate =
    totalOrderCount > 0
      ? Math.round((paidOrderCount / totalOrderCount) * 1000) / 10
      : 0

  return {
    range,
    paidRevenueMinor,
    paidOrderCount,
    totalOrderCount,
    awaitingVerificationCount,
    conversionRate,
  }
}

type CheckoutInput = {
  store: Store
  entitlement: StoreEntitlement
  customer: Customer
  items: Array<{ variantId: string; qty: number; note?: string | null }>
  paymentMethod: "khqr_direct" | "aba_payway" | "cod" | "wallet"
  qrAccountId?: string | null
  fulfillmentMode?: OrderFulfillmentMode
  deliveryProviderId?: string | null
  deliveryRateId?: string | null
  deliveryZoneId?: string | null
  deliveryQuote?: DeliveryQuoteExpectation | null
  freeShipping?: boolean
  manualDeliveryFeeMinor?: number | null
  canOverrideDeliveryFee?: boolean
  channel?: CheckoutChannel
  postToken?: string
  draftId?: string
  phone?: string
  address?: string
  deliveryLocation?: StructuredLocationInputDto | null
  note?: string
}

type ResolvedCheckoutLinesResult = {
  lines: Awaited<ReturnType<typeof reserveLines>>
  extraLinesToReserve: Awaited<ReturnType<typeof reserveLines>>
  transferDraftId: string | null
  draftPlannedPostId: string | null
}

async function resolveCheckoutLinesWithDraftTransfer(
  tx: Transaction,
  input: {
    storeId: string
    customerId: string
    draftId?: string | null
    requireOwnership: boolean
    items: Array<{ variantId: string; qty: number; note?: string | null }>
  }
): Promise<ResolvedCheckoutLinesResult> {
  if (!input.draftId) {
    const lines =
      input.items.length > 0
        ? await reserveLines(tx, { storeId: input.storeId, lines: input.items })
        : []
    return {
      lines,
      extraLinesToReserve: lines,
      transferDraftId: null,
      draftPlannedPostId: null,
    }
  }

  const [draft] = await tx
    .select({
      id: orderDrafts.id,
      customerId: orderDrafts.customerId,
      liveSessionId: orderDrafts.liveSessionId,
      plannedPostId: orderDrafts.plannedPostId,
      status: orderDrafts.status,
    })
    .from(orderDrafts)
    .where(
      and(eq(orderDrafts.id, input.draftId), eq(orderDrafts.storeId, input.storeId))
    )
    .for("update")

  const canUseDraft =
    draft &&
    draft.status === "draft" &&
    (!input.requireOwnership ||
      draft.customerId === input.customerId ||
      draft.liveSessionId !== null)

  if (!canUseDraft) {
    const lines =
      input.items.length > 0
        ? await reserveLines(tx, { storeId: input.storeId, lines: input.items })
        : []
    return {
      lines,
      extraLinesToReserve: lines,
      transferDraftId: null,
      draftPlannedPostId: draft?.plannedPostId ?? null,
    }
  }

  const activeDraftReservations = await tx
    .select()
    .from(stockReservations)
    .where(
      and(
        eq(stockReservations.storeId, input.storeId),
        eq(stockReservations.orderDraftId, draft.id),
        eq(stockReservations.status, "active")
      )
    )
    .for("update")

  if (activeDraftReservations.length === 0) {
    const lines =
      input.items.length > 0
        ? await reserveLines(tx, { storeId: input.storeId, lines: input.items })
        : []
    return {
      lines,
      extraLinesToReserve: lines,
      transferDraftId: draft.liveSessionId ? draft.id : null,
      draftPlannedPostId: draft.plannedPostId ?? null,
    }
  }

  const mergedRequested = new Map<string, number>()
  const notesByVariant = new Map<string, string[]>()
  for (const item of input.items) {
    mergedRequested.set(
      item.variantId,
      (mergedRequested.get(item.variantId) ?? 0) + item.qty
    )
    const cleanNote = item.note?.trim()
    if (cleanNote) {
      const existing = notesByVariant.get(item.variantId) ?? []
      if (!existing.includes(cleanNote)) existing.push(cleanNote)
      notesByVariant.set(item.variantId, existing)
    }
  }

  const heldRowsByVariant = new Map<string, typeof activeDraftReservations>()
  for (const row of activeDraftReservations) {
    const list = heldRowsByVariant.get(row.variantId) ?? []
    list.push(row)
    heldRowsByVariant.set(row.variantId, list)
  }

  const isForeignLiveDraft =
    input.requireOwnership && draft.customerId !== input.customerId

  if (isForeignLiveDraft) {
    const matchesAnyHeldVariant = [...heldRowsByVariant.keys()].some(
      (variantId) => (mergedRequested.get(variantId) ?? 0) > 0
    )
    if (!matchesAnyHeldVariant) {
      const lines =
        input.items.length > 0
          ? await reserveLines(tx, { storeId: input.storeId, lines: input.items })
          : []
      return {
        lines,
        extraLinesToReserve: lines,
        transferDraftId: null,
        draftPlannedPostId: null,
      }
    }
  }

  const now = new Date()
  const lines: Awaited<ReturnType<typeof reserveLines>> = []
  const extraRequests: Array<{ variantId: string; qty: number; note?: string | null }> = []

  // Release any held reservations for items removed or reduced by the draft owner.
  if (!isForeignLiveDraft) for (const [variantId, rows] of heldRowsByVariant.entries()) {
    const heldQty = rows.reduce((sum, r) => sum + r.qty, 0)
    const requestedQty = mergedRequested.get(variantId) ?? 0
    if (requestedQty >= heldQty) continue

    let toRelease = heldQty - requestedQty
    const releasedResIds: string[] = []
    const releasedDigitalIds: string[] = []
    let actuallyReleased = 0

    for (const row of rows) {
      if (toRelease <= 0) break
      if (row.qty <= toRelease) {
        releasedResIds.push(row.id)
        if (row.digitalStockItemId) releasedDigitalIds.push(row.digitalStockItemId)
        toRelease -= row.qty
        actuallyReleased += row.qty
        row.qty = 0
      } else {
        await tx
          .update(stockReservations)
          .set({ qty: row.qty - toRelease })
          .where(eq(stockReservations.id, row.id))
        actuallyReleased += toRelease
        row.qty -= toRelease
        toRelease = 0
      }
    }

    if (releasedResIds.length > 0) {
      await tx
        .update(stockReservations)
        .set({ status: "released" })
        .where(inArray(stockReservations.id, releasedResIds))
    }
    if (releasedDigitalIds.length > 0) {
      await tx
        .update(digitalStockItems)
        .set({ status: "available", reservedOrderId: null })
        .where(
          and(
            inArray(digitalStockItems.id, releasedDigitalIds),
            eq(digitalStockItems.status, "reserved")
          )
        )
    }
    if (actuallyReleased > 0) {
      await tx
        .update(productVariants)
        .set({
          reservedQty: sql`greatest(0, ${productVariants.reservedQty} - ${actuallyReleased})`,
          updatedAt: now,
        })
        .where(
          and(
            eq(productVariants.id, variantId),
            eq(productVariants.storeId, input.storeId)
          )
        )
    }
  }

  for (const variantId of [...mergedRequested.keys()].sort()) {
    const requestedQty = mergedRequested.get(variantId) ?? 0
    if (requestedQty <= 0) continue
    const remainingHeldRows = (heldRowsByVariant.get(variantId) ?? []).filter(
      (r) => r.qty > 0
    )
    const heldQty = remainingHeldRows.reduce((sum, r) => sum + r.qty, 0)
    const coveredQty = Math.min(requestedQty, heldQty)
    const extraQty = requestedQty - coveredQty

    if (coveredQty > 0) {
      const [row] = await tx
        .select({
          variant: productVariants,
          product: products,
        })
        .from(productVariants)
        .innerJoin(
          products,
          and(
            eq(products.id, productVariants.productId),
            eq(products.storeId, productVariants.storeId)
          )
        )
        .where(
          and(
            eq(productVariants.id, variantId),
            eq(productVariants.storeId, input.storeId)
          )
        )
        .limit(1)
      if (!row || !row.product.active) {
        throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Product is not available")
      }
      const notes = notesByVariant.get(variantId)
      lines.push({
        variantId,
        productId: row.product.id,
        name: row.product.name,
        variantTitle: row.variant.title,
        fulfillmentType: row.product.fulfillmentType,
        qty: coveredQty,
        unitPriceMinor: row.variant.priceMinor,
        currency: row.variant.currency,
        digitalItemIds: remainingHeldRows
          .map((r) => r.digitalStockItemId)
          .filter((id): id is string => Boolean(id)),
        itemNote: notes?.length ? notes.join("; ").slice(0, 240) : null,
      })
    }

    if (extraQty > 0) {
      const notes = notesByVariant.get(variantId)
      extraRequests.push({
        variantId,
        qty: extraQty,
        note: notes?.length ? notes.join("; ").slice(0, 240) : null,
      })
    }
  }

  const extraReserved =
    extraRequests.length > 0
      ? await reserveLines(tx, { storeId: input.storeId, lines: extraRequests })
      : []

  for (const extra of extraReserved) {
    const existing = lines.find((l) => l.variantId === extra.variantId)
    if (existing) {
      existing.qty += extra.qty
      existing.digitalItemIds.push(...extra.digitalItemIds)
    } else {
      lines.push(extra)
    }
  }

  return {
    lines,
    extraLinesToReserve: extraReserved,
    transferDraftId: draft.id,
    draftPlannedPostId: draft.plannedPostId ?? null,
  }
}

async function validateOrderDeliveryLocation(
  location: StructuredLocationInputDto | null | undefined,
  fulfillmentMode: OrderFulfillmentMode
): Promise<StructuredLocationSnapshotDto | null> {
  if (fulfillmentMode === "pickup" || !location) return null
  try {
    return await validateStructuredLocation(location)
  } catch (error) {
    if (error instanceof LocationValidationError) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, error.message)
    }
    throw error
  }
}

export async function createCheckout(input: CheckoutInput) {
  if (input.store.status !== "active") {
    throw new AppError(
      ERROR_CODES.STORE_NOT_SHOPPABLE,
      403,
      "This store is not accepting orders"
    )
  }
  if (input.paymentMethod === "wallet" && !input.entitlement.walletEnabled) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Wallet checkout is not enabled"
    )
  }
  const paymentConfig = input.store.paymentConfigJson
  let selectedStoreQr: StoreQrAccount | null = null
  const wantsStoreQr =
    input.paymentMethod === "khqr_direct" &&
    (Boolean(input.qrAccountId) ||
      paymentConfig.mode === "static_qr" ||
      paymentConfig.bakongAccountId.trim().length === 0)
  if (wantsStoreQr) {
    try {
      selectedStoreQr = await resolveStoreQrAccount(db, input.store.id, {
        qrAccountId: input.qrAccountId ?? null,
        currency: input.store.currency as Currency,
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
  if (
    input.paymentMethod === "khqr_direct" &&
    !staticQrImageUrl &&
    paymentConfig.bakongAccountId.trim().length === 0
  ) {
    throw new AppError(
      ERROR_CODES.PAYMENT_NOT_CONFIGURED,
      409,
      input.channel === "dashboard"
        ? "Upload a payment QR before taking QR payments"
        : "KHQR isn't available at this shop right now. Please choose another way to pay."
    )
  }

  const paywayCreds = await getStorePaywayCredentials(input.store.id)
  const effectiveFulfillmentModeForLocation = input.fulfillmentMode ?? "delivery"
  const validatedDeliveryLocation = await validateOrderDeliveryLocation(
    input.deliveryLocation,
    effectiveFulfillmentModeForLocation
  )

  if (
    input.paymentMethod === "aba_payway" &&
    paywayCreds.environment === "production" &&
    (!paywayCreds.merchantId || !paywayCreds.apiKey)
  ) {
    throw new AppError(
      ERROR_CODES.PAYMENT_NOT_CONFIGURED,
      409,
      "Configure ABA PayWay credentials before accepting PayWay payments"
    )
  }

  const cleanPostToken = input.postToken?.trim()
  const postAttribution = cleanPostToken
    ? await resolvePostTokenAttribution(input.store.id, cleanPostToken).catch(
        () => null
      )
    : null
  if (cleanPostToken && postAttribution) {
    await recordPlannedPostVisit({
      storeId: input.store.id,
      token: cleanPostToken,
      visitorKey: `customer:${input.customer.id}`,
      customerId: input.customer.id,
    }).catch(() => undefined)
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const created = await withTenantTx(input.store.id, async (tx) => {
        const resolvedLines = await resolveCheckoutLinesWithDraftTransfer(tx, {
          storeId: input.store.id,
          customerId: input.customer.id,
          draftId: input.draftId,
          requireOwnership: true,
          items: input.items,
        })
        const { lines, extraLinesToReserve, transferDraftId, draftPlannedPostId } =
          resolvedLines
        if (
          isDigitalKeyKhqrBlocked({
            paymentMethod: input.paymentMethod,
            fulfillmentTypes: lines.map((line) => line.fulfillmentType),
            channel: input.channel,
            allowTelegramDigitalKhqr: env.ALLOW_TELEGRAM_DIGITAL_KHQR,
          })
        ) {
          throw new AppError(
            ERROR_CODES.FORBIDDEN,
            403,
            DIGITAL_KEY_TELEGRAM_KHQR_BLOCKED_MESSAGE
          )
        }
        if (lines.some((line) => line.currency !== input.store.currency)) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            400,
            "Variant currency does not match the store"
          )
        }
        const subtotalMinor = lines.reduce(
          (sum, line) => sum + line.unitPriceMinor * line.qty,
          0
        )
        const fulfillmentMode = input.fulfillmentMode ?? "delivery"
        const hasManualOverrideRequest = Boolean(
          input.freeShipping ||
            (input.manualDeliveryFeeMinor !== undefined &&
              input.manualDeliveryFeeMinor !== null)
        )
        const { quote } = await calculateStoreDeliveryQuoteForOrder(tx, {
          storeId: input.store.id,
          orderCurrency: input.store.currency as Currency,
          subtotalMinor,
          discountMinor: 0,
          usdToKhrRate: paywayCreds.usdToKhrRate,
          fulfillmentMode,
          paymentMethod: input.paymentMethod,
          providerId: input.deliveryProviderId,
          rateId: input.deliveryRateId,
          zoneId: input.deliveryZoneId,
          deliveryLocation: validatedDeliveryLocation,
          useStoreDefaultRate:
            fulfillmentMode === "delivery" &&
            !input.deliveryRateId &&
            !input.deliveryZoneId &&
            !input.deliveryProviderId &&
            !hasManualOverrideRequest,
          staffOverride: hasManualOverrideRequest
            ? {
                freeShipping: input.freeShipping,
                manualFeeMinor: input.manualDeliveryFeeMinor,
                canOverridePermission: Boolean(input.canOverrideDeliveryFee),
              }
            : null,
          expectedQuote: input.deliveryQuote,
        })
        const deliveryFeeMinor = quote.chargedFeeMinor
        const totalMinor = subtotalMinor + deliveryFeeMinor
        if (input.paymentMethod === "aba_payway" && totalMinor <= 0) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            400,
            "ABA PayWay requires an order total greater than zero"
          )
        }
        const orderId = randomUUID()
        const orderNumber = newOrderNumber()
        const expiresAt = new Date(Date.now() + RESERVATION_TTL_MS)
        let khqr: { qr: string; md5: string } | null = null
        if (
          input.paymentMethod === "khqr_direct" &&
          !staticQrImageUrl &&
          totalMinor > 0
        ) {
          try {
            khqr = generateKhqr({
              config: paymentConfig,
              amountMinor: totalMinor,
              currency: input.store.currency,
              billNumber: orderNumber,
              storeLabel: input.store.slug,
            })
          } catch (error) {
            throw new AppError(
              ERROR_CODES.PAYMENT_QR_FAILED,
              502,
              error instanceof Error ? error.message : "KHQR generation failed"
            )
          }
        }
        const channelPostId =
          postAttribution?.channelPostId ??
          (await findOrderChannelPostId(tx, input.store.id, input.customer.id))
        const plannedPostId =
          postAttribution?.plannedPostId ??
          draftPlannedPostId ??
          (await findOrderPlannedPostId(tx, input.store.id, input.customer.id))
        const [order] = await tx
          .insert(orders)
          .values({
            id: orderId,
            storeId: input.store.id,
            customerId: input.customer.id,
            orderNumber,
            paymentStatus: "unpaid",
            fulfillmentStatus: "pending",
            origin: input.channel === "telegram_bot" ? "telegram" : "storefront",
            channelPostId,
            plannedPostId,
            paymentMethod: input.paymentMethod,
            currency: input.store.currency,
            subtotalMinor,
            discountMinor: 0,
            totalMinor,
            ...buildOrderDeliverySnapshotColumns(quote),
            qrAccountId: selectedStoreQr?.id ?? null,
            qrBankName: selectedStoreQr?.bankName ?? null,
            qrAccountName: selectedStoreQr?.accountName ?? null,
            qrCurrency: selectedStoreQr?.currency ?? null,
            qrInstructions: selectedStoreQr?.instructions ?? null,
            qrImageUrl: selectedStoreQr?.qrImageUrl ?? staticQrImageUrl,
            codStatus: input.paymentMethod === "cod" ? "unpaid" : null,
            checkoutPhone: input.phone,
            checkoutAddress:
              input.address?.trim() ||
              validatedDeliveryLocation?.formattedEn ||
              undefined,
            deliveryLocationJson: validatedDeliveryLocation,
            checkoutNote: input.note,
            expiresAt,
          })
          .returning()
        if (!order) throw new Error("order insert failed")
        await recordOrderStatusEvent(tx, {
          storeId: input.store.id,
          orderId,
          fromPaymentStatus: null,
          toPaymentStatus: "unpaid",
          fromFulfillmentStatus: null,
          toFulfillmentStatus: "pending",
          reason: "order_created",
        })
        await insertOrderItems(tx, { storeId: input.store.id, orderId, lines })
        if (transferDraftId) {
          await transferLiveDraftReservationsToOrder(tx, {
            storeId: input.store.id,
            draftId: transferDraftId,
            orderId,
            expiresAt,
          })
        }
        if (extraLinesToReserve.length > 0) {
          await insertReservations(tx, {
            storeId: input.store.id,
            orderId,
            expiresAt,
            lines: extraLinesToReserve,
          })
        }
        if (input.paymentMethod !== "aba_payway") {
          await tx.insert(paymentTransactions).values({
            storeId: input.store.id,
            orderId,
            customerId: input.customer.id,
            purpose: "order",
            method: input.paymentMethod,
            provider:
              input.paymentMethod === "cod"
                ? "cod"
                : input.paymentMethod === "wallet"
                  ? "wallet"
                  : "khqr_direct",
            environment: "production",
            paymentOption:
              input.paymentMethod === "cod"
                ? "cod"
                : input.paymentMethod === "wallet"
                  ? "wallet"
                  : "abapay_khqr",
            exchangeRateKhr: paywayCreds.usdToKhrRate,
            tier:
              input.paymentMethod === "khqr_direct" ? paymentConfig.tier : null,
            amountMinor: totalMinor,
            currency: input.store.currency,
            status: "pending",
            khqrMd5: khqr?.md5 ?? null,
            khqrString: khqr?.qr ?? null,
            khqrImageUrl:
              input.paymentMethod === "khqr_direct" ? staticQrImageUrl : null,
            expiresAt,
          })
        }
        if (input.paymentMethod === "wallet") {
          await ensureWallet(tx, {
            storeId: input.store.id,
            customerId: input.customer.id,
            currency: input.store.currency,
          })
          if (totalMinor > 0) {
            await debitWallet(tx, {
              storeId: input.store.id,
              customerId: input.customer.id,
              currency: input.store.currency,
              amountMinor: totalMinor,
              orderId,
              dedupeKey: `order:${orderId}:wallet_debit`,
            })
          }
          const paid = await commitOrderPayment(tx, orderId, {
            externalRef: "wallet",
          })
          return paid.order
        }
        return order
      })

      const finalizedOrder = created
      if (input.paymentMethod === "aba_payway") {
        const tranId = `HB${Date.now().toString(36).toUpperCase()}${randomBytes(4).toString("hex").toUpperCase()}`
        const client = resolvePaywayClient({
          environment: paywayCreds.environment,
          merchantId: paywayCreds.merchantId,
          apiKey: paywayCreds.apiKey,
          baseUrl: env.PAYWAY_API_BASE_URL,
        })
        const checkout = await client.createCheckout({
          tranId,
          amountMinor: created.totalMinor,
          currency: created.currency as Currency,
          paymentOption: "abapay_khqr",
          customerFirstName: input.customer.firstName,
          customerLastName: input.customer.lastName,
          customerPhone: input.phone ?? input.customer.phone,
          itemsSummary: created.orderNumber,
        })
        if (checkout.status === "error") {
          await withTenantTx(input.store.id, (tx) =>
            releaseOrder(
              tx,
              created.id,
              "rejected",
              checkout.errorMessage ?? "PayWay checkout failed"
            )
          ).catch(() => undefined)
          throw new AppError(
            ERROR_CODES.PAYMENT_QR_FAILED,
            502,
            checkout.errorMessage ?? "ABA PayWay checkout failed"
          )
        }
        await createPaywayTransaction({
          storeId: input.store.id,
          orderId: created.id,
          customerId: input.customer.id,
          purpose: "order",
          method: "aba_payway",
          provider: "aba_payway",
          environment: paywayCreds.environment,
          tranId,
          txType: "full",
          paymentOption: "abapay_khqr",
          amountMinor: created.totalMinor,
          currency: created.currency as Currency,
          exchangeRateKhr: paywayCreds.usdToKhrRate,
          khqrString: checkout.khqrString,
          abapayDeeplink: checkout.abapayDeeplink,
          checkoutUrl: checkout.checkoutUrl,
          expiresAt: created.expiresAt,
          rawJson: checkout.raw,
        })
      }

      const withImage = await finalizeCreatedOrder(
        input.store,
        finalizedOrder,
        input.customer
      )
      if (input.phone?.trim() || input.address?.trim() || validatedDeliveryLocation) {
        await db
          .update(customers)
          .set({
            ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
            ...(input.address?.trim()
              ? { defaultAddress: input.address.trim() }
              : validatedDeliveryLocation?.formattedEn
                ? { defaultAddress: validatedDeliveryLocation.formattedEn }
                : {}),
            ...(validatedDeliveryLocation
              ? { defaultLocationJson: validatedDeliveryLocation }
              : {}),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(customers.id, input.customer.id),
              eq(customers.storeId, input.store.id)
            )
          )
          .catch(() => undefined)
      }
      const items = await itemsOf(withImage.id)
      return presentOrder(withImage, items, input.customer)
    } catch (error) {
      if (pgErrorCode(error) === "23505") continue
      if (error instanceof AppError) throw error
      throw error
    }
  }
  throw new AppError(
    ERROR_CODES.CONFLICT,
    409,
    "Could not allocate an order number"
  )
}

export async function finalizeCreatedOrder(
  store: Store,
  created: Order,
  customer: Customer
): Promise<Order> {
  if (created.paymentMethod === "khqr_direct") {
    const primaryTx = await getOrderPrimaryPaymentTx(created.storeId, created.id)
    if (primaryTx?.khqrString && !primaryTx.khqrImageUrl) {
      await attachKhqrCard(created, primaryTx)
    }
  }
  const unifiedStatus = deriveUnifiedOrderStatus(
    created.paymentStatus,
    created.fulfillmentStatus
  )
  if (unifiedStatus === "paid") {
    await notifyPaid(created)
  } else {
    await notifyNewOrder(created, customer)
  }
  await emitStoreNotifications({
    storeId: store.id,
    permission: "orders:view",
    type: "order.created",
    severity: "info",
    title: `New order ${created.orderNumber}`,
    body: `${formatMinor(created.totalMinor, created.currency)} · ${await formatCustomerLabel(store.id, customer)}`,
    href: "/dashboard/orders",
    entityType: "order",
    entityId: created.id,
    metadata: {
      orderId: created.id,
      orderNumber: created.orderNumber,
      totalMinor: created.totalMinor,
      currency: created.currency,
      status: unifiedStatus,
    },
    dedupeKey: `order:created:${created.id}`,
  })
  publishStoreOrderEvent(store.id, {
    type: "created",
    orderId: created.id,
    orderNumber: created.orderNumber,
    status: unifiedStatus,
  })
  await invalidatePublicCatalog(store.id)
  await enqueueOrderChannelSync(store.id, created.id)
  void dispatchStoreWebhookEvent(store.id, "order.created", {
    orderId: created.id,
    orderNumber: created.orderNumber,
    status: unifiedStatus,
    currency: created.currency,
    totalMinor: created.totalMinor,
    trackingToken: created.trackingToken,
  })
  return created
}

export async function createOrderFromDraftInTx(
  tx: Transaction,
  input: {
    store: Store
    entitlement: StoreEntitlement
    draft: OrderDraftDto
    paymentMethod: "khqr_direct" | "aba_payway" | "cod" | "wallet"
    fulfillmentMode?: OrderFulfillmentMode
    deliveryProviderId?: string | null
    deliveryRateId?: string | null
    deliveryZoneId?: string | null
    freeShipping?: boolean
    manualDeliveryFeeMinor?: number | null
    deliveryQuote?: DeliveryQuoteExpectation | null
    canOverrideDeliveryFee?: boolean
    exchangeRateKhr?: number
    qrAccountId?: string | null
    phone?: string
    address?: string
    note?: string
  }
): Promise<string> {
  if (input.store.status !== "active") {
    throw new AppError(
      ERROR_CODES.STORE_NOT_SHOPPABLE,
      403,
      "This store is not accepting orders"
    )
  }
  if (input.paymentMethod === "wallet" && !input.entitlement.walletEnabled) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Wallet checkout is not enabled"
    )
  }
  const paymentConfig = input.store.paymentConfigJson
  let selectedStoreQr: StoreQrAccount | null = null
  const wantsStoreQr =
    input.paymentMethod === "khqr_direct" &&
    (Boolean(input.qrAccountId) ||
      paymentConfig.mode === "static_qr" ||
      paymentConfig.bakongAccountId.trim().length === 0)
  if (wantsStoreQr) {
    try {
      selectedStoreQr = await resolveStoreQrAccount(db, input.store.id, {
        qrAccountId: input.qrAccountId ?? null,
        currency: input.store.currency as Currency,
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
  if (
    input.paymentMethod === "khqr_direct" &&
    !staticQrImageUrl &&
    paymentConfig.bakongAccountId.trim().length === 0
  ) {
    throw new AppError(
      ERROR_CODES.PAYMENT_NOT_CONFIGURED,
      409,
      "Upload a payment QR before taking QR payments"
    )
  }

  const catalogDraftItems = input.draft.items.filter(
    (item): item is OrderDraftDto["items"][number] & { variantId: string } =>
      item.kind === "catalog" && Boolean(item.variantId)
  )
  const customDraftItems = input.draft.items.filter(
    (item) => item.kind === "custom"
  )

  const resolvedDraftLines = await resolveCheckoutLinesWithDraftTransfer(tx, {
    storeId: input.store.id,
    customerId: input.draft.customerId,
    draftId: input.draft.id,
    requireOwnership: false,
    items: catalogDraftItems.map((item) => ({
      variantId: item.variantId,
      qty: item.qty,
    })),
  })
  const { lines, extraLinesToReserve, transferDraftId, draftPlannedPostId } =
    resolvedDraftLines

  if (
    isDigitalKeyKhqrBlocked({
      paymentMethod: input.paymentMethod,
      fulfillmentTypes: lines.map((line) => line.fulfillmentType),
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
  if (lines.some((line) => line.currency !== input.draft.currency)) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Variant currency does not match the order draft"
    )
  }

  const catalogSubtotal = lines.reduce(
    (sum, line) => sum + line.unitPriceMinor * line.qty,
    0
  )
  const customSubtotal = customDraftItems.reduce(
    (sum, item) => sum + item.unitPriceMinor * item.qty,
    0
  )
  const subtotalMinor = catalogSubtotal + customSubtotal
  const deliveryChangedInConfirm =
    input.fulfillmentMode !== undefined ||
    input.deliveryProviderId !== undefined ||
    input.deliveryRateId !== undefined ||
    input.deliveryZoneId !== undefined ||
    input.freeShipping !== undefined ||
    input.manualDeliveryFeeMinor !== undefined
  const effectiveFulfillmentMode =
    input.fulfillmentMode ?? input.draft.fulfillmentMode ?? "delivery"
  const effectiveProviderId =
    input.deliveryProviderId !== undefined
      ? input.deliveryProviderId
      : input.draft.deliveryProviderId
  const effectiveRateId =
    input.deliveryRateId !== undefined
      ? input.deliveryRateId
      : input.draft.deliveryRateId
  const effectiveZoneId =
    input.deliveryZoneId !== undefined
      ? input.deliveryZoneId
      : input.draft.deliveryZoneId
  const effectiveFreeShipping =
    input.freeShipping !== undefined
      ? input.freeShipping
      : input.draft.freeShippingOverride
  const effectiveManualFeeMinor =
    input.manualDeliveryFeeMinor !== undefined
      ? input.manualDeliveryFeeMinor
      : input.draft.manualDeliveryFeeMinor
  const hasManualOverrideRequest = Boolean(
    effectiveFreeShipping ||
      (effectiveManualFeeMinor !== undefined && effectiveManualFeeMinor !== null)
  )
  const isLegacyUnversionedDraft =
    input.draft.deliveryQuoteVersion === null &&
    !deliveryChangedInConfirm &&
    !hasManualOverrideRequest &&
    !effectiveRateId &&
    !effectiveProviderId &&
    !effectiveZoneId &&
    effectiveFulfillmentMode === "delivery" &&
    input.draft.deliveryFeeMinor !== input.store.paymentConfigJson.deliveryFeeMinor

  let quoteColumns: ReturnType<typeof buildOrderDeliverySnapshotColumns>
  let deliveryFeeMinor: number

  if (isLegacyUnversionedDraft) {
    deliveryFeeMinor = input.draft.deliveryFeeMinor
    quoteColumns = {
      deliveryFeeMinor,
      courierPayableFeeMinor: 0,
      fulfillmentMode: "delivery",
      deliveryZoneId: null,
      deliveryZoneName: null,
      deliveryProviderId: null,
      deliveryProviderCode: null,
      deliveryProviderName: null,
      deliveryProviderNameKm: null,
      deliveryRateId: null,
      deliveryRateName: null,
      deliveryRateNameKm: null,
      deliveryRateVersion: null,
      deliveryQuoteVersion: null,
      deliveryRateCurrency: input.draft.currency as Currency,
      deliveryRateAmountMinor: deliveryFeeMinor,
      deliveryFreeShippingThresholdMinor: null,
      deliveryFeeCollectionMode: "included_in_order",
      deliveryFeeSource: input.draft.deliveryFeeSource ?? "store_fallback",
      exchangeRateKhr: input.exchangeRateKhr ?? 4100,
    }
  } else {
    const defaultExpectedQuote: DeliveryQuoteExpectation | null =
      input.deliveryQuote ??
      (!deliveryChangedInConfirm && input.draft.deliveryQuoteVersion !== null
        ? {
            quoteVersion: input.draft.deliveryQuoteVersion,
            rateId: input.draft.deliveryRateId,
            rateVersion: input.draft.deliveryRateVersion,
            zoneId: input.draft.deliveryZoneId,
            fulfillmentMode: input.draft.fulfillmentMode,
            feeCollectionMode: input.draft.deliveryFeeCollectionMode,
            currency: input.draft.currency as Currency,
            chargedFeeMinor: input.draft.deliveryFeeMinor,
            courierPayableFeeMinor: input.draft.courierPayableFeeMinor,
          }
        : null)

    const { quote } = await calculateStoreDeliveryQuoteForOrder(tx, {
      storeId: input.store.id,
      orderCurrency: input.draft.currency as Currency,
      subtotalMinor,
      discountMinor: 0,
      usdToKhrRate: input.exchangeRateKhr ?? 4100,
      fulfillmentMode: effectiveFulfillmentMode,
      paymentMethod: input.paymentMethod,
      providerId: effectiveProviderId,
      rateId: effectiveRateId,
      zoneId: effectiveZoneId,
      useStoreDefaultRate:
        effectiveFulfillmentMode === "delivery" &&
        !effectiveRateId &&
        !effectiveZoneId &&
        !effectiveProviderId &&
        !hasManualOverrideRequest &&
        (deliveryChangedInConfirm ||
          input.draft.deliveryRateId !== null ||
          input.draft.deliveryQuoteVersion !== null),
      staffOverride: hasManualOverrideRequest
        ? {
            freeShipping: effectiveFreeShipping,
            manualFeeMinor: effectiveManualFeeMinor,
            canOverridePermission: Boolean(input.canOverrideDeliveryFee),
          }
        : null,
      expectedQuote: defaultExpectedQuote,
    })
    deliveryFeeMinor = quote.chargedFeeMinor
    quoteColumns = buildOrderDeliverySnapshotColumns(quote)
  }

  const totalMinor = subtotalMinor + deliveryFeeMinor
  if (input.paymentMethod === "aba_payway" && totalMinor <= 0) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "ABA PayWay requires an order total greater than zero"
    )
  }
  const channelPostId = await findOrderChannelPostId(
    tx,
    input.store.id,
    input.draft.customerId
  )
  const plannedPostId =
    draftPlannedPostId ??
    (await findOrderPlannedPostId(tx, input.store.id, input.draft.customerId))
  const expiresAt = new Date(Date.now() + RESERVATION_TTL_MS)

  let order: Order | undefined
  let khqr: { qr: string; md5: string } | null = null

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const orderId = randomUUID()
    const orderNumber = newOrderNumber()
    khqr = null
    if (
      input.paymentMethod === "khqr_direct" &&
      !staticQrImageUrl &&
      totalMinor > 0
    ) {
      try {
        khqr = generateKhqr({
          config: paymentConfig,
          amountMinor: totalMinor,
          currency: input.draft.currency,
          billNumber: orderNumber,
          storeLabel: input.store.slug,
        })
      } catch (error) {
        throw new AppError(
          ERROR_CODES.PAYMENT_QR_FAILED,
          502,
          error instanceof Error ? error.message : "KHQR generation failed"
        )
      }
    }

    await tx.execute(sql`SAVEPOINT draft_order_insert`)
    try {
      const [inserted] = await tx
        .insert(orders)
        .values({
          id: orderId,
          storeId: input.store.id,
          customerId: input.draft.customerId,
          orderNumber,
          paymentStatus: "unpaid",
          fulfillmentStatus: "pending",
          origin: "inbox",
          channelPostId,
          plannedPostId,
          paymentMethod: input.paymentMethod,
          currency: input.draft.currency,
          subtotalMinor,
          discountMinor: 0,
          totalMinor,
          ...quoteColumns,
          codStatus: input.paymentMethod === "cod" ? "unpaid" : null,
          checkoutPhone: input.phone,
          checkoutAddress: input.address,
          checkoutNote: input.note ?? input.draft.note ?? undefined,
          expiresAt,
        })
        .returning()
      if (inserted) {
        await recordOrderStatusEvent(tx, {
          storeId: input.store.id,
          orderId: inserted.id,
          fromPaymentStatus: null,
          toPaymentStatus: "unpaid",
          fromFulfillmentStatus: null,
          toFulfillmentStatus: "pending",
          reason: "order_draft_confirmed",
        })
      }
      await tx.execute(sql`RELEASE SAVEPOINT draft_order_insert`)
      order = inserted
      break
    } catch (error) {
      await tx.execute(sql`ROLLBACK TO SAVEPOINT draft_order_insert`)
      if (pgErrorCode(error) === "23505") continue
      throw error
    }
  }

  if (!order) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Could not allocate an order number"
    )
  }

  if (lines.length > 0) {
    await insertOrderItems(tx, {
      storeId: input.store.id,
      orderId: order.id,
      lines,
    })
  }
  if (transferDraftId) {
    await transferLiveDraftReservationsToOrder(tx, {
      storeId: input.store.id,
      draftId: transferDraftId,
      orderId: order.id,
      expiresAt,
    })
  }
  if (extraLinesToReserve.length > 0) {
    await insertReservations(tx, {
      storeId: input.store.id,
      orderId: order.id,
      expiresAt,
      lines: extraLinesToReserve,
    })
  }

  if (customDraftItems.length > 0) {
    await tx.insert(orderItems).values(
      customDraftItems.map((item) => ({
        storeId: input.store.id,
        orderId: order.id,
        productId: null,
        variantId: null,
        name: item.title,
        variantTitle: "Custom item",
        fulfillmentType: "service" as const,
        quantity: item.qty,
        unitPriceMinor: item.unitPriceMinor,
        lineTotalMinor: item.unitPriceMinor * item.qty,
      }))
    )
  }

  if (input.paymentMethod !== "aba_payway") {
    await tx.insert(paymentTransactions).values({
      storeId: input.store.id,
      orderId: order.id,
      customerId: input.draft.customerId,
      purpose: "order",
      method: input.paymentMethod,
      provider:
        input.paymentMethod === "cod"
          ? "cod"
          : input.paymentMethod === "wallet"
            ? "wallet"
            : "khqr_direct",
      environment: "production",
      paymentOption:
        input.paymentMethod === "cod"
          ? "cod"
          : input.paymentMethod === "wallet"
            ? "wallet"
            : "abapay_khqr",
      exchangeRateKhr: input.exchangeRateKhr ?? 4100,
      tier:
        input.paymentMethod === "khqr_direct"
          ? staticQrImageUrl
            ? "tier1"
            : paymentConfig.tier
          : null,
      amountMinor: totalMinor,
      currency: input.draft.currency,
      status: "pending",
      khqrMd5: khqr?.md5 ?? null,
      khqrString: khqr?.qr ?? null,
      khqrImageUrl:
        input.paymentMethod === "khqr_direct" ? staticQrImageUrl : null,
      expiresAt,
    })
  }

  if (input.paymentMethod === "wallet") {
    await ensureWallet(tx, {
      storeId: input.store.id,
      customerId: input.draft.customerId,
      currency: input.draft.currency,
    })
    if (totalMinor > 0) {
      await debitWallet(tx, {
        storeId: input.store.id,
        customerId: input.draft.customerId,
        currency: input.draft.currency,
        amountMinor: totalMinor,
        orderId: order.id,
        dedupeKey: `order:${order.id}:wallet_debit`,
      })
    }
    await commitOrderPayment(tx, order.id, { externalRef: "wallet" })
  }

  return order.id
}

export async function listStoreOrders(
  storeId: string,
  query: {
    cursor?: string
    limit: number
    status?: string
    updatedAfter?: string
  }
) {
  return listOrders(storeId, query, null)
}

export async function latestKhqrOrder(storeId: string, customerId: string) {
  const [order] = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.storeId, storeId),
        eq(orders.customerId, customerId),
        eq(orders.paymentMethod, "khqr_direct"),
        or(
          eq(orders.paymentStatus, "unpaid"),
          eq(orders.paymentStatus, "awaiting_verification")
        )
      )
    )
    .orderBy(desc(orders.createdAt))
    .limit(1)
  return order ?? null
}

export async function listCustomerOrders(
  storeId: string,
  customerId: string,
  query: { cursor?: string; limit: number; status?: string }
) {
  return listOrders(storeId, query, customerId)
}

export async function getOrder(
  storeId: string,
  orderId: string,
  customerId?: string
) {
  const order = await requireOrder(storeId, orderId, customerId)
  const [items, [customer]] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    db
      .select()
      .from(customers)
      .where(eq(customers.id, order.customerId))
      .limit(1),
  ])
  return presentOrder(order, items, customer ?? null)
}

export async function decidePayment(
  storeId: string,
  orderId: string,
  decision: "approve" | "reject",
  reason?: string,
  actorUserId?: string,
  options?: { transactionRef?: string; proofId?: string }
) {
  const order = await requireOrder(storeId, orderId)
  if (decision === "reject") {
    const released = await withTenantTx(storeId, async (tx) => {
      await markOrderPaymentProofsReviewed(tx, {
        storeId,
        orderId: order.id,
        proofId: options?.proofId ?? null,
        decision: "rejected",
        actorUserId: actorUserId ?? null,
        reviewNote: reason ?? null,
      })
      return releaseOrder(tx, order.id, "rejected", reason)
    })
    const nextOrder = released.order ?? order
    const alertResult = await sendDeduplicatedOrderStatusAlert({
      order: nextOrder,
      status: "rejected",
      reason,
    })
    if (!alertResult.sent) {
      await notifyRejected(nextOrder, reason)
    }
    publishStoreOrderEvent(storeId, {
      type: "updated",
      orderId: nextOrder.id,
      orderNumber: nextOrder.orderNumber,
      status: deriveUnifiedOrderStatus(
        nextOrder.paymentStatus,
        nextOrder.fulfillmentStatus
      ),
    })
    await invalidatePublicCatalog(storeId)
    await enqueueOrderChannelSync(storeId, order.id)
    void dispatchStoreWebhookEvent(storeId, "order.cancelled", {
      orderId: nextOrder.id,
      orderNumber: nextOrder.orderNumber,
      reason: reason ?? null,
    })
    return presentOrder(nextOrder, await itemsOf(order.id))
  }
  let paid: { alreadyPaid: boolean; order: Order }
  try {
    paid = await withTenantTx(storeId, async (tx) => {
      await markOrderPaymentProofsReviewed(tx, {
        storeId,
        orderId: order.id,
        proofId: options?.proofId ?? null,
        decision: "approved",
        actorUserId: actorUserId ?? null,
        reviewNote: reason ?? null,
      })
      if (options?.transactionRef?.trim()) {
        await tx
          .update(orders)
          .set({
            paymentReference: options.transactionRef.trim(),
            updatedAt: new Date(),
          })
          .where(eq(orders.id, order.id))
      }
      return commitOrderPayment(tx, order.id, {
        externalRef: options?.transactionRef?.trim() || "staff",
        actorUserId,
      })
    })
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }
  if (!paid.alreadyPaid) {
    await notifyPaid(paid.order)
    await emitStoreNotifications({
      storeId,
      permission: "orders:view",
      excludeUserId: actorUserId,
      type: "order.paid",
      severity: "success",
      title: `Payment approved · ${paid.order.orderNumber}`,
      body: `${formatMinor(paid.order.totalMinor, paid.order.currency)} marked as paid.`,
      href: "/dashboard/orders",
      entityType: "order",
      entityId: paid.order.id,
      metadata: {
        orderId: paid.order.id,
        orderNumber: paid.order.orderNumber,
        totalMinor: paid.order.totalMinor,
        currency: paid.order.currency,
      },
      dedupeKey: `order:paid:${paid.order.id}`,
    })
    void dispatchStoreWebhookEvent(storeId, "order.paid", {
      orderId: paid.order.id,
      orderNumber: paid.order.orderNumber,
      currency: paid.order.currency,
      totalMinor: paid.order.totalMinor,
      paidAt: paid.order.paidAt?.toISOString() ?? new Date().toISOString(),
      trackingToken: paid.order.trackingToken,
    })
  }
  publishStoreOrderEvent(storeId, {
    type: "updated",
    orderId: paid.order.id,
    orderNumber: paid.order.orderNumber,
    status: deriveUnifiedOrderStatus(
      paid.order.paymentStatus,
      paid.order.fulfillmentStatus
    ),
  })
  await invalidatePublicCatalog(storeId)
  await enqueueOrderChannelSync(storeId, order.id)
  return presentOrder(paid.order, await itemsOf(order.id))
}

export async function checkTier2Payment(
  storeId: string,
  orderId: string,
  customerId?: string
) {
  const order = await requireOrder(storeId, orderId, customerId)
  const payment = await getOrderPrimaryPaymentTx(storeId, order.id)
  if (
    payment?.tier === "tier2" &&
    payment.khqrMd5 &&
    payment.status === "pending" &&
    (order.paymentStatus === "unpaid" ||
      order.paymentStatus === "awaiting_verification")
  ) {
    const check = await checkTransactionByMd5({
      md5: payment.khqrMd5,
      expectedAmountMinor: order.totalMinor,
      expectedCurrency: order.currency,
      token: env.BAKONG_API_TOKEN,
      baseUrl: env.BAKONG_API_BASE_URL,
    })
    if (check.state === "mismatch") {
      await markPaymentRaw(payment.id, check.raw)
    } else if (check.state === "settled") {
      const settled = await settleTier2Payment(payment.id, {
        externalRef: check.hash,
        raw: check.raw,
      })
      if (settled.applied && settled.order) {
        await notifyPaid(settled.order)
        await emitStoreNotifications({
          storeId,
          permission: "orders:view",
          type: "order.paid",
          severity: "success",
          title: `Payment received · ${settled.order.orderNumber}`,
          body: `${formatMinor(settled.order.totalMinor, settled.order.currency)} confirmed via KHQR.`,
          href: "/dashboard/orders",
          entityType: "order",
          entityId: settled.order.id,
          metadata: {
            orderId: settled.order.id,
            orderNumber: settled.order.orderNumber,
            totalMinor: settled.order.totalMinor,
            currency: settled.order.currency,
          },
          dedupeKey: `order:paid:${settled.order.id}`,
        })
        await invalidatePublicCatalog(storeId)
        await enqueueOrderChannelSync(storeId, order.id)
        publishStoreOrderEvent(storeId, {
          type: "updated",
          orderId: settled.order.id,
          orderNumber: settled.order.orderNumber,
          status: deriveUnifiedOrderStatus(
            settled.order.paymentStatus,
            settled.order.fulfillmentStatus
          ),
        })
      }
      return presentOrder(settled.order ?? order, await itemsOf(order.id))
    }
  }
  return presentOrder(order, await itemsOf(order.id))
}

export async function attachSlip(input: {
  storeId: string
  orderId: string
  customerId?: string
  image: Buffer
  contentType: string
  telegramFileId?: string
  transactionRef?: string
  senderBankName?: string
  claimedAmountMinor?: number
  transferredAt?: string
}) {
  const order = await requireOrder(
    input.storeId,
    input.orderId,
    input.customerId
  )
  if (
    order.paymentStatus !== "unpaid" &&
    order.paymentStatus !== "awaiting_verification" &&
    order.paymentStatus !== "rejected"
  ) {
    throw new AppError(
      ERROR_CODES.ORDER_NOT_PAYABLE,
      409,
      "This order is not waiting for a slip"
    )
  }
  const normalized = await normalizeUploadedImage({
    imageBase64: input.image.toString("base64"),
    contentType: input.contentType,
  })
  const proofKey = await uploadPrivateMedia(
    `private/orders/${input.storeId}/slips/${randomUUID()}.${normalized.ext}`,
    normalized.buffer,
    normalized.contentType
  )
  let proofId: string
  try {
    const createdProof = await createOrderPaymentProof({
      storeId: input.storeId,
      orderId: order.id,
      qrAccountId: order.qrAccountId ?? null,
      submittedByType: "customer",
      senderBankName: input.senderBankName ?? order.qrBankName ?? null,
      transactionRef: input.transactionRef ?? null,
      claimedAmountMinor: input.claimedAmountMinor ?? order.totalMinor,
      currency: order.currency as Currency,
      transferredAt: input.transferredAt ? new Date(input.transferredAt) : null,
      slipObjectKey: proofKey,
      slipHashSha256: normalized.sha256,
    })
    proofId = createdProof.proof.id
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }
  const proofImagePath = buildOrderProofImagePath(input.storeId, proofId)
  const now = new Date()
  const updated = await withTenantTx(input.storeId, async (tx) => {
    const [nextOrder] = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, order.id))
      .limit(1)
    if (!nextOrder) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order not found")
    }
    const existingTx = await tx
      .select({ id: paymentTransactions.id })
      .from(paymentTransactions)
      .where(
        and(
          eq(paymentTransactions.storeId, input.storeId),
          eq(paymentTransactions.orderId, order.id),
          eq(paymentTransactions.purpose, "order")
        )
      )
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(1)
    if (existingTx[0]) {
      await tx
        .update(paymentTransactions)
        .set({
          slipImageUrl: proofImagePath,
          slipJson: {
            contentType: normalized.contentType,
            bytes: normalized.buffer.length,
            proofId,
            transactionRef: input.transactionRef?.trim() ?? null,
            senderBankName: input.senderBankName?.trim() ?? null,
          },
          updatedAt: now,
        })
        .where(eq(paymentTransactions.id, existingTx[0].id))
    }
    return nextOrder
  })
  await notifySlip(updated, input.telegramFileId, "")
  await emitStoreNotifications({
    storeId: input.storeId,
    permission: "orders:verify_payment",
    type: "order.awaiting_verification",
    severity: "warning",
    title: `Slip uploaded · ${updated.orderNumber}`,
    body: `${formatMinor(updated.totalMinor, updated.currency)} awaiting payment verification.`,
    href: "/dashboard/orders",
    entityType: "order",
    entityId: updated.id,
    metadata: {
      orderId: updated.id,
      orderNumber: updated.orderNumber,
      totalMinor: updated.totalMinor,
      currency: updated.currency,
    },
    dedupeKey: `order:slip:${updated.id}:${now.getTime()}`,
  })
  publishStoreOrderEvent(input.storeId, {
    type: "updated",
    orderId: updated.id,
    orderNumber: updated.orderNumber,
    status: deriveUnifiedOrderStatus(
      updated.paymentStatus,
      updated.fulfillmentStatus
    ),
  })
  return presentOrder(updated, await itemsOf(order.id))
}

export async function cancelOrder(
  storeId: string,
  orderId: string,
  customerId?: string
) {
  const order = await requireOrder(storeId, orderId, customerId)
  const released = await withTenantTx(storeId, (tx) =>
    releaseOrder(tx, order.id, "cancelled")
  )
  const nextOrder = released.order ?? order
  if (released.released) {
    await sendDeduplicatedOrderStatusAlert({
      order: nextOrder,
      status: "cancelled",
    })
  }
  publishStoreOrderEvent(storeId, {
    type: "updated",
    orderId: nextOrder.id,
    orderNumber: nextOrder.orderNumber,
    status: deriveUnifiedOrderStatus(
      nextOrder.paymentStatus,
      nextOrder.fulfillmentStatus
    ),
  })
  await invalidatePublicCatalog(storeId)
  await enqueueOrderChannelSync(storeId, order.id)
  return presentOrder(nextOrder, await itemsOf(order.id))
}

export async function fulfillOrder(
  storeId: string,
  orderId: string,
  input:
    | "preparing"
    | "shipped"
    | "ready_for_pickup"
    | "completed"
    | {
        status: "preparing" | "shipped" | "ready_for_pickup" | "completed"
        deliveryProviderId?: string
        trackingNumber?: string
        trackingUrl?: string
      }
) {
  const status = typeof input === "string" ? input : input.status
  const dispatchInput: {
    deliveryProviderId?: string
    trackingNumber?: string
    trackingUrl?: string
  } = typeof input === "string" ? {} : input
  const order = await requireOrder(storeId, orderId)
  const isPaid =
    order.paymentStatus === "paid" ||
    order.paymentStatus === "partially_refunded"
  const isCodFulfillable =
    order.paymentMethod === "cod" &&
    (order.paymentStatus === "unpaid" || order.paymentStatus === "partially_paid")
  const allowed: Record<string, string[]> = {
    preparing: ["pending"],
    shipped: ["pending", "preparing"],
    ready_for_pickup: ["pending", "preparing"],
    completed: ["pending", "preparing", "shipped", "ready_for_pickup"],
  }
  if ((!isPaid && !isCodFulfillable) || !allowed[status]?.includes(order.fulfillmentStatus)) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      "Order cannot move to that status"
    )
  }
  const updated = await withTenantTx(storeId, async (tx) => {
    let selectedProvider:
      | typeof deliveryProviders.$inferSelect
      | null = null
    if (dispatchInput.deliveryProviderId) {
      const [found] = await tx
        .select()
        .from(deliveryProviders)
        .where(
          and(
            eq(deliveryProviders.id, dispatchInput.deliveryProviderId),
            eq(deliveryProviders.storeId, storeId),
            eq(deliveryProviders.active, true),
            isNull(deliveryProviders.archivedAt)
          )
        )
        .limit(1)
      if (!found) {
        throw new AppError(
          ERROR_CODES.DELIVERY_RATE_UNAVAILABLE,
          409,
          "Selected delivery provider is unavailable or archived"
        )
      }
      selectedProvider = found
    } else if (order.deliveryProviderId) {
      const [existingProvider] = await tx
        .select()
        .from(deliveryProviders)
        .where(
          and(
            eq(deliveryProviders.id, order.deliveryProviderId),
            eq(deliveryProviders.storeId, storeId)
          )
        )
        .limit(1)
      selectedProvider = existingProvider ?? null
    }

    const hasTrackingChange =
      dispatchInput.trackingNumber !== undefined ||
      dispatchInput.trackingUrl !== undefined
    const resolvedTracking = hasTrackingChange
      ? resolveOrderFulfillmentTracking({
          trackingNumber:
            dispatchInput.trackingNumber !== undefined
              ? dispatchInput.trackingNumber
              : order.trackingNumber,
          trackingUrl: dispatchInput.trackingUrl,
          template: selectedProvider?.trackingUrlTemplate,
        })
      : null

    const [row] = await tx
      .update(orders)
      .set({
        fulfillmentStatus: status,
        ...(resolvedTracking
          ? {
              trackingNumber: resolvedTracking.trackingNumber,
              trackingUrl: resolvedTracking.trackingUrl,
            }
          : {}),
        ...(!order.deliveryProviderId && selectedProvider
          ? {
              deliveryProviderId: selectedProvider.id,
              deliveryProviderCode: selectedProvider.code,
              deliveryProviderName: selectedProvider.name,
              deliveryProviderNameKm: selectedProvider.nameKm,
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(orders.id, order.id))
      .returning()
    if (!row) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order not found")
    }
    if (status === "completed" && order.paymentMethod === "cod") {
      await commitOrderReservations(tx, row)
    }
    await recordOrderStatusEvent(tx, {
      storeId,
      orderId: order.id,
      fromPaymentStatus: order.paymentStatus,
      toPaymentStatus: row.paymentStatus,
      fromFulfillmentStatus: order.fulfillmentStatus,
      toFulfillmentStatus: row.fulfillmentStatus,
      reason: `fulfillment_${status}`,
    })
    return row
  })
  publishStoreOrderEvent(storeId, {
    type: "updated",
    orderId: updated.id,
    orderNumber: updated.orderNumber,
    status: deriveUnifiedOrderStatus(
      updated.paymentStatus,
      updated.fulfillmentStatus
    ),
  })
  await sendDeduplicatedOrderStatusAlert({
    order: updated,
    status,
  })
  if (
    status === "shipped" ||
    status === "ready_for_pickup" ||
    status === "completed"
  ) {
    void dispatchStoreWebhookEvent(storeId, "order.fulfilled", {
      orderId: updated.id,
      orderNumber: updated.orderNumber,
      fulfillmentStatus: updated.fulfillmentStatus,
      trackingNumber: updated.trackingNumber ?? null,
      trackingUrl: updated.trackingUrl ?? null,
      trackingToken: updated.trackingToken,
    })
  }
  return presentOrder(updated, await itemsOf(order.id))
}

export async function resendDelivery(storeId: string, orderId: string) {
  const order = await requireOrder(storeId, orderId)
  if (
    order.paymentStatus !== "paid" &&
    order.paymentStatus !== "partially_refunded"
  ) {
    throw new AppError(ERROR_CODES.ORDER_NOT_PAYABLE, 409, "Order is not paid")
  }
  await notifyPaid(order)
  return { id: order.id, queued: true }
}

export async function deliveredKeysForChat(
  storeId: string,
  customerId: string
) {
  const rows = await db
    .select({
      orderNumber: orders.orderNumber,
      payloadEncrypted: digitalStockItems.payloadEncrypted,
    })
    .from(digitalStockItems)
    .innerJoin(orders, eq(orders.id, digitalStockItems.deliveredOrderId))
    .where(
      and(
        eq(digitalStockItems.storeId, storeId),
        eq(digitalStockItems.status, "delivered"),
        eq(orders.customerId, customerId)
      )
    )
    .orderBy(desc(orders.createdAt))
  const grouped = new Map<string, string[]>()
  for (const row of rows) {
    const list = grouped.get(row.orderNumber) ?? []
    list.push(decryptSecret(row.payloadEncrypted))
    grouped.set(row.orderNumber, list)
  }
  return [...grouped.entries()].map(([orderNumber, keys]) => ({
    orderNumber,
    keys,
  }))
}

function statusFilterCondition(rawStatus: string | undefined) {
  if (!rawStatus) return undefined
  const status = rawStatus === "pending_qr" ? "pending_payment" : rawStatus
  switch (status) {
    case "pending_payment":
      return and(
        eq(orders.paymentStatus, "unpaid"),
        eq(orders.fulfillmentStatus, "pending")
      )
    case "awaiting_verification":
      return eq(orders.paymentStatus, "awaiting_verification")
    case "partially_paid":
      return eq(orders.paymentStatus, "partially_paid")
    case "paid":
      return and(
        eq(orders.paymentStatus, "paid"),
        eq(orders.fulfillmentStatus, "pending")
      )
    case "preparing":
    case "shipped":
    case "ready_for_pickup":
    case "completed":
      return and(
        or(
          inArray(orders.paymentStatus, ["paid", "partially_refunded"]),
          eq(orders.paymentMethod, "cod")
        ),
        eq(orders.fulfillmentStatus, status)
      )
    case "cancelled":
      return or(
        eq(orders.fulfillmentStatus, "cancelled"),
        eq(orders.paymentStatus, "failed")
      )
    case "expired":
      return eq(orders.paymentStatus, "expired")
    case "rejected":
      return eq(orders.paymentStatus, "rejected")
    case "partially_refunded":
      return eq(orders.paymentStatus, "partially_refunded")
    case "refunded":
      return eq(orders.paymentStatus, "refunded")
    default:
      return undefined
  }
}

async function hydrateOrderRows(storeId: string, page: readonly Order[]) {
  if (page.length === 0) return []
  const orderIds = page.map((o) => o.id)
  const customerIds = [...new Set(page.map((o) => o.customerId))]
  const [customerRows, itemRows, txRows, tgContactRows] = await Promise.all([
    customerIds.length > 0
      ? db.select().from(customers).where(inArray(customers.id, customerIds))
      : Promise.resolve([]),
    orderIds.length > 0
      ? db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds))
      : Promise.resolve([]),
    orderIds.length > 0
      ? db
          .select()
          .from(paymentTransactions)
          .where(
            and(
              eq(paymentTransactions.storeId, storeId),
              inArray(paymentTransactions.orderId, orderIds),
              eq(paymentTransactions.purpose, "order")
            )
          )
          .orderBy(desc(paymentTransactions.createdAt))
      : Promise.resolve([]),
    customerIds.length > 0
      ? db
          .select({
            customerId: channelContacts.customerId,
            externalUserId: channelContacts.externalUserId,
            username: channelContacts.username,
          })
          .from(channelContacts)
          .innerJoin(
            channelConnections,
            and(
              eq(channelConnections.id, channelContacts.connectionId),
              eq(channelConnections.storeId, channelContacts.storeId),
              eq(channelConnections.provider, "telegram"),
              isNull(channelConnections.deletedAt)
            )
          )
          .where(
            and(
              eq(channelContacts.storeId, storeId),
              inArray(channelContacts.customerId, customerIds)
            )
          )
          .orderBy(desc(channelContacts.lastInteractionAt))
      : Promise.resolve([]),
  ])
  const customerById = new Map(customerRows.map((c) => [c.id, c]))
  const itemsByOrderId = new Map<string, OrderItem[]>()
  for (const item of itemRows) {
    const list = itemsByOrderId.get(item.orderId) ?? []
    list.push(item)
    itemsByOrderId.set(item.orderId, list)
  }
  const primaryTxByOrderId = new Map<string, PaymentTransaction>()
  for (const tx of txRows) {
    if (tx.orderId && !primaryTxByOrderId.has(tx.orderId)) {
      primaryTxByOrderId.set(tx.orderId, tx)
    }
  }
  const tgByCustomerId = new Map<
    string,
    { externalUserId: string; username: string | null }
  >()
  for (const row of tgContactRows) {
    if (!tgByCustomerId.has(row.customerId)) {
      tgByCustomerId.set(row.customerId, {
        externalUserId: row.externalUserId,
        username: row.username,
      })
    }
  }
  const variantIds = [
    ...new Set(
      itemRows
        .map((item) => item.variantId)
        .filter((id): id is string => Boolean(id))
    ),
  ]
  const variantSkuRows =
    variantIds.length > 0
      ? await db
          .select({ id: productVariants.id, sku: productVariants.sku })
          .from(productVariants)
          .where(
            and(
              eq(productVariants.storeId, storeId),
              inArray(productVariants.id, variantIds)
            )
          )
      : []
  const skuByVariantId = new Map<string, string | null>(
    variantSkuRows.map((row) => [row.id, row.sku])
  )
  const sourcePostByOrderId = await loadOrderSourcePosts(storeId, page)
  return Promise.all(
    page.map((order) =>
      presentOrder(
        order,
        itemsByOrderId.get(order.id) ?? [],
        customerById.get(order.customerId) ?? null,
        primaryTxByOrderId.get(order.id) ?? null,
        tgByCustomerId.get(order.customerId) ?? null,
        skuByVariantId,
        sourcePostByOrderId.get(order.id) ?? null
      )
    )
  )
}

export async function hydrateOrdersByIds(
  storeId: string,
  orderIds: readonly string[]
) {
  if (orderIds.length === 0) return []
  const uniqueIds = [...new Set(orderIds)]
  const rows = await db
    .select()
    .from(orders)
    .where(and(eq(orders.storeId, storeId), inArray(orders.id, uniqueIds)))
    .orderBy(desc(orders.updatedAt), desc(orders.id))
  return hydrateOrderRows(storeId, rows)
}

async function listOrders(
  storeId: string,
  query: {
    cursor?: string
    limit: number
    status?: string
    updatedAfter?: string
  },
  customerId: string | null
) {
  const cursor = query.cursor ? decodeCursor(query.cursor) : null
  const updatedAfterDate = query.updatedAfter
    ? new Date(query.updatedAfter)
    : null
  const isDeltaMode = Boolean(
    updatedAfterDate && !Number.isNaN(updatedAfterDate.getTime())
  )
  const statusCondition = statusFilterCondition(query.status)
  const rows = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.storeId, storeId),
        customerId ? eq(orders.customerId, customerId) : undefined,
        statusCondition,
        isDeltaMode && updatedAfterDate
          ? gte(orders.updatedAt, updatedAfterDate)
          : undefined,
        cursor
          ? isDeltaMode
            ? or(
                gt(orders.updatedAt, cursor.createdAt),
                and(
                  eq(orders.updatedAt, cursor.createdAt),
                  gt(orders.id, cursor.id)
                )
              )
            : or(
                lt(orders.createdAt, cursor.createdAt),
                and(
                  eq(orders.createdAt, cursor.createdAt),
                  lt(orders.id, cursor.id)
                )
              )
          : undefined
      )
    )
    .orderBy(
      isDeltaMode ? asc(orders.updatedAt) : desc(orders.createdAt),
      isDeltaMode ? asc(orders.id) : desc(orders.id)
    )
    .limit(query.limit + 1)
  const page = rows.slice(0, query.limit)
  const presented = await hydrateOrderRows(storeId, page)
  const last = page.at(-1)
  return {
    data: presented,
    meta: {
      hasMore: rows.length > query.limit,
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor(
              isDeltaMode ? last.updatedAt : last.createdAt,
              last.id
            )
          : null,
    },
  }
}

async function getOrderPrimaryPaymentTx(
  storeId: string,
  orderId: string
): Promise<PaymentTransaction | null> {
  const [row] = await db
    .select()
    .from(paymentTransactions)
    .where(
      and(
        eq(paymentTransactions.storeId, storeId),
        eq(paymentTransactions.orderId, orderId),
        eq(paymentTransactions.purpose, "order")
      )
    )
    .orderBy(desc(paymentTransactions.createdAt))
    .limit(1)
  return row ?? null
}

async function attachKhqrCard(
  order: Order,
  primaryTx: PaymentTransaction
): Promise<void> {
  if (order.qrImageUrl && order.qrBankName && !primaryTx.khqrString) {
    try {
      const qrMedia = await resolveLocalMediaBuffer(order.qrImageUrl)
      if (!qrMedia) return
      const png = await renderManualQrCard({
        qrImageBuffer: qrMedia.buffer,
        bankName: order.qrBankName,
        accountName: order.qrAccountName ?? order.orderNumber,
        amountLabel: formatMinor(order.totalMinor, order.currency as Currency),
        subtitle: order.qrInstructions || `Order ${order.orderNumber}`,
      })
      const stored = await uploadMedia(
        `stores/${order.storeId}/khqr/${order.id}.png`,
        png,
        "image/png"
      )
      await db
        .update(paymentTransactions)
        .set({ khqrImageUrl: stored, updatedAt: new Date() })
        .where(eq(paymentTransactions.id, primaryTx.id))
    } catch {
      // Non-fatal: fallback to raw uploaded QR image.
    }
    return
  }
  if (!primaryTx.khqrString) return
  try {
    const png = await renderKhqrCard({
      payload: primaryTx.khqrString,
      merchantName: order.orderNumber,
      amountLabel: formatMinor(order.totalMinor, order.currency),
    })
    const stored = await uploadMedia(
      `stores/${order.storeId}/khqr/${order.id}.png`,
      png,
      "image/png"
    )
    await db
      .update(paymentTransactions)
      .set({ khqrImageUrl: stored, updatedAt: new Date() })
      .where(eq(paymentTransactions.id, primaryTx.id))
  } catch {
    // Non-fatal: payload still renders as text if image upload fails.
  }
}

async function formatCustomerLabel(
  storeId: string,
  customer: Customer
): Promise<string> {
  const fullName = [customer.firstName, customer.lastName]
    .filter(Boolean)
    .join(" ")
    .trim()
  if (fullName) return fullName
  const tg = await findCustomerChannelContact(storeId, customer.id, "telegram")
  if (tg?.username) return `@${tg.username.replace(/^@/, "")}`
  if (tg?.externalUserId) return `ID ${tg.externalUserId}`
  return `Customer ${customer.id.slice(0, 8)}`
}

async function notifyNewOrder(order: Order, customer: Customer): Promise<void> {
  const permission =
    order.paymentMethod === "cod" ? "orders:fulfill" : "payment:verify"
  const [staff, customerLabel, items] = await Promise.all([
    alertRecipients(order.storeId, permission),
    formatCustomerLabel(order.storeId, customer),
    itemsOf(order.id),
  ])
  if (staff.length === 0) return
  const header =
    order.paymentMethod === "cod"
      ? `🔔 Confirmed COD order ${order.orderNumber} · ${formatMinor(order.totalMinor, order.currency)}`
      : `New order ${order.orderNumber} · ${formatMinor(order.totalMinor, order.currency)}`
  const lines = [header, `Customer: ${customerLabel}`]
  if (order.checkoutPhone) lines.push(`Phone: ${order.checkoutPhone}`)
  if (order.fulfillmentMode === "pickup") {
    lines.push("Fulfillment: Pickup")
  } else if (order.checkoutAddress) {
    lines.push(`Delivery: ${order.checkoutAddress}`)
  }
  if (items.length > 0) {
    lines.push("")
    for (const item of items.slice(0, 12)) {
      const noteTag = item.itemNote ? ` [Note: ${item.itemNote}]` : ""
      lines.push(`• ${item.name} (${item.variantTitle}) × ${item.quantity}${noteTag}`)
    }
  }
  if (order.checkoutNote?.trim()) {
    lines.push(`⚠️ Note: ${order.checkoutNote.trim()}`)
  }
  const text = lines.join("\n").slice(0, 3900)
  const jobs: TelegramOutboundJob[] = []
  for (const member of staff) {
    if (member.telegramChatId === null) continue
    jobs.push({
      groupKey: order.storeId,
      storeId: order.storeId,
      chatId: member.telegramChatId,
      kind: "text",
      text,
    })
  }
  if (jobs.length === 0) return
  try {
    await enqueueTelegramBulk(jobs)
  } catch {
    // Order is already persisted.
  }
}

export async function notifyOrderPaidEffects(
  order: Order,
  options?: { actorUserId?: string; methodLabel?: string }
): Promise<void> {
  await notifyPaid(order)
  await emitStoreNotifications({
    storeId: order.storeId,
    permission: "orders:view",
    excludeUserId: options?.actorUserId,
    type: "order.paid",
    severity: "success",
    title: `Payment received · ${order.orderNumber}`,
    body: `${formatMinor(order.totalMinor, order.currency)} confirmed${options?.methodLabel ? ` via ${options.methodLabel}` : ""}.`,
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
  publishStoreOrderEvent(order.storeId, {
    type: "updated",
    orderId: order.id,
    orderNumber: order.orderNumber,
    status: deriveUnifiedOrderStatus(
      order.paymentStatus,
      order.fulfillmentStatus
    ),
  })
  await invalidatePublicCatalog(order.storeId)
  await enqueueOrderChannelSync(order.storeId, order.id)
  void dispatchStoreWebhookEvent(order.storeId, "order.paid", {
    orderId: order.id,
    orderNumber: order.orderNumber,
    currency: order.currency,
    totalMinor: order.totalMinor,
    paidAt: order.paidAt?.toISOString() ?? new Date().toISOString(),
    trackingToken: order.trackingToken,
  })
}

export async function presentOrderByRow(order: Order) {
  return presentOrder(order, await itemsOf(order.id))
}

async function notifyCustomerViaChannelConversation(input: {
  storeId: string
  customerId: string
  body: string
  idempotencyKey: string
}): Promise<void> {
  const target = await findLatestCustomerChannelConversation(
    input.storeId,
    input.customerId,
    ["telegram"]
  )
  if (!target) return
  try {
    const created = await createOutboundMessageWithOutbox({
      storeId: input.storeId,
      conversationId: target.conversationId,
      senderUserId: null,
      pauseAutomation: false,
      type: "text",
      body: input.body,
      clientIdempotencyKey: input.idempotencyKey,
    })
    if (created.deduplicated) return
    await safeEnqueueChannelOutbound({
      outboxId: created.outbox.id,
      messageId: created.message.id,
      storeId: input.storeId,
      connectionId: created.outbox.connectionId,
      conversationId: created.conversation.id,
      provider: created.conversation.channel,
    })
    publishInboxEvent(input.storeId, {
      type: "inbox.message.created",
      storeId: input.storeId,
      conversationId: created.conversation.id,
      message: created.message,
    })
    publishInboxEvent(input.storeId, {
      type: "inbox.conversation.updated",
      storeId: input.storeId,
      conversation: created.conversation,
    })
  } catch {
    // Order state is already committed; notification delivery never blocks settlement.
  }
}

async function notifyPaid(order: Order): Promise<void> {
  const [tgContact, items, staff] = await Promise.all([
    findCustomerChannelContact(order.storeId, order.customerId, "telegram"),
    itemsOf(order.id),
    alertRecipients(order.storeId, "orders:fulfill"),
  ])
  const digital = items.some((item) => item.fulfillmentType === "digital_key")
  const jobs: TelegramOutboundJob[] = []
  const tgChatId = tgContact ? Number(tgContact.externalUserId) : Number.NaN
  const trackLink = `${env.MINI_APP_BASE_URL}/track/${encodeURIComponent(order.trackingToken)}`
  if (Number.isSafeInteger(tgChatId)) {
    jobs.push({
      groupKey: order.storeId,
      storeId: order.storeId,
      chatId: tgChatId,
      kind: digital ? "digital_keys" : "text",
      orderId: order.id,
      text: digital
        ? undefined
        : `Payment received for ${order.orderNumber}. The store is preparing your order.\nTrack order: ${trackLink}`,
    })
  } else {
    const paymentToken = digital
      ? await resolveOrderPaymentToken(order.storeId, order.id).catch(() => null)
      : null
    const receiptSuffix = paymentToken
      ? ` View receipt & delivery details: ${env.MINI_APP_BASE_URL}/pay/${encodeURIComponent(paymentToken)}`
      : ""
    await notifyCustomerViaChannelConversation({
      storeId: order.storeId,
      customerId: order.customerId,
      idempotencyKey: `order:paid:${order.id}`,
      body: digital
        ? `Payment received for ${order.orderNumber} (${formatMinor(order.totalMinor, order.currency)}).${receiptSuffix}`
        : `Payment received for ${order.orderNumber} (${formatMinor(order.totalMinor, order.currency)}). The store is preparing your order.`,
    })
  }
  const staffLines = [
    `✅ Paid ${order.orderNumber} · ${formatMinor(order.totalMinor, order.currency)}`,
    ...(order.checkoutPhone ? [`Phone: ${order.checkoutPhone}`] : []),
    ...(order.fulfillmentMode === "pickup"
      ? ["Fulfillment: Pickup"]
      : order.checkoutAddress
        ? [`Delivery: ${order.checkoutAddress}`]
        : []),
    ...(items.length > 0
      ? [
          "",
          ...items
            .slice(0, 12)
            .map(
              (item) =>
                `• ${item.name} (${item.variantTitle}) × ${item.quantity}${item.itemNote ? ` [Note: ${item.itemNote}]` : ""}`
            ),
        ]
      : []),
    ...(order.checkoutNote?.trim()
      ? [`⚠️ Note: ${order.checkoutNote.trim()}`]
      : []),
  ]
  const staffAlertText = staffLines.join("\n").slice(0, 3900)
  for (const member of staff) {
    if (member.telegramChatId === null) continue
    jobs.push({
      groupKey: order.storeId,
      storeId: order.storeId,
      chatId: member.telegramChatId,
      kind: "text",
      text: staffAlertText,
    })
  }
  try {
    await enqueueTelegramBulk(jobs)
  } catch {
    // The order is already paid. A later resend can deliver the chat message.
  }
}

async function notifyRejected(order: Order, reason?: string): Promise<void> {
  const [tgContact, [store]] = await Promise.all([
    findCustomerChannelContact(order.storeId, order.customerId, "telegram"),
    db
      .select({ supportHandle: stores.supportHandle })
      .from(stores)
      .where(eq(stores.id, order.storeId))
      .limit(1),
  ])
  const support = store?.supportHandle?.trim()
  const supportTag = support
    ? support.startsWith("@")
      ? support
      : `@${support}`
    : null
  const lines = [
    `Payment slip for ${order.orderNumber} (${formatMinor(order.totalMinor, order.currency)}) could not be confirmed.`,
  ]
  if (reason?.trim()) {
    lines.push(`Reason: ${reason.trim()}`)
  }
  if (supportTag) {
    lines.push(`Need help? Message ${supportTag}.`)
  }
  const tgChatId = tgContact ? Number(tgContact.externalUserId) : Number.NaN
  if (!Number.isSafeInteger(tgChatId)) {
    await notifyCustomerViaChannelConversation({
      storeId: order.storeId,
      customerId: order.customerId,
      idempotencyKey: `order:rejected:${order.id}`,
      body: lines.join("\n"),
    })
    return
  }
  try {
    await enqueueTelegram({
      groupKey: order.storeId,
      storeId: order.storeId,
      chatId: tgChatId,
      kind: "text",
      orderId: order.id,
      text: lines.join("\n"),
    })
  } catch {
    // Rejection is already committed.
  }
}

async function notifySlip(
  order: Order,
  telegramFileId: string | undefined,
  stored: string
): Promise<void> {
  const [staff, [customer], tgContact] = await Promise.all([
    alertRecipients(order.storeId, "payment:verify"),
    db
      .select()
      .from(customers)
      .where(eq(customers.id, order.customerId))
      .limit(1),
    findCustomerChannelContact(order.storeId, order.customerId, "telegram"),
  ])
  const fullName = [customer?.firstName, customer?.lastName]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" ")
  const handle = tgContact?.username
    ? `@${tgContact.username.replace(/^@/, "")}`
    : null
  const tgId = tgContact?.externalUserId ?? null
  const customerLine =
    fullName && handle
      ? `Customer: ${fullName} (${handle})`
      : fullName && tgId
        ? `Customer: ${fullName} (ID: ${tgId})`
        : fullName
          ? `Customer: ${fullName}`
          : handle
            ? `Customer: ${handle}`
            : tgId
              ? `Customer ID: ${tgId}`
              : null
  const caption = [
    `Transfer slip for ${order.orderNumber} · ${formatMinor(order.totalMinor, order.currency)}`,
    customerLine,
  ]
    .filter(Boolean)
    .join("\n")
  const replyRows = [
    [
      {
        text: "✅ Confirm Paid",
        callbackData: `ord:approve:${order.id}`,
        iconKey: "check" as const,
      },
    ],
    [
      {
        text: "❌ Reject",
        callbackData: `ord:reject:${order.id}`,
        iconKey: "cross" as const,
      },
    ],
  ]
  const jobs: TelegramOutboundJob[] = []
  for (const member of staff) {
    if (member.telegramChatId === null) continue
    jobs.push({
      groupKey: order.storeId,
      storeId: order.storeId,
      chatId: member.telegramChatId,
      kind: telegramFileId || stored ? "photo" : "text",
      text: caption,
      orderId: order.id,
      photoFileId: telegramFileId,
      photoUrl: stored.startsWith("http") ? stored : undefined,
      replyRows,
    })
  }
  await enqueueTelegramBulk(jobs)
}

async function requireOrder(
  storeId: string,
  orderId: string,
  customerId?: string
): Promise<Order> {
  const [order] = await db
    .select()
    .from(orders)
    .where(
      and(
        eq(orders.id, orderId),
        eq(orders.storeId, storeId),
        customerId ? eq(orders.customerId, customerId) : undefined
      )
    )
    .limit(1)
  if (!order) throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Order not found")
  return order
}

async function itemsOf(orderId: string): Promise<OrderItem[]> {
  return db.select().from(orderItems).where(eq(orderItems.orderId, orderId))
}

export interface OrderSourcePostSummary {
  plannedPostId: string | null
  channelPostId: string | null
  network: "telegram" | "facebook" | "instagram" | "tiktok"
  productName: string
  productNameKm: string
  externalPostId: string | null
}

export async function loadOrderSourcePosts(
  storeId: string,
  rows: readonly Pick<Order, "id" | "plannedPostId" | "channelPostId">[]
): Promise<Map<string, OrderSourcePostSummary>> {
  const result = new Map<string, OrderSourcePostSummary>()
  const plannedIds = [
    ...new Set(
      rows
        .map((row) => row.plannedPostId)
        .filter((id): id is string => Boolean(id))
    ),
  ]
  const channelIds = [
    ...new Set(
      rows
        .filter((row) => !row.plannedPostId && Boolean(row.channelPostId))
        .map((row) => row.channelPostId)
        .filter((id): id is string => Boolean(id))
    ),
  ]
  if (plannedIds.length === 0 && channelIds.length === 0) return result

  const [plannedRows, channelRows] = await Promise.all([
    plannedIds.length > 0
      ? db
          .select({
            id: plannedPosts.id,
            channelPostId: plannedPosts.channelPostId,
            network: plannedPosts.network,
            externalPostId: plannedPosts.externalPostId,
            productName: products.name,
            productNameKm: products.nameKm,
          })
          .from(plannedPosts)
          .leftJoin(products, eq(products.id, plannedPosts.productId))
          .where(
            and(
              eq(plannedPosts.storeId, storeId),
              inArray(plannedPosts.id, plannedIds)
            )
          )
      : Promise.resolve([]),
    channelIds.length > 0
      ? db
          .select({
            id: channelPosts.id,
            productName: products.name,
            productNameKm: products.nameKm,
          })
          .from(channelPosts)
          .leftJoin(products, eq(products.id, channelPosts.productId))
          .where(
            and(
              eq(channelPosts.storeId, storeId),
              inArray(channelPosts.id, channelIds)
            )
          )
      : Promise.resolve([]),
  ])

  const plannedMap = new Map(plannedRows.map((row) => [row.id, row]))
  const channelMap = new Map(channelRows.map((row) => [row.id, row]))

  for (const order of rows) {
    if (order.plannedPostId) {
      const planned = plannedMap.get(order.plannedPostId)
      if (planned) {
        result.set(order.id, {
          plannedPostId: planned.id,
          channelPostId: planned.channelPostId ?? order.channelPostId ?? null,
          network: planned.network,
          productName: planned.productName ?? "",
          productNameKm: planned.productNameKm ?? "",
          externalPostId: planned.externalPostId ?? null,
        })
        continue
      }
    }
    if (order.channelPostId) {
      const channel = channelMap.get(order.channelPostId)
      if (channel) {
        result.set(order.id, {
          plannedPostId: null,
          channelPostId: channel.id,
          network: "telegram",
          productName: channel.productName ?? "",
          productNameKm: channel.productNameKm ?? "",
          externalPostId: null,
        })
      }
    }
  }
  return result
}

async function presentOrder(
  order: Order,
  items: OrderItem[],
  preloadedCustomer?: Customer | null,
  preloadedTx?: PaymentTransaction | null,
  preloadedTg?: { externalUserId: string; username: string | null } | null,
  preloadedSkuByVariantId?: Map<string, string | null>,
  preloadedSourcePost?: OrderSourcePostSummary | null
) {
  let skuByVariantId = preloadedSkuByVariantId
  if (skuByVariantId === undefined) {
    const variantIds = [
      ...new Set(
        items
          .map((item) => item.variantId)
          .filter((id): id is string => Boolean(id))
      ),
    ]
    const skuRows =
      variantIds.length > 0
        ? await db
            .select({ id: productVariants.id, sku: productVariants.sku })
            .from(productVariants)
            .where(
              and(
                eq(productVariants.storeId, order.storeId),
                inArray(productVariants.id, variantIds)
              )
            )
        : []
    skuByVariantId = new Map<string, string | null>(
      skuRows.map((row) => [row.id, row.sku])
    )
  }
  let customer = preloadedCustomer
  if (customer === undefined) {
    const [row] = await db
      .select()
      .from(customers)
      .where(eq(customers.id, order.customerId))
      .limit(1)
    customer = row ?? null
  }
  const primaryTx =
    preloadedTx === undefined
      ? await getOrderPrimaryPaymentTx(order.storeId, order.id)
      : preloadedTx
  const tgContact =
    preloadedTg === undefined && customer
      ? await findCustomerChannelContact(
          order.storeId,
          customer.id,
          "telegram"
        )
      : preloadedTg
  const parsedTgId = tgContact ? Number(tgContact.externalUserId) : Number.NaN
  const [khqrImageUrl, slipImageUrl, customerAvatarUrl, proofRows, sourcePost] =
    await Promise.all([
      resolveMediaUrl(primaryTx?.khqrImageUrl ?? order.qrImageUrl ?? null),
      resolveMediaUrl(primaryTx?.slipImageUrl ?? null),
      customer ? resolveMediaUrl(customer.avatarUrl) : Promise.resolve(null),
      listOrderPaymentProofs(order.storeId, { orderId: order.id }).catch(
        () => []
      ),
      preloadedSourcePost !== undefined
        ? Promise.resolve(preloadedSourcePost)
        : order.plannedPostId || order.channelPostId
          ? loadOrderSourcePosts(order.storeId, [order]).then(
              (map) => map.get(order.id) ?? null
            )
          : Promise.resolve(null),
    ])
  const latestProofRow = proofRows[0] ?? null
  const latestProof = latestProofRow
    ? toOrderPaymentProofDto(latestProofRow.proof, {
        slipImageUrl: latestProofRow.proof.slipObjectKey
          ? buildOrderProofImagePath(order.storeId, latestProofRow.proof.id)
          : null,
        duplicateSlipCount: latestProofRow.duplicateSlipCount,
      })
    : null
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: deriveUnifiedOrderStatus(
      order.paymentStatus,
      order.fulfillmentStatus
    ),
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    origin: order.origin,
    paymentMethod: order.paymentMethod,
    khqrTier: primaryTx?.tier ?? null,
    currency: order.currency,
    subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor,
    deliveryFeeMinor: order.deliveryFeeMinor,
    totalMinor: order.totalMinor,
    totalLabel: formatMinor(order.totalMinor, order.currency as Currency),
    deliveryZoneId: order.deliveryZoneId ?? null,
    deliveryZoneName: order.deliveryZoneName ?? null,
    fulfillmentMode: order.fulfillmentMode,
    deliveryProviderId: order.deliveryProviderId ?? null,
    deliveryProviderCode: order.deliveryProviderCode ?? null,
    deliveryProviderName: order.deliveryProviderName ?? null,
    deliveryProviderNameKm: order.deliveryProviderNameKm ?? null,
    deliveryRateId: order.deliveryRateId ?? null,
    deliveryRateName: order.deliveryRateName ?? null,
    deliveryRateNameKm: order.deliveryRateNameKm ?? null,
    deliveryRateVersion: order.deliveryRateVersion ?? null,
    deliveryQuoteVersion: order.deliveryQuoteVersion ?? null,
    deliveryRateCurrency: order.deliveryRateCurrency ?? null,
    deliveryRateAmountMinor: order.deliveryRateAmountMinor ?? null,
    deliveryFreeShippingThresholdMinor:
      order.deliveryFreeShippingThresholdMinor ?? null,
    deliveryFeeCollectionMode: order.deliveryFeeCollectionMode,
    deliveryFeeSource: order.deliveryFeeSource,
    courierPayableFeeMinor: order.courierPayableFeeMinor,
    trackingNumber: order.trackingNumber ?? null,
    trackingUrl: order.trackingUrl ?? null,
    trackingToken: order.trackingToken,
    sourcePost: sourcePost ?? null,
    exchangeRateKhr: order.exchangeRateKhr,
    paidMinor: order.paidMinor,
    refundedMinor: order.refundedMinor,
    codStatus: order.codStatus ?? null,
    codCollectedAt: order.codCollectedAt?.toISOString() ?? null,
    khqrString: primaryTx?.khqrString ?? null,
    khqrImageUrl,
    slipImageUrl: latestProof?.slipImageUrl ?? slipImageUrl,
    qrAccountId: order.qrAccountId ?? null,
    qrBankName: order.qrBankName ?? null,
    qrAccountName: order.qrAccountName ?? null,
    qrCurrency: order.qrCurrency ?? null,
    qrInstructions: order.qrInstructions ?? null,
    paymentReference: order.paymentReference ?? latestProof?.transactionRef ?? null,
    latestProof,
    checkoutPhone: order.checkoutPhone,
    checkoutAddress: order.checkoutAddress,
    deliveryLocation: order.deliveryLocationJson ?? null,
    checkoutNote: order.checkoutNote,
    rejectionReason: order.rejectionReason,
    expiresAt: order.expiresAt.toISOString(),
    paidAt: order.paidAt?.toISOString() ?? null,
    printCount: order.printCount,
    printedAt: order.printedAt?.toISOString() ?? null,
    parcelLabelPrintCount: order.parcelLabelPrintCount,
    parcelLabelPrintedAt: order.parcelLabelPrintedAt?.toISOString() ?? null,
    receiptPrintCount: order.receiptPrintCount,
    receiptPrintedAt: order.receiptPrintedAt?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    customer: customer
      ? {
          id: customer.id,
          telegramUserId: Number.isSafeInteger(parsedTgId) ? parsedTgId : null,
          telegramUsername: tgContact?.username ?? null,
          firstName: customer.firstName,
          lastName: customer.lastName,
          phone: customer.phone,
          avatarUrl: customerAvatarUrl,
          languageCode: customer.languageCode,
        }
      : null,
    items: items.map((item) => ({
      id: item.id,
      productId: item.productId,
      variantId: item.variantId,
      sku: item.variantId ? (skuByVariantId.get(item.variantId) ?? null) : null,
      name: item.name,
      variantTitle: item.variantTitle,
      fulfillmentType: item.fulfillmentType,
      quantity: item.quantity,
      unitPriceMinor: item.unitPriceMinor,
      lineTotalMinor: item.lineTotalMinor,
      itemNote: item.itemNote ?? null,
    })),
  }
}

function newOrderNumber(): string {
  return `HB-${randomInt(0, 36 ** 6)
    .toString(36)
    .toUpperCase()
    .padStart(6, "0")}`
}
