import { createHash, createHmac, randomUUID } from "node:crypto"

import { loadRootEnv } from "@/lib/load-root-env"

export const SIGNED_GEO_HEADER_NAME = "x-hangbong-client-geo"

const UNKNOWN_COUNTRY_CODES = new Set(["XX", "T1", "ZZ"])
const COUNTRY_PROXY_HEADERS = [
  "x-vercel-ip-country",
  "cf-ipcountry",
  "x-country-code",
] as const

export function normalizeGeoCountryCode(
  value: string | null | undefined
): string | null {
  if (!value) return null
  const upper = value.trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(upper) || UNKNOWN_COUNTRY_CODES.has(upper)) {
    return null
  }
  return upper
}

function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null
  const trimmed = ip.trim()
  if (!trimmed) return null
  return createHash("sha256").update(trimmed).digest("hex").slice(0, 16)
}

function resolveSigningSecret(): string | null {
  if (process.env.NODE_ENV !== "test") {
    loadRootEnv()
  }
  const explicit = process.env.GEO_FORWARD_SECRET?.trim()
  if (explicit && explicit.length > 0) return explicit
  const jwtSecret = process.env.JWT_SECRET?.trim()
  if (!jwtSecret) return null
  return createHmac("sha256", jwtSecret)
    .update("hangbong:geo-forward:v1")
    .digest("hex")
}

function extractClientIp(requestHeaders: Headers): string | null {
  const forwarded = requestHeaders.get("x-forwarded-for")
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim()
    if (first) return first
  }
  const realIp = requestHeaders.get("x-real-ip")?.trim()
  return realIp || null
}

function detectProxyCountry(requestHeaders: Headers): {
  countryCode: string | null
  source: string
} {
  for (const headerName of COUNTRY_PROXY_HEADERS) {
    const raw = requestHeaders.get(headerName)
    if (!raw) continue
    const normalized = normalizeGeoCountryCode(raw)
    if (normalized) {
      return { countryCode: normalized, source: headerName }
    }
  }
  return { countryCode: null, source: "none" }
}

/**
 * Signs proxy-resolved geolocation context with HMAC-SHA256, issued-at timestamp,
 * and a single-use nonce so Fastify can verify origin and block spoofing/replays.
 */
export function buildSignedClientGeoHeader(
  requestHeaders: Headers
): string | null {
  const secret = resolveSigningSecret()
  if (!secret) return null

  const detected = detectProxyCountry(requestHeaders)
  const payload = {
    v: 1,
    cc: detected.countryCode,
    src: detected.source,
    iph: hashIp(extractClientIp(requestHeaders)),
    iat: Math.floor(Date.now() / 1000),
    jti: randomUUID(),
  }

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  )
  const signature = createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url")
  return `${encoded}.${signature}`
}
