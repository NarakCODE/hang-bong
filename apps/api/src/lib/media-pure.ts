import { isTelegramBotFileUrl } from "./telegram-redact.js"

const EXT_CONTENT_TYPES: Record<string, string> = {
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
}

export function inferContentType(key: string): string {
  const ext = key.split(".").pop()?.toLowerCase() ?? ""
  return EXT_CONTENT_TYPES[ext] ?? "image/jpeg"
}

export function safeMediaKey(key: string): string | null {
  const trimmed = key.trim()
  if (
    !trimmed ||
    trimmed.startsWith("/") ||
    trimmed.includes("..") ||
    trimmed.includes("\\") ||
    trimmed.includes("\0")
  ) {
    return null
  }
  return trimmed
}

export function resolveMediaUrlWithConfig(
  stored: string | null,
  config: { apiPublicUrl: string; s3PublicBaseUrl?: string }
): string | null {
  if (!stored) return null
  if (isTelegramBotFileUrl(stored)) return null
  if (!stored.startsWith("r2:")) return stored
  const key = safeMediaKey(stored.slice(3))
  if (!key) return null
  return config.s3PublicBaseUrl
    ? `${config.s3PublicBaseUrl}/${key}`
    : `${config.apiPublicUrl}/media/${key}`
}

export function extractMediaKeyFromUrl(
  url: string | null,
  apiPublicUrl: string
): string | null {
  if (!url) return null
  const trimmed = url.trim()
  if (!trimmed || isTelegramBotFileUrl(trimmed)) return null

  if (trimmed.startsWith("r2:")) {
    return safeMediaKey(trimmed.slice(3))
  }

  const mediaMatch = trimmed.match(/\/media\/([^?#]+)$/)
  if (
    !mediaMatch?.[1] ||
    !(
      trimmed.startsWith("/media/") ||
      trimmed.startsWith(`${apiPublicUrl}/media/`) ||
      trimmed.startsWith("http://localhost:") ||
      trimmed.startsWith("http://127.0.0.1:") ||
      /^https:\/\/[^/]+\.ngrok(?:-free)?\.app\/media\//i.test(trimmed)
    )
  ) {
    return null
  }
  let key: string
  try {
    key = decodeURIComponent(mediaMatch[1])
  } catch {
    key = mediaMatch[1]
  }
  return safeMediaKey(key)
}
