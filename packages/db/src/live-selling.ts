import { randomUUID } from "node:crypto"
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm"

import type {
  Currency,
  LiveBuyerMergedCartDto,
  LiveCaptureStatus,
  LiveCommentCaptureDto,
  LiveCommentProvider,
  LiveMatchedItem,
  LiveMergedCartItem,
  LiveSessionDetailDto,
  LiveSessionDto,
  LiveSessionPlatform,
  LiveSessionStatsDto,
  LiveSessionStatus,
  LiveSessionVariantStockDto,
  OrderDraftItem,
} from "@hangbong/contracts"

import { getDb, type Transaction } from "./client.js"
import { CommerceError } from "./commerce.js"
import {
  channelContacts,
  customers,
  digitalStockItems,
  liveCommentCaptures,
  liveSessions,
  orderDrafts,
  productVariants,
  products,
  stockReservations,
  stores,
  type LiveCommentCapture,
  type LiveSession,
  type OrderDraft,
} from "./schema.js"

function emptyStats(): LiveSessionStatsDto {
  return {
    capturedCount: 0,
    waitlistedCount: 0,
    unmatchedCount: 0,
    activeCartCount: 0,
    convertedCount: 0,
  }
}

export function toLiveSessionDto(
  row: LiveSession,
  stats?: LiveSessionStatsDto
): LiveSessionDto {
  return {
    id: row.id,
    storeId: row.storeId,
    title: row.title,
    platform: row.platform,
    externalVideoId: row.externalVideoId ?? null,
    status: row.status,
    reservationTtlMinutes: row.reservationTtlMinutes,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt ? row.endedAt.toISOString() : null,
    createdBy: row.createdBy ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(stats ? { stats } : {}),
  }
}

export function toLiveCommentCaptureDto(
  row: LiveCommentCapture
): LiveCommentCaptureDto {
  return {
    id: row.id,
    storeId: row.storeId,
    liveSessionId: row.liveSessionId ?? null,
    provider: row.provider,
    externalPostId: row.externalPostId ?? null,
    externalCommentId: row.externalCommentId,
    externalUserId: row.externalUserId,
    buyerName: row.buyerName,
    commentText: row.commentText,
    status: row.status,
    matchedItems: Array.isArray(row.matchedItemsJson)
      ? row.matchedItemsJson
      : [],
    orderDraftId: row.orderDraftId ?? null,
    phoneHidden: row.phoneHidden,
    repliedAt: row.repliedAt ? row.repliedAt.toISOString() : null,
    replyText: row.replyText ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

function buildCheckoutUrl(
  storeSlug: string | null | undefined,
  liveSessionId: string | null,
  draftId: string
): string | null {
  if (!storeSlug) return null
  const params = new URLSearchParams()
  if (liveSessionId) params.set("live", liveSessionId)
  params.set("draft", draftId)
  return `/s/${storeSlug}?${params.toString()}`
}

function toMergedCartDto(
  draft: OrderDraft,
  options: {
    buyerName: string
    storeSlug?: string | null
    holdExpiresAt?: Date | null
    liveCodeByVariantId?: ReadonlyMap<string, string | null>
  }
): LiveBuyerMergedCartDto {
  const items: LiveMergedCartItem[] = (draft.itemsJson ?? [])
    .filter(
      (item): item is OrderDraftItem & { variantId: string } =>
        item.kind === "catalog" && Boolean(item.variantId)
    )
    .map((item) => ({
      variantId: item.variantId,
      ...(item.productId ? { productId: item.productId } : {}),
      title: item.title,
      qty: item.qty,
      unitPriceMinor: item.unitPriceMinor,
      lineTotalMinor: item.lineTotalMinor,
      liveCode: options.liveCodeByVariantId?.get(item.variantId) ?? null,
    }))

  return {
    draftId: draft.id,
    storeId: draft.storeId,
    liveSessionId: draft.liveSessionId ?? null,
    customerId: draft.customerId,
    externalUserId: draft.externalUserId ?? draft.customerId,
    buyerName: options.buyerName,
    status: draft.status,
    currency: draft.currency,
    items,
    subtotalMinor: draft.subtotalMinor,
    totalMinor: draft.totalMinor,
    holdExpiresAt: options.holdExpiresAt
      ? options.holdExpiresAt.toISOString()
      : null,
    checkoutUrl: buildCheckoutUrl(
      options.storeSlug,
      draft.liveSessionId ?? null,
      draft.id
    ),
    confirmedOrderId: draft.confirmedOrderId ?? null,
    createdAt: draft.createdAt.toISOString(),
    updatedAt: draft.updatedAt.toISOString(),
  }
}

async function loadSessionStatsMap(
  storeId: string,
  sessionIds: string[]
): Promise<Map<string, LiveSessionStatsDto>> {
  const result = new Map<string, LiveSessionStatsDto>()
  for (const id of sessionIds) result.set(id, emptyStats())
  if (sessionIds.length === 0) return result

  const db = getDb()
  const [captureCounts, cartCounts] = await Promise.all([
    db
      .select({
        sessionId: liveCommentCaptures.liveSessionId,
        status: liveCommentCaptures.status,
        count: sql<number>`count(*)::int`,
      })
      .from(liveCommentCaptures)
      .where(
        and(
          eq(liveCommentCaptures.storeId, storeId),
          inArray(liveCommentCaptures.liveSessionId, sessionIds)
        )
      )
      .groupBy(liveCommentCaptures.liveSessionId, liveCommentCaptures.status),
    db
      .select({
        sessionId: orderDrafts.liveSessionId,
        status: orderDrafts.status,
        count: sql<number>`count(*)::int`,
      })
      .from(orderDrafts)
      .where(
        and(
          eq(orderDrafts.storeId, storeId),
          inArray(orderDrafts.liveSessionId, sessionIds)
        )
      )
      .groupBy(orderDrafts.liveSessionId, orderDrafts.status),
  ])

  for (const row of captureCounts) {
    if (!row.sessionId) continue
    const bucket = result.get(row.sessionId)
    if (!bucket) continue
    if (row.status === "captured") bucket.capturedCount += row.count
    else if (row.status === "waitlisted") bucket.waitlistedCount += row.count
    else if (row.status === "unmatched") bucket.unmatchedCount += row.count
    else if (row.status === "converted") bucket.convertedCount += row.count
  }
  for (const row of cartCounts) {
    if (!row.sessionId) continue
    const bucket = result.get(row.sessionId)
    if (!bucket) continue
    if (row.status === "draft") bucket.activeCartCount += row.count
  }

  return result
}

export async function createLiveSession(input: {
  storeId: string
  title: string
  platform: LiveSessionPlatform
  externalVideoId?: string | null
  reservationTtlMinutes?: number
  createdBy?: string | null
}): Promise<LiveSessionDto> {
  const ttl = Math.min(
    120,
    Math.max(1, Math.trunc(input.reservationTtlMinutes ?? 15))
  )
  const now = new Date()
  const [created] = await getDb()
    .insert(liveSessions)
    .values({
      storeId: input.storeId,
      title: input.title.trim(),
      platform: input.platform,
      externalVideoId: input.externalVideoId?.trim() || null,
      status: "active",
      reservationTtlMinutes: ttl,
      startedAt: now,
      createdBy: input.createdBy ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
  if (!created) {
    throw new CommerceError("INTERNAL", "Failed to create live session")
  }
  return toLiveSessionDto(created, emptyStats())
}

export async function endLiveSession(
  storeId: string,
  sessionId: string
): Promise<LiveSessionDto | null> {
  const now = new Date()
  const [updated] = await getDb()
    .update(liveSessions)
    .set({
      status: "ended",
      endedAt: sql`coalesce(${liveSessions.endedAt}, ${now})`,
      updatedAt: now,
    })
    .where(
      and(eq(liveSessions.id, sessionId), eq(liveSessions.storeId, storeId))
    )
    .returning()
  if (!updated) return null
  const stats = await loadSessionStatsMap(storeId, [updated.id])
  return toLiveSessionDto(updated, stats.get(updated.id) ?? emptyStats())
}

export async function listLiveSessions(
  storeId: string,
  options?: { status?: LiveSessionStatus; limit?: number }
): Promise<LiveSessionDto[]> {
  const limit = Math.min(50, Math.max(1, options?.limit ?? 20))
  const rows = await getDb()
    .select()
    .from(liveSessions)
    .where(
      and(
        eq(liveSessions.storeId, storeId),
        ...(options?.status ? [eq(liveSessions.status, options.status)] : [])
      )
    )
    .orderBy(asc(liveSessions.status), desc(liveSessions.startedAt))
    .limit(limit)

  const statsMap = await loadSessionStatsMap(
    storeId,
    rows.map((r) => r.id)
  )
  return rows.map((row) =>
    toLiveSessionDto(row, statsMap.get(row.id) ?? emptyStats())
  )
}

export async function findActiveLiveSession(
  storeId: string,
  options?: { platform?: LiveSessionPlatform; externalVideoId?: string | null }
): Promise<LiveSessionDto | null> {
  const db = getDb()
  const videoId = options?.externalVideoId?.trim() || null
  if (videoId) {
    const [byVideo] = await db
      .select()
      .from(liveSessions)
      .where(
        and(
          eq(liveSessions.storeId, storeId),
          eq(liveSessions.status, "active"),
          eq(liveSessions.externalVideoId, videoId)
        )
      )
      .orderBy(desc(liveSessions.startedAt))
      .limit(1)
    if (byVideo) return toLiveSessionDto(byVideo)
  }

  if (options?.platform) {
    const [byPlatform] = await db
      .select()
      .from(liveSessions)
      .where(
        and(
          eq(liveSessions.storeId, storeId),
          eq(liveSessions.status, "active"),
          eq(liveSessions.platform, options.platform)
        )
      )
      .orderBy(desc(liveSessions.startedAt))
      .limit(1)
    if (byPlatform) return toLiveSessionDto(byPlatform)
  }

  const [latest] = await db
    .select()
    .from(liveSessions)
    .where(
      and(eq(liveSessions.storeId, storeId), eq(liveSessions.status, "active"))
    )
    .orderBy(desc(liveSessions.startedAt))
    .limit(1)
  return latest ? toLiveSessionDto(latest) : null
}

export async function getLiveSessionDetail(
  storeId: string,
  sessionId: string,
  storeSlug?: string | null
): Promise<LiveSessionDetailDto | null> {
  const db = getDb()
  const [[session], [storeRow]] = await Promise.all([
    db
      .select()
      .from(liveSessions)
      .where(
        and(eq(liveSessions.id, sessionId), eq(liveSessions.storeId, storeId))
      )
      .limit(1),
    storeSlug
      ? Promise.resolve([{ slug: storeSlug }])
      : db
          .select({ slug: stores.slug })
          .from(stores)
          .where(eq(stores.id, storeId))
          .limit(1),
  ])
  if (!session) return null

  const [statsMap, variantRows, captureRows, draftRows] = await Promise.all([
    loadSessionStatsMap(storeId, [session.id]),
    db
      .select({
        productId: products.id,
        productName: products.name,
        productNameKm: products.nameKm,
        imageUrl: products.imageUrl,
        variantId: productVariants.id,
        variantTitle: productVariants.title,
        sku: productVariants.sku,
        liveCode: productVariants.liveCode,
        priceMinor: productVariants.priceMinor,
        currency: productVariants.currency,
        stockQty: productVariants.stockQty,
        reservedQty: productVariants.reservedQty,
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
          eq(productVariants.storeId, storeId),
          eq(products.active, true),
          isNull(products.archivedAt),
          isNull(productVariants.archivedAt),
          isNotNull(productVariants.liveCode)
        )
      )
      .orderBy(asc(productVariants.liveCode), asc(products.name)),
    db
      .select()
      .from(liveCommentCaptures)
      .where(
        and(
          eq(liveCommentCaptures.storeId, storeId),
          eq(liveCommentCaptures.liveSessionId, sessionId)
        )
      )
      .orderBy(desc(liveCommentCaptures.createdAt))
      .limit(200),
    db
      .select()
      .from(orderDrafts)
      .where(
        and(
          eq(orderDrafts.storeId, storeId),
          eq(orderDrafts.liveSessionId, sessionId)
        )
      )
      .orderBy(desc(orderDrafts.updatedAt))
      .limit(200),
  ])

  const draftIds = draftRows.map((d) => d.id)
  const reservationRows =
    draftIds.length > 0
      ? await db
          .select({
            orderDraftId: stockReservations.orderDraftId,
            maxExpiresAt: sql<Date | string>`max(${stockReservations.expiresAt})`,
          })
          .from(stockReservations)
          .where(
            and(
              eq(stockReservations.storeId, storeId),
              eq(stockReservations.status, "active"),
              inArray(stockReservations.orderDraftId, draftIds)
            )
          )
          .groupBy(stockReservations.orderDraftId)
      : []

  const expiresByDraft = new Map<string, Date>()
  for (const r of reservationRows) {
    if (r.orderDraftId && r.maxExpiresAt) {
      expiresByDraft.set(r.orderDraftId, new Date(r.maxExpiresAt))
    }
  }

  const buyerNameByDraft = new Map<string, string>()
  for (const cap of captureRows) {
    if (cap.orderDraftId && !buyerNameByDraft.has(cap.orderDraftId)) {
      buyerNameByDraft.set(cap.orderDraftId, cap.buyerName)
    }
  }

  const liveCodeByVariantId = new Map<string, string | null>(
    variantRows.map((v) => [v.variantId, v.liveCode])
  )

  const variants: LiveSessionVariantStockDto[] = variantRows
    .filter((v): v is typeof v & { liveCode: string } => Boolean(v.liveCode))
    .map((v) => ({
      productId: v.productId,
      productName: v.productName,
      productNameKm: v.productNameKm,
      variantId: v.variantId,
      variantTitle: v.variantTitle,
      sku: v.sku,
      liveCode: v.liveCode,
      priceMinor: v.priceMinor,
      currency: v.currency,
      stockQty: v.stockQty,
      reservedQty: v.reservedQty,
      availableQty: Math.max(0, v.stockQty - v.reservedQty),
      imageUrl: v.imageUrl ?? null,
    }))

  const carts: LiveBuyerMergedCartDto[] = draftRows.map((draft) =>
    toMergedCartDto(draft, {
      buyerName:
        buyerNameByDraft.get(draft.id) ??
        draft.note ??
        draft.externalUserId ??
        "Live Buyer",
      storeSlug: storeRow?.slug ?? null,
      holdExpiresAt: expiresByDraft.get(draft.id) ?? null,
      liveCodeByVariantId,
    })
  )

  return {
    session: toLiveSessionDto(session, statsMap.get(session.id) ?? emptyStats()),
    variants,
    captures: captureRows.map(toLiveCommentCaptureDto),
    carts,
  }
}

export async function listLiveCommentCaptures(
  storeId: string,
  options?: {
    liveSessionId?: string | null
    status?: LiveCaptureStatus
    limit?: number
  }
): Promise<LiveCommentCaptureDto[]> {
  const limit = Math.min(100, Math.max(1, options?.limit ?? 50))
  const rows = await getDb()
    .select()
    .from(liveCommentCaptures)
    .where(
      and(
        eq(liveCommentCaptures.storeId, storeId),
        ...(options?.liveSessionId
          ? [eq(liveCommentCaptures.liveSessionId, options.liveSessionId)]
          : []),
        ...(options?.status
          ? [eq(liveCommentCaptures.status, options.status)]
          : [])
      )
    )
    .orderBy(desc(liveCommentCaptures.createdAt))
    .limit(limit)
  return rows.map(toLiveCommentCaptureDto)
}

export async function getLiveCaptureById(
  storeId: string,
  captureId: string
): Promise<LiveCommentCaptureDto | null> {
  const [row] = await getDb()
    .select()
    .from(liveCommentCaptures)
    .where(
      and(
        eq(liveCommentCaptures.id, captureId),
        eq(liveCommentCaptures.storeId, storeId)
      )
    )
    .limit(1)
  return row ? toLiveCommentCaptureDto(row) : null
}

export async function getLiveOrderDraft(
  storeId: string,
  draftId: string
): Promise<LiveBuyerMergedCartDto | null> {
  const db = getDb()
  const [[draft], [storeRow], [resRow], [captureRow]] = await Promise.all([
    db
      .select()
      .from(orderDrafts)
      .where(
        and(eq(orderDrafts.id, draftId), eq(orderDrafts.storeId, storeId))
      )
      .limit(1),
    db
      .select({ slug: stores.slug })
      .from(stores)
      .where(eq(stores.id, storeId))
      .limit(1),
    db
      .select({
        maxExpiresAt: sql<Date | string>`max(${stockReservations.expiresAt})`,
      })
      .from(stockReservations)
      .where(
        and(
          eq(stockReservations.storeId, storeId),
          eq(stockReservations.orderDraftId, draftId),
          eq(stockReservations.status, "active")
        )
      ),
    db
      .select({ buyerName: liveCommentCaptures.buyerName })
      .from(liveCommentCaptures)
      .where(
        and(
          eq(liveCommentCaptures.storeId, storeId),
          eq(liveCommentCaptures.orderDraftId, draftId)
        )
      )
      .orderBy(desc(liveCommentCaptures.createdAt))
      .limit(1),
  ])
  if (!draft) return null
  return toMergedCartDto(draft, {
    buyerName:
      captureRow?.buyerName ??
      draft.note ??
      draft.externalUserId ??
      "Live Buyer",
    storeSlug: storeRow?.slug ?? null,
    holdExpiresAt: resRow?.maxExpiresAt ? new Date(resRow.maxExpiresAt) : null,
  })
}

export type CaptureLiveCommentResult = {
  deduplicated: boolean
  matchedAnyCode: boolean
  capture: LiveCommentCaptureDto | null
  cart: LiveBuyerMergedCartDto | null
  reservedItems: LiveMatchedItem[]
  waitlistedItems: LiveMatchedItem[]
}

async function resolveOrCreateLiveCustomer(
  tx: Transaction,
  input: {
    storeId: string
    connectionId?: string | null
    externalUserId: string
    buyerName: string
  }
): Promise<string> {
  if (input.connectionId) {
    const [contact] = await tx
      .select({ customerId: channelContacts.customerId })
      .from(channelContacts)
      .where(
        and(
          eq(channelContacts.storeId, input.storeId),
          eq(channelContacts.connectionId, input.connectionId),
          eq(channelContacts.externalUserId, input.externalUserId)
        )
      )
      .limit(1)
    if (contact) return contact.customerId
  }

  const [existingDraftCustomer] = await tx
    .select({ customerId: orderDrafts.customerId })
    .from(orderDrafts)
    .where(
      and(
        eq(orderDrafts.storeId, input.storeId),
        eq(orderDrafts.externalUserId, input.externalUserId)
      )
    )
    .orderBy(desc(orderDrafts.createdAt))
    .limit(1)
  if (existingDraftCustomer) return existingDraftCustomer.customerId

  const cleanName = input.buyerName.trim().slice(0, 80) || "Live Buyer"
  const [createdCustomer] = await tx
    .insert(customers)
    .values({
      storeId: input.storeId,
      firstName: cleanName,
    })
    .returning({ id: customers.id })
  if (!createdCustomer) {
    throw new CommerceError("INTERNAL", "Failed to create live customer")
  }
  return createdCustomer.id
}

export async function captureLiveCommentWithStockHold(input: {
  storeId: string
  liveSessionId?: string | null
  provider: LiveCommentProvider
  externalPostId?: string | null
  externalCommentId: string
  externalUserId: string
  buyerName: string
  commentText: string
  parsedItems: ReadonlyArray<{ code: string; quantity: number }>
  phoneHidden?: boolean
  ttlMinutes?: number
  connectionId?: string | null
  at?: Date
}): Promise<CaptureLiveCommentResult> {
  const now = input.at ?? new Date()
  const externalCommentId = input.externalCommentId.trim() || randomUUID()

  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(liveCommentCaptures)
      .where(
        and(
          eq(liveCommentCaptures.storeId, input.storeId),
          eq(liveCommentCaptures.provider, input.provider),
          eq(liveCommentCaptures.externalCommentId, externalCommentId)
        )
      )
      .limit(1)

    const [storeRow] = await tx
      .select({ id: stores.id, slug: stores.slug, currency: stores.currency })
      .from(stores)
      .where(and(eq(stores.id, input.storeId), isNull(stores.deletedAt)))
      .limit(1)
    if (!storeRow) {
      throw new CommerceError("NOT_FOUND", "Store not found")
    }

    if (existing) {
      let existingCart: LiveBuyerMergedCartDto | null = null
      if (existing.orderDraftId) {
        const [draft] = await tx
          .select()
          .from(orderDrafts)
          .where(eq(orderDrafts.id, existing.orderDraftId))
          .limit(1)
        if (draft) {
          existingCart = toMergedCartDto(draft, {
            buyerName: existing.buyerName,
            storeSlug: storeRow.slug,
          })
        }
      }
      const items = Array.isArray(existing.matchedItemsJson)
        ? existing.matchedItemsJson
        : []
      return {
        deduplicated: true,
        matchedAnyCode: items.length > 0,
        capture: toLiveCommentCaptureDto(existing),
        cart: existingCart,
        reservedItems: items.filter((i) => i.reservedQty > 0),
        waitlistedItems: items.filter((i) => i.waitlistedQty > 0),
      }
    }

    let ttlMinutes = input.ttlMinutes
    if (ttlMinutes === undefined && input.liveSessionId) {
      const [session] = await tx
        .select({ reservationTtlMinutes: liveSessions.reservationTtlMinutes })
        .from(liveSessions)
        .where(
          and(
            eq(liveSessions.id, input.liveSessionId),
            eq(liveSessions.storeId, input.storeId)
          )
        )
        .limit(1)
      ttlMinutes = session?.reservationTtlMinutes ?? 15
    }
    const effectiveTtlMinutes = Math.min(
      120,
      Math.max(1, Math.trunc(ttlMinutes ?? 15))
    )
    const expiresAt = new Date(now.getTime() + effectiveTtlMinutes * 60_000)

    const requestedByCode = new Map<string, number>()
    for (const item of input.parsedItems) {
      const code = item.code.trim().toUpperCase()
      if (!code) continue
      const qty = Math.min(99, Math.max(1, Math.trunc(item.quantity)))
      requestedByCode.set(
        code,
        Math.min(99, (requestedByCode.get(code) ?? 0) + qty)
      )
    }

    if (requestedByCode.size === 0) {
      return {
        deduplicated: false,
        matchedAnyCode: false,
        capture: null,
        cart: null,
        reservedItems: [],
        waitlistedItems: [],
      }
    }

    const upperCodes = [...requestedByCode.keys()]
    const candidates = await tx
      .select({
        variantId: productVariants.id,
        productId: products.id,
        productName: products.name,
        fulfillmentType: products.fulfillmentType,
        variantTitle: productVariants.title,
        liveCode: productVariants.liveCode,
        sku: productVariants.sku,
        barcode: productVariants.barcode,
        priceMinor: productVariants.priceMinor,
        currency: productVariants.currency,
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
          eq(productVariants.storeId, input.storeId),
          eq(products.active, true),
          isNull(products.archivedAt),
          isNull(productVariants.archivedAt),
          or(
            inArray(sql`upper(${productVariants.liveCode})`, upperCodes),
            inArray(sql`upper(${productVariants.sku})`, upperCodes),
            inArray(sql`upper(${productVariants.barcode})`, upperCodes)
          )
        )
      )

    const matchedByCode = new Map<string, (typeof candidates)[number]>()
    for (const code of upperCodes) {
      const match =
        candidates.find((c) => c.liveCode?.toUpperCase() === code) ??
        candidates.find((c) => c.sku.toUpperCase() === code) ??
        candidates.find((c) => c.barcode?.toUpperCase() === code)
      if (match) matchedByCode.set(code, match)
    }

    if (matchedByCode.size === 0) {
      return {
        deduplicated: false,
        matchedAnyCode: false,
        capture: null,
        cart: null,
        reservedItems: [],
        waitlistedItems: [],
      }
    }

    // Aggregate requested qty by variantId in case two codes resolve to the same variant.
    const requestedByVariant = new Map<
      string,
      { code: string; qty: number; candidate: (typeof candidates)[number] }
    >()
    for (const [code, candidate] of matchedByCode.entries()) {
      const qty = requestedByCode.get(code) ?? 1
      const prev = requestedByVariant.get(candidate.variantId)
      requestedByVariant.set(candidate.variantId, {
        code: prev?.code ?? code,
        qty: Math.min(99, (prev?.qty ?? 0) + qty),
        candidate,
      })
    }

    const sortedVariantIds = [...requestedByVariant.keys()].sort()
    const matchedItems: LiveMatchedItem[] = []
    const reservationsToCreate: Array<{
      variantId: string
      productId: string
      title: string
      liveCode: string | null
      qty: number
      unitPriceMinor: number
      currency: Currency
      fulfillmentType: "physical" | "digital_key" | "service"
      digitalItemIds: string[]
    }> = []

    for (const variantId of sortedVariantIds) {
      const entry = requestedByVariant.get(variantId)!
      const [lockedVariant] = await tx
        .select()
        .from(productVariants)
        .where(
          and(
            eq(productVariants.id, variantId),
            eq(productVariants.storeId, input.storeId)
          )
        )
        .for("update")

      if (!lockedVariant) continue

      let available =
        entry.candidate.fulfillmentType === "service"
          ? entry.qty
          : Math.max(0, lockedVariant.stockQty - lockedVariant.reservedQty)
      let digitalItemIds: string[] = []

      if (
        entry.candidate.fulfillmentType === "digital_key" &&
        available > 0
      ) {
        const wantDigital = Math.min(entry.qty, available)
        const keys = await tx
          .select({ id: digitalStockItems.id })
          .from(digitalStockItems)
          .where(
            and(
              eq(digitalStockItems.storeId, input.storeId),
              eq(digitalStockItems.variantId, variantId),
              eq(digitalStockItems.status, "available")
            )
          )
          .orderBy(asc(digitalStockItems.createdAt))
          .limit(wantDigital)
          .for("update", { skipLocked: true })
        digitalItemIds = keys.map((k) => k.id)
        available = Math.min(available, digitalItemIds.length)
      }

      // Enforce single-currency cart consistency with the store currency.
      const currencyCompatible = lockedVariant.currency === storeRow.currency
      const reserveQty = currencyCompatible
        ? Math.min(entry.qty, available)
        : 0
      const waitlistQty = entry.qty - reserveQty
      const itemStatus: LiveMatchedItem["status"] =
        reserveQty >= entry.qty
          ? "reserved"
          : reserveQty > 0
            ? "partial"
            : "waitlisted"

      matchedItems.push({
        code: entry.code,
        productId: entry.candidate.productId,
        productName: entry.candidate.productName,
        variantId,
        variantTitle: entry.candidate.variantTitle,
        requestedQty: entry.qty,
        reservedQty: reserveQty,
        waitlistedQty: waitlistQty,
        unitPriceMinor: lockedVariant.priceMinor,
        currency: lockedVariant.currency,
        status: itemStatus,
      })

      if (reserveQty > 0) {
        if (entry.candidate.fulfillmentType !== "service") {
          await tx
            .update(productVariants)
            .set({
              reservedQty: sql`${productVariants.reservedQty} + ${reserveQty}`,
              updatedAt: now,
            })
            .where(
              and(
                eq(productVariants.id, variantId),
                eq(productVariants.storeId, input.storeId),
                sql`${productVariants.stockQty} - ${productVariants.reservedQty} >= ${reserveQty}`
              )
            )
        }
        reservationsToCreate.push({
          variantId,
          productId: entry.candidate.productId,
          title: `${entry.candidate.productName} (${entry.candidate.variantTitle})`,
          liveCode: entry.candidate.liveCode,
          qty: reserveQty,
          unitPriceMinor: lockedVariant.priceMinor,
          currency: lockedVariant.currency,
          fulfillmentType: entry.candidate.fulfillmentType,
          digitalItemIds: digitalItemIds.slice(0, reserveQty),
        })
      }
    }

    let draft: OrderDraft | null = null
    if (reservationsToCreate.length > 0) {
      const [existingDraft] = await tx
        .select()
        .from(orderDrafts)
        .where(
          and(
            eq(orderDrafts.storeId, input.storeId),
            eq(orderDrafts.status, "draft"),
            eq(orderDrafts.externalUserId, input.externalUserId),
            input.liveSessionId
              ? eq(orderDrafts.liveSessionId, input.liveSessionId)
              : isNull(orderDrafts.liveSessionId)
          )
        )
        .orderBy(desc(orderDrafts.updatedAt))
        .limit(1)
        .for("update")

      const mergedItems: OrderDraftItem[] = existingDraft
        ? [...(existingDraft.itemsJson ?? [])]
        : []

      for (const add of reservationsToCreate) {
        const idx = mergedItems.findIndex(
          (item) => item.kind === "catalog" && item.variantId === add.variantId
        )
        if (idx >= 0) {
          const prev = mergedItems[idx]!
          const nextQty = Math.min(999, prev.qty + add.qty)
          mergedItems[idx] = {
            ...prev,
            qty: nextQty,
            unitPriceMinor: add.unitPriceMinor,
            lineTotalMinor: nextQty * add.unitPriceMinor,
          }
        } else {
          mergedItems.push({
            kind: "catalog",
            variantId: add.variantId,
            productId: add.productId,
            title: add.title,
            qty: add.qty,
            unitPriceMinor: add.unitPriceMinor,
            lineTotalMinor: add.qty * add.unitPriceMinor,
          })
        }
      }

      const subtotalMinor = mergedItems.reduce(
        (sum, item) => sum + item.lineTotalMinor,
        0
      )

      if (existingDraft) {
        const totalMinor = subtotalMinor + existingDraft.deliveryFeeMinor
        const [updatedDraft] = await tx
          .update(orderDrafts)
          .set({
            itemsJson: mergedItems,
            subtotalMinor,
            totalMinor,
            note: existingDraft.note ?? input.buyerName,
            updatedAt: now,
          })
          .where(eq(orderDrafts.id, existingDraft.id))
          .returning()
        draft = updatedDraft ?? existingDraft
      } else {
        const customerId = await resolveOrCreateLiveCustomer(tx, {
          storeId: input.storeId,
          connectionId: input.connectionId,
          externalUserId: input.externalUserId,
          buyerName: input.buyerName,
        })
        const [createdDraft] = await tx
          .insert(orderDrafts)
          .values({
            storeId: input.storeId,
            conversationId: null,
            customerId,
            liveSessionId: input.liveSessionId ?? null,
            externalUserId: input.externalUserId,
            status: "draft",
            currency: storeRow.currency,
            itemsJson: mergedItems,
            subtotalMinor,
            deliveryFeeMinor: 0,
            totalMinor: subtotalMinor,
            note: input.buyerName,
            createdAt: now,
            updatedAt: now,
          })
          .returning()
        if (!createdDraft) {
          throw new CommerceError("INTERNAL", "Failed to create live order draft")
        }
        draft = createdDraft
      }

      // Refresh existing active draft holds so merged cart shares the latest TTL.
      await tx
        .update(stockReservations)
        .set({ expiresAt })
        .where(
          and(
            eq(stockReservations.storeId, input.storeId),
            eq(stockReservations.orderDraftId, draft.id),
            eq(stockReservations.status, "active")
          )
        )

      const resRows: Array<{
        storeId: string
        orderDraftId: string
        variantId: string
        digitalStockItemId?: string
        qty: number
        status: "active"
        expiresAt: Date
      }> = []

      for (const add of reservationsToCreate) {
        if (add.fulfillmentType === "service") continue
        if (add.fulfillmentType === "digital_key") {
          for (const digitalStockItemId of add.digitalItemIds) {
            resRows.push({
              storeId: input.storeId,
              orderDraftId: draft.id,
              variantId: add.variantId,
              digitalStockItemId,
              qty: 1,
              status: "active",
              expiresAt,
            })
          }
        } else {
          resRows.push({
            storeId: input.storeId,
            orderDraftId: draft.id,
            variantId: add.variantId,
            qty: add.qty,
            status: "active",
            expiresAt,
          })
        }
      }

      if (resRows.length > 0) {
        await tx.insert(stockReservations).values(resRows)
        const digitalIds = resRows
          .map((r) => r.digitalStockItemId)
          .filter((id): id is string => Boolean(id))
        if (digitalIds.length > 0) {
          await tx
            .update(digitalStockItems)
            .set({ status: "reserved" })
            .where(inArray(digitalStockItems.id, digitalIds))
        }
      }
    }

    const totalReserved = matchedItems.reduce((s, i) => s + i.reservedQty, 0)
    const captureStatus: LiveCaptureStatus =
      totalReserved > 0 ? "captured" : "waitlisted"

    const [insertedCapture] = await tx
      .insert(liveCommentCaptures)
      .values({
        storeId: input.storeId,
        liveSessionId: input.liveSessionId ?? null,
        provider: input.provider,
        externalPostId: input.externalPostId ?? null,
        externalCommentId,
        externalUserId: input.externalUserId,
        buyerName: input.buyerName,
        commentText: input.commentText,
        status: captureStatus,
        matchedItemsJson: matchedItems,
        orderDraftId: draft?.id ?? null,
        phoneHidden: Boolean(input.phoneHidden),
        createdAt: now,
      })
      .returning()

    if (!insertedCapture) {
      throw new CommerceError("INTERNAL", "Failed to record live comment capture")
    }

    const liveCodeByVariantId = new Map<string, string | null>(
      reservationsToCreate.map((r) => [r.variantId, r.liveCode])
    )

    const cart = draft
      ? toMergedCartDto(draft, {
          buyerName: input.buyerName,
          storeSlug: storeRow.slug,
          holdExpiresAt: expiresAt,
          liveCodeByVariantId,
        })
      : null

    return {
      deduplicated: false,
      matchedAnyCode: true,
      capture: toLiveCommentCaptureDto(insertedCapture),
      cart,
      reservedItems: matchedItems.filter((i) => i.reservedQty > 0),
      waitlistedItems: matchedItems.filter((i) => i.waitlistedQty > 0),
    }
  })
}

export async function recordUnmatchedCommentCapture(input: {
  storeId: string
  liveSessionId?: string | null
  provider: LiveCommentProvider
  externalPostId?: string | null
  externalCommentId: string
  externalUserId: string
  buyerName: string
  commentText: string
  status?: "unmatched" | "keyword_replied"
  phoneHidden?: boolean
  replyText?: string | null
  repliedAt?: Date | null
  at?: Date
}): Promise<{ deduplicated: boolean; capture: LiveCommentCaptureDto }> {
  const now = input.at ?? new Date()
  const db = getDb()
  const [inserted] = await db
    .insert(liveCommentCaptures)
    .values({
      storeId: input.storeId,
      liveSessionId: input.liveSessionId ?? null,
      provider: input.provider,
      externalPostId: input.externalPostId ?? null,
      externalCommentId: input.externalCommentId,
      externalUserId: input.externalUserId,
      buyerName: input.buyerName,
      commentText: input.commentText,
      status: input.status ?? "unmatched",
      matchedItemsJson: [],
      orderDraftId: null,
      phoneHidden: Boolean(input.phoneHidden),
      replyText: input.replyText ?? null,
      repliedAt: input.repliedAt ?? null,
      createdAt: now,
    })
    .onConflictDoNothing({
      target: [
        liveCommentCaptures.storeId,
        liveCommentCaptures.provider,
        liveCommentCaptures.externalCommentId,
      ],
    })
    .returning()

  if (inserted) {
    return { deduplicated: false, capture: toLiveCommentCaptureDto(inserted) }
  }

  const [existing] = await db
    .select()
    .from(liveCommentCaptures)
    .where(
      and(
        eq(liveCommentCaptures.storeId, input.storeId),
        eq(liveCommentCaptures.provider, input.provider),
        eq(liveCommentCaptures.externalCommentId, input.externalCommentId)
      )
    )
    .limit(1)

  if (!existing) {
    throw new CommerceError("INTERNAL", "Failed to persist comment capture")
  }
  return { deduplicated: true, capture: toLiveCommentCaptureDto(existing) }
}

export async function markLiveCaptureReplied(input: {
  storeId: string
  captureId: string
  replyText: string
  status?: LiveCaptureStatus
  repliedAt?: Date
}): Promise<LiveCommentCaptureDto | null> {
  const now = input.repliedAt ?? new Date()
  const [updated] = await getDb()
    .update(liveCommentCaptures)
    .set({
      replyText: input.replyText,
      repliedAt: now,
      ...(input.status ? { status: input.status } : {}),
    })
    .where(
      and(
        eq(liveCommentCaptures.id, input.captureId),
        eq(liveCommentCaptures.storeId, input.storeId)
      )
    )
    .returning()
  return updated ? toLiveCommentCaptureDto(updated) : null
}

export async function dismissLiveCapture(
  storeId: string,
  captureId: string
): Promise<LiveCommentCaptureDto | null> {
  const [updated] = await getDb()
    .update(liveCommentCaptures)
    .set({ status: "dismissed" })
    .where(
      and(
        eq(liveCommentCaptures.id, captureId),
        eq(liveCommentCaptures.storeId, storeId)
      )
    )
    .returning()
  return updated ? toLiveCommentCaptureDto(updated) : null
}

/**
 * Transfers active live-draft stock holds onto a newly created Order so the
 * buyer's held items are not double-reserved or prematurely expired.
 */
export async function transferLiveDraftReservationsToOrder(
  tx: Transaction,
  input: {
    storeId: string
    draftId: string
    orderId: string
    expiresAt: Date
  }
): Promise<{ transferredCount: number; convertedCaptures: number }> {
  const now = new Date()
  const transferred = await tx
    .update(stockReservations)
    .set({
      orderId: input.orderId,
      orderDraftId: null,
      expiresAt: input.expiresAt,
    })
    .where(
      and(
        eq(stockReservations.storeId, input.storeId),
        eq(stockReservations.orderDraftId, input.draftId),
        eq(stockReservations.status, "active")
      )
    )
    .returning({
      id: stockReservations.id,
      digitalStockItemId: stockReservations.digitalStockItemId,
    })

  const digitalIds = transferred
    .map((r) => r.digitalStockItemId)
    .filter((id): id is string => Boolean(id))
  if (digitalIds.length > 0) {
    await tx
      .update(digitalStockItems)
      .set({ reservedOrderId: input.orderId })
      .where(inArray(digitalStockItems.id, digitalIds))
  }

  await tx
    .update(orderDrafts)
    .set({
      status: "confirmed",
      confirmedOrderId: input.orderId,
      confirmedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(orderDrafts.id, input.draftId),
        eq(orderDrafts.storeId, input.storeId),
        eq(orderDrafts.status, "draft")
      )
    )

  const converted = await tx
    .update(liveCommentCaptures)
    .set({ status: "converted" })
    .where(
      and(
        eq(liveCommentCaptures.storeId, input.storeId),
        eq(liveCommentCaptures.orderDraftId, input.draftId),
        inArray(liveCommentCaptures.status, ["captured", "waitlisted"])
      )
    )
    .returning({ id: liveCommentCaptures.id })

  return {
    transferredCount: transferred.length,
    convertedCaptures: converted.length,
  }
}

export type ExpiredLiveDraftRelease = {
  storeId: string
  draftId: string
  liveSessionId: string | null
  releasedQty: number
  variantIds: string[]
}

export async function releaseExpiredLiveDraftReservations(
  limit = 50
): Promise<ExpiredLiveDraftRelease[]> {
  const db = getDb()
  const now = new Date()
  const due = await db
    .select({
      orderDraftId: stockReservations.orderDraftId,
    })
    .from(stockReservations)
    .where(
      and(
        eq(stockReservations.status, "active"),
        isNotNull(stockReservations.orderDraftId),
        lt(stockReservations.expiresAt, now)
      )
    )
    .limit(limit)

  const draftIds = Array.from(
    new Set(
      due
        .map((r) => r.orderDraftId)
        .filter((id): id is string => Boolean(id))
    )
  )

  const released: ExpiredLiveDraftRelease[] = []
  for (const draftId of draftIds) {
    const item = await db.transaction(async (tx) => {
      const [draft] = await tx
        .select()
        .from(orderDrafts)
        .where(eq(orderDrafts.id, draftId))
        .for("update")
      if (!draft) return null

      const expiredRows = await tx
        .select()
        .from(stockReservations)
        .where(
          and(
            eq(stockReservations.storeId, draft.storeId),
            eq(stockReservations.orderDraftId, draft.id),
            eq(stockReservations.status, "active"),
            lt(stockReservations.expiresAt, now)
          )
        )
        .for("update")

      if (expiredRows.length === 0) return null

      const qtyByVariant = new Map<string, number>()
      const digitalIds: string[] = []
      const resIds: string[] = []
      let releasedQty = 0

      for (const row of expiredRows) {
        qtyByVariant.set(
          row.variantId,
          (qtyByVariant.get(row.variantId) ?? 0) + row.qty
        )
        releasedQty += row.qty
        if (row.digitalStockItemId) digitalIds.push(row.digitalStockItemId)
        resIds.push(row.id)
      }

      const sortedVariantIds = [...qtyByVariant.keys()].sort()
      for (const variantId of sortedVariantIds) {
        const qty = qtyByVariant.get(variantId) ?? 0
        const [variant] = await tx
          .select()
          .from(productVariants)
          .where(
            and(
              eq(productVariants.id, variantId),
              eq(productVariants.storeId, draft.storeId)
            )
          )
          .for("update")
        if (!variant) continue
        const nextReserved = Math.max(0, variant.reservedQty - qty)
        await tx
          .update(productVariants)
          .set({ reservedQty: nextReserved, updatedAt: now })
          .where(eq(productVariants.id, variant.id))
      }

      if (digitalIds.length > 0) {
        await tx
          .update(digitalStockItems)
          .set({ status: "available", reservedOrderId: null })
          .where(
            and(
              inArray(digitalStockItems.id, digitalIds),
              eq(digitalStockItems.status, "reserved")
            )
          )
      }

      await tx
        .update(stockReservations)
        .set({ status: "released" })
        .where(inArray(stockReservations.id, resIds))

      const [remainingActive] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(stockReservations)
        .where(
          and(
            eq(stockReservations.storeId, draft.storeId),
            eq(stockReservations.orderDraftId, draft.id),
            eq(stockReservations.status, "active")
          )
        )

      if ((remainingActive?.count ?? 0) === 0 && draft.status === "draft") {
        await tx
          .update(orderDrafts)
          .set({ status: "expired", updatedAt: now })
          .where(eq(orderDrafts.id, draft.id))
      }

      return {
        storeId: draft.storeId,
        draftId: draft.id,
        liveSessionId: draft.liveSessionId ?? null,
        releasedQty,
        variantIds: sortedVariantIds,
      }
    })
    if (item) released.push(item)
  }

  return released
}
