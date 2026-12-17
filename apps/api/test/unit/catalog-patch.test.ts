import assert from "node:assert/strict"
import { describe, it } from "node:test"
import Fastify from "fastify"
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod"

import { categoryPatchSchema, productPatchSchema } from "@hangbong/contracts"

import { buildProductUpdateValues } from "../../src/modules/catalog/patch.js"

const BASE_PRODUCT = {
  name: "Iced Pandan Latte",
  nameKm: "កាហ្វេតើយទឹកកក",
  description: "Signature cold pandan espresso",
  categoryId: "550e8400-e29b-41d4-a716-446655440000",
  active: true,
  imageLabel: "Pandan Latte Hero",
  imageUrl: "https://cdn.example.com/old.jpg",
  galleryUrlsJson: ["https://cdn.example.com/old.jpg"],
}

describe("catalog PATCH schema and imageLabel preservation", () => {
  it("keeps omitted fields undefined in productPatchSchema and categoryPatchSchema", () => {
    const imageOnly = productPatchSchema.parse({
      imageUrl: "https://cdn.example.com/new-1.jpg",
      galleryUrls: [
        "https://cdn.example.com/new-1.jpg",
        "https://cdn.example.com/new-2.jpg",
      ],
    })
    assert.equal(imageOnly.imageLabel, undefined)
    assert.equal(imageOnly.nameKm, undefined)
    assert.equal(imageOnly.description, undefined)
    assert.equal(imageOnly.active, undefined)
    assert.equal("imageLabel" in imageOnly, false)

    const toggleOnly = productPatchSchema.parse({ active: false })
    assert.deepEqual(toggleOnly, { active: false })

    const explicitClear = productPatchSchema.parse({ imageLabel: "" })
    assert.deepEqual(explicitClear, { imageLabel: "" })

    const catPatch = categoryPatchSchema.parse({ name: "Coffee" })
    assert.deepEqual(catPatch, { name: "Coffee" })
  })

  it("preserves existing imageLabel when omitted during image updates and applies explicit changes", () => {
    const parsedImageUpdate = productPatchSchema.parse({
      name: "Iced Pandan Latte",
      imageUrl: "https://cdn.example.com/upload-1.jpg",
      galleryUrls: [
        "https://cdn.example.com/upload-1.jpg",
        "https://cdn.example.com/upload-2.jpg",
      ],
    })
    const updated = buildProductUpdateValues(BASE_PRODUCT, parsedImageUpdate)
    assert.equal(updated.imageLabel, "Pandan Latte Hero")
    assert.equal(updated.nameKm, BASE_PRODUCT.nameKm)
    assert.equal(updated.description, BASE_PRODUCT.description)
    assert.equal(updated.active, true)
    assert.equal(updated.imageUrl, "https://cdn.example.com/upload-1.jpg")
    assert.deepEqual(updated.galleryUrlsJson, [
      "https://cdn.example.com/upload-1.jpg",
      "https://cdn.example.com/upload-2.jpg",
    ])

    const galleryOnly = buildProductUpdateValues(
      BASE_PRODUCT,
      productPatchSchema.parse({
        galleryUrls: ["https://cdn.example.com/cover.jpg"],
      })
    )
    assert.equal(galleryOnly.imageLabel, "Pandan Latte Hero")
    assert.equal(galleryOnly.imageUrl, "https://cdn.example.com/cover.jpg")

    const explicitLabel = buildProductUpdateValues(
      BASE_PRODUCT,
      productPatchSchema.parse({ imageLabel: "Updated Label" })
    )
    assert.equal(explicitLabel.imageLabel, "Updated Label")

    const clearedLabel = buildProductUpdateValues(
      BASE_PRODUCT,
      productPatchSchema.parse({ imageLabel: "" })
    )
    assert.equal(clearedLabel.imageLabel, "")
  })

  it("preserves imageLabel through Fastify Zod route body parsing when omitted", async () => {
    const app = Fastify().withTypeProvider<ZodTypeProvider>()
    app.setValidatorCompiler(validatorCompiler)
    app.setSerializerCompiler(serializerCompiler)
    app.patch(
      "/products/:productId",
      { schema: { body: productPatchSchema } },
      async (request) => buildProductUpdateValues(BASE_PRODUCT, request.body)
    )

    try {
      const res = await app.inject({
        method: "PATCH",
        url: "/products/prod-1",
        payload: {
          imageUrl: "https://cdn.example.com/new.jpg",
          galleryUrls: ["https://cdn.example.com/new.jpg"],
        },
      })
      assert.equal(res.statusCode, 200)
      const body = res.json() as ReturnType<typeof buildProductUpdateValues>
      assert.equal(body.imageLabel, "Pandan Latte Hero")
      assert.equal(body.imageUrl, "https://cdn.example.com/new.jpg")
      assert.equal(body.nameKm, BASE_PRODUCT.nameKm)
      assert.equal(body.description, BASE_PRODUCT.description)
      assert.equal(body.active, true)
    } finally {
      await app.close()
    }
  })
})
