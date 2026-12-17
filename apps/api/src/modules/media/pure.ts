import {
  isRejectedPublicMediaKey,
  isStoreOwnedMediaKey,
} from "../../lib/media-pure.js"

export function sanitizeMediaFilename(
  raw: string | null | undefined,
  fallbackExt = "jpg"
): string {
  const base = (raw ?? "")
    .replaceAll("\\", "/")
    .split("/")
    .pop()
    ?.replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
  if (!base) return `image.${fallbackExt}`
  return base.slice(0, 120)
}

export type MediaQuotaCheckResult =
  | { allowed: true }
  | { allowed: false; reason: "storage_bytes" | "asset_count" }

export function checkMediaQuota(input: {
  usedBytes: number
  limitBytes: number
  assetCount: number
  maxAssets: number
  incomingBytes: number
}): MediaQuotaCheckResult {
  if (input.assetCount + 1 > input.maxAssets) {
    return { allowed: false, reason: "asset_count" }
  }
  if (input.usedBytes + Math.max(0, input.incomingBytes) > input.limitBytes) {
    return { allowed: false, reason: "storage_bytes" }
  }
  return { allowed: true }
}

export function countStoreMediaUsageByKey(input: {
  storeId: string
  products: ReadonlyArray<{
    imageUrl: string | null
    galleryUrlsJson: unknown
  }>
  storeLogoUrl: string | null
  broadcastPhotoUrls: readonly (string | null)[]
  extractKey: (url: string | null) => string | null
}): Map<string, number> {
  const counts = new Map<string, number>()
  const addKey = (key: string | null) => {
    if (!key || !isStoreOwnedMediaKey(key, input.storeId)) return
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  for (const product of input.products) {
    const productKeys = new Set<string>()
    const mainKey = input.extractKey(product.imageUrl)
    if (mainKey && isStoreOwnedMediaKey(mainKey, input.storeId)) {
      productKeys.add(mainKey)
    }
    if (Array.isArray(product.galleryUrlsJson)) {
      for (const entry of product.galleryUrlsJson) {
        if (typeof entry !== "string") continue
        const galleryKey = input.extractKey(entry)
        if (galleryKey && isStoreOwnedMediaKey(galleryKey, input.storeId)) {
          productKeys.add(galleryKey)
        }
      }
    }
    for (const key of productKeys) {
      addKey(key)
    }
  }

  addKey(input.extractKey(input.storeLogoUrl))

  for (const photoUrl of input.broadcastPhotoUrls) {
    addKey(input.extractKey(photoUrl))
  }

  return counts
}

function looksLikeHangBongMediaReference(url: string): boolean {
  const trimmed = url.trim()
  return (
    trimmed.startsWith("r2:") ||
    trimmed.startsWith("/media/") ||
    /^stores\/[0-9a-f-]+\//i.test(trimmed) ||
    /\/media\/stores\//i.test(trimmed) ||
    /\/stores\/[0-9a-f-]+\//i.test(trimmed)
  )
}

export function validateStoreProductMediaUrls(input: {
  storeId: string
  imageUrl?: string | null
  galleryUrls?: readonly string[]
  extractKey: (url: string | null) => string | null
}): { ok: true } | { ok: false; offendingUrl: string } {
  const urls: string[] = []
  if (input.imageUrl) urls.push(input.imageUrl)
  if (input.galleryUrls) urls.push(...input.galleryUrls)

  for (const rawUrl of urls) {
    const trimmed = rawUrl.trim()
    if (!trimmed) continue
    const key = input.extractKey(trimmed)
    if (key) {
      if (!isStoreOwnedMediaKey(key, input.storeId)) {
        return { ok: false, offendingUrl: trimmed }
      }
      continue
    }
    if (looksLikeHangBongMediaReference(trimmed)) {
      if (isRejectedPublicMediaKey(trimmed)) {
        return { ok: false, offendingUrl: trimmed }
      }
      const match = /stores\/([0-9a-f-]+)\//i.exec(trimmed)
      if (!match || match[1]?.toLowerCase() !== input.storeId.toLowerCase()) {
        return { ok: false, offendingUrl: trimmed }
      }
    }
  }

  return { ok: true }
}
