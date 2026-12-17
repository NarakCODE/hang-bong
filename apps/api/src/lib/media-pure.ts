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

export function isPrivateMediaKey(key: string): boolean {
  const normalized = key.trim().replace(/^\/+/, "")
  const safeKey = safeMediaKey(normalized)
  if (!safeKey) return false
  return safeKey === "private" || safeKey.startsWith("private/")
}

export function isRejectedPublicMediaKey(rawKey: string): boolean {
  const trimmed = rawKey.trim()
  if (!trimmed) return true
  let decoded = trimmed
  try {
    decoded = decodeURIComponent(trimmed)
  } catch {
    return true
  }
  const normalizedRaw = trimmed.replace(/^\/+/, "")
  const normalizedDecoded = decoded.replace(/^\/+/, "")
  if (
    !safeMediaKey(trimmed) ||
    !safeMediaKey(decoded) ||
    isPrivateMediaKey(trimmed) ||
    isPrivateMediaKey(decoded) ||
    isPrivateMediaKey(normalizedRaw) ||
    isPrivateMediaKey(normalizedDecoded)
  ) {
    return true
  }
  return (
    normalizedRaw.toLowerCase().includes("private/") ||
    normalizedDecoded.toLowerCase().includes("private/")
  )
}

export type R2ConfigInput = {
  endpoint?: string
  bucket?: string
  accessKeyId?: string
  secretAccessKey?: string
}

export type R2ConfigStatus =
  | { status: "enabled"; missing: [] }
  | { status: "disabled"; missing: string[] }
  | { status: "partial"; missing: string[] }

const R2_REQUIRED_FIELDS: Array<[keyof R2ConfigInput, string]> = [
  ["endpoint", "S3_ENDPOINT"],
  ["bucket", "S3_BUCKET"],
  ["accessKeyId", "S3_ACCESS_KEY_ID"],
  ["secretAccessKey", "S3_SECRET_ACCESS_KEY"],
]

export function getR2ConfigStatus(config: R2ConfigInput): R2ConfigStatus {
  const missing = R2_REQUIRED_FIELDS.filter(
    ([key]) => !config[key]?.trim()
  ).map(([, envName]) => envName)
  if (missing.length === 0) return { status: "enabled", missing: [] }
  if (missing.length === R2_REQUIRED_FIELDS.length) {
    return { status: "disabled", missing }
  }
  return { status: "partial", missing }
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

export function isStoreOwnedMediaKey(key: string, storeId: string): boolean {
  const safeKey = safeMediaKey(key)
  if (!safeKey || isRejectedPublicMediaKey(safeKey)) return false
  return safeKey.startsWith(`stores/${storeId}/`)
}

export function extractMediaKeyFromUrl(
  url: string | null,
  apiPublicUrl: string,
  s3PublicBaseUrl?: string
): string | null {
  if (!url) return null
  const trimmed = url.trim()
  if (!trimmed || isTelegramBotFileUrl(trimmed)) return null

  if (trimmed.startsWith("r2:")) {
    return safeMediaKey(trimmed.slice(3))
  }

  if (/^stores\/[0-9a-f-]+\//i.test(trimmed)) {
    const bare = trimmed.split(/[?#]/, 1)[0] ?? trimmed
    return safeMediaKey(bare)
  }

  const normalizedS3Base = s3PublicBaseUrl?.trim().replace(/\/+$/, "")
  if (normalizedS3Base && trimmed.startsWith(`${normalizedS3Base}/`)) {
    const rest = trimmed.slice(normalizedS3Base.length + 1).split(/[?#]/, 1)[0]
    if (!rest) return null
    try {
      return safeMediaKey(decodeURIComponent(rest))
    } catch {
      return safeMediaKey(rest)
    }
  }

  const mediaMatch = trimmed.match(/\/media\/([^?#]+)$/)
  if (
    !mediaMatch?.[1] ||
    !(
      trimmed.startsWith("/media/") ||
      trimmed.startsWith(`${apiPublicUrl.replace(/\/+$/, "")}/media/`) ||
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
