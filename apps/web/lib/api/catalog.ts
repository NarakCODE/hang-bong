"use server"

import {
  captionDraftSchema,
  captionOptionsSchema,
  categoryBodySchema,
  categoryPatchSchema,
  digitalKeysBulkBodySchema,
  generatedCaptionsSchema,
  numberedPageMetaSchema,
  postToChannelBodySchema,
  productBodySchema,
  productListMetaSchema,
  productListQuerySchema,
  productPatchSchema,
  saveCaptionDraftBodySchema,
  slipBodySchema,
  stockAdjustmentBodySchema,
  stockAdjustmentListQuerySchema,
} from "@hangbong/contracts"
import { z } from "zod"

import { apiData, apiPage } from "@/lib/api/http"
import {
  invalidInput,
  requireUuid,
  settle,
  type ApiCall,
} from "@/lib/api/result"
import {
  categorySchema,
  deletedRecordSchema,
  digitalKeyImportSchema,
  productSchema,
  stockAdjustmentLogSchema,
  stockAdjustmentSchema,
} from "@/lib/api/schemas"

function storePath(storeId: string, suffix = ""): string {
  return `/api/v1/stores/${requireUuid(storeId, "Store id")}${suffix}`
}

function keyFor(call?: ApiCall): string {
  return call?.idempotencyKey ?? crypto.randomUUID()
}

export async function listCategories(storeId: string, call?: ApiCall) {
  return settle(() =>
    apiData(storePath(storeId, "/categories"), z.array(categorySchema), call)
  )
}

export async function createCategory(
  storeId: string,
  input: z.input<typeof categoryBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = categoryBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/categories"), categorySchema, {
      method: "POST",
      body: parsed.data,
      idempotencyKey: keyFor(call),
      impersonationSessionId: call?.impersonationSessionId,
    })
  })
}

export async function updateCategory(
  storeId: string,
  categoryId: string,
  input: z.input<typeof categoryPatchSchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = categoryPatchSchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    const path = `${storePath(storeId)}/categories/${requireUuid(categoryId, "Category id")}`
    return apiData(path, categorySchema, {
      method: "PATCH",
      body: parsed.data,
      ...call,
    })
  })
}

export async function deleteCategory(
  storeId: string,
  categoryId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `${storePath(storeId)}/categories/${requireUuid(categoryId, "Category id")}`,
      deletedRecordSchema,
      { method: "DELETE", ...call }
    )
  )
}

export async function listProducts(
  storeId: string,
  query?: z.input<typeof productListQuerySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = productListQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    const { cursor, limit, q, page, status, updatedAfter } = parsed.data
    return apiPage(storePath(storeId, "/products"), productSchema, {
      ...call,
      metaSchema: productListMetaSchema,
      query: {
        cursor,
        limit,
        q: q || undefined,
        page,
        status: status === "all" ? undefined : status,
        updatedAfter,
      },
    })
  })
}

export async function getProduct(
  storeId: string,
  productId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `${storePath(storeId)}/products/${requireUuid(productId, "Product id")}`,
      productSchema,
      call
    )
  )
}

export async function createProduct(
  storeId: string,
  input: z.input<typeof productBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = productBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/products"), productSchema, {
      method: "POST",
      body: parsed.data,
      idempotencyKey: keyFor(call),
      impersonationSessionId: call?.impersonationSessionId,
    })
  })
}

export async function updateProduct(
  storeId: string,
  productId: string,
  input: z.input<typeof productPatchSchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = productPatchSchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `${storePath(storeId)}/products/${requireUuid(productId, "Product id")}`,
      productSchema,
      { method: "PATCH", body: parsed.data, ...call }
    )
  })
}

export async function deleteProduct(
  storeId: string,
  productId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `${storePath(storeId)}/products/${requireUuid(productId, "Product id")}`,
      deletedRecordSchema,
      { method: "DELETE", ...call }
    )
  )
}

export async function postProductToChannel(
  storeId: string,
  productId: string,
  input?: z.input<typeof postToChannelBodySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = postToChannelBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `${storePath(storeId)}/products/${requireUuid(productId, "Product id")}/post-to-channel`,
      productSchema,
      { method: "POST", body: parsed.data ?? undefined, ...call }
    )
  })
}

export async function generateCaptions(
  storeId: string,
  productId: string,
  input: z.input<typeof captionOptionsSchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = captionOptionsSchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `${storePath(storeId)}/products/${requireUuid(productId, "Product id")}/captions/generate`,
      generatedCaptionsSchema,
      { method: "POST", body: parsed.data, ...call }
    )
  })
}

export async function saveCaptionDraft(
  storeId: string,
  productId: string,
  input: z.input<typeof saveCaptionDraftBodySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = saveCaptionDraftBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      `${storePath(storeId)}/products/${requireUuid(productId, "Product id")}/caption`,
      captionDraftSchema,
      { method: "PUT", body: parsed.data, ...call }
    )
  })
}

export async function deleteCaptionDraft(
  storeId: string,
  productId: string,
  call?: ApiCall
) {
  return settle(() =>
    apiData(
      `${storePath(storeId)}/products/${requireUuid(productId, "Product id")}/caption`,
      z.object({ deleted: z.boolean() }),
      { method: "DELETE", ...call }
    )
  )
}

export async function listStockAdjustments(
  storeId: string,
  query?: z.input<typeof stockAdjustmentListQuerySchema>,
  call?: ApiCall
) {
  return settle(() => {
    const parsed = stockAdjustmentListQuerySchema.safeParse(query ?? {})
    if (!parsed.success) invalidInput(parsed.error)
    const { cursor, page, limit } = parsed.data
    return apiPage(
      storePath(storeId, "/stock-adjustments"),
      stockAdjustmentLogSchema,
      {
        ...call,
        metaSchema: numberedPageMetaSchema,
        query: { cursor, page, limit },
      }
    )
  })
}

export async function adjustStock(
  storeId: string,
  input: z.input<typeof stockAdjustmentBodySchema> & ApiCall
) {
  return settle(async () => {
    const { idempotencyKey, impersonationSessionId, ...body } = input
    const parsed = stockAdjustmentBodySchema.safeParse(body)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(
      storePath(storeId, "/stock-adjustments"),
      stockAdjustmentSchema,
      {
        method: "POST",
        body: parsed.data,
        idempotencyKey: keyFor({ idempotencyKey }),
        impersonationSessionId,
      }
    )
  })
}

const uploadedMediaSchema = z.object({
  url: z.string().url(),
})

export async function uploadProductImage(
  storeId: string,
  input: z.input<typeof slipBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = slipBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    return apiData(storePath(storeId, "/media"), uploadedMediaSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}

export async function importDigitalKeys(
  storeId: string,
  variantId: string,
  input: z.input<typeof digitalKeysBulkBodySchema>,
  call?: ApiCall
) {
  return settle(async () => {
    const parsed = digitalKeysBulkBodySchema.safeParse(input)
    if (!parsed.success) invalidInput(parsed.error)
    const path = `${storePath(storeId)}/variants/${requireUuid(variantId, "Variant id")}/digital-keys/bulk`
    return apiData(path, digitalKeyImportSchema, {
      method: "POST",
      body: parsed.data,
      ...call,
    })
  })
}
