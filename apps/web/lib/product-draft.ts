import type { ProductVariant } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"

export const PRODUCT_DRAFT_VERSION = 1
export const PRODUCT_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000
const MAX_DRAFT_IMAGES = 10
const MAX_DRAFT_VARIANTS = 30

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">

export interface ProductVariantDraft {
  id: string
  isNew: boolean
  title: string
  sku: string
  priceInput: string
  lowStockThreshold: string
  barcode: string
  liveCode: string
  initialStock: string
  onHand: number
  reserved: number
}

export interface ProductFormDraft {
  version: number
  savedAt: number
  name: string
  nameKm: string
  categoryId: string | null
  description: string
  postToChannel: boolean
  hasMultiVariants: boolean
  imageUrl: string | null
  galleryUrls: string[]
  variantDrafts: ProductVariantDraft[]
}

export function getProductDraftStorageKey(
  storeId: string,
  productId?: string | null
): string {
  const scope = productId && productId.trim() ? productId : "new"
  return `hb:product-draft:${storeId}:${scope}`
}

const MAX_DRAFT_IMAGE_URL_LEN = 2000

function sanitizeDraftImageUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > MAX_DRAFT_IMAGE_URL_LEN) return null
  if (!toSafeMediaUrl(trimmed)) return null
  if (trimmed.startsWith("/api/media/") || trimmed.startsWith("/media/")) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === "https:" && !parsed.username && !parsed.password) {
      return trimmed
    }
  } catch {
    return null
  }
  return null
}

export function normalizeDraftImages(
  imageUrl?: string | null,
  galleryUrls?: readonly string[]
): { imageUrl: string | null; galleryUrls: string[] } {
  const seen = new Set<string>()
  const safe: string[] = []
  const candidates = [
    ...(imageUrl ? [imageUrl] : []),
    ...(galleryUrls ?? []),
  ]
  for (const raw of candidates) {
    if (typeof raw !== "string") continue
    const normalized = sanitizeDraftImageUrl(raw)
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    safe.push(normalized)
    if (safe.length >= MAX_DRAFT_IMAGES) break
  }
  return {
    imageUrl: safe[0] ?? null,
    galleryUrls: safe,
  }
}

export function buildProductFormDraft(input: {
  name: string
  nameKm: string
  categoryId: string | null
  description: string
  postToChannel: boolean
  hasMultiVariants: boolean
  images: readonly string[]
  variantDrafts: readonly ProductVariantDraft[]
  now?: number
}): ProductFormDraft {
  const { imageUrl, galleryUrls } = normalizeDraftImages(
    input.images[0] ?? null,
    input.images
  )
  return {
    version: PRODUCT_DRAFT_VERSION,
    savedAt: input.now ?? Date.now(),
    name: input.name,
    nameKm: input.nameKm,
    categoryId: input.categoryId,
    description: input.description,
    postToChannel: input.postToChannel,
    hasMultiVariants: input.hasMultiVariants,
    imageUrl,
    galleryUrls,
    variantDrafts: input.variantDrafts.slice(0, MAX_DRAFT_VARIANTS).map((v) => ({
      id: v.id,
      isNew: v.isNew,
      title: v.title,
      sku: v.sku,
      priceInput: v.priceInput,
      lowStockThreshold: v.lowStockThreshold,
      barcode: v.barcode,
      liveCode: v.liveCode,
      initialStock: v.initialStock,
      onHand: Number.isFinite(v.onHand) ? v.onHand : 0,
      reserved: Number.isFinite(v.reserved) ? v.reserved : 0,
    })),
  }
}

function resolveStorage(explicit?: StorageLike | null): StorageLike | null {
  if (explicit !== undefined) return explicit
  if (typeof window === "undefined") return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function parseVariantDraft(raw: unknown): ProductVariantDraft | null {
  if (!raw || typeof raw !== "object") return null
  const item = raw as Record<string, unknown>
  if (
    typeof item.id !== "string" ||
    !item.id ||
    typeof item.isNew !== "boolean" ||
    typeof item.title !== "string" ||
    typeof item.sku !== "string" ||
    typeof item.priceInput !== "string" ||
    typeof item.lowStockThreshold !== "string" ||
    typeof item.barcode !== "string" ||
    typeof item.liveCode !== "string" ||
    typeof item.initialStock !== "string"
  ) {
    return null
  }
  const onHand =
    typeof item.onHand === "number" && Number.isFinite(item.onHand)
      ? item.onHand
      : 0
  const reserved =
    typeof item.reserved === "number" && Number.isFinite(item.reserved)
      ? item.reserved
      : 0
  return {
    id: item.id,
    isNew: item.isNew,
    title: item.title,
    sku: item.sku,
    priceInput: item.priceInput,
    lowStockThreshold: item.lowStockThreshold,
    barcode: item.barcode,
    liveCode: item.liveCode,
    initialStock: item.initialStock,
    onHand,
    reserved,
  }
}

export function readProductDraft(
  key: string,
  options?: {
    storage?: StorageLike | null
    now?: number
    ttlMs?: number
  }
): ProductFormDraft | null {
  const storage = resolveStorage(options?.storage)
  if (!storage) return null
  let raw: string | null = null
  try {
    raw = storage.getItem(key)
  } catch {
    return null
  }
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.version !== PRODUCT_DRAFT_VERSION ||
      typeof parsed.savedAt !== "number" ||
      !Number.isFinite(parsed.savedAt)
    ) {
      clearProductDraft(key, { storage })
      return null
    }
    const now = options?.now ?? Date.now()
    const ttlMs = options?.ttlMs ?? PRODUCT_DRAFT_TTL_MS
    if (now - parsed.savedAt > ttlMs) {
      clearProductDraft(key, { storage })
      return null
    }
    if (
      typeof parsed.name !== "string" ||
      typeof parsed.nameKm !== "string" ||
      (parsed.categoryId !== null && typeof parsed.categoryId !== "string") ||
      typeof parsed.description !== "string" ||
      typeof parsed.postToChannel !== "boolean" ||
      typeof parsed.hasMultiVariants !== "boolean"
    ) {
      clearProductDraft(key, { storage })
      return null
    }
    const rawGallery = Array.isArray(parsed.galleryUrls)
      ? parsed.galleryUrls.filter((u): u is string => typeof u === "string")
      : []
    const rawImageUrl =
      typeof parsed.imageUrl === "string" ? parsed.imageUrl : null
    const { imageUrl, galleryUrls } = normalizeDraftImages(
      rawImageUrl,
      rawGallery
    )
    const variantDrafts = Array.isArray(parsed.variantDrafts)
      ? parsed.variantDrafts
          .map(parseVariantDraft)
          .filter((v): v is ProductVariantDraft => v !== null)
          .slice(0, MAX_DRAFT_VARIANTS)
      : []
    return {
      version: PRODUCT_DRAFT_VERSION,
      savedAt: parsed.savedAt,
      name: parsed.name,
      nameKm: parsed.nameKm,
      categoryId: parsed.categoryId,
      description: parsed.description,
      postToChannel: parsed.postToChannel,
      hasMultiVariants: parsed.hasMultiVariants,
      imageUrl,
      galleryUrls,
      variantDrafts,
    }
  } catch {
    clearProductDraft(key, { storage })
    return null
  }
}

export function writeProductDraft(
  key: string,
  draft: ProductFormDraft,
  options?: { storage?: StorageLike | null }
): boolean {
  const storage = resolveStorage(options?.storage)
  if (!storage) return false
  try {
    storage.setItem(key, JSON.stringify(draft))
    return true
  } catch {
    return false
  }
}

export function clearProductDraft(
  key: string,
  options?: { storage?: StorageLike | null }
): void {
  const storage = resolveStorage(options?.storage)
  if (!storage) return
  try {
    storage.removeItem(key)
  } catch {
    return
  }
}

export function reconcileEditDraftVariants(
  draftVariants: readonly ProductVariantDraft[],
  liveVariants: readonly ProductVariant[]
): ProductVariantDraft[] {
  const liveById = new Map(liveVariants.map((variant) => [variant.id, variant]))
  return draftVariants.map((draft) => {
    if (draft.isNew) return draft
    const live = liveById.get(draft.id)
    if (!live) {
      // Variant was deleted on the server while draft was offline; treat as new so saving does not drop it.
      return { ...draft, isNew: true }
    }
    return {
      ...draft,
      initialStock: String(live.onHand),
      onHand: live.onHand,
      reserved: live.reserved,
    }
  })
}

export function countRestoredExtraPhotos(
  draftImages: readonly string[],
  baselineImages: readonly string[]
): number {
  const baselineSet = new Set(baselineImages)
  let added = 0
  for (const url of draftImages) {
    if (!baselineSet.has(url)) added += 1
  }
  return added
}

export function formatDraftSavedTime(
  savedAt: number,
  now: number = Date.now()
): string {
  const diffMs = Math.max(0, now - savedAt)
  if (diffMs < 60_000) return "just now"
  const diffMins = Math.floor(diffMs / 60_000)
  if (diffMins < 60) return `${diffMins}m ago`
  const diffHours = Math.floor(diffMins / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const date = new Date(savedAt)
  if (Number.isNaN(date.getTime())) return "recently"
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}
