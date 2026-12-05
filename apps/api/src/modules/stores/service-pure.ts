export const STORE_CACHE_INVALIDATE_CHANNEL = "cache:store:invalidate"

export function shouldSyncTelegramOnSlugChange(
  previousSlug: string,
  nextSlug?: string
): boolean {
  return nextSlug !== undefined && nextSlug !== previousSlug
}

export function buildSoftDeletedStorePatch(
  now: Date = new Date(),
  actorUserId?: string | null
) {
  return {
    deletedAt: now,
    deletedByUserId: actorUserId ?? null,
    updatedAt: now,
  } as const
}

export function parseStoreCacheInvalidationMessage(
  raw: string
): { storeId: string; slug?: string } | null {
  try {
    const parsed = JSON.parse(raw) as { storeId?: unknown; slug?: unknown }
    if (typeof parsed.storeId !== "string" || parsed.storeId.length === 0) {
      return null
    }
    return {
      storeId: parsed.storeId,
      ...(typeof parsed.slug === "string" && parsed.slug.length > 0
        ? { slug: parsed.slug }
        : {}),
    }
  } catch {
    return null
  }
}

export function publicCatalogCacheKey(storeId: string): string {
  return `catalog:public:${storeId}`
}

export function deriveStoreSlugBase(
  name: string,
  reservedSlugs: ReadonlySet<string>
): string {
  const cleaned = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "")
  const base = cleaned.length >= 2 ? cleaned : "store"
  return reservedSlugs.has(base) ? `${base.slice(0, 34)}-shop` : base
}
