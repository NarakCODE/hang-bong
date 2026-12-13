export const DEFAULT_APP_URL = "http://localhost:3000"

export function normalizeHttpOrigin(
  raw: string | undefined
): string | null {
  const trimmed = raw?.trim()
  if (!trimmed || /\s/.test(trimmed)) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null
    }
    if (parsed.username || parsed.password) return null
    return parsed.origin
  } catch {
    return null
  }
}

export function normalizeVercelHostOrigin(
  host: string | undefined
): string | null {
  const trimmed = host?.trim()
  if (!trimmed) return null
  const candidate =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`
  return normalizeHttpOrigin(candidate)
}

export function resolveClientAppOrigin(): string {
  return (
    normalizeHttpOrigin(process.env.NEXT_PUBLIC_APP_URL) ??
    normalizeHttpOrigin(process.env.NEXT_PUBLIC_SITE_URL) ??
    (process.env.NEXT_PUBLIC_VERCEL_ENV === "preview"
      ? normalizeVercelHostOrigin(process.env.NEXT_PUBLIC_VERCEL_URL)
      : null) ??
    normalizeVercelHostOrigin(
      process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL
    ) ??
    normalizeVercelHostOrigin(process.env.NEXT_PUBLIC_VERCEL_URL) ??
    DEFAULT_APP_URL
  )
}

export function resolveServerAppOrigin(): string {
  return (
    normalizeHttpOrigin(process.env.NEXT_PUBLIC_APP_URL) ??
    normalizeHttpOrigin(process.env.NEXT_PUBLIC_SITE_URL) ??
    normalizeHttpOrigin(process.env.APP_URL) ??
    normalizeHttpOrigin(process.env.MINI_APP_BASE_URL) ??
    (process.env.VERCEL_ENV === "preview"
      ? normalizeVercelHostOrigin(process.env.VERCEL_URL)
      : null) ??
    normalizeVercelHostOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) ??
    normalizeVercelHostOrigin(process.env.VERCEL_URL) ??
    DEFAULT_APP_URL
  )
}

export function resolveAppHost(origin = resolveClientAppOrigin()): string {
  try {
    return new URL(origin).host
  } catch {
    return new URL(DEFAULT_APP_URL).host
  }
}

export function resolveStorefrontUrlPrefix(
  origin = resolveClientAppOrigin()
): string {
  return `${resolveAppHost(origin)}/s/`
}
