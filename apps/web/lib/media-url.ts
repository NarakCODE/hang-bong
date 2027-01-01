import { isTelegramBotTokenUrl } from "@hangbong/contracts"

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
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
  if (hasControlChar(trimmed)) return null
  if (isTelegramBotTokenUrl(trimmed)) return null

  if (trimmed.startsWith("/api/media/")) {
    return trimmed
  }
  if (trimmed.startsWith("/media/")) {
    return `/api${trimmed}`
  }
  // Same-origin relative asset path (e.g. /logos/...); reject protocol-relative // and backslashes.
  if (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.includes("\\")
  ) {
    return trimmed
  }

  try {
    const parsed = new URL(trimmed)
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.pathname.startsWith("/media/")
    ) {
      return `/api${parsed.pathname}`
    }
    if (parsed.username || parsed.password) return null
    if (parsed.protocol === "https:") return trimmed
    return null
  } catch {
    return null
  }
}
