export type GoogleRedirectUriConfig = {
  googleRedirectUri?: string
  miniAppBaseUrl: string
  corsOrigin: string
  nodeEnv: string
}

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

export function parseGoogleRedirectUris(raw?: string): string[] {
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

export function buildAllowedGoogleRedirectUris(
  config: GoogleRedirectUriConfig
): Set<string> {
  const allowed = new Set<string>()

  for (const uri of parseGoogleRedirectUris(config.googleRedirectUri)) {
    allowed.add(uri)
  }

  const miniAppOrigin = normalizeHttpUrl(config.miniAppBaseUrl)
  if (miniAppOrigin) {
    allowed.add(`${miniAppOrigin}/api/auth/google/callback`)
  }

  for (const raw of config.corsOrigin.split(",")) {
    const origin = normalizeHttpUrl(raw)
    if (origin) {
      allowed.add(`${origin}/api/auth/google/callback`)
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

export function resolveGoogleRedirectUriWithConfig(
  config: GoogleRedirectUriConfig,
  requested?: string
): { ok: true; redirectUri: string } | { ok: false; message: string } {
  const configuredUris = parseGoogleRedirectUris(config.googleRedirectUri)
  const miniAppOrigin = normalizeHttpUrl(config.miniAppBaseUrl)
  const fallback =
    configuredUris[0] ??
    (miniAppOrigin ? `${miniAppOrigin}/api/auth/google/callback` : "")

  if (!requested) {
    return fallback
      ? { ok: true, redirectUri: fallback }
      : { ok: false, message: "Google OAuth redirect URI is not configured" }
  }

  const normalized = normalizeHttpUrl(requested)
  if (!normalized || !buildAllowedGoogleRedirectUris(config).has(normalized)) {
    return {
      ok: false,
      message: "Google OAuth redirect URI is not allowed",
    }
  }

  return { ok: true, redirectUri: normalized }
}
