import { extractMediaKeyFromUrl, safeMediaKey } from "./media-pure.js"

export type OAuthProviderName = "google" | "telegram" | "facebook"

export type LinkedOAuthRow = {
  provider: OAuthProviderName
  avatarUrl: string | null
  email?: string | null
  username?: string | null
}

export type AvatarSource = "custom" | "google" | "telegram" | "facebook" | "none"

export type ResolvedUserProfileMedia = {
  avatarUrl: string | null
  googleAvatarUrl: string | null
  linkedProviders: OAuthProviderName[]
  avatarSource: AvatarSource
}

export function resolveSafeAvatarUrl(
  value: string | null | undefined,
  resolveStoredMedia: (stored: string | null) => string | null = (v) => v
): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (trimmed.startsWith("r2:") || trimmed.startsWith("/media/")) {
    return resolveStoredMedia(trimmed)
  }
  if (trimmed.startsWith("/api/media/users/")) {
    return resolveStoredMedia(`/media/${trimmed.slice("/api/media/".length)}`)
  }
  if (trimmed.startsWith("users/")) {
    const resolved = resolveStoredMedia(`r2:${trimmed}`)
    return resolved && !resolved.startsWith("r2:") ? resolved : `/media/${trimmed}`
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === "https:") return trimmed
    if (parsed.protocol === "http:") {
      if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") {
        return trimmed
      }
      if (/^\/media\/users\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(parsed.pathname)) {
        return parsed.pathname
      }
    }
    return null
  } catch {
    return null
  }
}

export function resolveUserProfileMedia(
  storedAvatarUrl: string | null | undefined,
  oauthRows: LinkedOAuthRow[],
  resolveStoredMedia: (stored: string | null) => string | null = (v) => v
): ResolvedUserProfileMedia {
  const linkedProviders = Array.from(new Set(oauthRows.map((row) => row.provider)))
  const googleRow = oauthRows.find((row) => row.provider === "google")
  const telegramRow = oauthRows.find((row) => row.provider === "telegram")
  const facebookRow = oauthRows.find((row) => row.provider === "facebook")
  const googleAvatarUrl = resolveSafeAvatarUrl(googleRow?.avatarUrl, resolveStoredMedia)
  const telegramAvatarUrl = resolveSafeAvatarUrl(telegramRow?.avatarUrl, resolveStoredMedia)
  const facebookAvatarUrl = resolveSafeAvatarUrl(facebookRow?.avatarUrl, resolveStoredMedia)

  if (storedAvatarUrl === "") {
    return {
      avatarUrl: null,
      googleAvatarUrl,
      linkedProviders,
      avatarSource: "none",
    }
  }

  if (storedAvatarUrl) {
    const customUrl = resolveSafeAvatarUrl(storedAvatarUrl, resolveStoredMedia)
    if (customUrl) {
      return {
        avatarUrl: customUrl,
        googleAvatarUrl,
        linkedProviders,
        avatarSource: "custom",
      }
    }
  }

  if (googleAvatarUrl) {
    return {
      avatarUrl: googleAvatarUrl,
      googleAvatarUrl,
      linkedProviders,
      avatarSource: "google",
    }
  }

  if (telegramAvatarUrl) {
    return {
      avatarUrl: telegramAvatarUrl,
      googleAvatarUrl,
      linkedProviders,
      avatarSource: "telegram",
    }
  }

  if (facebookAvatarUrl) {
    return {
      avatarUrl: facebookAvatarUrl,
      googleAvatarUrl,
      linkedProviders,
      avatarSource: "facebook",
    }
  }

  return {
    avatarUrl: null,
    googleAvatarUrl,
    linkedProviders,
    avatarSource: "none",
  }
}

export function normalizeProfileAvatarPatch(
  value: string | null | undefined,
  userId: string,
  oauthRows: LinkedOAuthRow[],
  config: { apiPublicUrl: string; s3PublicBaseUrl?: string }
): { ok: true; value: string | null | undefined } | { ok: false } {
  if (value === undefined) return { ok: true, value: undefined }
  if (value === null) return { ok: true, value: null }
  const trimmed = value.trim()
  if (trimmed === "") return { ok: true, value: "" }

  const userPrefix = `users/${userId}/`
  const extractedKey = extractMediaKeyFromUrl(trimmed, config.apiPublicUrl)
  if (extractedKey && extractedKey.startsWith(userPrefix)) {
    return { ok: true, value: trimmed }
  }

  if (config.s3PublicBaseUrl && trimmed.startsWith(`${config.s3PublicBaseUrl}/`)) {
    const key = safeMediaKey(trimmed.slice(config.s3PublicBaseUrl.length + 1))
    if (key && key.startsWith(userPrefix)) {
      return { ok: true, value: `r2:${key}` }
    }
  }

  const matchedOAuth = oauthRows.some(
    (row) => row.avatarUrl && row.avatarUrl.trim() === trimmed
  )
  if (matchedOAuth) {
    return { ok: true, value: trimmed }
  }

  return { ok: false }
}
