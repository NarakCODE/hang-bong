import { z } from "zod"

import { orderDraftStatusSchema } from "./chat-commerce.js"
import { CURRENCIES } from "./money.js"

export const LIVE_SESSION_PLATFORMS = [
  "facebook",
  "instagram",
  "telegram",
] as const
export const liveSessionPlatformSchema = z.enum(LIVE_SESSION_PLATFORMS)
export type LiveSessionPlatform = z.infer<typeof liveSessionPlatformSchema>

export const LIVE_SESSION_STATUSES = ["active", "ended"] as const
export const liveSessionStatusSchema = z.enum(LIVE_SESSION_STATUSES)
export type LiveSessionStatus = z.infer<typeof liveSessionStatusSchema>

export const LIVE_COMMENT_PROVIDERS = [
  "messenger",
  "instagram",
  "telegram",
  "manual",
] as const
export const liveCommentProviderSchema = z.enum(LIVE_COMMENT_PROVIDERS)
export type LiveCommentProvider = z.infer<typeof liveCommentProviderSchema>

export const LIVE_CAPTURE_STATUSES = [
  "captured",
  "waitlisted",
  "unmatched",
  "keyword_replied",
  "converted",
  "dismissed",
] as const
export const liveCaptureStatusSchema = z.enum(LIVE_CAPTURE_STATUSES)
export type LiveCaptureStatus = z.infer<typeof liveCaptureStatusSchema>

export const liveSessionStatsSchema = z.object({
  capturedCount: z.number().int().nonnegative(),
  waitlistedCount: z.number().int().nonnegative(),
  unmatchedCount: z.number().int().nonnegative(),
  activeCartCount: z.number().int().nonnegative(),
  convertedCount: z.number().int().nonnegative(),
})
export type LiveSessionStatsDto = z.infer<typeof liveSessionStatsSchema>

export const liveSessionSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  title: z.string(),
  platform: liveSessionPlatformSchema,
  externalVideoId: z.string().nullable(),
  status: liveSessionStatusSchema,
  reservationTtlMinutes: z.number().int().min(1).max(120),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  createdBy: z.uuid().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  stats: liveSessionStatsSchema.optional(),
})
export type LiveSessionDto = z.infer<typeof liveSessionSchema>

export const liveMatchedItemSchema = z.object({
  code: z.string(),
  productId: z.uuid(),
  productName: z.string(),
  variantId: z.uuid(),
  variantTitle: z.string(),
  requestedQty: z.number().int().positive(),
  reservedQty: z.number().int().nonnegative(),
  waitlistedQty: z.number().int().nonnegative(),
  unitPriceMinor: z.number().int().nonnegative(),
  currency: z.enum(CURRENCIES),
  status: z.enum(["reserved", "partial", "waitlisted"]),
})
export type LiveMatchedItem = z.infer<typeof liveMatchedItemSchema>

export const liveCommentCaptureSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  liveSessionId: z.uuid().nullable(),
  provider: liveCommentProviderSchema,
  externalPostId: z.string().nullable(),
  externalCommentId: z.string(),
  externalUserId: z.string(),
  buyerName: z.string(),
  commentText: z.string(),
  status: liveCaptureStatusSchema,
  matchedItems: z.array(liveMatchedItemSchema),
  orderDraftId: z.uuid().nullable(),
  phoneHidden: z.boolean(),
  repliedAt: z.string().nullable(),
  replyText: z.string().nullable(),
  createdAt: z.string(),
})
export type LiveCommentCaptureDto = z.infer<typeof liveCommentCaptureSchema>

export const liveSessionVariantStockSchema = z.object({
  productId: z.uuid(),
  productName: z.string(),
  productNameKm: z.string(),
  variantId: z.uuid(),
  variantTitle: z.string(),
  sku: z.string(),
  liveCode: z.string(),
  priceMinor: z.number().int().nonnegative(),
  currency: z.enum(CURRENCIES),
  stockQty: z.number().int().nonnegative(),
  reservedQty: z.number().int().nonnegative(),
  availableQty: z.number().int().nonnegative(),
  imageUrl: z.string().nullable(),
})
export type LiveSessionVariantStockDto = z.infer<
  typeof liveSessionVariantStockSchema
>

export const liveMergedCartItemSchema = z.object({
  variantId: z.uuid(),
  productId: z.uuid().optional(),
  title: z.string(),
  qty: z.number().int().positive(),
  unitPriceMinor: z.number().int().nonnegative(),
  lineTotalMinor: z.number().int().nonnegative(),
  liveCode: z.string().nullable().optional(),
})
export type LiveMergedCartItem = z.infer<typeof liveMergedCartItemSchema>

export const liveBuyerMergedCartSchema = z.object({
  draftId: z.uuid(),
  storeId: z.uuid(),
  liveSessionId: z.uuid().nullable(),
  customerId: z.uuid().nullable(),
  externalUserId: z.string(),
  buyerName: z.string(),
  status: orderDraftStatusSchema,
  currency: z.enum(CURRENCIES),
  items: z.array(liveMergedCartItemSchema),
  subtotalMinor: z.number().int().nonnegative(),
  totalMinor: z.number().int().nonnegative(),
  holdExpiresAt: z.string().nullable(),
  checkoutUrl: z.string().nullable(),
  confirmedOrderId: z.uuid().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type LiveBuyerMergedCartDto = z.infer<typeof liveBuyerMergedCartSchema>

export const liveSessionDetailSchema = z.object({
  session: liveSessionSchema,
  variants: z.array(liveSessionVariantStockSchema),
  captures: z.array(liveCommentCaptureSchema),
  carts: z.array(liveBuyerMergedCartSchema),
})
export type LiveSessionDetailDto = z.infer<typeof liveSessionDetailSchema>

export const createLiveSessionBodySchema = z.object({
  title: z.string().trim().min(1).max(160),
  platform: liveSessionPlatformSchema,
  externalVideoId: z.string().trim().max(128).nullish(),
  reservationTtlMinutes: z.number().int().min(1).max(120).default(15),
})
export type CreateLiveSessionBody = z.infer<typeof createLiveSessionBodySchema>

export const liveSessionsListQuerySchema = z.object({
  status: liveSessionStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})
export type LiveSessionsListQuery = z.infer<typeof liveSessionsListQuerySchema>

export const liveCapturesListQuerySchema = z.object({
  liveSessionId: z.uuid().optional(),
  status: liveCaptureStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})
export type LiveCapturesListQuery = z.infer<typeof liveCapturesListQuerySchema>

export const createLiveCaptureBodySchema = z.object({
  buyerName: z.string().trim().min(1).max(120),
  externalUserId: z.string().trim().min(1).max(128).optional(),
  commentText: z.string().trim().min(1).max(2000),
  provider: liveCommentProviderSchema.default("manual"),
  externalPostId: z.string().trim().max(128).nullish(),
  externalCommentId: z.string().trim().max(128).optional(),
})
export type CreateLiveCaptureBody = z.infer<typeof createLiveCaptureBodySchema>

export const simulateLiveCommentBodySchema = createLiveCaptureBodySchema
export type SimulateLiveCommentBody = CreateLiveCaptureBody

export const replyLiveCaptureBodySchema = z.object({
  replyText: z.string().trim().min(1).max(1500),
  sendPublicReply: z.boolean().default(false),
  sendPrivateDm: z.boolean().default(true),
  includeCheckoutLink: z.boolean().default(true),
})
export type ReplyLiveCaptureBody = z.infer<typeof replyLiveCaptureBodySchema>
