import {
  and,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  lt,
  notExists,
  or,
  sql,
} from "drizzle-orm"

import {
  ERROR_CODES,
  type BroadcastAudienceInput,
  type BroadcastDetailDto,
  type BroadcastDto,
  type BroadcastListMeta,
  type BroadcastListQuery,
  type BroadcastRecipientItemDto,
  type BroadcastRecipientStatus,
  type BroadcastStatus,
  type CreateBroadcastBody,
  type DeleteBroadcastDto,
  type TelegramOutboundJob,
  type UpdateBroadcastBody,
} from "@hangbong/contracts"
import {
  channelConnections,
  channelContacts,
  customerBroadcastRecipients,
  customerBroadcasts,
  customerLabelAssignments,
  customers,
  getActiveTelegramConnection,
  getDb,
  orders,
} from "@hangbong/db"

import { likeContains } from "../../lib/cursor.js"
import { AppError } from "../../lib/errors.js"
import { publishStoreBroadcastsUpdatedEvent } from "../../lib/order-events.js"
import { enqueueTelegramBulk } from "../../queues.js"
import {
  computeTotalPages,
  resolvePaginationMode,
  slicePageRows,
} from "../catalog/pagination.js"
import { mergeAndValidateBroadcastUpdate } from "./pure.js"

const db = getDb()
const MAX_RECIPIENTS_PER_BROADCAST = 5_000

function escapeTelegramHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
}

type DbExecutor = Pick<typeof db, "select">

function buildAudienceWhere(
  storeId: string,
  audience: BroadcastAudienceInput,
  executor: DbExecutor = db
) {
  const hasAnyLabel = (labelIds: readonly string[]) =>
    exists(
      executor
        .select({ one: sql`1` })
        .from(customerLabelAssignments)
        .where(
          and(
            eq(customerLabelAssignments.storeId, storeId),
            eq(customerLabelAssignments.customerId, customers.id),
            inArray(customerLabelAssignments.labelId, [...labelIds])
          )
        )
    )

  const includeCondition =
    audience.includeLabelIds.length > 0
      ? hasAnyLabel(audience.includeLabelIds)
      : audience.audienceMode === "labels"
        ? sql`false`
        : undefined

  const excludeCondition =
    audience.excludeLabelIds.length > 0
      ? notExists(
          executor
            .select({ one: sql`1` })
            .from(customerLabelAssignments)
            .where(
              and(
                eq(customerLabelAssignments.storeId, storeId),
                eq(customerLabelAssignments.customerId, customers.id),
                inArray(customerLabelAssignments.labelId, audience.excludeLabelIds)
              )
            )
        )
      : undefined

  const segmentCondition =
    audience.audienceMode === "leads_no_orders"
      ? notExists(
          executor
            .select({ one: sql`1` })
            .from(orders)
            .where(
              and(eq(orders.storeId, storeId), eq(orders.customerId, customers.id))
            )
        )
      : audience.audienceMode === "repeat_buyers"
        ? exists(
            executor
              .select({ one: sql`1` })
              .from(orders)
              .where(
                and(
                  eq(orders.storeId, storeId),
                  eq(orders.customerId, customers.id),
                  inArray(orders.paymentStatus, ["paid", "partially_refunded"])
                )
              )
              .groupBy(orders.customerId)
              .having(sql`count(*) >= 2`)
          )
        : undefined

  const activeTelegramContact = exists(
    executor
      .select({ one: sql`1` })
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
          eq(channelContacts.customerId, customers.id)
        )
      )
  )

  return and(
    eq(customers.storeId, storeId),
    isNull(customers.archivedAt),
    activeTelegramContact,
    includeCondition,
    excludeCondition,
    segmentCondition
  )
}

type ResolvedRecipient = {
  customerId: string
  firstName: string | null
  externalUserId: string
  chatId: number
}

async function resolveTelegramRecipients(
  storeId: string,
  audience: BroadcastAudienceInput,
  executor: DbExecutor = db
): Promise<ResolvedRecipient[]> {
  const where = buildAudienceWhere(storeId, audience, executor)
  const rows = await executor
    .select({
      customerId: customers.id,
      firstName: customers.firstName,
      externalUserId: channelContacts.externalUserId,
      lastInteractionAt: channelContacts.lastInteractionAt,
      customerUpdatedAt: customers.updatedAt,
    })
    .from(customers)
    .innerJoin(
      channelContacts,
      and(
        eq(channelContacts.storeId, storeId),
        eq(channelContacts.customerId, customers.id)
      )
    )
    .innerJoin(
      channelConnections,
      and(
        eq(channelConnections.id, channelContacts.connectionId),
        eq(channelConnections.storeId, storeId),
        eq(channelConnections.provider, "telegram"),
        isNull(channelConnections.deletedAt)
      )
    )
    .where(where)
    .orderBy(desc(channelContacts.lastInteractionAt), desc(customers.updatedAt))
    .limit(MAX_RECIPIENTS_PER_BROADCAST * 2)

  const deduped = new Map<string, ResolvedRecipient>()
  for (const row of rows) {
    if (deduped.has(row.customerId)) continue
    const chatId = Number(row.externalUserId)
    if (!Number.isSafeInteger(chatId)) continue
    deduped.set(row.customerId, {
      customerId: row.customerId,
      firstName: row.firstName,
      externalUserId: row.externalUserId,
      chatId,
    })
    if (deduped.size >= MAX_RECIPIENTS_PER_BROADCAST) break
  }
  return Array.from(deduped.values())
}

function toBroadcastDto(
  row: typeof customerBroadcasts.$inferSelect
): BroadcastDto {
  return {
    id: row.id,
    storeId: row.storeId,
    createdByUserId: row.createdByUserId,
    title: row.title,
    messageText: row.messageText,
    photoUrl: row.photoUrl,
    attachmentObjectKey: row.attachmentObjectKey ?? null,
    ctaLabel: row.ctaLabel,
    ctaUrl: row.ctaUrl,
    audienceMode: row.audienceMode as BroadcastDto["audienceMode"],
    includeLabelIds: row.includeLabelIds,
    excludeLabelIds: row.excludeLabelIds,
    status: row.status as BroadcastStatus,
    totalRecipients: row.totalRecipients,
    sentCount: row.sentCount,
    failedCount: row.failedCount,
    scheduledAt: row.scheduledAt ? row.scheduledAt.toISOString() : null,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function previewStoreBroadcastAudience(
  storeId: string,
  audience: BroadcastAudienceInput
): Promise<{ recipientCount: number }> {
  const [countRow] = await db
    .select({ count: sql<number>`count(distinct ${customers.id})::int` })
    .from(customers)
    .where(buildAudienceWhere(storeId, audience))
  return {
    recipientCount: Math.min(MAX_RECIPIENTS_PER_BROADCAST, countRow?.count ?? 0),
  }
}

export async function listStoreBroadcasts(
  storeId: string,
  query: BroadcastListQuery
): Promise<{ data: BroadcastDto[]; meta: BroadcastListMeta }> {
  const resolved = resolvePaginationMode(query, 20)
  const pattern = query.q ? likeContains(query.q) : null
  const baseWhere = and(
    eq(customerBroadcasts.storeId, storeId),
    query.status ? eq(customerBroadcasts.status, query.status) : undefined,
    pattern
      ? or(
          sql`${customerBroadcasts.title} ilike ${pattern}`,
          sql`${customerBroadcasts.messageText} ilike ${pattern}`
        )
      : undefined
  )
  const cursorFilter = resolved.cursor
    ? or(
        lt(customerBroadcasts.createdAt, resolved.cursor.createdAt),
        and(
          eq(customerBroadcasts.createdAt, resolved.cursor.createdAt),
          lt(customerBroadcasts.id, resolved.cursor.id)
        )
      )
    : undefined
  const pageWhere = cursorFilter ? and(baseWhere, cursorFilter) : baseWhere

  const [[countRow], rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(customerBroadcasts)
      .where(baseWhere),
    db
      .select()
      .from(customerBroadcasts)
      .where(pageWhere)
      .orderBy(desc(customerBroadcasts.createdAt), desc(customerBroadcasts.id))
      .limit(resolved.limit + 1)
      .offset(resolved.offset),
  ])

  const total = countRow?.count ?? 0
  const { items, hasMore, nextCursor } = slicePageRows(
    rows,
    resolved.limit,
    (row) => ({ createdAt: row.createdAt, id: row.id })
  )

  return {
    data: items.map(toBroadcastDto),
    meta: {
      hasMore,
      nextCursor,
      ...(resolved.page !== undefined ? { page: resolved.page } : {}),
      limit: resolved.limit,
      total,
      totalPages: computeTotalPages(total, resolved.limit),
    },
  }
}

export async function getStoreBroadcastDetail(
  storeId: string,
  broadcastId: string
): Promise<BroadcastDetailDto> {
  const [broadcast] = await db
    .select()
    .from(customerBroadcasts)
    .where(
      and(
        eq(customerBroadcasts.id, broadcastId),
        eq(customerBroadcasts.storeId, storeId)
      )
    )
    .limit(1)
  if (!broadcast) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Broadcast not found")
  }

  const recipientRows = await db
    .select({
      id: customerBroadcastRecipients.id,
      customerId: customerBroadcastRecipients.customerId,
      externalUserId: customerBroadcastRecipients.externalUserId,
      firstName: customers.firstName,
      lastName: customers.lastName,
      status: customerBroadcastRecipients.status,
      providerMessageId: customerBroadcastRecipients.providerMessageId,
      errorMessage: customerBroadcastRecipients.errorMessage,
      sentAt: customerBroadcastRecipients.sentAt,
      username: channelContacts.username,
    })
    .from(customerBroadcastRecipients)
    .innerJoin(
      customers,
      and(
        eq(customers.storeId, storeId),
        eq(customers.id, customerBroadcastRecipients.customerId)
      )
    )
    .leftJoin(
      channelContacts,
      and(
        eq(channelContacts.storeId, storeId),
        eq(channelContacts.customerId, customerBroadcastRecipients.customerId),
        eq(
          channelContacts.externalUserId,
          customerBroadcastRecipients.externalUserId
        )
      )
    )
    .where(
      and(
        eq(customerBroadcastRecipients.storeId, storeId),
        eq(customerBroadcastRecipients.broadcastId, broadcastId)
      )
    )
    .orderBy(desc(customerBroadcastRecipients.updatedAt))
    .limit(100)

  const recipients: BroadcastRecipientItemDto[] = recipientRows.map((row) => ({
    id: row.id,
    customerId: row.customerId,
    externalUserId: row.externalUserId,
    firstName: row.firstName,
    lastName: row.lastName,
    username: row.username ?? null,
    status: row.status as BroadcastRecipientStatus,
    providerMessageId: row.providerMessageId,
    errorMessage: row.errorMessage,
    sentAt: row.sentAt ? row.sentAt.toISOString() : null,
  }))

  return {
    ...toBroadcastDto(broadcast),
    recipients,
  }
}

export async function createStoreBroadcast(input: {
  storeId: string
  actorUserId: string
  body: CreateBroadcastBody
}): Promise<BroadcastDetailDto> {
  const { storeId, actorUserId, body } = input
  const hasPhoto = Boolean(body.photoUrl || body.attachmentObjectKey)
  if (hasPhoto && body.messageText.length > 1000) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Photo broadcasts support up to 1,000 caption characters"
    )
  }

  let scheduledAtDate: Date | null = null
  if (body.scheduledAt) {
    scheduledAtDate = new Date(body.scheduledAt)
    if (Number.isNaN(scheduledAtDate.getTime())) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Invalid scheduledAt timestamp"
      )
    }
  }
  const now = new Date()
  const isFutureSchedule = Boolean(
    scheduledAtDate && scheduledAtDate.getTime() > now.getTime() + 10_000
  )

  const activeTelegram = await getActiveTelegramConnection(storeId)
  if (!activeTelegram) {
    throw new AppError(
      ERROR_CODES.BOT_TOKEN_INVALID,
      409,
      "Connect your store Telegram bot before sending a broadcast"
    )
  }

  const recipients = await resolveTelegramRecipients(storeId, {
    audienceMode: body.audienceMode,
    includeLabelIds: body.includeLabelIds,
    excludeLabelIds: body.excludeLabelIds,
  })
  if (recipients.length === 0) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "No active Telegram customers match the selected audience"
    )
  }

  const { broadcast, insertedRecipients } = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(customerBroadcasts)
      .values({
        storeId,
        createdByUserId: actorUserId,
        title: body.title,
        messageText: body.messageText,
        photoUrl: body.photoUrl ?? null,
        attachmentObjectKey: body.attachmentObjectKey ?? null,
        ctaLabel: body.ctaLabel?.trim() || null,
        ctaUrl: body.ctaUrl?.trim() || null,
        audienceMode: body.audienceMode,
        includeLabelIds: body.includeLabelIds,
        excludeLabelIds: body.excludeLabelIds,
        status: isFutureSchedule ? "scheduled" : "queued",
        scheduledAt: isFutureSchedule ? scheduledAtDate : null,
        totalRecipients: recipients.length,
        sentCount: 0,
        failedCount: 0,
        createdAt: now,
        updatedAt: now,
      })
      .returning()

    if (!created) {
      throw new AppError(ERROR_CODES.INTERNAL, 500, "Failed to create broadcast")
    }

    const recipientRows = await tx
      .insert(customerBroadcastRecipients)
      .values(
        recipients.map((recipient) => ({
          storeId,
          broadcastId: created.id,
          customerId: recipient.customerId,
          externalUserId: recipient.externalUserId,
          status: "pending",
          createdAt: now,
          updatedAt: now,
        }))
      )
      .returning()

    return { broadcast: created, insertedRecipients: recipientRows }
  })

  if (!isFutureSchedule) {
    const firstNameByCustomer = new Map(
      recipients.map((recipient) => [
        recipient.customerId,
        { firstName: recipient.firstName, chatId: recipient.chatId },
      ])
    )
    const hasCta = Boolean(body.ctaLabel?.trim() && body.ctaUrl?.trim())
    const replyUrlButtons = hasCta
      ? [{ text: body.ctaLabel!.trim(), url: body.ctaUrl!.trim() }]
      : undefined

    const jobs: TelegramOutboundJob[] = []
    for (const row of insertedRecipients) {
      const target = firstNameByCustomer.get(row.customerId)
      if (!target) continue
      const personalized = body.messageText.replaceAll(
        "{{first_name}}",
        target.firstName?.trim() || "there"
      )
      const formattedText = hasCta ? escapeTelegramHtml(personalized) : personalized
      jobs.push({
        groupKey: storeId,
        storeId,
        chatId: target.chatId,
        kind: hasPhoto ? "photo" : "text",
        text: hasPhoto ? formattedText.slice(0, 1024) : formattedText.slice(0, 4000),
        ...(body.attachmentObjectKey
          ? { attachmentObjectKey: body.attachmentObjectKey }
          : body.photoUrl
            ? { photoUrl: body.photoUrl }
            : {}),
        ...(replyUrlButtons ? { replyUrlButtons } : {}),
        broadcastId: broadcast.id,
        broadcastRecipientId: row.id,
      })
    }

    await enqueueTelegramBulk(jobs)
  }

  publishStoreBroadcastsUpdatedEvent(storeId, broadcast.id)
  return getStoreBroadcastDetail(storeId, broadcast.id)
}

export async function updateStoreBroadcast(input: {
  storeId: string
  broadcastId: string
  body: UpdateBroadcastBody
}): Promise<BroadcastDetailDto> {
  const { storeId, broadcastId, body } = input
  const now = new Date()

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(customerBroadcasts)
      .where(
        and(
          eq(customerBroadcasts.id, broadcastId),
          eq(customerBroadcasts.storeId, storeId)
        )
      )
      .for("update")
      .limit(1)

    if (!existing) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Broadcast not found")
    }
    if (existing.status !== "scheduled") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "Only scheduled broadcasts can be edited"
      )
    }

    const { merged, audienceChanged } = mergeAndValidateBroadcastUpdate({
      existing,
      patch: body,
      now,
    })

    let nextTotalRecipients = existing.totalRecipients
    if (audienceChanged) {
      const recipients = await resolveTelegramRecipients(
        storeId,
        {
          audienceMode: merged.audienceMode,
          includeLabelIds: merged.includeLabelIds,
          excludeLabelIds: merged.excludeLabelIds,
        },
        tx
      )
      if (recipients.length === 0) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          400,
          "No active Telegram customers match the selected audience"
        )
      }
      await tx
        .delete(customerBroadcastRecipients)
        .where(
          and(
            eq(customerBroadcastRecipients.storeId, storeId),
            eq(customerBroadcastRecipients.broadcastId, broadcastId)
          )
        )
      await tx.insert(customerBroadcastRecipients).values(
        recipients.map((recipient) => ({
          storeId,
          broadcastId,
          customerId: recipient.customerId,
          externalUserId: recipient.externalUserId,
          status: "pending",
          createdAt: now,
          updatedAt: now,
        }))
      )
      nextTotalRecipients = recipients.length
    }

    const [updated] = await tx
      .update(customerBroadcasts)
      .set({
        title: merged.title,
        messageText: merged.messageText,
        photoUrl: merged.photoUrl,
        attachmentObjectKey: merged.attachmentObjectKey,
        ctaLabel: merged.ctaLabel,
        ctaUrl: merged.ctaUrl,
        audienceMode: merged.audienceMode,
        includeLabelIds: merged.includeLabelIds,
        excludeLabelIds: merged.excludeLabelIds,
        scheduledAt: merged.scheduledAt,
        totalRecipients: nextTotalRecipients,
        updatedAt: now,
      })
      .where(
        and(
          eq(customerBroadcasts.id, broadcastId),
          eq(customerBroadcasts.storeId, storeId),
          eq(customerBroadcasts.status, "scheduled")
        )
      )
      .returning({ id: customerBroadcasts.id })

    if (!updated) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "Only scheduled broadcasts can be edited"
      )
    }
  })

  publishStoreBroadcastsUpdatedEvent(storeId, broadcastId)
  return getStoreBroadcastDetail(storeId, broadcastId)
}

export async function deleteStoreBroadcast(input: {
  storeId: string
  broadcastId: string
}): Promise<DeleteBroadcastDto> {
  const { storeId, broadcastId } = input

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: customerBroadcasts.id, status: customerBroadcasts.status })
      .from(customerBroadcasts)
      .where(
        and(
          eq(customerBroadcasts.id, broadcastId),
          eq(customerBroadcasts.storeId, storeId)
        )
      )
      .for("update")
      .limit(1)

    if (!existing) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Broadcast not found")
    }
    if (existing.status !== "scheduled") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "Only scheduled broadcasts can be deleted"
      )
    }

    const [deleted] = await tx
      .delete(customerBroadcasts)
      .where(
        and(
          eq(customerBroadcasts.id, broadcastId),
          eq(customerBroadcasts.storeId, storeId),
          eq(customerBroadcasts.status, "scheduled")
        )
      )
      .returning({ id: customerBroadcasts.id })

    if (!deleted) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "Only scheduled broadcasts can be deleted"
      )
    }
  })

  publishStoreBroadcastsUpdatedEvent(storeId, broadcastId)
  return { id: broadcastId, deleted: true }
}
