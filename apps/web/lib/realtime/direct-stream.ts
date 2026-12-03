export function normalizeDirectSseOrigin(
  raw: string | undefined
): string | null {
  const trimmed = raw?.trim()
  if (!trimmed) return null
  try {
    const url = new URL(trimmed)
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return null
    }
    return `${url.protocol}//${url.host}`
  } catch {
    return null
  }
}

export function resolveServerDirectSseOrigin(): string | null {
  if (
    process.env.INBOX_MOCK === "true" &&
    process.env.NODE_ENV !== "production"
  ) {
    return null
  }

  const explicit = normalizeDirectSseOrigin(process.env.NEXT_PUBLIC_SSE_ORIGIN)
  if (explicit) return explicit

  if (process.env.NODE_ENV !== "production") {
    return null
  }

  const fallback = normalizeDirectSseOrigin(process.env.API_PUBLIC_URL)
  if (!fallback) return null
  const host = new URL(fallback).hostname.toLowerCase()
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return null
  }
  return fallback
}
