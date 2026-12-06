const TELEGRAM_BOT_TOKEN_URL_PATTERN =
  /(?:api\.telegram\.org\/file\/bot|\/file\/bot\d{5,}:|bot\d{5,}:[A-Za-z0-9_-]{15,})/i

/**
 * Detects any Telegram file URL or string embedding a Telegram bot token so
 * clients never render or request URLs that could leak a bot secret.
 */
function isTelegramBotTokenUrl(url: string): boolean {
  try {
    if (TELEGRAM_BOT_TOKEN_URL_PATTERN.test(decodeURIComponent(url))) {
      return true
    }
  } catch {
    // Malformed percent-encoding — still test the raw value below
  }
  return TELEGRAM_BOT_TOKEN_URL_PATTERN.test(url)
}

/**
 * Returns a browser-safe media URL or null when the URL is empty or unsafe.
 * Rewrites HangBong `/media/*` URLs to the same-origin `/api/media/*` proxy so
 * local/tunnel hosts (such as ngrok) never break browser <img> requests.
 */
export function toSafeMediaUrl(url?: string | null): string | null {
  const trimmed = url?.trim()
  if (!trimmed) return null
  if (trimmed.startsWith("r2:")) return null
  if (isTelegramBotTokenUrl(trimmed)) return null

  if (trimmed.startsWith("/api/media/")) {
    return trimmed
  }
  if (trimmed.startsWith("/media/")) {
    return `/api${trimmed}`
  }

  try {
    const parsed = new URL(trimmed)
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.pathname.startsWith("/media/")
    ) {
      return `/api${parsed.pathname}`
    }
  } catch {
    // Relative asset path (e.g. /logos/...)
  }

  return trimmed
}
