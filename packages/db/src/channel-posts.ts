import { randomUUID } from "node:crypto"
import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm"

import {
  CHANNEL_POST_ATTRIBUTION_DAYS,
  type CalendarChannelPostDto,
  type ChannelPostListDto,
  type ChannelPostStatsDto,
} from "@hangbong/contracts"

import { getDb, type Transaction } from "./client.js"
import { channelPosts, channelPostVisits, orders, products } from "./schema.js"

const DAY_MS = 86_400_000
const isPaid = sql`${orders.paymentStatus} IN ('paid', 'partially_refunded')`

export function newChannelPostToken(): string {
  return randomUUID().replaceAll("-", "").slice(0, 16)
}

/** Records a new channel post, and makes it the one that stock edits update. */
export async function saveChannelPost(
  input: Omit<
    typeof channelPosts.$inferInsert,
    "id" | "createdAt" | "productId"
  > & { productId: string; hasPhoto: boolean }
): Promise<string> {
  const { hasPhoto, ...post } = input
  return getDb().transaction(async (tx) => {
    await tx
      .update(products)
      .set({
        telegramChannelChatId: post.chatId,
        telegramChannelMessageId: post.messageId,
        telegramChannelHasPhoto: hasPhoto,
        telegramChannelPostedAt: post.postedAt,
        updatedAt: post.postedAt,
      })
      .where(
        and(eq(products.id, post.productId), eq(products.storeId, post.storeId))
      )
    const [saved] = await tx
      .insert(channelPosts)
      .values(post)
      // A new channel can take an old one's name and start counting again.
      .onConflictDoUpdate({
        target: [
          channelPosts.storeId,
          channelPosts.chatId,
          channelPosts.messageId,
        ],
        set: post,
      })
      .returning({ id: channelPosts.id })
    if (!saved) throw new Error("Channel post was not saved")
    return saved.id
  })
}

export async function findChannelPost(
  storeId: string,
  chatId: string,
  messageId: number
): Promise<{ token: string; caption: string | null } | null> {
  const [post] = await getDb()
    .select({ token: channelPosts.token, caption: channelPosts.caption })
    .from(channelPosts)
    .where(
      and(
        eq(channelPosts.storeId, storeId),
        eq(channelPosts.chatId, chatId),
        eq(channelPosts.messageId, messageId)
      )
    )
    .limit(1)
  return post ?? null
}

/** Remembers that the customer opened the bot from this post. */
export async function recordChannelPostVisit(input: {
  storeId: string
  customerId: string
  token: string
  at?: Date
}): Promise<boolean> {
  const db = getDb()
  const [post] = await db
    .select({ id: channelPosts.id })
    .from(channelPosts)
    .where(
      and(
        eq(channelPosts.storeId, input.storeId),
        eq(channelPosts.token, input.token)
      )
    )
    .limit(1)
  if (!post) return false
  const at = input.at ?? new Date()
  await db
    .insert(channelPostVisits)
    .values({
      postId: post.id,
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
  return true
}

/** The post the customer tapped last, if that was recent enough to count. */
export async function findOrderChannelPostId(
  tx: Transaction,
  storeId: string,
  customerId: string
): Promise<string | null> {
  const since = new Date(Date.now() - CHANNEL_POST_ATTRIBUTION_DAYS * DAY_MS)
  const [visit] = await tx
    .select({ postId: channelPostVisits.postId })
    .from(channelPostVisits)
    .where(
      and(
        eq(channelPostVisits.storeId, storeId),
        eq(channelPostVisits.customerId, customerId),
        gte(channelPostVisits.lastVisitedAt, since)
      )
    )
    .orderBy(desc(channelPostVisits.lastVisitedAt))
    .limit(1)
  return visit?.postId ?? null
}

/** `@shop` and `-1001234` channels both have a web address for a message. */
export function channelPostUrl(
  chatId: string,
  messageId: number
): string | null {
  const username = /^@?([A-Za-z][A-Za-z0-9_]{3,31})$/.exec(chatId.trim())?.[1]
  if (username) return `https://t.me/${username}/${messageId}`
  const internal = /^-100(\d+)$/.exec(chatId.trim())?.[1]
  return internal ? `https://t.me/c/${internal}/${messageId}` : null
}

type PostStats = Pick<
  ChannelPostStatsDto,
  "visitorCount" | "orderCount" | "paidOrderCount" | "paidRevenue"
>

export async function loadPostStats(
  storeId: string,
  postIds: string[]
): Promise<(postId: string) => PostStats> {
  const db = getDb()
  const [visitRows, orderRows] = await Promise.all([
    db
      .select({
        postId: channelPostVisits.postId,
        visitors: sql<number>`count(*)::int`,
      })
      .from(channelPostVisits)
      .where(inArray(channelPostVisits.postId, postIds))
      .groupBy(channelPostVisits.postId),
    db
      .select({
        postId: orders.channelPostId,
        currency: orders.currency,
        orderCount: sql<number>`count(*)::int`,
        paidOrderCount: sql<number>`(count(*) filter (where ${isPaid}))::int`,
        amountMinor: sql<string>`coalesce(sum(${orders.totalMinor} - ${orders.refundedMinor}) filter (where ${isPaid}), 0)::bigint`,
      })
      .from(orders)
      .where(
        and(eq(orders.storeId, storeId), inArray(orders.channelPostId, postIds))
      )
      .groupBy(orders.channelPostId, orders.currency),
  ])
  const visitors = new Map(visitRows.map((row) => [row.postId, row.visitors]))

  return (postId) => {
    const rows = orderRows.filter((row) => row.postId === postId)
    return {
      visitorCount: visitors.get(postId) ?? 0,
      orderCount: rows.reduce((sum, row) => sum + row.orderCount, 0),
      paidOrderCount: rows.reduce((sum, row) => sum + row.paidOrderCount, 0),
      paidRevenue: rows
        .filter((row) => row.paidOrderCount > 0)
        .map((row) => ({
          currency: row.currency,
          amountMinor: Number(row.amountMinor),
        })),
    }
  }
}

export async function listChannelPostStats(
  storeId: string,
  query: { page: number; limit: number }
): Promise<ChannelPostListDto> {
  const db = getDb()
  const since = new Date(Date.now() - 30 * DAY_MS)
  const [[count], [recent], posts] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(channelPosts)
      .where(eq(channelPosts.storeId, storeId)),
    db
      .select({
        fromPosts: sql<number>`count(${orders.channelPostId})::int`,
        all: sql<number>`count(*)::int`,
      })
      .from(orders)
      .where(
        and(eq(orders.storeId, storeId), gte(orders.createdAt, since), isPaid)
      ),
    db
      .select()
      .from(channelPosts)
      .where(eq(channelPosts.storeId, storeId))
      .orderBy(desc(channelPosts.postedAt), desc(channelPosts.id))
      .limit(query.limit)
      .offset((query.page - 1) * query.limit),
  ])
  const last30Days = {
    fromPosts: recent?.fromPosts ?? 0,
    other: (recent?.all ?? 0) - (recent?.fromPosts ?? 0),
  }
  const total = count?.total ?? 0
  if (posts.length === 0) return { total, posts: [], last30Days }

  const stats = await loadPostStats(
    storeId,
    posts.map((post) => post.id)
  )
  return {
    total,
    last30Days,
    posts: posts.map((post) => ({
      id: post.id,
      productId: post.productId,
      productName: post.productName,
      productNameKm: post.productNameKm,
      postUrl: channelPostUrl(post.chatId, post.messageId),
      postedAt: post.postedAt.toISOString(),
      ...stats(post.id),
    })),
  }
}

/** The channel posts of these days, for the content calendar. */
export async function listCalendarChannelPosts(
  storeId: string,
  range: { from: Date; to: Date },
  options: { withStats: boolean }
): Promise<CalendarChannelPostDto[]> {
  const posts = await getDb()
    .select()
    .from(channelPosts)
    .where(
      and(
        eq(channelPosts.storeId, storeId),
        gte(channelPosts.postedAt, range.from),
        lt(channelPosts.postedAt, range.to)
      )
    )
    .orderBy(channelPosts.postedAt, channelPosts.id)
    .limit(1_000)
  const stats =
    options.withStats && posts.length > 0
      ? await loadPostStats(
          storeId,
          posts.map((post) => post.id)
        )
      : null
  return posts.map((post) => ({
    id: post.id,
    productId: post.productId,
    productName: post.productName,
    productNameKm: post.productNameKm,
    postUrl: channelPostUrl(post.chatId, post.messageId),
    postedAt: post.postedAt.toISOString(),
    caption: post.caption,
    stats: stats?.(post.id) ?? null,
  }))
}
