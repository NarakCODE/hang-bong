import { z } from "zod"

import { channelPostStatsSchema } from "./channel-posts.js"
import { captionGoalSchema, captionTextSchema } from "./product-captions.js"

/** Telegram is posted to automatically. The others get a reminder instead. */
export const PLANNED_POST_NETWORKS = [
  "telegram",
  "facebook",
  "instagram",
  "tiktok",
] as const
export const plannedPostNetworkSchema = z.enum(PLANNED_POST_NETWORKS)
export type PlannedPostNetwork = z.infer<typeof plannedPostNetworkSchema>

export const PLANNED_POST_STATUSES = [
  "scheduled",
  "publishing",
  /** In the channel, or marked as posted by the seller. */
  "published",
  /** The seller was reminded and has not said that it is posted. */
  "reminded",
  /** Not posted. `problem` says why, and the seller can plan it again. */
  "stopped",
] as const
export const plannedPostStatusSchema = z.enum(PLANNED_POST_STATUSES)
export type PlannedPostStatus = z.infer<typeof plannedPostStatusSchema>

export const PLANNED_POST_PROBLEMS = [
  "sold_out",
  "product_hidden",
  "shop_suspended",
  /** Its time passed while HangBong could not post. */
  "missed",
  "bot_missing",
  "channel_missing",
  /** Telegram refused the post. */
  "refused",
  /** Telegram could not be reached after several tries. */
  "unavailable",
  /** The answer was lost, so the post may be in the channel. */
  "unconfirmed",
] as const
export const plannedPostProblemSchema = z.enum(PLANNED_POST_PROBLEMS)
export type PlannedPostProblem = z.infer<typeof plannedPostProblemSchema>

/** How far ahead a post can be planned. */
export const PLANNED_POST_MAX_DAYS_AHEAD = 90
/** How many posts one shop can have waiting. */
export const PLANNED_POST_MAX_WAITING = 200
/** The same product on the same network within this time is a repeat. */
export const PLANNED_POST_REPEAT_DAYS = 3
/** The longest stretch the calendar loads at once: six weeks. */
export const CONTENT_CALENDAR_MAX_DAYS = 45

const DAY_MS = 86_400_000

export const createPlannedPostBodySchema = z.object({
  productId: z.uuid(),
  network: plannedPostNetworkSchema,
  caption: captionTextSchema,
  goal: captionGoalSchema.nullish(),
  scheduledAt: z.iso.datetime({ offset: true }),
  externalPostId: z.string().trim().max(128).nullish(),
})
export type CreatePlannedPostBody = z.infer<typeof createPlannedPostBodySchema>

/** Saving a stopped or reminded post plans it again. */
export const updatePlannedPostBodySchema = createPlannedPostBodySchema.omit({
  productId: true,
})
export type UpdatePlannedPostBody = z.infer<typeof updatePlannedPostBodySchema>

export const plannedPostSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  productName: z.string(),
  productNameKm: z.string(),
  network: plannedPostNetworkSchema,
  caption: z.string(),
  goal: captionGoalSchema.nullable(),
  status: plannedPostStatusSchema,
  problem: plannedPostProblemSchema.nullable(),
  scheduledAt: z.string(),
  publishedAt: z.string().nullable(),
  /** The Telegram post it became. */
  channelPostId: z.uuid().nullable(),
  trackingToken: z.string(),
  externalPostId: z.string().nullable(),
})
export type PlannedPostDto = z.infer<typeof plannedPostSchema>

export const contentCalendarQuerySchema = z
  .object({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
  })
  .refine(
    ({ from, to }) => {
      const length = Date.parse(to) - Date.parse(from)
      return length > 0 && length <= CONTENT_CALENDAR_MAX_DAYS * DAY_MS
    },
    { message: `Choose up to ${CONTENT_CALENDAR_MAX_DAYS} days` }
  )
export type ContentCalendarQuery = z.infer<typeof contentCalendarQuerySchema>

export const calendarChannelPostSchema = channelPostStatsSchema
  .pick({
    id: true,
    productId: true,
    productName: true,
    productNameKm: true,
    postUrl: true,
    postedAt: true,
  })
  .extend({
    caption: z.string().nullable(),
    /** Null for staff who may not see sales. */
    stats: channelPostStatsSchema
      .pick({
        visitorCount: true,
        orderCount: true,
        paidOrderCount: true,
        paidRevenue: true,
      })
      .nullable(),
  })
export type CalendarChannelPostDto = z.infer<typeof calendarChannelPostSchema>

export const contentCalendarSchema = z.object({
  planned: z.array(plannedPostSchema),
  /** Every Telegram channel post of these days, planned or not. */
  channelPosts: z.array(calendarChannelPostSchema),
  /** Posts of any day that wait for the seller: reminded or stopped. */
  needsYou: z.array(plannedPostSchema),
})
export type ContentCalendarDto = z.infer<typeof contentCalendarSchema>

/** A post that the seller put on a network by hand, just now. */
export const recordPostedBodySchema = createPlannedPostBodySchema
  .omit({ scheduledAt: true })
  .extend({ network: plannedPostNetworkSchema.exclude(["telegram"]) })
export type RecordPostedBody = z.infer<typeof recordPostedBodySchema>

export const POSTED_POST_SORTS = ["newest", "revenue"] as const
export const postedPostSortSchema = z.enum(POSTED_POST_SORTS)
export type PostedPostSort = z.infer<typeof postedPostSortSchema>

export const postedPostListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  search: z.string().trim().max(100).default(""),
  network: plannedPostNetworkSchema.optional(),
  sort: postedPostSortSchema.default("newest"),
})
export type PostedPostListQuery = z.infer<typeof postedPostListQuerySchema>

export const recordPlannedPostVisitBodySchema = z.object({
  token: z.string().trim().min(1).max(64),
  visitorKey: z.string().trim().min(1).max(128),
})
export type RecordPlannedPostVisitBody = z.infer<
  typeof recordPlannedPostVisitBodySchema
>

export const postedPostStatsSchema = channelPostStatsSchema
  .pick({
    visitorCount: true,
    orderCount: true,
    paidOrderCount: true,
    paidRevenue: true,
  })
  .extend({
    clickCount: z.number().int().nonnegative(),
    draftCount: z.number().int().nonnegative(),
    conversionRatePct: z.number().min(0).max(100),
  })
export type PostedPostStatsDto = z.infer<typeof postedPostStatsSchema>

export const postedPostSchema = calendarChannelPostSchema.extend({
  network: plannedPostNetworkSchema,
  /** The calendar post it came from. Null when it was posted right away. */
  plannedPostId: z.uuid().nullable(),
  trackingToken: z.string(),
  externalPostId: z.string().nullable(),
  stats: postedPostStatsSchema.nullable(),
})
export type PostedPostDto = z.infer<typeof postedPostSchema>
export type PostedPostItemDto = PostedPostDto

export const postedPostListSchema = z.object({
  /** How many posts match the search and the network. */
  total: z.number().int().nonnegative(),
  posts: z.array(postedPostSchema),
  /** Cross-platform funnel summary across all published posts. Null for staff who may not see sales. */
  summary: postedPostStatsSchema
    .extend({
      postCount: z.number().int().nonnegative(),
      best: postedPostSchema
        .pick({ productName: true, productNameKm: true })
        .extend({ paidRevenue: channelPostStatsSchema.shape.paidRevenue })
        .nullable(),
    })
    .nullable(),
})
export type PostedPostListDto = z.infer<typeof postedPostListSchema>
