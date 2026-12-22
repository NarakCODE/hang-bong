import {
  and,
  asc,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm"

import {
  ERROR_CODES,
  type CreateCustomerLabelBody,
  type CustomerChannelContactDto,
  type CustomerDetailDto,
  type CustomerLabelColor,
  type CustomerLabelDto,
  type CustomerListMeta,
  type CustomerListQuery,
  type CustomerOrderItemDto,
  type CustomerSummaryDto,
  type UpdateCustomerBody,
  type UpdateCustomerLabelBody,
} from "@hangbong/contracts"
import {
  channelConnections,
  channelContacts,
  conversations,
  customerLabelAssignments,
  customerLabels,
  customers,
  findCustomerChannelContact,
  getActiveTelegramConnection,
  getDb,
  orders,
  upsertChannelContact,
  type Customer,
} from "@hangbong/db"

import { likeContains } from "../../lib/cursor.js"
import { dispatchStoreWebhookEvent } from "../growth/service.js"
import { AppError, pgErrorCode } from "../../lib/errors.js"
import { resolveMediaUrlSync } from "../../lib/media.js"
import { publishStoreCustomersUpdatedEvent } from "../../lib/order-events.js"
import { TtlCache } from "../../lib/ttl-cache.js"
import {
  computeTotalPages,
  resolvePaginationMode,
  slicePageRows,
} from "../catalog/pagination.js"
import { triggerMissingCustomerAvatarSyncs } from "./avatar-sync.js"

const db = getDb()

export type CustomerWithTelegram = Customer & {
  telegramUserId: number | null
  telegramUsername: string | null
}

const customerCache = new TtlCache<CustomerWithTelegram>({
  maxEntries: 10_000,
  ttlMs: 60_000,
})

function customerKey(storeId: string, telegramUserId: number): string {
  return `${storeId}:${telegramUserId}`
}

function cleanNullableText(
  value: string | null | undefined
): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null || value === "") return null
  return value
}

export async function invalidateCustomerCacheForCustomer(
  storeId: string,
  customerId: string
): Promise<void> {
  const tgContact = await findCustomerChannelContact(storeId, customerId, "telegram")
  const tgId = tgContact ? Number(tgContact.externalUserId) : Number.NaN
  if (Number.isSafeInteger(tgId)) {
    customerCache.delete(customerKey(storeId, tgId))
  }
}

export async function upsertTelegramCustomer(input: {
  storeId: string
  connectionId?: string
  telegramUserId: number
  username: string | null
  firstName: string | null
  lastName: string | null
  languageCode: string | null
  forceRefresh?: boolean
}): Promise<CustomerWithTelegram> {
  const key = customerKey(input.storeId, input.telegramUserId)
  const cached = customerCache.get(key)
  if (
    !input.forceRefresh &&
    cached &&
    cached.telegramUsername === input.username &&
    cached.languageCode === input.languageCode &&
    (cached.profileCustomized ||
      (cached.firstName === input.firstName && cached.lastName === input.lastName))
  ) {
    return cached
  }

  let connectionId = input.connectionId
  if (!connectionId) {
    const active = await getActiveTelegramConnection(input.storeId)
    if (!active) {
      throw new AppError(
        ERROR_CODES.BOT_TOKEN_INVALID,
        409,
        "Telegram bot is not connected for this store"
      )
    }
    connectionId = active.connection.id
  }

  const { customer, contact } = await upsertChannelContact({
    storeId: input.storeId,
    connectionId,
    provider: "telegram",
    externalUserId: String(input.telegramUserId),
    username: input.username,
    firstName: input.firstName,
    lastName: input.lastName,
    locale: input.languageCode,
  })

  const numericId = Number(contact.externalUserId)
  const hydrated: CustomerWithTelegram = {
    ...customer,
    telegramUserId: Number.isSafeInteger(numericId)
      ? numericId
      : input.telegramUserId,
    telegramUsername: contact.username ?? input.username,
  }
  customerCache.set(key, hydrated)
  publishStoreCustomersUpdatedEvent(input.storeId, hydrated.id)
  return hydrated
}

export async function updateCustomerAvatar(
  customerId: string,
  avatarUrl: string | null
): Promise<void> {
  const [updated] = await db
    .update(customers)
    .set({ avatarUrl, updatedAt: new Date() })
    .where(eq(customers.id, customerId))
    .returning()
  if (!updated) return
  await db
    .update(channelContacts)
    .set({ avatarUrl, updatedAt: new Date() })
    .where(
      and(
        eq(channelContacts.storeId, updated.storeId),
        eq(channelContacts.customerId, customerId)
      )
    )
  const tgContact = await findCustomerChannelContact(
    updated.storeId,
    updated.id,
    "telegram"
  )
  const tgId = tgContact ? Number(tgContact.externalUserId) : Number.NaN
  if (Number.isSafeInteger(tgId)) {
    customerCache.set(customerKey(updated.storeId, tgId), {
      ...updated,
      telegramUserId: tgId,
      telegramUsername: tgContact?.username ?? null,
    })
  }
}

export async function requireCustomer(
  storeId: string,
  customerId: string
): Promise<Customer> {
  const [customer] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, customerId), eq(customers.storeId, storeId)))
    .limit(1)
  if (!customer) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Customer not found")
  }
  return customer
}

async function hydrateCustomerSummaries(
  storeId: string,
  rows: readonly Customer[]
): Promise<CustomerSummaryDto[]> {
  if (rows.length === 0) return []
  const customerIds = rows.map((row) => row.id)

  const [contactRows, orderAggRows, conversationRows, labelRows] =
    await Promise.all([
    db
      .select({
        id: channelContacts.id,
        customerId: channelContacts.customerId,
        provider: channelConnections.provider,
        externalUserId: channelContacts.externalUserId,
        username: channelContacts.username,
        displayName: channelContacts.displayName,
        avatarUrl: channelContacts.avatarUrl,
        locale: channelContacts.locale,
        lastInteractionAt: channelContacts.lastInteractionAt,
      })
      .from(channelContacts)
      .innerJoin(
        channelConnections,
        and(
          eq(channelConnections.id, channelContacts.connectionId),
          eq(channelConnections.storeId, channelContacts.storeId),
          isNull(channelConnections.deletedAt)
        )
      )
      .where(
        and(
          eq(channelContacts.storeId, storeId),
          inArray(channelContacts.customerId, customerIds)
        )
      )
      .orderBy(desc(channelContacts.lastInteractionAt), desc(channelContacts.updatedAt)),
    db
      .select({
        customerId: orders.customerId,
        currency: orders.currency,
        orderCount: sql<number>`count(*)::int`,
        lastOrderAt: sql<string | Date | null>`max(${orders.createdAt})`,
        paidSpentMinor: sql<string>`coalesce(sum(${orders.totalMinor}) filter (where ${orders.paymentStatus} in ('paid', 'partially_refunded')), 0)::bigint`,
      })
      .from(orders)
      .where(
        and(
          eq(orders.storeId, storeId),
          inArray(orders.customerId, customerIds)
        )
      )
      .groupBy(orders.customerId, orders.currency),
    db
      .select({
        customerId: conversations.customerId,
        id: conversations.id,
      })
      .from(conversations)
      .where(
        and(
          eq(conversations.storeId, storeId),
          inArray(conversations.customerId, customerIds)
        )
      )
      .orderBy(
        desc(conversations.lastMessageAt),
        desc(conversations.updatedAt),
        desc(conversations.id)
      ),
    db
      .select({
        customerId: customerLabelAssignments.customerId,
        id: customerLabels.id,
        storeId: customerLabels.storeId,
        name: customerLabels.name,
        color: customerLabels.color,
        createdAt: customerLabels.createdAt,
        updatedAt: customerLabels.updatedAt,
      })
      .from(customerLabelAssignments)
      .innerJoin(
        customerLabels,
        and(
          eq(customerLabels.storeId, storeId),
          eq(customerLabels.id, customerLabelAssignments.labelId)
        )
      )
      .where(
        and(
          eq(customerLabelAssignments.storeId, storeId),
          inArray(customerLabelAssignments.customerId, customerIds)
        )
      )
      .orderBy(asc(sql`lower(${customerLabels.name})`)),
  ])

  const channelsByCustomer = new Map<string, CustomerChannelContactDto[]>()
  for (const row of contactRows) {
    const list = channelsByCustomer.get(row.customerId) ?? []
    list.push({
      id: row.id,
      provider: row.provider,
      externalUserId: row.externalUserId,
      username: row.username,
      displayName: row.displayName,
      avatarUrl: resolveMediaUrlSync(row.avatarUrl),
      locale: row.locale,
      lastInteractionAt: row.lastInteractionAt
        ? row.lastInteractionAt.toISOString()
        : null,
    })
    channelsByCustomer.set(row.customerId, list)
  }

  const statsByCustomer = new Map<
    string,
    {
      orderCount: number
      totalSpentUsdMinor: number
      totalSpentKhrMinor: number
      lastOrderAtMs: number | null
    }
  >()
  for (const row of orderAggRows) {
    const current = statsByCustomer.get(row.customerId) ?? {
      orderCount: 0,
      totalSpentUsdMinor: 0,
      totalSpentKhrMinor: 0,
      lastOrderAtMs: null,
    }
    const spent = Number(row.paidSpentMinor ?? 0)
    const rowLastMs = row.lastOrderAt ? new Date(row.lastOrderAt).getTime() : null
    statsByCustomer.set(row.customerId, {
      orderCount: current.orderCount + row.orderCount,
      totalSpentUsdMinor:
        current.totalSpentUsdMinor + (row.currency === "USD" ? spent : 0),
      totalSpentKhrMinor:
        current.totalSpentKhrMinor + (row.currency === "KHR" ? spent : 0),
      lastOrderAtMs:
        rowLastMs !== null && !Number.isNaN(rowLastMs)
          ? Math.max(current.lastOrderAtMs ?? rowLastMs, rowLastMs)
          : current.lastOrderAtMs,
    })
  }

  const conversationByCustomer = new Map<string, string>()
  for (const row of conversationRows) {
    if (!conversationByCustomer.has(row.customerId)) {
      conversationByCustomer.set(row.customerId, row.id)
    }
  }

  const labelsByCustomer = new Map<string, CustomerLabelDto[]>()
  for (const row of labelRows) {
    const list = labelsByCustomer.get(row.customerId) ?? []
    list.push({
      id: row.id,
      storeId: row.storeId,
      name: row.name,
      color: row.color as CustomerLabelColor,
      customerCount: 0,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })
    labelsByCustomer.set(row.customerId, list)
  }

  return rows.map((customer) => {
    const channels = channelsByCustomer.get(customer.id) ?? []
    const primaryChannel = channels[0] ?? null
    const stats = statsByCustomer.get(customer.id) ?? {
      orderCount: 0,
      totalSpentUsdMinor: 0,
      totalSpentKhrMinor: 0,
      lastOrderAtMs: null,
    }
    const lastInteractionAt =
      primaryChannel?.lastInteractionAt ??
      (stats.lastOrderAtMs !== null
        ? new Date(stats.lastOrderAtMs).toISOString()
        : null)
    return {
      id: customer.id,
      storeId: customer.storeId,
      firstName: customer.firstName,
      lastName: customer.lastName,
      phone: customer.phone,
      notes: customer.notes,
      avatarUrl: resolveMediaUrlSync(customer.avatarUrl ?? primaryChannel?.avatarUrl ?? null),
      languageCode: customer.languageCode ?? primaryChannel?.locale ?? null,
      profileCustomized: customer.profileCustomized,
      archivedAt: customer.archivedAt ? customer.archivedAt.toISOString() : null,
      createdAt: customer.createdAt.toISOString(),
      updatedAt: customer.updatedAt.toISOString(),
      orderCount: stats.orderCount,
      totalSpentUsdMinor: stats.totalSpentUsdMinor,
      totalSpentKhrMinor: stats.totalSpentKhrMinor,
      lastOrderAt:
        stats.lastOrderAtMs !== null
          ? new Date(stats.lastOrderAtMs).toISOString()
          : null,
      lastInteractionAt,
      conversationId: conversationByCustomer.get(customer.id) ?? null,
      primaryChannel,
      channels,
      labels: labelsByCustomer.get(customer.id) ?? [],
    }
  })
}

export async function listStoreCustomers(
  storeId: string,
  query: CustomerListQuery
): Promise<{ data: CustomerSummaryDto[]; meta: CustomerListMeta }> {
  const resolved = resolvePaginationMode(query, 20)
  const pattern = query.q ? likeContains(query.q) : null

  const statusFilter =
    query.status === "active"
      ? isNull(customers.archivedAt)
      : query.status === "archived"
        ? isNotNull(customers.archivedAt)
        : undefined

  const providerFilter = query.provider
    ? exists(
        db
          .select({ one: sql`1` })
          .from(channelContacts)
          .innerJoin(
            channelConnections,
            and(
              eq(channelConnections.id, channelContacts.connectionId),
              eq(channelConnections.storeId, channelContacts.storeId),
              eq(channelConnections.provider, query.provider),
              isNull(channelConnections.deletedAt)
            )
          )
          .where(
            and(
              eq(channelContacts.storeId, storeId),
              eq(channelContacts.customerId, customers.id)
            )
          )
      )
    : undefined

  const searchFilter = pattern
    ? or(
        ilike(customers.firstName, pattern),
        ilike(customers.lastName, pattern),
        ilike(customers.phone, pattern),
        ilike(customers.notes, pattern),
        exists(
          db
            .select({ one: sql`1` })
            .from(channelContacts)
            .where(
              and(
                eq(channelContacts.storeId, storeId),
                eq(channelContacts.customerId, customers.id),
                or(
                  ilike(channelContacts.username, pattern),
                  ilike(channelContacts.displayName, pattern),
                  ilike(channelContacts.externalUserId, pattern)
                )
              )
            )
        )
      )
    : undefined

  const labelFilter = query.labelId
    ? exists(
        db
          .select({ one: sql`1` })
          .from(customerLabelAssignments)
          .where(
            and(
              eq(customerLabelAssignments.storeId, storeId),
              eq(customerLabelAssignments.customerId, customers.id),
              eq(customerLabelAssignments.labelId, query.labelId)
            )
          )
      )
    : undefined

  const cursorFilter = resolved.cursor
    ? or(
        lt(customers.updatedAt, resolved.cursor.createdAt),
        and(
          eq(customers.updatedAt, resolved.cursor.createdAt),
          lt(customers.id, resolved.cursor.id)
        )
      )
    : undefined

  const baseWhere = and(
    eq(customers.storeId, storeId),
    statusFilter,
    providerFilter,
    labelFilter,
    searchFilter
  )
  const pageWhere = cursorFilter ? and(baseWhere, cursorFilter) : baseWhere

  const [[countsRow], rows, filteredCountRows] = await Promise.all([
    db
      .select({
        all: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${customers.archivedAt} is null)::int`,
        archived: sql<number>`count(*) filter (where ${customers.archivedAt} is not null)::int`,
      })
      .from(customers)
      .where(eq(customers.storeId, storeId)),
    db
      .select()
      .from(customers)
      .where(pageWhere)
      .orderBy(desc(customers.updatedAt), desc(customers.id))
      .limit(resolved.limit + 1)
      .offset(resolved.offset),
    pattern || query.provider || query.labelId
      ? db
          .select({ count: sql<number>`count(*)::int` })
          .from(customers)
          .where(baseWhere)
      : Promise.resolve(null),
  ])

  const counts = {
    all: countsRow?.all ?? 0,
    active: countsRow?.active ?? 0,
    archived: countsRow?.archived ?? 0,
  }
  const total = filteredCountRows
    ? (filteredCountRows[0]?.count ?? 0)
    : query.status === "archived"
      ? counts.archived
      : query.status === "active"
        ? counts.active
        : counts.all

  const {
    items: page,
    hasMore,
    nextCursor,
  } = slicePageRows(rows, resolved.limit, (row) => ({
    createdAt: row.updatedAt,
    id: row.id,
  }))

  const data = await hydrateCustomerSummaries(storeId, page)
  triggerMissingCustomerAvatarSyncs(storeId, data)

  return {
    data,
    meta: {
      hasMore,
      nextCursor,
      ...(resolved.page !== undefined ? { page: resolved.page } : {}),
      limit: resolved.limit,
      total,
      totalPages: computeTotalPages(total, resolved.limit),
      counts,
    },
  }
}

export async function getStoreCustomerDetail(
  storeId: string,
  customerId: string
): Promise<CustomerDetailDto> {
  const customer = await requireCustomer(storeId, customerId)
  const [[summary], orderRows] = await Promise.all([
    hydrateCustomerSummaries(storeId, [customer]),
    db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        paymentStatus: orders.paymentStatus,
        fulfillmentStatus: orders.fulfillmentStatus,
        currency: orders.currency,
        totalMinor: orders.totalMinor,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(
        and(eq(orders.storeId, storeId), eq(orders.customerId, customerId))
      )
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(20),
  ])

  if (!summary) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Customer not found")
  }
  triggerMissingCustomerAvatarSyncs(storeId, [summary])

  const recentOrders: CustomerOrderItemDto[] = orderRows.map((row) => ({
    id: row.id,
    orderNumber: row.orderNumber,
    paymentStatus: row.paymentStatus,
    fulfillmentStatus: row.fulfillmentStatus,
    currency: row.currency,
    totalMinor: row.totalMinor,
    createdAt: row.createdAt.toISOString(),
  }))

  return {
    ...summary,
    recentOrders,
  }
}

export async function updateStoreCustomer(
  storeId: string,
  customerId: string,
  body: UpdateCustomerBody
): Promise<CustomerDetailDto> {
  const existing = await requireCustomer(storeId, customerId)
  const now = new Date()
  const firstName = cleanNullableText(body.firstName)
  const lastName = cleanNullableText(body.lastName)
  const phone = cleanNullableText(body.phone)
  const notes = cleanNullableText(body.notes)
  const uniqueLabelIds =
    body.labelIds !== undefined ? Array.from(new Set(body.labelIds)) : null

  if (uniqueLabelIds && uniqueLabelIds.length > 0) {
    const owned = await db
      .select({ id: customerLabels.id })
      .from(customerLabels)
      .where(
        and(
          eq(customerLabels.storeId, storeId),
          inArray(customerLabels.id, uniqueLabelIds)
        )
      )
    if (owned.length !== uniqueLabelIds.length) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "One or more customer labels do not belong to this store"
      )
    }
  }

  // The list is sorted by `updatedAt`; labeling a customer must not move it.
  const onlyLabels = Object.entries(body).every(
    ([field, value]) => field === "labelIds" || value === undefined
  )

  await db.transaction(async (tx) => {
    await tx
      .update(customers)
      .set({
        ...(firstName !== undefined ? { firstName } : {}),
        ...(lastName !== undefined ? { lastName } : {}),
        ...(firstName !== undefined || lastName !== undefined
          ? { profileCustomized: true }
          : {}),
        ...(phone !== undefined ? { phone } : {}),
        ...(notes !== undefined ? { notes } : {}),
        ...(body.archived !== undefined
          ? { archivedAt: body.archived ? (existing.archivedAt ?? now) : null }
          : {}),
        updatedAt: onlyLabels ? sql`${customers.updatedAt}` : now,
      })
      .where(and(eq(customers.id, customerId), eq(customers.storeId, storeId)))

    if (uniqueLabelIds !== null) {
      await tx
        .delete(customerLabelAssignments)
        .where(
          and(
            eq(customerLabelAssignments.storeId, storeId),
            eq(customerLabelAssignments.customerId, customerId)
          )
        )
      if (uniqueLabelIds.length > 0) {
        await tx.insert(customerLabelAssignments).values(
          uniqueLabelIds.map((labelId) => ({
            storeId,
            customerId,
            labelId,
            createdAt: now,
          }))
        )
      }
    }
  })

  await invalidateCustomerCacheForCustomer(storeId, customerId)
  publishStoreCustomersUpdatedEvent(storeId, customerId)
  const detail = await getStoreCustomerDetail(storeId, customerId)
  void dispatchStoreWebhookEvent(storeId, "customer.updated", {
    customerId: detail.id,
    firstName: detail.firstName,
    lastName: detail.lastName,
    phone: detail.phone,
  })
  return detail
}

const MAX_STORE_CUSTOMER_LABELS = 50

export async function listStoreCustomerLabels(
  storeId: string
): Promise<CustomerLabelDto[]> {
  const rows = await db
    .select({
      id: customerLabels.id,
      storeId: customerLabels.storeId,
      name: customerLabels.name,
      color: customerLabels.color,
      createdAt: customerLabels.createdAt,
      updatedAt: customerLabels.updatedAt,
      customerCount: sql<number>`count(${customerLabelAssignments.customerId})::int`,
    })
    .from(customerLabels)
    .leftJoin(
      customerLabelAssignments,
      and(
        eq(customerLabelAssignments.storeId, storeId),
        eq(customerLabelAssignments.labelId, customerLabels.id)
      )
    )
    .where(eq(customerLabels.storeId, storeId))
    .groupBy(customerLabels.id)
    .orderBy(asc(sql`lower(${customerLabels.name})`))

  return rows.map((row) => ({
    id: row.id,
    storeId: row.storeId,
    name: row.name,
    color: row.color as CustomerLabelColor,
    customerCount: row.customerCount ?? 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }))
}

export async function createStoreCustomerLabel(
  storeId: string,
  body: CreateCustomerLabelBody
): Promise<CustomerLabelDto> {
  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(customerLabels)
    .where(eq(customerLabels.storeId, storeId))
  if ((countRow?.count ?? 0) >= MAX_STORE_CUSTOMER_LABELS) {
    throw new AppError(
      ERROR_CODES.ENTITLEMENT_LIMIT,
      409,
      "Maximum number of customer labels reached"
    )
  }

  try {
    const [created] = await db
      .insert(customerLabels)
      .values({
        storeId,
        name: body.name,
        color: body.color,
      })
      .returning()
    if (!created) {
      throw new AppError(ERROR_CODES.INTERNAL, 500, "Failed to create label")
    }
    publishStoreCustomersUpdatedEvent(storeId)
    return {
      id: created.id,
      storeId: created.storeId,
      name: created.name,
      color: created.color as CustomerLabelColor,
      customerCount: 0,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    }
  } catch (error) {
    if (pgErrorCode(error) === "23505") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "A label with this name already exists"
      )
    }
    throw error
  }
}

export async function updateStoreCustomerLabel(
  storeId: string,
  labelId: string,
  body: UpdateCustomerLabelBody
): Promise<CustomerLabelDto> {
  try {
    const [updated] = await db
      .update(customerLabels)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.color !== undefined ? { color: body.color } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(customerLabels.id, labelId), eq(customerLabels.storeId, storeId))
      )
      .returning()
    if (!updated) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Customer label not found")
    }
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customerLabelAssignments)
      .where(
        and(
          eq(customerLabelAssignments.storeId, storeId),
          eq(customerLabelAssignments.labelId, labelId)
        )
      )
    publishStoreCustomersUpdatedEvent(storeId)
    return {
      id: updated.id,
      storeId: updated.storeId,
      name: updated.name,
      color: updated.color as CustomerLabelColor,
      customerCount: countRow?.count ?? 0,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    }
  } catch (error) {
    if (pgErrorCode(error) === "23505") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "A label with this name already exists"
      )
    }
    throw error
  }
}

export async function deleteStoreCustomerLabel(
  storeId: string,
  labelId: string
): Promise<{ id: string; deleted: boolean }> {
  const [deleted] = await db
    .delete(customerLabels)
    .where(and(eq(customerLabels.id, labelId), eq(customerLabels.storeId, storeId)))
    .returning({ id: customerLabels.id })
  if (!deleted) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Customer label not found")
  }
  publishStoreCustomersUpdatedEvent(storeId)
  return { id: deleted.id, deleted: true }
}
