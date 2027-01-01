import { z } from "zod"

import {
  subscriptionPlanCodeSchema,
  type SubscriptionPlanCode,
} from "./billing.js"

export const STORE_MEDIA_SOURCES = [
  "product",
  "library",
  "broadcast",
  "store_brand",
] as const
export type StoreMediaSource = (typeof STORE_MEDIA_SOURCES)[number]
export const storeMediaSourceSchema = z.enum(STORE_MEDIA_SOURCES)

export const STORE_MEDIA_FILTERS = ["all", "unused"] as const
export type StoreMediaFilter = (typeof STORE_MEDIA_FILTERS)[number]
export const storeMediaFilterSchema = z.enum(STORE_MEDIA_FILTERS)

export const BYTES_PER_MB = 1_048_576
export const MAX_PRODUCT_IMAGES = 10
export const PRODUCT_IMAGE_URL_MAX_LENGTH = 2_000

const TELEGRAM_BOT_TOKEN_URL_RE =
  /(?:api\.telegram\.org\/file\/bot|\/file\/bot\d{5,}:|bot\d{5,}:[A-Za-z0-9_-]{15,})/i

export function isTelegramBotTokenUrl(url: string): boolean {
  try {
    if (TELEGRAM_BOT_TOKEN_URL_RE.test(decodeURIComponent(url))) {
      return true
    }
  } catch {
    // Malformed percent-encoding — still test the raw value below.
  }
  return TELEGRAM_BOT_TOKEN_URL_RE.test(url)
}

export function isAllowedProductImageUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (
    !trimmed ||
    trimmed.length > PRODUCT_IMAGE_URL_MAX_LENGTH ||
    /[\s\u0000-\u001F\u007F]/.test(trimmed) ||
    isTelegramBotTokenUrl(trimmed)
  ) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.username || parsed.password) return false
    if (parsed.protocol === "https:") return Boolean(parsed.hostname)
    // Allow HangBong's local dev media proxy URLs while rejecting external http:// links.
    return (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
      parsed.pathname.startsWith("/media/")
    )
  } catch {
    return false
  }
}

export const PLAN_MEDIA_LIMITS: Record<
  SubscriptionPlanCode,
  { maxStorageMb: number; maxAssets: number }
> = {
  free: { maxStorageMb: 50, maxAssets: 150 },
  starter: { maxStorageMb: 500, maxAssets: 1_500 },
  growth: { maxStorageMb: 2_048, maxAssets: 6_000 },
  pro: { maxStorageMb: 10_240, maxAssets: 25_000 },
}

function readPositiveIntOverride(
  overrides: Record<string, unknown> | null | undefined,
  key: string
): number | null {
  if (!overrides || !(key in overrides)) return null
  const value = overrides[key]
  if (typeof value !== "number" || !Number.isFinite(value)) return null
  const truncated = Math.trunc(value)
  return truncated >= 1 ? truncated : null
}

export function resolveStoreMediaLimits(input: {
  plan: SubscriptionPlanCode
  planMaxStorageMb?: number | null
  planMaxAssets?: number | null
  overridesJson?: Record<string, unknown> | null
}): { maxStorageMb: number; limitBytes: number; maxAssets: number } {
  const defaults = PLAN_MEDIA_LIMITS[input.plan] ?? PLAN_MEDIA_LIMITS.free
  const overrideStorageMb = readPositiveIntOverride(
    input.overridesJson,
    "maxMediaStorageMb"
  )
  const overrideMaxAssets = readPositiveIntOverride(
    input.overridesJson,
    "maxMediaAssets"
  )
  const maxStorageMb =
    overrideStorageMb ??
    (typeof input.planMaxStorageMb === "number" && input.planMaxStorageMb >= 1
      ? Math.trunc(input.planMaxStorageMb)
      : defaults.maxStorageMb)
  const maxAssets =
    overrideMaxAssets ??
    (typeof input.planMaxAssets === "number" && input.planMaxAssets >= 1
      ? Math.trunc(input.planMaxAssets)
      : defaults.maxAssets)
  return {
    maxStorageMb,
    limitBytes: maxStorageMb * BYTES_PER_MB,
    maxAssets,
  }
}

export const storeMediaAssetDtoSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  objectKey: z.string().min(1),
  url: z.string().url(),
  filename: z.string(),
  altText: z.string(),
  source: storeMediaSourceSchema,
  mimeType: z.string(),
  byteSize: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  usageCount: z.number().int().nonnegative(),
  createdAt: z.string(),
})
export type StoreMediaAssetDto = z.infer<typeof storeMediaAssetDtoSchema>

export const storeMediaQuotaDtoSchema = z.object({
  plan: subscriptionPlanCodeSchema,
  usedBytes: z.number().int().nonnegative(),
  limitBytes: z.number().int().positive(),
  maxStorageMb: z.number().int().positive(),
  assetCount: z.number().int().nonnegative(),
  maxAssets: z.number().int().positive(),
})
export type StoreMediaQuotaDto = z.infer<typeof storeMediaQuotaDtoSchema>

export const listStoreMediaQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  filter: storeMediaFilterSchema.default("all"),
  cursor: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(60).default(24),
})
export type ListStoreMediaQuery = z.infer<typeof listStoreMediaQuerySchema>

export const storeMediaCursorMetaSchema = z.object({
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
})
export type StoreMediaCursorMeta = z.infer<typeof storeMediaCursorMetaSchema>

export const storeMediaListResponseSchema = z.object({
  data: z.array(storeMediaAssetDtoSchema),
  meta: storeMediaCursorMetaSchema,
  quota: storeMediaQuotaDtoSchema,
})
export type StoreMediaListResponse = z.infer<
  typeof storeMediaListResponseSchema
>

export const uploadStoreMediaBodySchema = z.object({
  imageBase64: z.string().min(16).max(8_000_000),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
  filename: z.string().trim().max(160).optional(),
  altText: z.string().trim().max(160).optional(),
  source: storeMediaSourceSchema.default("product"),
})
export type UploadStoreMediaBody = z.infer<typeof uploadStoreMediaBodySchema>

export const uploadStoreMediaResponseDataSchema = z.object({
  url: z.string().url(),
  asset: storeMediaAssetDtoSchema,
  quota: storeMediaQuotaDtoSchema,
  deduplicated: z.boolean().optional(),
})
export type UploadStoreMediaResponseData = z.infer<
  typeof uploadStoreMediaResponseDataSchema
>

export const deleteStoreMediaResponseDataSchema = z.object({
  deleted: z.literal(true),
  id: z.uuid(),
  quota: storeMediaQuotaDtoSchema,
})
export type DeleteStoreMediaResponseData = z.infer<
  typeof deleteStoreMediaResponseDataSchema
>
