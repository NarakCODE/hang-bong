import { createHash, randomUUID } from "node:crypto"
import { and, desc, eq, ilike, lt, notInArray, or, sql } from "drizzle-orm"
import sharp from "sharp"

import {
  ERROR_CODES,
  resolveStoreMediaLimits,
  type DeleteStoreMediaResponseData,
  type ListStoreMediaQuery,
  type StoreMediaAssetDto,
  type StoreMediaListResponse,
  type StoreMediaQuotaDto,
  type StoreMediaSource,
  type UploadStoreMediaBody,
  type UploadStoreMediaResponseData,
} from "@hangbong/contracts"
import {
  customerBroadcasts,
  getDb,
  products,
  storeEntitlements,
  storeMediaAssets,
  stores,
  subscriptionPlans,
  type Database,
  type StoreMediaAsset,
  type Transaction,
} from "@hangbong/db"

import { decodeCursor, encodeCursor, likeContains } from "../../lib/cursor.js"
import { AppError } from "../../lib/errors.js"
import {
  deleteMedia,
  extractMediaKey,
  resolveMediaObjectKeyUrl,
  uploadMedia,
} from "../../lib/media.js"

import {
  checkMediaQuota,
  countStoreMediaUsageByKey,
  sanitizeMediaFilename,
} from "./pure.js"

const db = getDb()

type DbExecutor = Database | Transaction

function toAssetDto(
  row: StoreMediaAsset,
  usageCount: number
): StoreMediaAssetDto {
  return {
    id: row.id,
    storeId: row.storeId,
    objectKey: row.objectKey,
    url: resolveMediaObjectKeyUrl(row.objectKey),
    filename: row.filename,
    altText: row.altText,
    source: (row.source as StoreMediaSource) || "product",
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    width: row.width,
    height: row.height,
    usageCount,
    createdAt: row.createdAt.toISOString(),
  }
}

async function computeStoreUsageMap(
  executor: DbExecutor,
  storeId: string
): Promise<Map<string, number>> {
  const [productRows, storeRow, broadcastRows] = await Promise.all([
    executor
      .select({
        imageUrl: products.imageUrl,
        galleryUrlsJson: products.galleryUrlsJson,
      })
      .from(products)
      .where(eq(products.storeId, storeId)),
    executor
      .select({ logoUrl: stores.logoUrl })
      .from(stores)
      .where(eq(stores.id, storeId))
      .limit(1),
    executor
      .select({ photoUrl: customerBroadcasts.photoUrl })
      .from(customerBroadcasts)
      .where(eq(customerBroadcasts.storeId, storeId)),
  ])

  return countStoreMediaUsageByKey({
    storeId,
    products: productRows,
    storeLogoUrl: storeRow[0]?.logoUrl ?? null,
    broadcastPhotoUrls: broadcastRows.map((row) => row.photoUrl),
    extractKey: extractMediaKey,
  })
}

export async function getStoreMediaQuota(
  storeId: string,
  executor: DbExecutor = db
): Promise<StoreMediaQuotaDto> {
  const [[entitlementRow], [usageRow]] = await Promise.all([
    executor
      .select({
        plan: storeEntitlements.plan,
        overridesJson: storeEntitlements.overridesJson,
        planMaxStorageMb: subscriptionPlans.maxMediaStorageMb,
        planMaxAssets: subscriptionPlans.maxMediaAssets,
      })
      .from(storeEntitlements)
      .leftJoin(
        subscriptionPlans,
        eq(subscriptionPlans.code, storeEntitlements.plan)
      )
      .where(eq(storeEntitlements.storeId, storeId))
      .limit(1),
    executor
      .select({
        usedBytes: sql<number>`coalesce(sum(${storeMediaAssets.byteSize}), 0)::int`,
        assetCount: sql<number>`count(*)::int`,
      })
      .from(storeMediaAssets)
      .where(eq(storeMediaAssets.storeId, storeId)),
  ])

  const plan = entitlementRow?.plan ?? "free"
  const limits = resolveStoreMediaLimits({
    plan,
    planMaxStorageMb: entitlementRow?.planMaxStorageMb ?? null,
    planMaxAssets: entitlementRow?.planMaxAssets ?? null,
    overridesJson:
      (entitlementRow?.overridesJson as Record<string, unknown> | null) ?? null,
  })

  return {
    plan,
    usedBytes: usageRow?.usedBytes ?? 0,
    limitBytes: limits.limitBytes,
    maxStorageMb: limits.maxStorageMb,
    assetCount: usageRow?.assetCount ?? 0,
    maxAssets: limits.maxAssets,
  }
}

export async function listStoreMedia(
  storeId: string,
  query: ListStoreMediaQuery
): Promise<StoreMediaListResponse> {
  const [usageMap, quota] = await Promise.all([
    computeStoreUsageMap(db, storeId),
    getStoreMediaQuota(storeId, db),
  ])

  const conditions = [eq(storeMediaAssets.storeId, storeId)]

  if (query.q && query.q.trim().length > 0) {
    const pattern = likeContains(query.q.trim())
    const searchCond = or(
      ilike(storeMediaAssets.filename, pattern),
      ilike(storeMediaAssets.altText, pattern),
      ilike(storeMediaAssets.objectKey, pattern)
    )
    if (searchCond) conditions.push(searchCond)
  }

  if (query.filter === "unused") {
    const usedKeys = Array.from(usageMap.keys())
    if (usedKeys.length > 0) {
      conditions.push(notInArray(storeMediaAssets.objectKey, usedKeys))
    }
  }

  if (query.cursor) {
    const decoded = decodeCursor(query.cursor)
    if (!decoded) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Invalid pagination cursor"
      )
    }
    const cursorCond = or(
      lt(storeMediaAssets.createdAt, decoded.createdAt),
      and(
        eq(storeMediaAssets.createdAt, decoded.createdAt),
        lt(storeMediaAssets.id, decoded.id)
      )
    )
    if (cursorCond) conditions.push(cursorCond)
  }

  const rows = await db
    .select()
    .from(storeMediaAssets)
    .where(and(...conditions))
    .orderBy(desc(storeMediaAssets.createdAt), desc(storeMediaAssets.id))
    .limit(query.limit + 1)

  const hasMore = rows.length > query.limit
  const pageRows = hasMore ? rows.slice(0, query.limit) : rows
  const lastRow = pageRows.at(-1)
  const nextCursor =
    hasMore && lastRow ? encodeCursor(lastRow.createdAt, lastRow.id) : null

  return {
    data: pageRows.map((row) =>
      toAssetDto(row, usageMap.get(row.objectKey) ?? 0)
    ),
    meta: { nextCursor, hasMore },
    quota,
  }
}

export async function uploadStoreMedia(
  storeId: string,
  userId: string | null,
  body: UploadStoreMediaBody
): Promise<UploadStoreMediaResponseData> {
  const buffer = Buffer.from(body.imageBase64, "base64")
  if (buffer.length < 32) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, "Image file is empty")
  }
  if (buffer.length > 5_000_000) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Image must be 5 MB or smaller"
    )
  }

  let keepPng = body.contentType === "image/png"
  try {
    const metadata = await sharp(buffer, {
      limitInputPixels: 40_000_000,
    }).metadata()
    if (!metadata.width || !metadata.height) {
      throw new Error("Missing dimensions")
    }
    if (metadata.hasAlpha) {
      keepPng = true
    }
  } catch {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Unsupported or corrupted image file"
    )
  }

  const pipeline = sharp(buffer, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
  const normalizedResult = keepPng
    ? await pipeline.png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true })
    : await pipeline.jpeg({ quality: 86, mozjpeg: true }).toBuffer({ resolveWithObject: true })

  const normalized = normalizedResult.data
  const outWidth = Math.max(1, normalizedResult.info.width)
  const outHeight = Math.max(1, normalizedResult.info.height)
  const ext = keepPng ? "png" : "jpg"
  const outContentType = keepPng ? "image/png" : "image/jpeg"
  const sha256 = createHash("sha256").update(normalized).digest("hex")
  const filename = sanitizeMediaFilename(body.filename, ext)
  const objectKey = `stores/${storeId}/products/${randomUUID()}.${ext}`

  // Upload bytes before acquiring the DB advisory lock so S3/disk I/O never blocks the transaction.
  await uploadMedia(objectKey, normalized, outContentType)

  let txResult: {
    asset: StoreMediaAsset
    quota: StoreMediaQuotaDto
    usageCount: number
    deduplicated: boolean
  }

  try {
    txResult = await db.transaction(async (tx) => {
      // Serialize concurrent uploads per store so parallel multi-file batches cannot bypass storage quotas.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`store_media:${storeId}`}))`
      )

      const [existing] = await tx
        .select()
        .from(storeMediaAssets)
        .where(
          and(
            eq(storeMediaAssets.storeId, storeId),
            eq(storeMediaAssets.sha256, sha256)
          )
        )
        .limit(1)

      if (existing) {
        const [quota, usageMap] = await Promise.all([
          getStoreMediaQuota(storeId, tx),
          computeStoreUsageMap(tx, storeId),
        ])
        return {
          asset: existing,
          quota,
          usageCount: usageMap.get(existing.objectKey) ?? 0,
          deduplicated: true,
        }
      }

      const currentQuota = await getStoreMediaQuota(storeId, tx)
      const check = checkMediaQuota({
        usedBytes: currentQuota.usedBytes,
        limitBytes: currentQuota.limitBytes,
        assetCount: currentQuota.assetCount,
        maxAssets: currentQuota.maxAssets,
        incomingBytes: normalized.length,
      })

      if (!check.allowed) {
        throw new AppError(
          ERROR_CODES.STORAGE_QUOTA_EXCEEDED,
          403,
          check.reason === "asset_count"
            ? "Store media file limit reached for your plan. Delete unused photos or upgrade your plan."
            : "Store media storage quota reached for your plan. Delete unused photos or upgrade your plan.",
          {
            reason: check.reason,
            usedBytes: currentQuota.usedBytes,
            limitBytes: currentQuota.limitBytes,
            assetCount: currentQuota.assetCount,
            maxAssets: currentQuota.maxAssets,
          }
        )
      }

      const [inserted] = await tx
        .insert(storeMediaAssets)
        .values({
          storeId,
          objectKey,
          filename,
          altText: body.altText?.trim() ?? "",
          source: body.source ?? "product",
          mimeType: outContentType,
          byteSize: normalized.length,
          width: outWidth,
          height: outHeight,
          sha256,
          uploadedByUserId: userId,
        })
        .returning()

      if (!inserted) {
        throw new AppError(
          ERROR_CODES.INTERNAL,
          500,
          "Failed to record uploaded media asset"
        )
      }

      const nextQuota: StoreMediaQuotaDto = {
        ...currentQuota,
        usedBytes: currentQuota.usedBytes + normalized.length,
        assetCount: currentQuota.assetCount + 1,
      }

      return {
        asset: inserted,
        quota: nextQuota,
        usageCount: 0,
        deduplicated: false,
      }
    })
  } catch (error) {
    await deleteMedia(objectKey).catch(() => undefined)
    throw error
  }

  if (txResult.deduplicated) {
    await deleteMedia(objectKey).catch(() => undefined)
  }

  const dto = toAssetDto(txResult.asset, txResult.usageCount)
  return {
    url: dto.url,
    asset: dto,
    quota: txResult.quota,
    deduplicated: txResult.deduplicated,
  }
}

export async function deleteStoreMedia(
  storeId: string,
  assetId: string
): Promise<DeleteStoreMediaResponseData> {
  const deleted = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`store_media:${storeId}`}))`
    )

    const [asset] = await tx
      .select()
      .from(storeMediaAssets)
      .where(
        and(
          eq(storeMediaAssets.id, assetId),
          eq(storeMediaAssets.storeId, storeId)
        )
      )
      .limit(1)

    if (!asset) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Media asset not found")
    }

    const usageMap = await computeStoreUsageMap(tx, storeId)
    const usageCount = usageMap.get(asset.objectKey) ?? 0
    if (usageCount > 0) {
      throw new AppError(
        ERROR_CODES.MEDIA_IN_USE,
        409,
        "This photo is currently in use and cannot be deleted.",
        { usageCount }
      )
    }

    await tx
      .delete(storeMediaAssets)
      .where(
        and(
          eq(storeMediaAssets.id, asset.id),
          eq(storeMediaAssets.storeId, storeId)
        )
      )

    const quota = await getStoreMediaQuota(storeId, tx)
    return {
      id: asset.id,
      objectKey: asset.objectKey,
      quota,
    }
  })

  // Only remove the underlying storage object after the DB delete transaction commits.
  await deleteMedia(deleted.objectKey).catch((error) => {
    console.error(
      JSON.stringify({
        scope: "media",
        event: "post_commit_storage_delete_failed",
        storeId,
        assetId: deleted.id,
        message: error instanceof Error ? error.message : "Delete failed",
      })
    )
  })

  return {
    deleted: true,
    id: deleted.id,
    quota: deleted.quota,
  }
}
