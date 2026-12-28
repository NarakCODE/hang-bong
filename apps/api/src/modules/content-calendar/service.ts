import { and, eq } from "drizzle-orm"

import {
  ERROR_CODES,
  PLANNED_POST_MAX_DAYS_AHEAD,
  PLANNED_POST_MAX_WAITING,
  type ContentCalendarDto,
  type ContentCalendarQuery,
  type CreatePlannedPostBody,
  type PlannedPostDto,
  type PlannedPostNetwork,
  type PostedPostListDto,
  type PostedPostListQuery,
  type RecordPostedBody,
  type UpdatePlannedPostBody,
} from "@hangbong/contracts"
import {
  createPlannedPost as insertPlannedPost,
  deletePlannedPost as removePlannedPost,
  getActiveTelegramConnection,
  getDb,
  getPlannedPost as findPlannedPost,
  listCalendarChannelPosts,
  listPlannedPosts,
  listPostedPosts,
  listWaitingPlannedPosts,
  markPlannedPostPublished,
  products,
  recordPostedPost,
  stores,
  updatePlannedPost as savePlannedPost,
} from "@hangbong/db"

import { AppError } from "../../lib/errors.js"

const DAY_MS = 86_400_000

export function parsePlannedTime(value: string, now = new Date()): Date {
  const at = new Date(value)
  if (at.getTime() <= now.getTime()) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Choose a time in the future"
    )
  }
  if (at.getTime() > now.getTime() + PLANNED_POST_MAX_DAYS_AHEAD * DAY_MS) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      `Choose a time in the next ${PLANNED_POST_MAX_DAYS_AHEAD} days`
    )
  }
  return at
}

/** Finds out now, not at posting time, that Telegram is not set up. */
async function assertCanPostTo(
  storeId: string,
  network: PlannedPostNetwork
): Promise<void> {
  if (network !== "telegram") return
  const [telegram, [store]] = await Promise.all([
    getActiveTelegramConnection(storeId),
    getDb()
      .select({ channelId: stores.telegramChannelId })
      .from(stores)
      .where(eq(stores.id, storeId))
      .limit(1),
  ])
  if (!telegram?.connection.handle) {
    throw new AppError(
      ERROR_CODES.BOT_TOKEN_INVALID,
      409,
      "Connect your Telegram bot before scheduling a post"
    )
  }
  if (!store?.channelId?.trim()) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Add your Telegram channel in Connect Apps first"
    )
  }
}

async function assertProduct(
  storeId: string,
  productId: string
): Promise<void> {
  const [product] = await getDb()
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
    .limit(1)
  if (!product) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Product not found")
  }
}

export async function getContentCalendar(
  storeId: string,
  query: ContentCalendarQuery,
  options: { withStats: boolean }
): Promise<ContentCalendarDto> {
  const range = { from: new Date(query.from), to: new Date(query.to) }
  const [planned, channelPosts, needsYou] = await Promise.all([
    listPlannedPosts(storeId, range),
    listCalendarChannelPosts(storeId, range, options),
    listWaitingPlannedPosts(storeId),
  ])
  return { planned, channelPosts, needsYou }
}

export async function getPlannedPost(
  storeId: string,
  postId: string
): Promise<PlannedPostDto> {
  const post = await findPlannedPost(storeId, postId)
  if (!post) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Planned post not found")
  }
  return post
}

export async function createPlannedPost(
  storeId: string,
  userId: string,
  body: CreatePlannedPostBody
): Promise<PlannedPostDto> {
  const scheduledAt = parsePlannedTime(body.scheduledAt)
  await assertCanPostTo(storeId, body.network)
  await assertProduct(storeId, body.productId)
  const postId = await insertPlannedPost(
    {
      storeId,
      productId: body.productId,
      network: body.network,
      caption: body.caption,
      captionGoal: body.goal ?? null,
      externalPostId: body.externalPostId ?? null,
      scheduledAt,
      createdBy: userId,
    },
    PLANNED_POST_MAX_WAITING
  )
  if (!postId) {
    throw new AppError(
      ERROR_CODES.CONFLICT,
      409,
      `You can have up to ${PLANNED_POST_MAX_WAITING} posts waiting`
    )
  }
  return getPlannedPost(storeId, postId)
}

export async function recordPosted(
  storeId: string,
  userId: string,
  body: RecordPostedBody
): Promise<PlannedPostDto> {
  await assertProduct(storeId, body.productId)
  const postId = await recordPostedPost({
    storeId,
    productId: body.productId,
    network: body.network,
    caption: body.caption,
    captionGoal: body.goal ?? null,
    externalPostId: body.externalPostId ?? null,
    createdBy: userId,
  })
  return getPlannedPost(storeId, postId)
}

export async function getPostedPosts(
  storeId: string,
  query: PostedPostListQuery,
  options: { withStats: boolean }
): Promise<PostedPostListDto> {
  return listPostedPosts(storeId, query, options)
}

/** Explains why a change did not go through: gone, or already posted. */
async function refuseChange(storeId: string, postId: string): Promise<never> {
  await getPlannedPost(storeId, postId)
  throw new AppError(
    ERROR_CODES.CONFLICT,
    409,
    "This post can't be changed any more"
  )
}

export async function updatePlannedPost(
  storeId: string,
  postId: string,
  body: UpdatePlannedPostBody
): Promise<PlannedPostDto> {
  const scheduledAt = parsePlannedTime(body.scheduledAt)
  await assertCanPostTo(storeId, body.network)
  if (!(await savePlannedPost(storeId, postId, { ...body, scheduledAt }))) {
    await refuseChange(storeId, postId)
  }
  return getPlannedPost(storeId, postId)
}

export async function markPosted(
  storeId: string,
  postId: string
): Promise<PlannedPostDto> {
  if (!(await markPlannedPostPublished(storeId, postId))) {
    await refuseChange(storeId, postId)
  }
  return getPlannedPost(storeId, postId)
}

export async function deletePlannedPost(
  storeId: string,
  postId: string
): Promise<void> {
  if (!(await removePlannedPost(storeId, postId))) {
    await refuseChange(storeId, postId)
  }
}
