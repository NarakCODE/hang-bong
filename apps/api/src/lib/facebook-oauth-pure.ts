import { createHmac } from "node:crypto"

export type FacebookRedirectUriConfig = {
  facebookRedirectUri?: string
  miniAppBaseUrl: string
  corsOrigin: string
  nodeEnv: string
}

const ALLOWED_FACEBOOK_SCOPES = new Set(["public_profile", "email"])

function normalizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, "")
  if (!trimmed || /\s/.test(trimmed)) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null
    }
    if (parsed.username || parsed.password) {
      return null
    }
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`
  } catch {
    return null
  }
}

export function parseFacebookRedirectUris(raw?: string): string[] {
  if (!raw) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const part of raw.split(",")) {
    const normalized = normalizeHttpUrl(part)
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized)
      result.push(normalized)
    }
  }
  return result
}

function expandLoopbackVariants(uri: string): string[] {
  try {
    const parsed = new URL(uri)
    if (parsed.protocol !== "http:") return [uri]
    if (parsed.hostname === "localhost") {
      const alt = new URL(uri)
      alt.hostname = "127.0.0.1"
      return [uri, alt.toString().replace(/\/+$/, "")]
    }
    if (parsed.hostname === "127.0.0.1") {
      const alt = new URL(uri)
      alt.hostname = "localhost"
      return [uri, alt.toString().replace(/\/+$/, "")]
    }
    return [uri]
  } catch {
    return [uri]
  }
}

export function buildAllowedFacebookRedirectUris(
  config: FacebookRedirectUriConfig
): Set<string> {
  const allowed = new Set<string>()

  for (const uri of parseFacebookRedirectUris(config.facebookRedirectUri)) {
    allowed.add(uri)
  }

  const miniAppOrigin = normalizeHttpUrl(config.miniAppBaseUrl)
  if (miniAppOrigin) {
    allowed.add(`${miniAppOrigin}/api/auth/facebook/callback`)
  }

  for (const raw of config.corsOrigin.split(",")) {
    const origin = normalizeHttpUrl(raw)
    if (origin) {
      allowed.add(`${origin}/api/auth/facebook/callback`)
    }
  }

  if (config.nodeEnv !== "production") {
    for (const uri of Array.from(allowed)) {
      for (const variant of expandLoopbackVariants(uri)) {
        allowed.add(variant)
      }
    }
  }

  return allowed
}

export function resolveFacebookRedirectUriWithConfig(
  config: FacebookRedirectUriConfig,
  requested?: string
): { ok: true; redirectUri: string } | { ok: false; message: string } {
  const configuredUris = parseFacebookRedirectUris(config.facebookRedirectUri)
  const miniAppOrigin = normalizeHttpUrl(config.miniAppBaseUrl)
  const fallback =
    configuredUris[0] ??
    (miniAppOrigin ? `${miniAppOrigin}/api/auth/facebook/callback` : "")

  if (!requested) {
    return fallback
      ? { ok: true, redirectUri: fallback }
      : { ok: false, message: "Facebook OAuth redirect URI is not configured" }
  }

  const normalized = normalizeHttpUrl(requested)
  if (!normalized || !buildAllowedFacebookRedirectUris(config).has(normalized)) {
    return {
      ok: false,
      message: "Facebook OAuth redirect URI is not allowed",
    }
  }

  return { ok: true, redirectUri: normalized }
}

export function normalizeFacebookScopes(raw?: string): string {
  const trimmed = raw?.trim()
  if (!trimmed) return "public_profile,email"
  const seen = new Set<string>(["public_profile"])
  const result = ["public_profile"]
  for (const part of trimmed.split(/[\s,]+/)) {
    if (ALLOWED_FACEBOOK_SCOPES.has(part) && !seen.has(part)) {
      seen.add(part)
      result.push(part)
    }
  }
  return result.join(",")
}

function trimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

export function normalizeFacebookEmail(value: unknown): string | null {
  const trimmed = trimmedString(value).toLowerCase()
  if (!trimmed || trimmed.length > 254 || /\s/.test(trimmed)) return null
  const at = trimmed.indexOf("@")
  if (at <= 0 || at !== trimmed.lastIndexOf("@")) return null
  const local = trimmed.slice(0, at)
  const domain = trimmed.slice(at + 1)
  if (!local || !domain) return null
  return trimmed
}

export function deriveFacebookDisplayName(input: {
  name?: unknown
  firstName?: unknown
  lastName?: unknown
  email?: unknown
}): string {
  const fullName = trimmedString(input.name)
  if (fullName) {
    return fullName.slice(0, 80)
  }

  const parts = [
    trimmedString(input.firstName),
    trimmedString(input.lastName),
  ].filter(Boolean)
  if (parts.length > 0) {
    return parts.join(" ").slice(0, 80)
  }

  const normalizedEmail = normalizeFacebookEmail(input.email)
  if (normalizedEmail) {
    const local = normalizedEmail.slice(0, normalizedEmail.indexOf("@"))
    if (local) return local.slice(0, 80)
  }

  return "Facebook user"
}

export function extractFacebookPictureUrl(picture: unknown): string | null {
  if (!picture || typeof picture !== "object" || !("data" in picture)) {
    return null
  }
  const data = (picture as { data?: unknown }).data
  if (!data || typeof data !== "object") return null
  const record = data as { url?: unknown; is_silhouette?: unknown }
  if (record.is_silhouette === true) return null
  const rawUrl = trimmedString(record.url)
  if (!rawUrl || rawUrl.length > 2048) return null
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== "https:") return null
    return rawUrl
  } catch {
    return null
  }
}

export function computeFacebookAppSecretProof(
  accessToken: string,
  appSecret: string
): string {
  return createHmac("sha256", appSecret).update(accessToken).digest("hex")
}
