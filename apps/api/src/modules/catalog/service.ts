import { and, asc, desc, eq, lt, or, sql } from "drizzle-orm"

import { ERROR_CODES } from "@hangbong/contracts"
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

import { decodeCursor, encodeCursor } from "../../lib/cursor.js"
import {
  enqueueChannelProductSync,
  postProductToChannel,
} from "../../bot/channel.js"
import { AppError, pgErrorCode } from "../../lib/errors.js"
import { loadStore } from "../stores/service.js"

const db = getDb()

type VariantInput = {
  id?: string
  title: string
  sku: string
  priceMinor: number
  stockQty?: number
  lowStockThreshold?: number
}

export async function listCategories(storeId: string) {
  const rows = await db
    .select()
    .from(categories)
    .where(eq(categories.storeId, storeId))
    .orderBy(asc(categories.sortOrder), asc(categories.createdAt))
  return rows.map(toCategory)
}

export async function createCategory(
  storeId: string,
  input: { name: string; nameKm: string; sortOrder: number; active: boolean }
) {
  const [row] = await db
    .insert(categories)
    .values({ storeId, ...input })
    .returning()
  if (!row)
    throw new AppError(ERROR_CODES.INTERNAL, 500, "Category was not created")
  return toCategory(row)
}

export async function updateCategory(
  storeId: string,
  categoryId: string,
  patch: Partial<{
    name: string
    nameKm: string
    sortOrder: number
    active: boolean
  }>
) {
  const [row] = await db
    .update(categories)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(categories.id, categoryId), eq(categories.storeId, storeId)))
    .returning()
  if (!row) throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Category not found")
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

export async function listProducts(
  storeId: string,
  query: { cursor?: string; limit: number }
) {
  const cursor = query.cursor ? decodeCursor(query.cursor) : null
  const rows = await db
    .select()
    .from(products)
    .where(
      and(
        eq(products.storeId, storeId),
        cursor
          ? or(
              lt(products.createdAt, cursor.createdAt),
              and(
                eq(products.createdAt, cursor.createdAt),
                lt(products.id, cursor.id)
              )
            )
          : undefined
      )
    )
    .orderBy(desc(products.createdAt), desc(products.id))
    .limit(query.limit + 1)
  const page = rows.slice(0, query.limit)
  const variants = page.length
    ? await db
        .select()
        .from(productVariants)
        .where(
          and(
            eq(productVariants.storeId, storeId),
            sql`${productVariants.productId} in (${sql.join(
              page.map((product) => sql`${product.id}`),
              sql`, `
            )})`
          )
        )
    : []
  const variantsByProduct = new Map<string, ProductVariant[]>()
  for (const variant of variants) {
    const list = variantsByProduct.get(variant.productId) ?? []
    list.push(variant)
    variantsByProduct.set(variant.productId, list)
  }
  const last = page.at(-1)
  return {
    data: page.map((product) =>
      toProduct(product, variantsByProduct.get(product.id) ?? [])
    ),
    meta: {
      hasMore: rows.length > query.limit,
      nextCursor:
        rows.length > query.limit && last
          ? encodeCursor(last.createdAt, last.id)
          : null,
    },
  }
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

export async function updateProduct(
  storeId: string,
  productId: string,
  patch: Partial<{
    name: string
    nameKm: string
    description: string
    categoryId: string | null
    active: boolean
    imageLabel: string
    imageUrl: string | null
    galleryUrls: string[]
    postToChannel: boolean
    variants: VariantInput[]
  }>
) {
  const { store } = await loadStore(storeId)
  const existing = await requireProduct(storeId, productId)
  if (patch.categoryId) await requireCategory(storeId, patch.categoryId)
  let updated
  try {
    updated = await db.transaction(async (tx) => {
      const [product] = await tx
        .update(products)
        .set({
          name: patch.name ?? existing.name,
          nameKm: patch.nameKm ?? existing.nameKm,
          description: patch.description ?? existing.description,
          categoryId:
            patch.categoryId === undefined
              ? existing.categoryId
              : patch.categoryId,
          active: patch.active ?? existing.active,
          imageLabel: patch.imageLabel ?? existing.imageLabel,
          imageUrl:
            patch.imageUrl === undefined ? existing.imageUrl : patch.imageUrl,
          galleryUrlsJson:
            patch.galleryUrls === undefined
              ? existing.galleryUrlsJson
              : patch.galleryUrls,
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
                lowStockThreshold: variant.lowStockThreshold ?? 0,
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
  productId: string
) {
  await postProductToChannel(storeId, productId)
  return getProduct(storeId, productId)
}

export async function deleteProduct(storeId: string, productId: string) {
  const existing = await requireProduct(storeId, productId)
  try {
    await db.delete(products).where(eq(products.id, existing.id))
    return { id: existing.id, deleted: true }
  } catch (error) {
    if (pgErrorCode(error) === "23503") {
      const [row] = await db
        .update(products)
        .set({ active: false, updatedAt: new Date() })
        .where(eq(products.id, existing.id))
        .returning()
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
  limit = 50
) {
  const rows = await db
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
    .where(eq(stockAdjustmentLogs.storeId, storeId))
    .orderBy(desc(stockAdjustmentLogs.createdAt))
    .limit(Math.min(100, Math.max(1, limit)))
  return rows.map((row) => ({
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
  }))
}

export async function adjustStock(
  storeId: string,
  actorUserId: string,
  input: { variantId: string; delta: number; reason: string; note?: string }
) {
  const result = await db.transaction((tx) =>
    adjustVariantStock(tx, { storeId, actorUserId, ...input })
  )
  await syncChannelIfPostedByVariant(storeId, input.variantId)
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
  await syncChannelIfPostedByVariant(storeId, variantId)
  return { inserted: result.inserted, stockQty: result.stockQty }
}

async function syncChannelIfPostedByVariant(
  storeId: string,
  variantId: string
): Promise<void> {
  const [row] = await db
    .select({
      productId: productVariants.productId,
      channelMessageId: products.telegramChannelMessageId,
    })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(
      and(
        eq(productVariants.id, variantId),
        eq(productVariants.storeId, storeId)
      )
    )
    .limit(1)
  if (row && row.channelMessageId !== null) {
    await enqueueChannelProductSync(storeId, row.productId)
  }
}

export async function publicCatalog(storeId: string) {
  const [rows, cats, variantRows] = await Promise.all([
    db
      .select()
      .from(products)
      .where(and(eq(products.storeId, storeId), eq(products.active, true)))
      .orderBy(asc(products.name)),
    listCategories(storeId),
    db
      .select()
      .from(productVariants)
      .where(eq(productVariants.storeId, storeId)),
  ])
  const variantsByProduct = new Map<string, ProductVariant[]>()
  for (const variant of variantRows) {
    const list = variantsByProduct.get(variant.productId) ?? []
    list.push(variant)
    variantsByProduct.set(variant.productId, list)
  }
  return {
    categories: cats.filter((category) => category.active),
    products: rows.map((product) =>
      toProduct(product, variantsByProduct.get(product.id) ?? [])
    ),
  }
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
    imageUrl: product.imageUrl,
    galleryUrls: product.galleryUrlsJson ?? [],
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
    })),
  }
}
