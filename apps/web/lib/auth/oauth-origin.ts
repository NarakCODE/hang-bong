type HeaderReader = Pick<Headers, "get">

function firstHeaderValue(value: string | null): string | null {
  if (!value) return null
  const first = value.split(",")[0]?.trim()
  return first ? first : null
}

function parseOrigin(raw: string): string {
  try {
    const url = new URL(raw)
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return raw
    }
    return url.origin
  } catch {
    return raw
  }
}

function isValidHostHeader(rawHost: string | null): rawHost is string {
  return Boolean(
    rawHost && !/[\s/@\\?#]/.test(rawHost) && rawHost.length <= 253
  )
}

export function resolvePublicOrigin(
  headers: HeaderReader,
  fallbackOrigin: string,
  options?: { trustForwardedHeaders?: boolean }
): string {
  const fallback = parseOrigin(fallbackOrigin)
  const forwardedHost = firstHeaderValue(headers.get("x-forwarded-host"))
  const directHost = firstHeaderValue(headers.get("host"))
  const trustProxy =
    options?.trustForwardedHeaders ?? process.env.VERCEL === "1"

  const rawHost =
    trustProxy && isValidHostHeader(forwardedHost)
      ? forwardedHost
      : forwardedHost &&
          directHost &&
          forwardedHost.toLowerCase() === directHost.toLowerCase() &&
          isValidHostHeader(forwardedHost)
        ? forwardedHost
        : isValidHostHeader(directHost)
          ? directHost
          : null

  if (!rawHost) {
    return fallback
  }

  const forwardedProto = firstHeaderValue(
    headers.get("x-forwarded-proto")
  )?.toLowerCase()
  const protocol =
    (trustProxy || Boolean(headers.get("x-vercel-id"))) &&
    (forwardedProto === "https" || forwardedProto === "http")
      ? forwardedProto
      : fallback.startsWith("https://")
        ? "https"
        : "http"

  try {
    const parsed = new URL(`${protocol}://${rawHost}`)
    if (
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash ||
      !parsed.hostname
    ) {
      return fallback
    }
    return parsed.origin
  } catch {
    return fallback
  }
}

export function isHttpsOrigin(origin: string): boolean {
  return origin.startsWith("https://")
}
