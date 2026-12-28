import { and, eq, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm"

import type {
  Currency,
  PlannedPostNetwork,
  PostedPostListDto,
  PostedPostListQuery,
  PostedPostStatsDto,
} from "@hangbong/contracts"

import { channelPostUrl } from "./channel-posts.js"
import { getDb } from "./client.js"
import { escapeLike } from "./commerce-read.js"
import {
  channelPosts,
  channelPostVisits,
  orderDrafts,
  orders,
  plannedPosts,
  plannedPostVisits,
} from "./schema.js"

const isPaid = sql`${orders.paymentStatus} in ('paid', 'partially_refunded')`

type PostedRow = {
  id: string
  network: PlannedPostNetwork
  product_id: string | null
  product_name: string
  product_name_km: string
  caption: string | null
  posted_at: string | Date
  /** Null for a post that HangBong did not put up itself. */
  chat_id: string | null
  message_id: string | number | null
  planned_post_id: string | null
  tracking_token: string
  external_post_id: string | null
}

function conversionPct(paidOrderCount: number, clickCount: number): number {
  if (clickCount <= 0 || paidOrderCount <= 0) return 0
  return Math.min(100, Math.round((paidOrderCount / clickCount) * 1000) / 10)
}

/** Telegram channel posts, and posts that the seller says are up elsewhere. */
function postedPosts(storeId: string): SQL {
  return sql`(
    select
      cp.id, 'telegram' as network, cp.product_id, cp.product_name,
      cp.product_name_km, cp.caption, cp.posted_at, cp.chat_id, cp.message_id,
      (
        select pp.id from planned_posts pp
        where pp.channel_post_id = cp.id
        limit 1
      ) as planned_post_id,
      cp.token as tracking_token,
      (
        select pp.external_post_id from planned_posts pp
        where pp.channel_post_id = cp.id
        limit 1
      ) as external_post_id
    from channel_posts cp
    where cp.store_id = ${storeId}
    union all
    select
      pp.id, pp.network, pp.product_id, p.name, p.name_km, pp.caption,
      coalesce(pp.published_at, pp.scheduled_at), null, null, pp.id,
      pp.tracking_token, pp.external_post_id
    from planned_posts pp
    join products p on p.id = pp.product_id
    where pp.store_id = ${storeId}
      and pp.status = 'published'
      and pp.channel_post_id is null
  )`
}

/** What each posted item earned across all networks, in the shop's current currency. */
function postRevenue(storeId: string): SQL {
  return sql`(
    select
      coalesce(pp_cp.channel_post_id, o.channel_post_id, o.planned_post_id) as posted_id,
      sum(o.total_minor - o.refunded_minor) as earned
    from orders o
    join stores s on s.id = o.store_id and s.currency = o.currency
    left join planned_posts pp_cp
      on pp_cp.id = o.planned_post_id and pp_cp.channel_post_id is not null
    where o.store_id = ${storeId}
      and (o.channel_post_id is not null or o.planned_post_id is not null)
      and o.payment_status in ('paid', 'partially_refunded')
    group by coalesce(pp_cp.channel_post_id, o.channel_post_id, o.planned_post_id)
  )`
}

async function loadCrossPlatformPostedStats(
  storeId: string,
  rows: readonly PostedRow[]
): Promise<(row: PostedRow) => PostedPostStatsDto> {
  const db = getDb()
  const channelPostIds = Array.from(
    new Set(rows.filter((r) => r.chat_id !== null).map((r) => r.id))
  )
  const plannedPostIds = Array.from(
    new Set(
      rows
        .map((r) => r.planned_post_id)
        .filter((id): id is string => id !== null)
    )
  )

  const orderFilters: SQL[] = []
  if (channelPostIds.length > 0) {
    orderFilters.push(inArray(orders.channelPostId, channelPostIds))
  }
  if (plannedPostIds.length > 0) {
    orderFilters.push(inArray(orders.plannedPostId, plannedPostIds))
  }

  const [cpVisitRows, ppVisitRows, draftRows, orderRows] = await Promise.all([
    channelPostIds.length > 0
      ? db
          .select({
            postId: channelPostVisits.postId,
            clicks: sql<number>`count(*)::int`,
          })
          .from(channelPostVisits)
          .where(
            and(
              eq(channelPostVisits.storeId, storeId),
              inArray(channelPostVisits.postId, channelPostIds)
            )
          )
          .groupBy(channelPostVisits.postId)
      : Promise.resolve([]),
    plannedPostIds.length > 0
      ? db
          .select({
            plannedPostId: plannedPostVisits.plannedPostId,
            clicks: sql<number>`count(*)::int`,
          })
          .from(plannedPostVisits)
          .where(
            and(
              eq(plannedPostVisits.storeId, storeId),
              inArray(plannedPostVisits.plannedPostId, plannedPostIds)
            )
          )
          .groupBy(plannedPostVisits.plannedPostId)
      : Promise.resolve([]),
    plannedPostIds.length > 0
      ? db
          .select({
            plannedPostId: orderDrafts.plannedPostId,
            draftCount: sql<number>`count(*)::int`,
          })
          .from(orderDrafts)
          .where(
            and(
              eq(orderDrafts.storeId, storeId),
              inArray(orderDrafts.plannedPostId, plannedPostIds)
            )
          )
          .groupBy(orderDrafts.plannedPostId)
      : Promise.resolve([]),
    orderFilters.length > 0
      ? db
          .select({
            id: orders.id,
            channelPostId: orders.channelPostId,
            plannedPostId: orders.plannedPostId,
            currency: orders.currency,
            paymentStatus: orders.paymentStatus,
            totalMinor: orders.totalMinor,
            refundedMinor: orders.refundedMinor,
          })
          .from(orders)
          .where(and(eq(orders.storeId, storeId), or(...orderFilters)))
      : Promise.resolve([]),
  ])

  const cpClicks = new Map(cpVisitRows.map((r) => [r.postId, r.clicks]))
  const ppClicks = new Map(ppVisitRows.map((r) => [r.plannedPostId, r.clicks]))
  const ppDrafts = new Map(
    draftRows
      .filter((r): r is { plannedPostId: string; draftCount: number } =>
        Boolean(r.plannedPostId)
      )
      .map((r) => [r.plannedPostId, r.draftCount])
  )

  return (row) => {
    const channelClicks = row.chat_id !== null ? (cpClicks.get(row.id) ?? 0) : 0
    const plannedClicks = row.planned_post_id
      ? (ppClicks.get(row.planned_post_id) ?? 0)
      : 0
    const clickCount = channelClicks + plannedClicks
    const draftCount = row.planned_post_id
      ? (ppDrafts.get(row.planned_post_id) ?? 0)
      : 0

    const matchingOrders = orderRows.filter(
      (order) =>
        (row.chat_id !== null && order.channelPostId === row.id) ||
        (row.planned_post_id !== null &&
          order.plannedPostId === row.planned_post_id)
    )

    const revenueByCurrency = new Map<Currency, number>()
    let paidOrderCount = 0
    for (const order of matchingOrders) {
      if (
        order.paymentStatus === "paid" ||
        order.paymentStatus === "partially_refunded"
      ) {
        paidOrderCount += 1
        const net = order.totalMinor - order.refundedMinor
        revenueByCurrency.set(
          order.currency,
          (revenueByCurrency.get(order.currency) ?? 0) + net
        )
      }
    }

    return {
      visitorCount: clickCount,
      clickCount,
      draftCount,
      orderCount: matchingOrders.length,
      paidOrderCount,
      conversionRatePct: conversionPct(paidOrderCount, clickCount),
      paidRevenue: Array.from(revenueByCurrency.entries()).map(
        ([currency, amountMinor]) => ({
          currency,
          amountMinor,
        })
      ),
    }
  }
}

async function summarize(
  storeId: string
): Promise<NonNullable<PostedPostListDto["summary"]>> {
  const db = getDb()
  const [
    [channelCountRow],
    [plannedPublishedCountRow],
    [channelClicksRow],
    [plannedClicksRow],
    [draftCountRow],
    sales,
    bestRes,
  ] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(channelPosts)
      .where(eq(channelPosts.storeId, storeId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(plannedPosts)
      .where(
        and(
          eq(plannedPosts.storeId, storeId),
          eq(plannedPosts.status, "published"),
          sql`${plannedPosts.channelPostId} is null`
        )
      ),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(channelPostVisits)
      .where(eq(channelPostVisits.storeId, storeId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(plannedPostVisits)
      .where(eq(plannedPostVisits.storeId, storeId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(orderDrafts)
      .where(
        and(
          eq(orderDrafts.storeId, storeId),
          isNotNull(orderDrafts.plannedPostId)
        )
      ),
    db
      .select({
        currency: orders.currency,
        orderCount: sql<number>`count(*)::int`,
        paidOrderCount: sql<number>`(count(*) filter (where ${isPaid}))::int`,
        amountMinor: sql<string>`coalesce(sum(${orders.totalMinor} - ${orders.refundedMinor}) filter (where ${isPaid}), 0)::bigint`,
      })
      .from(orders)
      .where(
        and(
          eq(orders.storeId, storeId),
          or(
            isNotNull(orders.channelPostId),
            isNotNull(orders.plannedPostId)
          )
        )
      )
      .groupBy(orders.currency),
    db.execute(sql`
      select
        posted.product_name as "productName",
        posted.product_name_km as "productNameKm",
        s.currency as "currency",
        revenue.earned::text as "earned"
      from ${postedPosts(storeId)} posted
      join stores s on s.id = ${storeId}
      join ${postRevenue(storeId)} revenue on revenue.posted_id = posted.id
      where revenue.earned > 0
      order by revenue.earned desc, posted.posted_at desc
      limit 1
    `),
  ])

  const postCount =
    (channelCountRow?.count ?? 0) + (plannedPublishedCountRow?.count ?? 0)
  const clickCount =
    (channelClicksRow?.count ?? 0) + (plannedClicksRow?.count ?? 0)
  const orderCount = sales.reduce((sum, row) => sum + row.orderCount, 0)
  const paidOrderCount = sales.reduce((sum, row) => sum + row.paidOrderCount, 0)
  const best = (
    bestRes.rows as Array<{
      productName: string
      productNameKm: string
      currency: Currency
      earned: string
    }>
  )[0]

  return {
    postCount,
    visitorCount: clickCount,
    clickCount,
    draftCount: draftCountRow?.count ?? 0,
    orderCount,
    paidOrderCount,
    conversionRatePct: conversionPct(paidOrderCount, clickCount),
    paidRevenue: sales
      .filter((row) => row.paidOrderCount > 0)
      .map((row) => ({
        currency: row.currency,
        amountMinor: Number(row.amountMinor),
      })),
    best: best
      ? {
          productName: best.productName,
          productNameKm: best.productNameKm,
          paidRevenue: [
            { currency: best.currency, amountMinor: Number(best.earned) },
          ],
        }
      : null,
  }
}

/** Every post that is up, on any network. */
export async function listPostedPosts(
  storeId: string,
  query: PostedPostListQuery,
  options: { withStats: boolean }
): Promise<PostedPostListDto> {
  const db = getDb()
  const pattern = `%${escapeLike(query.search)}%`
  const filter = sql.join(
    [
      sql`true`,
      ...(query.search
        ? [
            sql`(posted.caption ilike ${pattern} or posted.product_name ilike ${pattern} or posted.product_name_km ilike ${pattern})`,
          ]
        : []),
      ...(query.network ? [sql`posted.network = ${query.network}`] : []),
    ],
    sql` and `
  )
  // The order would tell staff who may not see sales which posts sold best.
  const byRevenue = options.withStats && query.sort === "revenue"
  const [counted, listed, summary] = await Promise.all([
    db.execute(
      sql`select count(*)::int as total from ${postedPosts(storeId)} posted where ${filter}`
    ),
    db.execute(sql`
      select posted.* from ${postedPosts(storeId)} posted
      ${byRevenue ? sql`left join ${postRevenue(storeId)} revenue on revenue.posted_id = posted.id` : sql``}
      where ${filter}
      order by ${byRevenue ? sql`revenue.earned desc nulls last,` : sql``} posted.posted_at desc, posted.id desc
      limit ${query.limit} offset ${(query.page - 1) * query.limit}
    `),
    options.withStats ? summarize(storeId) : null,
  ])
  const rows = listed.rows as PostedRow[]
  const stats =
    options.withStats && rows.length > 0
      ? await loadCrossPlatformPostedStats(storeId, rows)
      : null
  return {
    total: (counted.rows as Array<{ total: number }>)[0]?.total ?? 0,
    summary,
    posts: rows.map((row) => ({
      id: row.id,
      network: row.network,
      productId: row.product_id,
      productName: row.product_name,
      productNameKm: row.product_name_km,
      caption: row.caption,
      postedAt: new Date(row.posted_at).toISOString(),
      postUrl:
        row.chat_id !== null && row.message_id !== null
          ? channelPostUrl(row.chat_id, Number(row.message_id))
          : null,
      plannedPostId: row.planned_post_id,
      trackingToken: row.tracking_token,
      externalPostId: row.external_post_id ?? null,
      stats: stats ? stats(row) : null,
    })),
  }
}
