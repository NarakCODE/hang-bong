import { and, eq, sql, type SQL } from "drizzle-orm"

import type {
  PlannedPostNetwork,
  PostedPostListDto,
  PostedPostListQuery,
} from "@hangbong/contracts"

import { channelPostUrl, loadPostStats } from "./channel-posts.js"
import { getDb } from "./client.js"
import { escapeLike } from "./commerce-read.js"
import { channelPosts, channelPostVisits, orders, stores } from "./schema.js"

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
      ) as planned_post_id
    from channel_posts cp
    where cp.store_id = ${storeId}
    union all
    select
      pp.id, pp.network, pp.product_id, p.name, p.name_km, pp.caption,
      coalesce(pp.published_at, pp.scheduled_at), null, null, pp.id
    from planned_posts pp
    join products p on p.id = pp.product_id
    where pp.store_id = ${storeId}
      and pp.status = 'published'
      and pp.channel_post_id is null
  )`
}

/** What each channel post earned, in the currency that the shop uses now. */
function postRevenue(storeId: string): SQL {
  return sql`(
    select o.channel_post_id, sum(o.total_minor - o.refunded_minor) as earned
    from orders o
    join stores s on s.id = o.store_id and s.currency = o.currency
    where o.store_id = ${storeId}
      and o.channel_post_id is not null
      and o.payment_status in ('paid', 'partially_refunded')
    group by o.channel_post_id
  )`
}

async function summarize(
  storeId: string
): Promise<NonNullable<PostedPostListDto["summary"]>> {
  const db = getDb()
  const isPaid = sql`${orders.paymentStatus} in ('paid', 'partially_refunded')`
  const [[posts], [visits], sales, [best]] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(channelPosts)
      .where(eq(channelPosts.storeId, storeId)),
    db
      .select({
        people: sql<number>`count(distinct ${channelPostVisits.customerId})::int`,
      })
      .from(channelPostVisits)
      .where(eq(channelPostVisits.storeId, storeId)),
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
          sql`${orders.channelPostId} is not null`
        )
      )
      .groupBy(orders.currency),
    db
      .select({
        productName: channelPosts.productName,
        productNameKm: channelPosts.productNameKm,
        currency: stores.currency,
        earned: sql<string>`revenue.earned`,
      })
      .from(channelPosts)
      .innerJoin(stores, eq(stores.id, channelPosts.storeId))
      .innerJoin(
        sql`${postRevenue(storeId)} as revenue`,
        sql`revenue.channel_post_id = ${channelPosts.id}`
      )
      .where(and(eq(channelPosts.storeId, storeId), sql`revenue.earned > 0`))
      .orderBy(sql`revenue.earned desc, ${channelPosts.postedAt} desc`)
      .limit(1),
  ])
  return {
    postCount: posts?.count ?? 0,
    visitorCount: visits?.people ?? 0,
    orderCount: sales.reduce((sum, row) => sum + row.orderCount, 0),
    paidOrderCount: sales.reduce((sum, row) => sum + row.paidOrderCount, 0),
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
      ${byRevenue ? sql`left join ${postRevenue(storeId)} revenue on revenue.channel_post_id = posted.id` : sql``}
      where ${filter}
      order by ${byRevenue ? sql`revenue.earned desc nulls last,` : sql``} posted.posted_at desc, posted.id desc
      limit ${query.limit} offset ${(query.page - 1) * query.limit}
    `),
    options.withStats ? summarize(storeId) : null,
  ])
  const rows = listed.rows as PostedRow[]
  const tracked = rows.filter((row) => row.chat_id !== null)
  const stats =
    options.withStats && tracked.length > 0
      ? await loadPostStats(
          storeId,
          tracked.map((row) => row.id)
        )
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
      stats: row.chat_id !== null ? (stats?.(row.id) ?? null) : null,
    })),
  }
}
