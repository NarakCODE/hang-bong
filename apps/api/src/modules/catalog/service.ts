import { and, asc, desc, eq, exists, gt, gte, ilike, inArray, lt, or, sql } from "drizzle-orm"

import {
  ERROR_CODES,
  type PostToChannelBody,
  type ProductListQuery,
  type StockAdjustmentListQuery,
} from "@hangbong/contracts"
import {
  addDigitalKeyStock,
  adjustVariantStock,
  categories,
  encryptSecret,
  getDb,
  productVariants,
  products,
  stockAdjustmentLogs,
  users,
  type Category,
  type Product,
  type ProductVariant,
} from "@hangbong/db"

import { likeContains } from "../../lib/cursor.js"
import {
  enqueueChannelProductSync,
  postProductToChannel,
} from "../../bot/channel.js"
import { AppError, pgErrorCode } from "../../lib/errors.js"
import { extractMediaKey, resolveMediaUrlSync } from "../../lib/media.js"
import { redis } from "../../lib/redis.js"
import { emitStoreSyncAction } from "../../lib/sync-stream.js"
import { validateStoreProductMediaUrls } from "../media/pure.js"
import { emitStoreNotifications } from "../notifications/service.js"
import { loadStore } from "../stores/service.js"
import {
  buildNumberedPageMeta,
  buildProductListMeta,
  resolvePaginationMode,
  slicePageRows,
} from "./pagination.js"
import {
  buildProductUpdateValues,
  type ProductPatchFields,
} from "./patch.js"

export { buildProductUpdateValues }

const db = getDb()
const PUBLIC_CATALOG_TTL_SECONDS = 20

export function publicCatalogCacheKey(storeId: string): string {
  return `catalog:public:${storeId}`
}

export async function invalidatePublicCatalog(storeId: string): Promise<void> {
  await redis.del(publicCatalogCacheKey(storeId)).catch(() => undefined)
}

type VariantInput = {
  id?: string
  title: string
  sku: string
  priceMinor: number
  stockQty?: number
  lowStockThreshold?: number
  barcode?: string | null
  liveCode?: string | null
}

export async function listCategories(storeId: string) {
  const rows = await db
    .select()
    .from(categories)
    .where(eq(categories.storeId, storeId))
    .orderBy(asc(categories.sortOrder), asc(categories.createdAt))
  return rows.map(toCategory)
}

export async function hydrateCategoriesByIds(
  storeId: string,
  categoryIds: readonly string[]
) {
  if (categoryIds.length === 0) return []
  const uniqueIds = [...new Set(categoryIds)]
  const rows = await db
    .select()
    .from(categories)
    .where(and(eq(categories.storeId, storeId), inArray(categories.id, uniqueIds)))
    .orderBy(asc(categories.sortOrder), asc(categories.createdAt))
  return rows.map(toCategory)
}

async function validateCategoryParent(
  storeId: string,
  parentId: string | null | undefined,
  selfCategoryId?: string
): Promise<string | null> {
  if (!parentId) return null
  if (selfCategoryId && parentId === selfCategoryId) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "A category cannot be its own parent"
    )
  }
  const [parent] = await db
    .select({ id: categories.id, parentId: categories.parentId })
    .from(categories)
    .where(and(eq(categories.id, parentId), eq(categories.storeId, storeId)))
    .limit(1)
  if (!parent) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Parent category not found")
  }
  if (parent.parentId) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Sub-categories can only be nested 1 level deep"
    )
  }
  if (selfCategoryId) {
    const [child] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.storeId, storeId),
          eq(categories.parentId, selfCategoryId)
        )
      )
      .limit(1)
    if (child) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "A category with sub-categories cannot become a sub-category"
      )
    }
  }
  return parent.id
}

export async function createCategory(
  storeId: string,
  input: {
    name: string
    nameKm: string
    parentId?: string | null
    sortOrder: number
    active: boolean
  }
) {
  const parentId = await validateCategoryParent(storeId, input.parentId)
  const [row] = await db
    .insert(categories)
    .values({
      storeId,
      name: input.name,
      nameKm: input.nameKm,
      parentId,
      sortOrder: input.sortOrder,
      active: input.active,
    })
    .returning()
  if (!row)
    throw new AppError(ERROR_CODES.INTERNAL, 500, "Category was not created")
  await invalidatePublicCatalog(storeId)
  emitStoreSyncAction({
    storeId,
    entityType: "category",
    entityId: row.id,
    op: "upsert",
  })
  return toCategory(row)
}

export async function updateCategory(
  storeId: string,
  categoryId: string,
  patch: Partial<{
    name: string
    nameKm: string
    parentId: string | null
    sortOrder: number
    active: boolean
  }>
) {
  const validatedParentId =
    patch.parentId !== undefined
      ? await validateCategoryParent(storeId, patch.parentId, categoryId)
      : undefined
  const [row] = await db
    .update(categories)
    .set({
      ...patch,
      ...(validatedParentId !== undefined
        ? { parentId: validatedParentId }
        : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(categories.id, categoryId), eq(categories.storeId, storeId)))
    .returning()
  if (!row) throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Category not found")
  await invalidatePublicCatalog(storeId)
  emitStoreSyncAction({
    storeId,
    entityType: "category",
    entityId: row.id,
    op: "upsert",
  })
  return toCategory(row)
}

export async function deleteCategory(storeId: string, categoryId: string) {
  try {
    const [row] = await db
      .delete(categories)
      .where(
        and(eq(categories.id, categoryId), eq(categories.storeId, storeId))
      )
      .returning()
    if (!row)
      throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Category not found")
    await invalidatePublicCatalog(storeId)
    emitStoreSyncAction({
      storeId,
      entityType: "category",
      entityId: row.id,
      op: "delete",
    })
    return { id: row.id, deleted: true }
  } catch (error) {
    if (pgErrorCode(error) === "23503") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "Category still has products"
      )
    }
    throw error
  }
}

export async function listProducts(storeId: string, query: ProductListQuery) {
  const resolved = resolvePaginationMode(query, 10)
  const search = query.q?.trim()
  const pattern = search ? likeContains(search) : null
  const activeFilter =
    query.status === "published"
      ? eq(products.active, true)
      : query.status === "draft"
        ? eq(products.active, false)
        : undefined
  const searchFilter = pattern
    ? or(
        ilike(products.name, pattern),
        ilike(products.nameKm, pattern),
        exists(
          db
            .select({ one: sql`1` })
            .from(productVariants)
            .where(
              and(
                eq(productVariants.storeId, storeId),
                eq(productVariants.productId, products.id),
                ilike(productVariants.sku, pattern)
              )
            )
        )
      )
    : undefined
  const updatedAfterDate = query.updatedAfter
    ? new Date(query.updatedAfter)
    : null
  const isDeltaMode = Boolean(
    updatedAfterDate && !Number.isNaN(updatedAfterDate.getTime())
  )
  const updatedAfterFilter =
    isDeltaMode && updatedAfterDate
      ? gte(products.updatedAt, updatedAfterDate)
      : undefined
  const cursorFilter = resolved.cursor
    ? isDeltaMode
      ? or(
          gt(products.updatedAt, resolved.cursor.createdAt),
          and(
            eq(products.updatedAt, resolved.cursor.createdAt),
            gt(products.id, resolved.cursor.id)
          )
        )
      : or(
          lt(products.createdAt, resolved.cursor.createdAt),
          and(
            eq(products.createdAt, resolved.cursor.createdAt),
            lt(products.id, resolved.cursor.id)
          )
        )
    : undefined

  const baseWhere = and(
    eq(products.storeId, storeId),
    activeFilter,
    searchFilter,
    updatedAfterFilter
  )
  const pageWhere = cursorFilter ? and(baseWhere, cursorFilter) : baseWhere

  const [countsRows, rows, filteredCountRows] = await Promise.all([
    isDeltaMode
      ? Promise.resolve([])
      : db
          .select({
            all: sql<number>`count(*)::int`,
            published: sql<number>`count(*) filter (where ${products.active} = true)::int`,
            draft: sql<number>`count(*) filter (where ${products.active} = false)::int`,
          })
          .from(products)
          .where(eq(products.storeId, storeId)),
    db
      .select()
      .from(products)
      .where(pageWhere)
      .orderBy(
        isDeltaMode ? asc(products.updatedAt) : desc(products.createdAt),
        isDeltaMode ? asc(products.id) : desc(products.id)
      )
      .limit(resolved.limit + 1)
      .offset(isDeltaMode ? 0 : resolved.offset),
    pattern && !isDeltaMode
      ? db
          .select({ count: sql<number>`count(*)::int` })
          .from(products)
          .where(baseWhere)
      : Promise.resolve(null),
  ])

  const countsRow = countsRows[0]
  const counts = {
    all: countsRow?.all ?? 0,
    published: countsRow?.published ?? 0,
    draft: countsRow?.draft ?? 0,
  }
  const total = isDeltaMode
    ? rows.length
    : filteredCountRows
      ? (filteredCountRows[0]?.count ?? 0)
      : query.status === "published"
        ? counts.published
        : query.status === "draft"
          ? counts.draft
          : counts.all

  const {
    items: page,
    hasMore,
    nextCursor,
  } = slicePageRows(rows, resolved.limit, (product) => ({
    createdAt: isDeltaMode ? product.updatedAt : product.createdAt,
    id: product.id,
  }))

  const data = await hydrateProductRows(storeId, page)

  return {
    data,
    meta: buildProductListMeta({
      hasMore,
      nextCursor,
      page: resolved.page,
      limit: resolved.limit,
      total,
      counts,
    }),
  }
}

async function hydrateProductRows(
  storeId: string,
  page: readonly Product[]
) {
  if (page.length === 0) return []
  const variants = await db
    .select()
    .from(productVariants)
    .where(
      and(
        eq(productVariants.storeId, storeId),
        inArray(
          productVariants.productId,
          page.map((product) => product.id)
        )
      )
    )
    .orderBy(asc(productVariants.createdAt), asc(productVariants.id))

  const variantsByProduct = new Map<string, ProductVariant[]>()
  for (const variant of variants) {
    const list = variantsByProduct.get(variant.productId) ?? []
    list.push(variant)
    variantsByProduct.set(variant.productId, list)
  }

  return page.map((product) =>
    toProduct(product, variantsByProduct.get(product.id) ?? [])
  )
}

export async function hydrateProductsByIds(
  storeId: string,
  productIds: readonly string[]
) {
  if (productIds.length === 0) return []
  const uniqueIds = [...new Set(productIds)]
  const rows = await db
    .select()
    .from(products)
    .where(and(eq(products.storeId, storeId), inArray(products.id, uniqueIds)))
    .orderBy(desc(products.updatedAt), desc(products.id))
  return hydrateProductRows(storeId, rows)
}

export async function getProduct(storeId: string, productId: string) {
  const product = await requireProduct(storeId, productId)
  const variants = await db
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, product.id))
  return toProduct(product, variants)
}

export async function createProduct(
  storeId: string,
  input: {
    name: string
    nameKm: string
    description: string
    categoryId?: string | null
    fulfillmentType: "physical" | "digital_key" | "service"
    active: boolean
    imageLabel: string
    imageUrl?: string | null
    galleryUrls?: string[]
    postToChannel?: boolean
    variants: VariantInput[]
  }
) {
  const { entitlement, store } = await loadStore(storeId)
  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .where(eq(products.storeId, storeId))
  if ((countRow?.count ?? 0) >= entitlement.maxProducts) {
    throw new AppError(
      ERROR_CODES.ENTITLEMENT_LIMIT,
      403,
      "Product limit for this plan has been reached"
    )
  }
  if (input.categoryId) await requireCategory(storeId, input.categoryId)
  const mediaValidation = validateStoreProductMediaUrls({
    storeId,
    imageUrl: input.imageUrl,
    galleryUrls: input.galleryUrls,
    extractKey: extractMediaKey,
  })
  if (!mediaValidation.ok) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Attached media asset does not belong to this store"
    )
  }
  let createdProduct
  try {
    createdProduct = await db.transaction(async (tx) => {
      const [product] = await tx
        .insert(products)
        .values({
          storeId,
          categoryId: input.categoryId ?? null,
          name: input.name,
          nameKm: input.nameKm,
          description: input.description,
          fulfillmentType: input.fulfillmentType,
          active: input.active,
          imageLabel: input.imageLabel,
          imageUrl: input.imageUrl ?? input.galleryUrls?.[0] ?? null,
          galleryUrlsJson: input.galleryUrls ?? [],
        })
        .returning()
      if (!product) throw new Error("product insert failed")
      const created = await tx
        .insert(productVariants)
        .values(
          input.variants.map((variant) => ({
            storeId,
            productId: product.id,
            title: variant.title,
            sku: variant.sku,
            priceMinor: variant.priceMinor,
            currency: store.currency,
            stockQty:
              input.fulfillmentType === "digital_key"
                ? 0
                : (variant.stockQty ?? 0),
            reservedQty: 0,
            lowStockThreshold: variant.lowStockThreshold ?? 0,
            barcode: variant.barcode?.trim() || null,
            liveCode: variant.liveCode?.trim().toUpperCase() || null,
          }))
        )
        .returning()
      return toProduct(product, created)
    })
  } catch (error) {
    if (pgErrorCode(error) === "23505") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "SKU already exists in this store"
      )
    }
    throw error
  }
  await invalidatePublicCatalog(storeId)
  emitStoreSyncAction({
    storeId,
    entityType: "product",
    entityId: createdProduct.id,
    op: "upsert",
  })
  if (input.postToChannel && input.active) {
    try {
      const posted = await postProductToChannel(storeId, createdProduct.id)
      return {
        ...createdProduct,
        telegramChannelMessageId: posted.channelMessageId,
        telegramChannelPostedAt: posted.channelPostedAt,
        channelPostError: null as string | null,
      }
    } catch (error) {
      return {
        ...createdProduct,
        channelPostError:
          error instanceof AppError
            ? error.message
            : "Product saved, but posting to Telegram channel failed",
      }
    }
  }
  return { ...createdProduct, channelPostError: null as string | null }
}

export type ProductPatchInput = ProductPatchFields &
  Partial<{
    postToChannel: boolean
    variants: VariantInput[]
  }>

export async function updateProduct(
  storeId: string,
  productId: string,
  patch: ProductPatchInput
) {
  const { store } = await loadStore(storeId)
  const existing = await requireProduct(storeId, productId)
  if (patch.categoryId) await requireCategory(storeId, patch.categoryId)
  if (patch.imageUrl !== undefined || patch.galleryUrls !== undefined) {
    const mediaValidation = validateStoreProductMediaUrls({
      storeId,
      imageUrl: patch.imageUrl,
      galleryUrls: patch.galleryUrls,
      extractKey: extractMediaKey,
    })
    if (!mediaValidation.ok) {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        403,
        "Attached media asset does not belong to this store"
      )
    }
  }
  let updated
  try {
    updated = await db.transaction(async (tx) => {
      const [product] = await tx
        .update(products)
        .set({
          ...buildProductUpdateValues(existing, patch),
          updatedAt: new Date(),
        })
        .where(eq(products.id, existing.id))
        .returning()
      if (!product)
        throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Product not found")
      if (patch.variants) {
        const currentVariants = await tx
          .select({ id: productVariants.id })
          .from(productVariants)
          .where(eq(productVariants.productId, product.id))
        const keptIds = new Set(
          patch.variants
            .map((variant) => variant.id)
            .filter((id): id is string => Boolean(id))
        )
        for (const row of currentVariants) {
          if (!keptIds.has(row.id)) {
            await tx
              .delete(productVariants)
              .where(
                and(
                  eq(productVariants.id, row.id),
                  eq(productVariants.productId, product.id)
                )
              )
          }
        }
        for (const variant of patch.variants) {
          if (variant.id) {
            await tx
              .update(productVariants)
              .set({
                title: variant.title,
                sku: variant.sku,
                priceMinor: variant.priceMinor,
                currency: store.currency,
                lowStockThreshold: variant.lowStockThreshold ?? 0,
                ...(variant.barcode !== undefined
                  ? { barcode: variant.barcode?.trim() || null }
                  : {}),
                ...(variant.liveCode !== undefined
                  ? { liveCode: variant.liveCode?.trim().toUpperCase() || null }
                  : {}),
                updatedAt: new Date(),
              })
              .where(
                and(
                  eq(productVariants.id, variant.id),
                  eq(productVariants.productId, product.id)
                )
              )
          } else {
            await tx.insert(productVariants).values({
              storeId,
              productId: product.id,
              title: variant.title,
              sku: variant.sku,
              priceMinor: variant.priceMinor,
              currency: store.currency,
              stockQty:
                existing.fulfillmentType === "digital_key"
                  ? 0
                  : (variant.stockQty ?? 0),
              reservedQty: 0,
              lowStockThreshold: variant.lowStockThreshold ?? 0,
              barcode: variant.barcode?.trim() || null,
              liveCode: variant.liveCode?.trim().toUpperCase() || null,
            })
          }
        }
      }
      const variants = await tx
        .select()
        .from(productVariants)
        .where(eq(productVariants.productId, product.id))
      return toProduct(product, variants)
    })
  } catch (error) {
    if (pgErrorCode(error) === "23505") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "SKU already exists in this store"
      )
    }
    if (pgErrorCode(error) === "23503") {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        409,
        "Cannot remove a variant that already has orders or stock logs"
      )
    }
    throw error
  }
  await invalidatePublicCatalog(storeId)
  emitStoreSyncAction({
    storeId,
    entityType: "product",
    entityId: updated.id,
    op: "upsert",
  })
  if (existing.telegramChannelMessageId !== null) {
    await enqueueChannelProductSync(storeId, updated.id)
  } else if (patch.postToChannel && updated.active) {
    const posted = await postProductToChannel(storeId, updated.id)
    return {
      ...updated,
      telegramChannelMessageId: posted.channelMessageId,
      telegramChannelPostedAt: posted.channelPostedAt,
    }
  }
  return updated
}

export async function publishProductToChannel(
  storeId: string,
  productId: string,
  custom?: PostToChannelBody
) {
  await postProductToChannel(storeId, productId, custom)
  return getProduct(storeId, productId)
}

export async function deleteProduct(storeId: string, productId: string) {
  const existing = await requireProduct(storeId, productId)
  try {
    await db.transaction(async (tx) => {
      await tx
        .delete(productVariants)
        .where(
          and(
            eq(productVariants.storeId, storeId),
            eq(productVariants.productId, existing.id)
          )
        )
      await tx
        .delete(products)
        .where(and(eq(products.storeId, storeId), eq(products.id, existing.id)))
    })
    await invalidatePublicCatalog(storeId)
    emitStoreSyncAction({
      storeId,
      entityType: "product",
      entityId: existing.id,
      op: "delete",
    })
    return { id: existing.id, deleted: true }
  } catch (error) {
    if (pgErrorCode(error) === "23503") {
      const [row] = await db
        .update(products)
        .set({ active: false, updatedAt: new Date() })
        .where(and(eq(products.storeId, storeId), eq(products.id, existing.id)))
        .returning()
      await invalidatePublicCatalog(storeId)
      emitStoreSyncAction({
        storeId,
        entityType: "product",
        entityId: existing.id,
        op: "upsert",
      })
      if (existing.telegramChannelMessageId !== null) {
        await enqueueChannelProductSync(storeId, existing.id)
      }
      return { id: existing.id, deleted: false, active: row?.active ?? false }
    }
    throw error
  }
}

export async function listStockAdjustments(
  storeId: string,
  query: Partial<StockAdjustmentListQuery> = {}
) {
  const resolved = resolvePaginationMode(query, 50)
  const cursorFilter = resolved.cursor
    ? or(
        lt(stockAdjustmentLogs.createdAt, resolved.cursor.createdAt),
        and(
          eq(stockAdjustmentLogs.createdAt, resolved.cursor.createdAt),
          lt(stockAdjustmentLogs.id, resolved.cursor.id)
        )
      )
    : undefined

  const baseWhere = eq(stockAdjustmentLogs.storeId, storeId)
  const pageWhere = cursorFilter ? and(baseWhere, cursorFilter) : baseWhere

  const [[countRow], rows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(stockAdjustmentLogs)
      .where(baseWhere),
    db
      .select({
        log: stockAdjustmentLogs,
        productName: products.name,
        variantTitle: productVariants.title,
        actorName: users.displayName,
      })
      .from(stockAdjustmentLogs)
      .innerJoin(products, eq(products.id, stockAdjustmentLogs.productId))
      .innerJoin(
        productVariants,
        eq(productVariants.id, stockAdjustmentLogs.variantId)
      )
      .leftJoin(users, eq(users.id, stockAdjustmentLogs.actorUserId))
      .where(pageWhere)
      .orderBy(
        desc(stockAdjustmentLogs.createdAt),
        desc(stockAdjustmentLogs.id)
      )
      .limit(resolved.limit + 1)
      .offset(resolved.offset),
  ])

  const {
    items: pageRows,
    hasMore,
    nextCursor,
  } = slicePageRows(rows, resolved.limit, (row) => ({
    createdAt: row.log.createdAt,
    id: row.log.id,
  }))

  return {
    data: pageRows.map((row) => ({
      id: row.log.id,
      productId: row.log.productId,
      variantId: row.log.variantId,
      productName: row.productName,
      variantTitle: row.variantTitle,
      delta: row.log.delta,
      resultingAvailable: row.log.resultingAvailable,
      reason: row.log.reason,
      note: row.log.note,
      actorName: row.actorName ?? "Staff",
      createdAt: row.log.createdAt.toISOString(),
    })),
    meta: buildNumberedPageMeta({
      hasMore,
      nextCursor,
      page: resolved.page ?? 1,
      limit: resolved.limit,
      total: countRow?.count ?? 0,
    }),
  }
}

export async function adjustStock(
  storeId: string,
  actorUserId: string,
  input: { variantId: string; delta: number; reason: string; note?: string }
) {
  const result = await db.transaction((tx) =>
    adjustVariantStock(tx, { storeId, actorUserId, ...input })
  )
  await invalidatePublicCatalog(storeId)
  emitStoreSyncAction({
    storeId,
    entityType: "product",
    entityId: result.log.productId,
    op: "upsert",
  })
  await syncChannelIfPosted(storeId, result.log.productId)
  const previousAvailable = result.resultingAvailable - input.delta
  const [variantInfo] = await db
    .select({
      lowStockThreshold: productVariants.lowStockThreshold,
      variantTitle: productVariants.title,
      productName: products.name,
    })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(eq(productVariants.id, result.variantId))
    .limit(1)
  if (
    variantInfo &&
    variantInfo.lowStockThreshold > 0 &&
    result.resultingAvailable <= variantInfo.lowStockThreshold &&
    previousAvailable > variantInfo.lowStockThreshold
  ) {
    const dayKey = new Date().toISOString().slice(0, 10)
    await emitStoreNotifications({
      storeId,
      permission: "inventory:adjust",
      excludeUserId: actorUserId,
      type: "inventory.low_stock",
      severity: "warning",
      title: `Low stock · ${variantInfo.productName}`,
      body: `${variantInfo.variantTitle} has ${result.resultingAvailable} available (threshold ${variantInfo.lowStockThreshold}).`,
      href: `/dashboard/products/${result.log.productId}`,
      entityType: "product",
      entityId: result.log.productId,
      metadata: {
        productId: result.log.productId,
        variantId: result.variantId,
        available: result.resultingAvailable,
        lowStockThreshold: variantInfo.lowStockThreshold,
      },
      dedupeKey: `inventory:low_stock:${result.variantId}:${dayKey}`,
    })
  }
  return result
}

export async function importDigitalKeys(
  storeId: string,
  variantId: string,
  keysText: string
) {
  const keys = [
    ...new Set(
      keysText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
    ),
  ]
  if (keys.length === 0) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "No key lines to import"
    )
  }
  if (keys.length > 500) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Import at most 500 keys at once"
    )
  }
  const result = await db.transaction((tx) =>
    addDigitalKeyStock(tx, {
      storeId,
      variantId,
      encryptedPayloads: keys.map((key) => encryptSecret(key)),
    })
  )
  await invalidatePublicCatalog(storeId)
  emitStoreSyncAction({
    storeId,
    entityType: "product",
    entityId: result.productId,
    op: "upsert",
  })
  await syncChannelIfPosted(storeId, result.productId)
  return { inserted: result.inserted, stockQty: result.stockQty }
}

async function syncChannelIfPosted(
  storeId: string,
  productId: string
): Promise<void> {
  const [row] = await db
    .select({ channelMessageId: products.telegramChannelMessageId })
    .from(products)
    .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
    .limit(1)
  if (row && row.channelMessageId !== null) {
    await enqueueChannelProductSync(storeId, productId)
  }
}

export async function publicCatalog(storeId: string) {
  const cacheKey = publicCatalogCacheKey(storeId)
  const cached = await redis.get(cacheKey).catch(() => null)
  if (cached) {
    try {
      return JSON.parse(cached) as {
        categories: ReturnType<typeof toCategory>[]
        products: ReturnType<typeof toProduct>[]
      }
    } catch {
      // Fall through to DB query if cached payload is corrupted.
    }
  }

  const [rows, cats] = await Promise.all([
    db
      .select()
      .from(products)
      .where(and(eq(products.storeId, storeId), eq(products.active, true)))
      .orderBy(asc(products.name)),
    listCategories(storeId),
  ])
  const variantRows = rows.length
    ? await db
        .select()
        .from(productVariants)
        .where(
          and(
            eq(productVariants.storeId, storeId),
            sql`${productVariants.productId} in (${sql.join(
              rows.map((product) => sql`${product.id}`),
              sql`, `
            )})`
          )
        )
    : []
  const variantsByProduct = new Map<string, ProductVariant[]>()
  for (const variant of variantRows) {
    const list = variantsByProduct.get(variant.productId) ?? []
    list.push(variant)
    variantsByProduct.set(variant.productId, list)
  }
  const result = {
    categories: cats.filter((category) => category.active),
    products: rows.map((product) =>
      toProduct(product, variantsByProduct.get(product.id) ?? [])
    ),
  }
  void redis
    .set(cacheKey, JSON.stringify(result), "EX", PUBLIC_CATALOG_TTL_SECONDS)
    .catch(() => undefined)
  return result
}

export async function publicProductById(
  storeId: string,
  productId: string
): Promise<ReturnType<typeof toProduct> | null> {
  const cached = await redis.get(publicCatalogCacheKey(storeId)).catch(() => null)
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as {
        products: ReturnType<typeof toProduct>[]
      }
      const match = parsed.products.find((product) => product.id === productId)
      if (match) return match
    } catch {
      // Fall through to targeted DB lookup.
    }
  }
  const [product] = await db
    .select()
    .from(products)
    .where(
      and(
        eq(products.id, productId),
        eq(products.storeId, storeId),
        eq(products.active, true)
      )
    )
    .limit(1)
  if (!product) return null
  const variants = await db
    .select()
    .from(productVariants)
    .where(
      and(
        eq(productVariants.productId, product.id),
        eq(productVariants.storeId, storeId)
      )
    )
  return toProduct(product, variants)
}

async function requireProduct(
  storeId: string,
  productId: string
): Promise<Product> {
  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, productId), eq(products.storeId, storeId)))
    .limit(1)
  if (!product)
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Product not found")
  return product
}

async function requireCategory(
  storeId: string,
  categoryId: string
): Promise<void> {
  const [category] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.storeId, storeId)))
    .limit(1)
  if (!category)
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Category not found")
}

function toCategory(row: Category) {
  return {
    id: row.id,
    parentId: row.parentId ?? null,
    name: row.name,
    nameKm: row.nameKm,
    sortOrder: row.sortOrder,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toProduct(product: Product, variants: ProductVariant[]) {
  return {
    id: product.id,
    categoryId: product.categoryId,
    name: product.name,
    nameKm: product.nameKm,
    description: product.description,
    fulfillmentType: product.fulfillmentType,
    active: product.active,
    imageLabel: product.imageLabel,
    imageUrl: resolveMediaUrlSync(product.imageUrl),
    galleryUrls: (product.galleryUrlsJson ?? [])
      .map((url) => resolveMediaUrlSync(url))
      .filter((url): url is string => Boolean(url)),
    telegramChannelMessageId: product.telegramChannelMessageId ?? null,
    telegramChannelPostedAt: product.telegramChannelPostedAt
      ? product.telegramChannelPostedAt.toISOString()
      : null,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
    variants: variants.map((variant) => ({
      id: variant.id,
      title: variant.title,
      sku: variant.sku,
      priceMinor: variant.priceMinor,
      currency: variant.currency,
      stockQty: variant.stockQty,
      reservedQty: variant.reservedQty,
      availableQty: variant.stockQty - variant.reservedQty,
      lowStockThreshold: variant.lowStockThreshold,
      barcode: variant.barcode ?? null,
      liveCode: variant.liveCode ?? null,
    })),
  }
}
