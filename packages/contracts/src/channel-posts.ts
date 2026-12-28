import { z } from "zod"

/** An order counts for a post when the customer tapped it within this time. */
export const CHANNEL_POST_ATTRIBUTION_DAYS = 7

export const channelPostListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
})
export type ChannelPostListQuery = z.infer<typeof channelPostListQuerySchema>

export const channelPostStatsSchema = z.object({
  id: z.uuid(),
  productId: z.uuid().nullable(),
  productName: z.string(),
  productNameKm: z.string(),
  postUrl: z.string().nullable(),
  postedAt: z.string(),
  /** Customers who opened the bot from the post's button. */
  visitorCount: z.number().int().nonnegative(),
  orderCount: z.number().int().nonnegative(),
  paidOrderCount: z.number().int().nonnegative(),
  /** What was paid minus refunds, one entry for each currency. */
  paidRevenue: z.array(
    z.object({
      currency: z.enum(["USD", "KHR"]),
      amountMinor: z.number().int(),
    })
  ),
})
export type ChannelPostStatsDto = z.infer<typeof channelPostStatsSchema>

export const channelPostListSchema = z.object({
  total: z.number().int().nonnegative(),
  posts: z.array(channelPostStatsSchema),
  /** Paid orders of the last 30 days, with and without a known post. */
  last30Days: z.object({
    fromPosts: z.number().int().nonnegative(),
    other: z.number().int().nonnegative(),
  }),
})
export type ChannelPostListDto = z.infer<typeof channelPostListSchema>
