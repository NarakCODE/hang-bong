import { randomUUID } from "node:crypto"
import sharp from "sharp"
import { z } from "zod"

import {
  ERROR_CODES,
  categoryBodySchema,
  categoryPatchSchema,
  digitalKeysBulkBodySchema,
  productBodySchema,
  productListQuerySchema,
  productPatchSchema,
  slipBodySchema,
  stockAdjustmentBodySchema,
  stockAdjustmentListQuerySchema,
} from "@hangbong/contracts"

import type { ZodApp } from "../../types.js"
import { AppError } from "../../lib/errors.js"
import { resolveMediaUrl, uploadMedia } from "../../lib/media.js"
import { optionalIdempotency, requireIdempotency } from "../../middleware/idempotency.js"
import { requireUser } from "../../middleware/auth-merchant.js"
import { requireStoreAccess } from "../../middleware/rbac.js"

import {
  adjustStock,
  createCategory,
  createProduct,
  deleteCategory,
  deleteProduct,
  getProduct,
  importDigitalKeys,
  listCategories,
  listProducts,
  listStockAdjustments,
  publishProductToChannel,
  updateCategory,
  updateProduct,
} from "./service.js"

const idParams = z.object({
  storeId: z.uuid(),
  categoryId: z.uuid().optional(),
  productId: z.uuid().optional(),
  variantId: z.uuid().optional(),
})

export async function registerCatalogRoutes(app: ZodApp): Promise<void> {
  const read = [
    requireUser,
    requireStoreAccess("catalog:view", { isWrite: false }),
  ]
  const edit = [
    requireUser,
    requireStoreAccess("catalog:edit", { isWrite: true }),
  ]
  const stock = [
    requireUser,
    requireStoreAccess("inventory:adjust", { isWrite: true }),
  ]

  app.get(
    "/api/v1/stores/:storeId/categories",
    { preHandler: read, schema: { params: idParams.pick({ storeId: true }) } },
    async (request) => ({
      data: await listCategories(request.params.storeId),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/categories",
    {
      preHandler: [...edit, optionalIdempotency],
      schema: {
        params: idParams.pick({ storeId: true }),
        body: categoryBodySchema,
      },
    },
    async (request, reply) => {
      const row = await createCategory(request.params.storeId, request.body)
      return reply.code(201).send({ data: row })
    }
  )

  app.patch(
    "/api/v1/stores/:storeId/categories/:categoryId",
    {
      preHandler: edit,
      schema: {
        params: idParams
          .required({ categoryId: true })
          .pick({ storeId: true, categoryId: true }),
        body: categoryPatchSchema,
      },
    },
    async (request) => ({
      data: await updateCategory(
        request.params.storeId,
        request.params.categoryId,
        request.body
      ),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId/categories/:categoryId",
    {
      preHandler: edit,
      schema: {
        params: idParams
          .required({ categoryId: true })
          .pick({ storeId: true, categoryId: true }),
      },
    },
    async (request) => ({
      data: await deleteCategory(
        request.params.storeId,
        request.params.categoryId
      ),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/products",
    {
      preHandler: read,
      schema: {
        params: idParams.pick({ storeId: true }),
        querystring: productListQuerySchema,
      },
    },
    async (request) => listProducts(request.params.storeId, request.query)
  )

  app.post(
    "/api/v1/stores/:storeId/products",
    {
      preHandler: [...edit, optionalIdempotency],
      schema: {
        params: idParams.pick({ storeId: true }),
        body: productBodySchema,
      },
    },
    async (request, reply) => {
      const row = await createProduct(request.params.storeId, request.body)
      return reply.code(201).send({ data: row })
    }
  )

  app.get(
    "/api/v1/stores/:storeId/products/:productId",
    {
      preHandler: read,
      schema: {
        params: idParams
          .required({ productId: true })
          .pick({ storeId: true, productId: true }),
      },
    },
    async (request) => ({
      data: await getProduct(request.params.storeId, request.params.productId),
    })
  )

  app.patch(
    "/api/v1/stores/:storeId/products/:productId",
    {
      preHandler: edit,
      schema: {
        params: idParams
          .required({ productId: true })
          .pick({ storeId: true, productId: true }),
        body: productPatchSchema,
      },
    },
    async (request) => ({
      data: await updateProduct(
        request.params.storeId,
        request.params.productId,
        request.body
      ),
    })
  )

  app.delete(
    "/api/v1/stores/:storeId/products/:productId",
    {
      preHandler: edit,
      schema: {
        params: idParams
          .required({ productId: true })
          .pick({ storeId: true, productId: true }),
      },
    },
    async (request) => ({
      data: await deleteProduct(
        request.params.storeId,
        request.params.productId
      ),
    })
  )

  app.post(
    "/api/v1/stores/:storeId/products/:productId/post-to-channel",
    {
      preHandler: edit,
      schema: {
        params: idParams
          .required({ productId: true })
          .pick({ storeId: true, productId: true }),
      },
    },
    async (request) => ({
      data: await publishProductToChannel(
        request.params.storeId,
        request.params.productId
      ),
    })
  )

  app.get(
    "/api/v1/stores/:storeId/stock-adjustments",
    {
      preHandler: read,
      schema: {
        params: idParams.pick({ storeId: true }),
        querystring: stockAdjustmentListQuerySchema,
      },
    },
    async (request) =>
      listStockAdjustments(request.params.storeId, request.query)
  )

  app.post(
    "/api/v1/stores/:storeId/stock-adjustments",
    {
      preHandler: [...stock, requireIdempotency],
      schema: {
        params: idParams.pick({ storeId: true }),
        body: stockAdjustmentBodySchema,
      },
    },
    async (request, reply) => {
      const row = await adjustStock(
        request.params.storeId,
        request.auth!.userId,
        request.body
      )
      return reply.code(201).send({ data: row })
    }
  )

  app.post(
    "/api/v1/stores/:storeId/media",
    {
      preHandler: edit,
      schema: {
        params: idParams.pick({ storeId: true }),
        body: slipBodySchema,
      },
      bodyLimit: 8_000_000,
    },
    async (request, reply) => {
      const buffer = Buffer.from(request.body.imageBase64, "base64")
      if (buffer.length < 32) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          400,
          "Image file is empty"
        )
      }
      if (buffer.length > 5_000_000) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          400,
          "Image must be 5 MB or smaller"
        )
      }
      let keepPng = request.body.contentType === "image/png"
      try {
        const metadata = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata()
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
      const normalized = keepPng
        ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
        : await pipeline.jpeg({ quality: 86, mozjpeg: true }).toBuffer()
      const ext = keepPng ? "png" : "jpg"
      const outContentType = keepPng ? "image/png" : "image/jpeg"
      const key = `stores/${request.params.storeId}/products/${randomUUID()}.${ext}`
      const stored = await uploadMedia(key, normalized, outContentType)
      const url = (await resolveMediaUrl(stored)) ?? stored
      return reply.code(201).send({ data: { url } })
    }
  )

  app.post(
    "/api/v1/stores/:storeId/variants/:variantId/digital-keys/bulk",
    {
      preHandler: edit,
      schema: {
        params: idParams
          .required({ variantId: true })
          .pick({ storeId: true, variantId: true }),
        body: digitalKeysBulkBodySchema,
      },
      bodyLimit: 2_000_000,
    },
    async (request, reply) => {
      const row = await importDigitalKeys(
        request.params.storeId,
        request.params.variantId,
        request.body.keysText
      )
      return reply.code(201).send({ data: row })
    }
  )
}
