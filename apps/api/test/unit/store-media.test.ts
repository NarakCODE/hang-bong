import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  BYTES_PER_MB,
  PLAN_MEDIA_LIMITS,
  hasStorePermission,
  isAllowedProductImageUrl,
  listStoreMediaQuerySchema,
  productBodySchema,
  productPatchSchema,
  resolveStoreMediaLimits,
} from "@hangbong/contracts"

import {
  extractMediaKeyFromUrl,
  isStoreOwnedMediaKey,
} from "../../src/lib/media-pure.js"
import { buildProductUpdateValues } from "../../src/modules/catalog/patch.js"
import {
  checkMediaQuota,
  countStoreMediaUsageByKey,
  sanitizeMediaFilename,
  validateStoreProductMediaUrls,
} from "../../src/modules/media/pure.js"

const STORE_A = "11111111-1111-4111-8111-111111111111"
const STORE_B = "22222222-2222-4222-8222-222222222222"

describe("store-media library pure helpers and contracts", () => {
  it("resolves plan media limits with overridesJson precedence and enforces RBAC", () => {
    const free = resolveStoreMediaLimits({ plan: "free" })
    assert.equal(free.maxStorageMb, PLAN_MEDIA_LIMITS.free.maxStorageMb)
    assert.equal(free.limitBytes, 50 * BYTES_PER_MB)
    assert.equal(free.maxAssets, 150)

    const overridden = resolveStoreMediaLimits({
      plan: "free",
      planMaxStorageMb: 50,
      planMaxAssets: 150,
      overridesJson: { maxMediaStorageMb: 750, maxMediaAssets: 2500 },
    })
    assert.equal(overridden.maxStorageMb, 750)
    assert.equal(overridden.limitBytes, 750 * BYTES_PER_MB)
    assert.equal(overridden.maxAssets, 2500)

    assert.equal(hasStorePermission("owner", "media:delete"), true)
    assert.equal(hasStorePermission("manager", "media:delete"), true)
    assert.equal(hasStorePermission("catalog_editor", "media:delete"), false)
    assert.equal(hasStorePermission("cashier", "media:delete"), false)

    const query = listStoreMediaQuerySchema.parse({ filter: "unused", limit: "12" })
    assert.equal(query.filter, "unused")
    assert.equal(query.limit, 12)
    assert.equal(query.cursor, undefined)
  })

  it("enforces byte and asset count quotas accurately", () => {
    assert.deepEqual(
      checkMediaQuota({
        usedBytes: 100,
        limitBytes: 500,
        assetCount: 2,
        maxAssets: 10,
        incomingBytes: 400,
      }),
      { allowed: true }
    )
    assert.deepEqual(
      checkMediaQuota({
        usedBytes: 101,
        limitBytes: 500,
        assetCount: 2,
        maxAssets: 10,
        incomingBytes: 400,
      }),
      { allowed: false, reason: "storage_bytes" }
    )
    assert.deepEqual(
      checkMediaQuota({
        usedBytes: 100,
        limitBytes: 5000,
        assetCount: 10,
        maxAssets: 10,
        incomingBytes: 10,
      }),
      { allowed: false, reason: "asset_count" }
    )
  })

  it("extracts object keys across API, R2/S3 CDN, and bare keys, counts usage, and blocks cross-store/private keys", () => {
    const apiBase = "https://api.hangbong.app"
    const cdnBase = "https://cdn.hangbong.app"
    const extract = (url: string | null) =>
      extractMediaKeyFromUrl(url, apiBase, cdnBase)

    const keyA1 = `stores/${STORE_A}/products/a1.jpg`
    const keyA2 = `stores/${STORE_A}/products/a2.png`
    const keyB1 = `stores/${STORE_B}/products/b1.jpg`

    assert.equal(extract(`${apiBase}/media/${keyA1}`), keyA1)
    assert.equal(extract(`${cdnBase}/${keyA2}?v=1`), keyA2)
    assert.equal(extract(`r2:${keyA1}`), keyA1)
    assert.equal(isStoreOwnedMediaKey(keyA1, STORE_A), true)
    assert.equal(isStoreOwnedMediaKey(keyB1, STORE_A), false)
    assert.equal(isStoreOwnedMediaKey(`private/slips/s.jpg`, STORE_A), false)

    const usage = countStoreMediaUsageByKey({
      storeId: STORE_A,
      products: [
        {
          imageUrl: `${apiBase}/media/${keyA1}`,
          galleryUrlsJson: [`${cdnBase}/${keyA1}`, `${cdnBase}/${keyA2}`],
        },
        {
          imageUrl: `${cdnBase}/${keyA1}`,
          galleryUrlsJson: [],
        },
      ],
      storeLogoUrl: `${cdnBase}/${keyA2}`,
      broadcastPhotoUrls: [`${apiBase}/media/${keyA1}`, `${apiBase}/media/${keyB1}`],
      extractKey: extract,
    })

    // keyA1: 2 products (deduped per product) + 1 broadcast = 3
    assert.equal(usage.get(keyA1), 3)
    // keyA2: 1 product + 1 store logo = 2
    assert.equal(usage.get(keyA2), 2)
    // keyB1 belongs to another store and must be ignored
    assert.equal(usage.has(keyB1), false)

    assert.deepEqual(
      validateStoreProductMediaUrls({
        storeId: STORE_A,
        imageUrl: `${cdnBase}/${keyA1}`,
        galleryUrls: [`${apiBase}/media/${keyA2}`],
        extractKey: extract,
      }),
      { ok: true }
    )
    assert.equal(
      validateStoreProductMediaUrls({
        storeId: STORE_A,
        imageUrl: `${cdnBase}/${keyB1}`,
        extractKey: extract,
      }).ok,
      false
    )
    assert.equal(
      validateStoreProductMediaUrls({
        storeId: STORE_A,
        galleryUrls: [`${apiBase}/media/private/slips/leak.jpg`],
        extractKey: extract,
      }).ok,
      false
    )
  })

  it("preserves existing imageLabel when updating product images and sanitizes filenames", () => {
    const updated = buildProductUpdateValues(
      {
        name: "Iced Latte",
        nameKm: "ឡាតេទឹកកក",
        description: "Fresh coffee",
        categoryId: null,
        active: true,
        imageLabel: "Iced Latte",
        imageUrl: "https://cdn.hangbong.app/stores/s/products/old.jpg",
        galleryUrlsJson: ["https://cdn.hangbong.app/stores/s/products/old.jpg"],
      },
      {
        imageUrl: "https://cdn.hangbong.app/stores/s/products/new.jpg",
        galleryUrls: ["https://cdn.hangbong.app/stores/s/products/new.jpg"],
      }
    )
    assert.equal(updated.imageLabel, "Iced Latte")
    assert.equal(
      sanitizeMediaFilename("../../etc/passwd\\my photo.png", "png"),
      "my photo.png"
    )
    assert.equal(sanitizeMediaFilename("   ", "jpg"), "image.jpg")
  })

  it("validates external product image URLs as https-only while allowing local dev /media/ URLs", () => {
    assert.equal(isAllowedProductImageUrl("https://cdn.example.com/a.jpg"), true)
    assert.equal(
      isAllowedProductImageUrl("http://127.0.0.1:4000/media/stores/s/a.jpg"),
      true
    )
    assert.equal(
      isAllowedProductImageUrl("http://localhost:4000/media/stores/s/a.jpg"),
      true
    )
    assert.equal(isAllowedProductImageUrl("http://example.com/a.jpg"), false)
    assert.equal(isAllowedProductImageUrl("javascript:alert(1)"), false)
    assert.equal(
      isAllowedProductImageUrl("data:image/png;base64,AAAA"),
      false
    )
    assert.equal(
      isAllowedProductImageUrl("https://user:pass@cdn.example.com/a.jpg"),
      false
    )
    assert.equal(
      isAllowedProductImageUrl(
        "https://api.telegram.org/file/bot123456:ABCDefghijklmNOPqrstu/photos/1.jpg"
      ),
      false
    )
    assert.equal(
      isAllowedProductImageUrl(`https://cdn.example.com/${"a".repeat(2000)}`),
      false
    )

    const validBody = productBodySchema.safeParse({
      name: "Matcha",
      fulfillmentType: "physical",
      imageUrl: " https://cdn.example.com/matcha.jpg ",
      galleryUrls: ["https://cdn.example.com/matcha.jpg"],
      variants: [{ title: "Default", sku: "M-1", priceMinor: 350 }],
    })
    assert.equal(validBody.success, true)
    if (validBody.success) {
      assert.equal(validBody.data.imageUrl, "https://cdn.example.com/matcha.jpg")
    }

    assert.equal(
      productPatchSchema.safeParse({ imageUrl: "http://example.com/a.jpg" })
        .success,
      false
    )
    assert.equal(
      productPatchSchema.safeParse({
        galleryUrls: ["javascript:alert(1)"],
      }).success,
      false
    )
  })
})
