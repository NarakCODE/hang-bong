import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

import {
  PRODUCT_DRAFT_TTL_MS,
  buildProductFormDraft,
  clearProductDraft,
  countRestoredExtraPhotos,
  getProductDraftStorageKey,
  readProductDraft,
  reconcileEditDraftVariants,
  writeProductDraft,
  type ProductVariantDraft,
  type StorageLike,
} from "@/lib/product-draft"
import {
  registerNavigationGuard,
  requestGuardedNavigation,
} from "@/lib/unsaved-navigation-guard"

const testDir = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(testDir, "../../..")

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>()
  return {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value)
    },
    removeItem: (key) => {
      store.delete(key)
    },
  }
}

const SAMPLE_VARIANT: ProductVariantDraft = {
  id: "var-1",
  isNew: false,
  title: "Regular",
  sku: "HB-1001",
  priceInput: "4.50",
  lowStockThreshold: "5",
  barcode: "8850123456789",
  liveCode: "A01",
  initialStock: "10",
  onHand: 10,
  reserved: 1,
}

test("product draft storage key matches hb:product-draft:${storeId}:${productId ?? new}", () => {
  assert.equal(
    getProductDraftStorageKey("store-1"),
    "hb:product-draft:store-1:new"
  )
  assert.equal(
    getProductDraftStorageKey("store-1", null),
    "hb:product-draft:store-1:new"
  )
  assert.equal(
    getProductDraftStorageKey("store-1", "prod-42"),
    "hb:product-draft:store-1:prod-42"
  )
})

test("product draft persists uploaded images, sanitizes URLs, rehydrates, expires, and clears", () => {
  const storage = createMemoryStorage()
  const key = getProductDraftStorageKey("store-1", "prod-42")
  const now = 1_700_000_000_000

  const draft = buildProductFormDraft({
    name: "Iced Pandan Latte",
    nameKm: "កាហ្វេតើយទឹកកក",
    categoryId: "cat-1",
    description: "Cold brew with pandan cream",
    postToChannel: true,
    hasMultiVariants: false,
    images: [
      "https://cdn.example.com/photo-1.jpg",
      "https://cdn.example.com/photo-2.jpg",
      "https://cdn.example.com/photo-1.jpg",
      "javascript:alert(1)",
    ],
    variantDrafts: [SAMPLE_VARIANT],
    now,
  })

  assert.equal(draft.imageUrl, "https://cdn.example.com/photo-1.jpg")
  assert.deepEqual(draft.galleryUrls, [
    "https://cdn.example.com/photo-1.jpg",
    "https://cdn.example.com/photo-2.jpg",
  ])

  assert.equal(writeProductDraft(key, draft, { storage }), true)
  const restored = readProductDraft(key, { storage, now: now + 60_000 })
  assert.ok(restored)
  assert.equal(restored.name, "Iced Pandan Latte")
  assert.equal(restored.imageUrl, "https://cdn.example.com/photo-1.jpg")
  assert.deepEqual(restored.galleryUrls, [
    "https://cdn.example.com/photo-1.jpg",
    "https://cdn.example.com/photo-2.jpg",
  ])
  assert.equal(
    countRestoredExtraPhotos(restored.galleryUrls, [
      "https://cdn.example.com/photo-1.jpg",
    ]),
    1
  )

  // Clearing on save or discard removes the stored draft.
  clearProductDraft(key, { storage })
  assert.equal(readProductDraft(key, { storage, now: now + 60_000 }), null)
  assert.equal(storage.store.has(key), false)

  // Expired drafts past TTL are ignored and purged from storage.
  writeProductDraft(key, draft, { storage })
  assert.equal(
    readProductDraft(key, {
      storage,
      now: now + PRODUCT_DRAFT_TTL_MS + 1,
    }),
    null
  )
  assert.equal(storage.store.has(key), false)

  // Corrupt JSON is ignored and purged.
  storage.setItem(key, "{not-valid-json")
  assert.equal(readProductDraft(key, { storage, now }), null)
  assert.equal(storage.store.has(key), false)
})

test("reconcileEditDraftVariants refreshes live server stock and marks server-deleted variants as new", () => {
  const reconciled = reconcileEditDraftVariants(
    [
      SAMPLE_VARIANT,
      { ...SAMPLE_VARIANT, id: "var-deleted", title: "Large" },
      { ...SAMPLE_VARIANT, id: "new-1", isNew: true, title: "XL" },
    ],
    [
      {
        id: "var-1",
        title: "Old Title",
        sku: "HB-1001",
        priceMinor: 400,
        onHand: 42,
        reserved: 3,
        lowStockThreshold: 5,
      },
    ]
  )

  assert.equal(reconciled[0]?.title, "Regular")
  assert.equal(reconciled[0]?.isNew, false)
  assert.equal(reconciled[0]?.onHand, 42)
  assert.equal(reconciled[0]?.reserved, 3)
  assert.equal(reconciled[1]?.isNew, true)
  assert.equal(reconciled[2]?.isNew, true)
})

test("navigation guard blocks in-app navigation when registered and allows once confirmed or unregistered", () => {
  let proceeded = 0
  let capturedProceed: (() => void) | null = null
  const unregister = registerNavigationGuard((_href, proceed) => {
    capturedProceed = proceed
    return true
  })

  try {
    const allowed = requestGuardedNavigation(
      "/dashboard/products",
      () => {
        proceeded += 1
      },
      "https://app.hangbong.test/dashboard/products/new"
    )
    assert.equal(allowed, false)
    assert.equal(proceeded, 0)
    assert.ok(capturedProceed)

    // Same-URL navigation bypasses the guard.
    const sameUrl = requestGuardedNavigation(
      "/dashboard/products/new",
      () => {
        proceeded += 1
      },
      "https://app.hangbong.test/dashboard/products/new"
    )
    assert.equal(sameUrl, true)
    assert.equal(proceeded, 1)

    ;(capturedProceed as () => void)()
    assert.equal(proceeded, 2)
  } finally {
    unregister()
  }

  // After unregistering, navigation proceeds immediately.
  const afterUnregister = requestGuardedNavigation(
    "/dashboard/products",
    () => {
      proceeded += 1
    },
    "https://app.hangbong.test/dashboard/products/new"
  )
  assert.equal(afterUnregister, true)
  assert.equal(proceeded, 3)
})

test("ProductFormPage wires draft banner, immediate image persistence, beforeunload, and router guard", () => {
  const src = fs.readFileSync(
    path.join(repoRoot, "apps/web/components/dashboard/product-form-page.tsx"),
    "utf8"
  )
  assert.match(src, /getProductDraftStorageKey\(/)
  assert.match(src, /persistDraftNow\(\{\s*images:\s*nextImages\s*\}\)/)
  assert.match(src, /Discard draft/)
  assert.match(src, /Restored unsaved draft/)
  assert.match(src, /Leave without saving\?/)
  assert.match(src, /window\.addEventListener\("beforeunload"/)
  assert.match(src, /window\.addEventListener\("popstate"/)
  assert.match(src, /registerNavigationGuard\(/)
})
