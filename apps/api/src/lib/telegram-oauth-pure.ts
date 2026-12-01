export type TelegramRedirectUriConfig = {
  telegramRedirectUri?: string
  miniAppBaseUrl: string
  corsOrigin: string
  nodeEnv: string
}

const ALLOWED_TELEGRAM_SCOPES = new Set([
  "openid",
  "profile",
  "phone",
  "telegram:bot_access",
])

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

export function parseTelegramRedirectUris(raw?: string): string[] {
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

export function buildAllowedTelegramRedirectUris(
  config: TelegramRedirectUriConfig
): Set<string> {
  const allowed = new Set<string>()

  for (const uri of parseTelegramRedirectUris(config.telegramRedirectUri)) {
    allowed.add(uri)
  }

  const miniAppOrigin = normalizeHttpUrl(config.miniAppBaseUrl)
  if (miniAppOrigin) {
    allowed.add(`${miniAppOrigin}/api/auth/telegram/callback`)
  }

  for (const raw of config.corsOrigin.split(",")) {
    const origin = normalizeHttpUrl(raw)
    if (origin) {
      allowed.add(`${origin}/api/auth/telegram/callback`)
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

export function resolveTelegramRedirectUriWithConfig(
  config: TelegramRedirectUriConfig,
  requested?: string
): { ok: true; redirectUri: string } | { ok: false; message: string } {
  const configuredUris = parseTelegramRedirectUris(config.telegramRedirectUri)
  const miniAppOrigin = normalizeHttpUrl(config.miniAppBaseUrl)
  const fallback =
    configuredUris[0] ??
    (miniAppOrigin ? `${miniAppOrigin}/api/auth/telegram/callback` : "")

  if (!requested) {
    return fallback
      ? { ok: true, redirectUri: fallback }
      : { ok: false, message: "Telegram OAuth redirect URI is not configured" }
  }

  const normalized = normalizeHttpUrl(requested)
  if (!normalized || !buildAllowedTelegramRedirectUris(config).has(normalized)) {
    return {
      ok: false,
      message: "Telegram OAuth redirect URI is not allowed",
    }
  }

  return { ok: true, redirectUri: normalized }
}

export function normalizeTelegramScopes(raw?: string): string {
  const trimmed = raw?.trim()
  if (!trimmed) return "openid profile"
  const seen = new Set<string>(["openid"])
  const result = ["openid"]
  for (const part of trimmed.split(/\s+/)) {
    if (ALLOWED_TELEGRAM_SCOPES.has(part) && !seen.has(part)) {
      seen.add(part)
      result.push(part)
    }
  }
  return result.join(" ")
}

function trimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

export function deriveTelegramDisplayName(input: {
  name?: unknown
  givenName?: unknown
  familyName?: unknown
  preferredUsername?: unknown
}): string {
  const fullName = trimmedString(input.name)
  if (fullName) {
    return fullName.slice(0, 80)
  }

  const parts = [
    trimmedString(input.givenName),
    trimmedString(input.familyName),
  ].filter(Boolean)
  if (parts.length > 0) {
    return parts.join(" ").slice(0, 80)
  }

  const username = trimmedString(input.preferredUsername).replace(/^@/, "")
  if (username) {
    return `@${username}`.slice(0, 80)
  }

  return "Telegram user"
}
