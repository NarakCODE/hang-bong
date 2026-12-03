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
    botId: null,
    botUsername: null,
    botTokenEncrypted: null,
    webhookSecretHash: null,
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
