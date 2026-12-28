export type StorageLike = Pick<Storage, "getItem" | "setItem">

const VISITOR_KEY_STORAGE = "hangbong:visitor-key"

export function readQueryParam(
  query: Record<string, string | string[] | undefined>,
  key: string
): string | null {
  const raw = query[key]
  const value = Array.isArray(raw) ? raw[0] : raw
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

export function postTokenStorageKey(slug: string): string {
  return `hangbong:post-token:${slug.trim().toLowerCase()}`
}

export function postVisitSentStorageKey(slug: string, token: string): string {
  return `hangbong:post-visit:${slug.trim().toLowerCase()}:${token}`
}

function safeSessionStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null
  } catch {
    return null
  }
}

function safeLocalStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null
  } catch {
    return null
  }
}

/**
 * Resolves the post attribution token for this storefront session.
 * A `?post=<token>` query param updates sessionStorage for the store slug;
 * subsequent page loads without `?post=` reuse the stored token.
 */
export function resolveInitialPostToken(
  slug: string,
  queryToken: string | null | undefined,
  storage: StorageLike | null = safeSessionStorage()
): string | null {
  const key = postTokenStorageKey(slug)
  const trimmed = queryToken?.trim()
  if (trimmed) {
    try {
      storage?.setItem(key, trimmed)
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
    return trimmed
  }
  try {
    const stored = storage?.getItem(key)?.trim()
    return stored || null
  } catch {
    return null
  }
}

export function hasRecordedPostVisit(
  slug: string,
  token: string,
  storage: StorageLike | null = safeSessionStorage()
): boolean {
  try {
    return storage?.getItem(postVisitSentStorageKey(slug, token)) === "1"
  } catch {
    return false
  }
}

export function markPostVisitRecorded(
  slug: string,
  token: string,
  storage: StorageLike | null = safeSessionStorage()
): void {
  try {
    storage?.setItem(postVisitSentStorageKey(slug, token), "1")
  } catch {
    // Ignore storage errors.
  }
}

export function getOrCreateStorefrontVisitorKey(
  storage: StorageLike | null = safeLocalStorage() ?? safeSessionStorage()
): string {
  try {
    const existing = storage?.getItem(VISITOR_KEY_STORAGE)?.trim()
    if (existing) return existing
  } catch {
    // Fall through to generation.
  }
  const generated =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `v_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  try {
    storage?.setItem(VISITOR_KEY_STORAGE, generated)
  } catch {
    // Ignore storage errors.
  }
  return generated
}
