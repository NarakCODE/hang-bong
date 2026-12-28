import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  sql,
} from "drizzle-orm"

import {
  hasStorePermission,
  CHANNEL_POST_ATTRIBUTION_DAYS,
  type PlannedPostDto,
  type PlannedPostNetwork,
  type PlannedPostProblem,
  type UpdatePlannedPostBody,
} from "@hangbong/contracts"

import { newChannelPostToken } from "./channel-posts.js"
import {
  getActiveTelegramConnection,
  type ActiveTelegramConnectionInfo,
} from "./channels.js"
import { getDb, type Transaction } from "./client.js"
import {
  channelPosts,
  channelPostVisits,
  plannedPosts,
  plannedPostVisits,
  products,
  productVariants,
  storeMembers,
  stores,
} from "./schema.js"

export type PlannedPostRow = typeof plannedPosts.$inferSelect

/** A post the seller may still change. */
const isEditable = inArray(plannedPosts.status, [
  "scheduled",
  "stopped",
  "reminded",
])

function toDto(
  post: PlannedPostRow,
  product: { name: string; nameKm: string }
): PlannedPostDto {
  return {
    id: post.id,
    productId: post.productId,
    productName: product.name,
    productNameKm: product.nameKm,
    network: post.network,
    caption: post.caption,
    goal: post.captionGoal,
    status: post.status,
    problem: post.problem,
    scheduledAt: post.scheduledAt.toISOString(),
    publishedAt: post.publishedAt?.toISOString() ?? null,
    channelPostId: post.channelPostId,
    trackingToken: post.trackingToken,
    externalPostId: post.externalPostId ?? null,
  }
}

const withProduct = {
  post: plannedPosts,
  product: { name: products.name, nameKm: products.nameKm },
}

export async function listPlannedPosts(
  storeId: string,
  range: { from: Date; to: Date }
): Promise<PlannedPostDto[]> {
  const rows = await getDb()
    .select(withProduct)
    .from(plannedPosts)
    .innerJoin(products, eq(products.id, plannedPosts.productId))
    .where(
      and(
        eq(plannedPosts.storeId, storeId),
        gte(plannedPosts.scheduledAt, range.from),
        lt(plannedPosts.scheduledAt, range.to)
      )
    )
    .orderBy(asc(plannedPosts.scheduledAt), asc(plannedPosts.id))
    .limit(1_000)
  return rows.map((row) => toDto(row.post, row.product))
}

/** Posts of any day that the seller still has to deal with. */
export async function listWaitingPlannedPosts(
  storeId: string
): Promise<PlannedPostDto[]> {
  const rows = await getDb()
    .select(withProduct)
    .from(plannedPosts)
    .innerJoin(products, eq(products.id, plannedPosts.productId))
    .where(
      and(
        eq(plannedPosts.storeId, storeId),
        inArray(plannedPosts.status, ["reminded", "stopped"])
      )
    )
    .orderBy(desc(plannedPosts.scheduledAt), asc(plannedPosts.id))
    .limit(100)
  return rows.map((row) => toDto(row.post, row.product))
}

/** Records a post that the seller put up by hand, outside HangBong. */
export async function recordPostedPost(
  input: Pick<
    typeof plannedPosts.$inferInsert,
    | "storeId"
    | "productId"
    | "network"
    | "caption"
    | "captionGoal"
    | "createdBy"
  > & {
    externalPostId?: string | null
    trackingToken?: string
  }
): Promise<string> {
  const now = new Date()
  const [created] = await getDb()
    .insert(plannedPosts)
    .values({
      ...input,
      externalPostId: input.externalPostId?.trim() || null,
      trackingToken: input.trackingToken ?? newChannelPostToken(),
      status: "published",
      scheduledAt: now,
      publishedAt: now,
    })
    .returning({ id: plannedPosts.id })
  if (!created) throw new Error("Post was not recorded")
  return created.id
}

export async function getPlannedPost(
  storeId: string,
  postId: string
): Promise<PlannedPostDto | null> {
  const [row] = await getDb()
    .select(withProduct)
    .from(plannedPosts)
    .innerJoin(products, eq(products.id, plannedPosts.productId))
    .where(and(eq(plannedPosts.id, postId), eq(plannedPosts.storeId, storeId)))
    .limit(1)
  return row ? toDto(row.post, row.product) : null
}

/** Returns null when the shop already has `maxWaiting` posts waiting. */
export async function createPlannedPost(
  input: Pick<
    typeof plannedPosts.$inferInsert,
    | "storeId"
    | "productId"
    | "network"
    | "caption"
    | "captionGoal"
    | "scheduledAt"
    | "createdBy"
  > & {
    externalPostId?: string | null
    trackingToken?: string
  },
  maxWaiting: number
): Promise<string | null> {
  return getDb().transaction(async (tx) => {
    // Locks the shop, so two requests cannot both take the last place.
    await tx
      .select({ id: stores.id })
      .from(stores)
      .where(eq(stores.id, input.storeId))
      .for("update")
    const [count] = await tx
      .select({ waiting: sql<number>`count(*)::int` })
      .from(plannedPosts)
      .where(
        and(
          eq(plannedPosts.storeId, input.storeId),
          eq(plannedPosts.status, "scheduled")
        )
      )
    if ((count?.waiting ?? 0) >= maxWaiting) return null
    const [created] = await tx
      .insert(plannedPosts)
      .values({
        ...input,
        externalPostId: input.externalPostId?.trim() || null,
        trackingToken: input.trackingToken ?? newChannelPostToken(),
      })
      .returning({ id: plannedPosts.id })
    return created?.id ?? null
  })
}

/** Plans the post again with these values. False when it can't change now. */
export async function updatePlannedPost(
  storeId: string,
  postId: string,
  input: Omit<UpdatePlannedPostBody, "scheduledAt"> & { scheduledAt: Date }
): Promise<boolean> {
  const updated = await getDb()
    .update(plannedPosts)
    .set({
      network: input.network,
      caption: input.caption,
      captionGoal: input.goal ?? null,
      ...(input.externalPostId !== undefined
        ? { externalPostId: input.externalPostId?.trim() || null }
        : {}),
      scheduledAt: input.scheduledAt,
      status: "scheduled",
      problem: null,
      claimedAt: null,
      publishedAt: null,
      attempts: 0,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(plannedPosts.id, postId),
        eq(plannedPosts.storeId, storeId),
        isEditable
      )
    )
    .returning({ id: plannedPosts.id })
  return updated.length > 0
}

/** The seller says that a reminder's post is up. */
export async function markPlannedPostPublished(
  storeId: string,
  postId: string
): Promise<boolean> {
  const now = new Date()
  const updated = await getDb()
    .update(plannedPosts)
    .set({ status: "published", publishedAt: now, updatedAt: now })
    .where(
      and(
        eq(plannedPosts.id, postId),
        eq(plannedPosts.storeId, storeId),
        eq(plannedPosts.status, "reminded")
      )
    )
    .returning({ id: plannedPosts.id })
  return updated.length > 0
}

export async function deletePlannedPost(
  storeId: string,
  postId: string
): Promise<boolean> {
  const deleted = await getDb()
    .delete(plannedPosts)
    .where(
      and(
        eq(plannedPosts.id, postId),
        eq(plannedPosts.storeId, storeId),
        isEditable
      )
    )
    .returning({ id: plannedPosts.id })
  return deleted.length > 0
}

/** Takes the posts whose time has come. Each goes to one worker only. */
export async function claimDuePlannedPosts(
  limit: number,
  now = new Date()
): Promise<PlannedPostRow[]> {
  const db = getDb()
  const due = db
    .select({ id: plannedPosts.id })
    .from(plannedPosts)
    .where(
      and(
        eq(plannedPosts.status, "scheduled"),
        lte(plannedPosts.scheduledAt, now)
      )
    )
    .orderBy(asc(plannedPosts.scheduledAt))
    .limit(limit)
    .for("update", { skipLocked: true })
  return db
    .update(plannedPosts)
    .set({
      status: "publishing",
      claimedAt: now,
      attempts: sql`${plannedPosts.attempts} + 1`,
      updatedAt: now,
    })
    .where(inArray(plannedPosts.id, due))
    .returning()
}

/**
 * Stops posts whose worker died on the way. They may be in the channel
 * already, so they are not tried again.
 */
export async function stopLostPlannedPosts(
  claimedBefore: Date
): Promise<PlannedPostRow[]> {
  return getDb()
    .update(plannedPosts)
    .set({
      status: "stopped",
      problem: "unconfirmed",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(plannedPosts.status, "publishing"),
        lt(plannedPosts.claimedAt, claimedBefore)
      )
    )
    .returning()
}

export type PlannedPostOutcome =
  | { status: "published"; channelPostId: string }
  | { status: "reminded" }
  | { status: "stopped"; problem: PlannedPostProblem }

export async function finishPlannedPost(
  postId: string,
  outcome: PlannedPostOutcome
): Promise<void> {
  const now = new Date()
  await getDb()
    .update(plannedPosts)
    .set({
      status: outcome.status,
      problem: outcome.status === "stopped" ? outcome.problem : null,
      channelPostId:
        outcome.status === "published" ? outcome.channelPostId : null,
      publishedAt: outcome.status === "published" ? now : null,
      updatedAt: now,
    })
    .where(
      and(eq(plannedPosts.id, postId), eq(plannedPosts.status, "publishing"))
    )
}

/** Puts the post back, for the next run to try again. */
export async function retryPlannedPost(postId: string): Promise<void> {
  await getDb()
    .update(plannedPosts)
    .set({ status: "scheduled", claimedAt: null, updatedAt: new Date() })
    .where(
      and(eq(plannedPosts.id, postId), eq(plannedPosts.status, "publishing"))
    )
}

export type PlannedPostContext = {
  store: {
    slug: string
    status: (typeof stores.$inferSelect)["status"]
    channelId: string | null
  }
  product: Pick<
    typeof products.$inferSelect,
    "id" | "name" | "nameKm" | "description" | "active"
  > & { photoUrl: string | null }
  variants: Array<{
    title: string
    priceMinor: number
    currency: "USD" | "KHR"
    availableQty: number
  }>
  telegram: ActiveTelegramConnectionInfo | null
}

/** The shop and product as they are now, or null if either is gone. */
export async function loadPlannedPostContext(
  storeId: string,
  productId: string
): Promise<PlannedPostContext | null> {
  const db = getDb()
  const [[row], variants, telegram] = await Promise.all([
    db
      .select({
        slug: stores.slug,
        status: stores.status,
        channelId: stores.telegramChannelId,
        product: products,
      })
      .from(products)
      .innerJoin(stores, eq(stores.id, products.storeId))
      .where(
        and(
          eq(products.id, productId),
          eq(products.storeId, storeId),
          isNull(stores.deletedAt)
        )
      )
      .limit(1),
    db
      .select()
      .from(productVariants)
      .where(
        and(
          eq(productVariants.productId, productId),
          eq(productVariants.storeId, storeId)
        )
      ),
    getActiveTelegramConnection(storeId),
  ])
  if (!row) return null
  const { product } = row
  return {
    store: {
      slug: row.slug,
      status: row.status,
      channelId: row.channelId?.trim() || null,
    },
    product: {
      id: product.id,
      name: product.name,
      nameKm: product.nameKm,
      description: product.description,
      active: product.active,
      photoUrl: product.imageUrl ?? product.galleryUrlsJson?.[0] ?? null,
    },
    variants: variants.map((variant) => ({
      title: variant.title,
      priceMinor: variant.priceMinor,
      currency: variant.currency,
      availableQty: Math.max(0, variant.stockQty - variant.reservedQty),
    })),
    telegram,
  }
}

/**
 * Telegram chats to write to about a post: whoever planned it, or everyone
 * who can edit products when that person has not linked Telegram.
 */
export async function plannedPostRecipients(
  storeId: string,
  createdBy: string | null
): Promise<number[]> {
  const members = await getDb()
    .select({
      userId: storeMembers.userId,
      role: storeMembers.role,
      chatId: storeMembers.telegramChatId,
    })
    .from(storeMembers)
    .where(
      and(
        eq(storeMembers.storeId, storeId),
        isNotNull(storeMembers.telegramChatId)
      )
    )
  const allowed = members.filter((member) =>
    hasStorePermission(member.role, "catalog:edit")
  )
  const planner = allowed.filter((member) => member.userId === createdBy)
  return (planner.length > 0 ? planner : allowed).flatMap((member) =>
    member.chatId === null ? [] : [member.chatId]
  )
}

export type PlannedPostTokenMatch = {
  id: string
  storeId: string
  productId: string
  network: PlannedPostNetwork
  trackingToken: string
  externalPostId: string | null
  channelPostId: string | null
}

export async function findPlannedPostByToken(
  storeId: string,
  token: string
): Promise<PlannedPostTokenMatch | null> {
  const cleanToken = token.trim()
  if (!cleanToken) return null
  const [row] = await getDb()
    .select({
      id: plannedPosts.id,
      storeId: plannedPosts.storeId,
      productId: plannedPosts.productId,
      network: plannedPosts.network,
      trackingToken: plannedPosts.trackingToken,
      externalPostId: plannedPosts.externalPostId,
      channelPostId: plannedPosts.channelPostId,
    })
    .from(plannedPosts)
    .where(
      and(
        eq(plannedPosts.storeId, storeId),
        eq(plannedPosts.trackingToken, cleanToken)
      )
    )
    .limit(1)
  return row ?? null
}

export type PostTokenAttribution = {
  plannedPostId: string | null
  channelPostId: string | null
  productId: string | null
  network: PlannedPostNetwork
  source: "planned_post" | "channel_post"
}

export async function resolvePostTokenAttribution(
  storeId: string,
  token: string
): Promise<PostTokenAttribution | null> {
  const cleanToken = token.trim()
  if (!cleanToken) return null
  const db = getDb()

  const planned = await findPlannedPostByToken(storeId, cleanToken)
  if (planned) {
    return {
      plannedPostId: planned.id,
      channelPostId: planned.channelPostId,
      productId: planned.productId,
      network: planned.network,
      source: "planned_post",
    }
  }

  const [channelPost] = await db
    .select({
      id: channelPosts.id,
      productId: channelPosts.productId,
    })
    .from(channelPosts)
    .where(
      and(
        eq(channelPosts.storeId, storeId),
        eq(channelPosts.token, cleanToken)
      )
    )
    .limit(1)

  if (!channelPost) return null

  const [linkedPlanned] = await db
    .select({ id: plannedPosts.id })
    .from(plannedPosts)
    .where(
      and(
        eq(plannedPosts.storeId, storeId),
        eq(plannedPosts.channelPostId, channelPost.id)
      )
    )
    .limit(1)

  return {
    plannedPostId: linkedPlanned?.id ?? null,
    channelPostId: channelPost.id,
    productId: channelPost.productId,
    network: "telegram",
    source: "channel_post",
  }
}

export async function recordPlannedPostVisit(input: {
  storeId: string
  token: string
  visitorKey: string
  customerId?: string | null
  at?: Date
}): Promise<{
  recorded: boolean
  plannedPostId: string | null
  channelPostId: string | null
  productId: string | null
  network: PlannedPostNetwork | null
}> {
  const cleanToken = input.token.trim()
  const cleanVisitorKey = input.visitorKey.trim()
  if (!cleanToken || !cleanVisitorKey) {
    return {
      recorded: false,
      plannedPostId: null,
      channelPostId: null,
      productId: null,
      network: null,
    }
  }

  const attribution = await resolvePostTokenAttribution(
    input.storeId,
    cleanToken
  )
  if (!attribution) {
    return {
      recorded: false,
      plannedPostId: null,
      channelPostId: null,
      productId: null,
      network: null,
    }
  }

  const db = getDb()
  const at = input.at ?? new Date()
  let recorded = false

  if (attribution.plannedPostId) {
    await db
      .insert(plannedPostVisits)
      .values({
        storeId: input.storeId,
        plannedPostId: attribution.plannedPostId,
        visitorKey: cleanVisitorKey,
        customerId: input.customerId ?? null,
        network: attribution.network,
        firstVisitedAt: at,
        lastVisitedAt: at,
      })
      .onConflictDoUpdate({
        target: [plannedPostVisits.plannedPostId, plannedPostVisits.visitorKey],
        set: {
          lastVisitedAt: sql`greatest(${plannedPostVisits.lastVisitedAt}, excluded.last_visited_at)`,
          ...(input.customerId
            ? {
                customerId: sql`coalesce(${plannedPostVisits.customerId}, excluded.customer_id)`,
              }
            : {}),
        },
      })
    recorded = true
  }

  if (attribution.channelPostId && input.customerId) {
    await db
      .insert(channelPostVisits)
      .values({
        postId: attribution.channelPostId,
        customerId: input.customerId,
        storeId: input.storeId,
        firstVisitedAt: at,
        lastVisitedAt: at,
      })
      .onConflictDoUpdate({
        target: [channelPostVisits.postId, channelPostVisits.customerId],
        set: {
          lastVisitedAt: sql`greatest(${channelPostVisits.lastVisitedAt}, excluded.last_visited_at)`,
        },
      })
    recorded = true
  }

  return {
    recorded,
    plannedPostId: attribution.plannedPostId,
    channelPostId: attribution.channelPostId,
    productId: attribution.productId,
    network: attribution.network,
  }
}

export async function findOrderPlannedPostId(
  tx: Transaction,
  storeId: string,
  customerId: string
): Promise<string | null> {
  const since = new Date(
    Date.now() - CHANNEL_POST_ATTRIBUTION_DAYS * 86_400_000
  )
  const [visit] = await tx
    .select({ plannedPostId: plannedPostVisits.plannedPostId })
    .from(plannedPostVisits)
    .where(
      and(
        eq(plannedPostVisits.storeId, storeId),
        eq(plannedPostVisits.customerId, customerId),
        gte(plannedPostVisits.lastVisitedAt, since)
      )
    )
    .orderBy(desc(plannedPostVisits.lastVisitedAt))
    .limit(1)
  return visit?.plannedPostId ?? null
}
