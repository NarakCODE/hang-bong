import {
  createHash,
  createPublicKey,
  randomBytes,
  timingSafeEqual,
  verify as verifySignature,
  type JsonWebKey as CryptoJsonWebKey,
} from "node:crypto"

import { ERROR_CODES } from "@hangbong/contracts"

import { env } from "../env.js"
import { AppError } from "./errors.js"

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
const GOOGLE_JWKS_ENDPOINT = "https://www.googleapis.com/oauth2/v3/certs"
const GOOGLE_ISSUERS = new Set([
  "https://accounts.google.com",
  "accounts.google.com",
])
const CLOCK_SKEW_SECONDS = 60

type GoogleJwk = CryptoJsonWebKey & {
  kid?: string
  kty?: string
  alg?: string
  use?: string
}

type JwksCache = {
  keys: Map<string, GoogleJwk>
  expiresAt: number
}

let jwksCache: JwksCache | null = null

export type GoogleProfile = {
  sub: string
  email: string
  name: string
  picture: string | null
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
}

function allowedRedirectUris(): Set<string> {
  const allowed = new Set<string>()
  if (env.GOOGLE_REDIRECT_URI) {
    allowed.add(env.GOOGLE_REDIRECT_URI)
  }
  allowed.add(`${env.MINI_APP_BASE_URL}/api/auth/google/callback`)
  for (const raw of env.CORS_ORIGIN.split(",")) {
    const origin = raw.trim().replace(/\/$/, "")
    if (origin) {
      allowed.add(`${origin}/api/auth/google/callback`)
    }
  }
  return allowed
}

export function resolveGoogleRedirectUri(requested?: string): string {
  const fallback =
    env.GOOGLE_REDIRECT_URI ??
    `${env.MINI_APP_BASE_URL}/api/auth/google/callback`
  if (!requested) return fallback
  const normalized = requested.trim().replace(/\/$/, "")
  if (!allowedRedirectUris().has(normalized)) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Google OAuth redirect URI is not allowed"
    )
  }
  return normalized
}

export function sanitizeNextPath(value?: string): string | null {
  if (!value) return null
  if (!value.startsWith("/") || value.startsWith("//")) return null
  if (value.includes("://") || value.includes("\\")) return null
  if (
    value === "/" ||
    value === "/login" ||
    value.startsWith("/login/") ||
    value.startsWith("/login?") ||
    value === "/session/end" ||
    value.startsWith("/session/end/")
  ) {
    return null
  }
  return value
}

export function createPkcePair(): {
  codeVerifier: string
  codeChallenge: string
} {
  const codeVerifier = randomBytes(32).toString("base64url")
  const codeChallenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url")
  return { codeVerifier, codeChallenge }
}

export function createOAuthRandomToken(): string {
  return randomBytes(32).toString("base64url")
}

export function buildGoogleAuthUrl(input: {
  state: string
  codeChallenge: string
  nonce: string
  redirectUri: string
}): string {
  if (!env.GOOGLE_CLIENT_ID) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Google sign-in is not configured"
    )
  }
  const url = new URL(GOOGLE_AUTH_ENDPOINT)
  url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID)
  url.searchParams.set("redirect_uri", input.redirectUri)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("scope", "openid email profile")
  url.searchParams.set("state", input.state)
  url.searchParams.set("nonce", input.nonce)
  url.searchParams.set("code_challenge", input.codeChallenge)
  url.searchParams.set("code_challenge_method", "S256")
  url.searchParams.set("prompt", "select_account")
  return url.toString()
}

export async function exchangeGoogleCode(input: {
  code: string
  codeVerifier: string
  redirectUri: string
}): Promise<{ idToken: string }> {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Google sign-in is not configured"
    )
  }

  const body = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    code: input.code,
    code_verifier: input.codeVerifier,
    redirect_uri: input.redirectUri,
    grant_type: "authorization_code",
  })

  let response: Response
  try {
    response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      502,
      "Could not reach Google authentication servers"
    )
  }

  const payload = (await response.json().catch(() => null)) as {
    id_token?: unknown
    error?: unknown
  } | null

  if (
    !response.ok ||
    !payload ||
    typeof payload.id_token !== "string" ||
    payload.id_token.length === 0
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google sign-in could not be completed"
    )
  }

  return { idToken: payload.id_token }
}

function parseMaxAge(cacheControl: string | null): number {
  if (!cacheControl) return 3600
  const match = cacheControl.match(/max-age=(\d+)/i)
  if (!match?.[1]) return 3600
  const parsed = Number.parseInt(match[1], 10)
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 86_400) : 3600
}

async function fetchGoogleJwk(
  kid: string,
  forceRefresh = false
): Promise<GoogleJwk | null> {
  const now = Date.now()
  if (!forceRefresh && jwksCache && jwksCache.expiresAt > now) {
    const cached = jwksCache.keys.get(kid)
    if (cached) return cached
  }

  let response: Response
  try {
    response = await fetch(GOOGLE_JWKS_ENDPOINT, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      502,
      "Could not verify Google sign-in keys"
    )
  }

  if (!response.ok) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      502,
      "Could not verify Google sign-in keys"
    )
  }

  const data = (await response.json().catch(() => null)) as {
    keys?: unknown
  } | null
  if (!data || !Array.isArray(data.keys)) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      502,
      "Google signing keys response was invalid"
    )
  }

  const map = new Map<string, GoogleJwk>()
  for (const entry of data.keys) {
    if (
      entry &&
      typeof entry === "object" &&
      "kid" in entry &&
      typeof entry.kid === "string"
    ) {
      map.set(entry.kid, entry as GoogleJwk)
    }
  }
  const ttlMs = parseMaxAge(response.headers.get("cache-control")) * 1000
  jwksCache = { keys: map, expiresAt: now + ttlMs }
  return map.get(kid) ?? null
}

function safeStringEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8")
  const b = Buffer.from(right, "utf8")
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function verifyGoogleIdToken(
  idToken: string,
  expectedNonce: string
): Promise<GoogleProfile> {
  if (!env.GOOGLE_CLIENT_ID) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Google sign-in is not configured"
    )
  }

  const parts = idToken.split(".")
  if (parts.length !== 3) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google identity token is invalid"
    )
  }

  const [headerB64, payloadB64, signatureB64] = parts
  if (!headerB64 || !payloadB64 || !signatureB64) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google identity token is invalid"
    )
  }

  let header: { alg?: unknown; kid?: unknown }
  let claims: {
    iss?: unknown
    aud?: unknown
    azp?: unknown
    exp?: unknown
    nbf?: unknown
    nonce?: unknown
    sub?: unknown
    email?: unknown
    email_verified?: unknown
    name?: unknown
    picture?: unknown
  }

  try {
    header = JSON.parse(
      Buffer.from(headerB64, "base64url").toString("utf8")
    ) as typeof header
    claims = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as typeof claims
  } catch {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google identity token could not be decoded"
    )
  }

  if (
    header.alg !== "RS256" ||
    typeof header.kid !== "string" ||
    header.kid.length === 0
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google identity token signature algorithm is unsupported"
    )
  }

  let jwk = await fetchGoogleJwk(header.kid, false)
  if (!jwk) {
    jwk = await fetchGoogleJwk(header.kid, true)
  }
  if (!jwk) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google identity token signing key was not found"
    )
  }

  let validSignature = false
  try {
    const publicKey = createPublicKey({ key: jwk, format: "jwk" })
    validSignature = verifySignature(
      "RSA-SHA256",
      Buffer.from(`${headerB64}.${payloadB64}`, "utf8"),
      publicKey,
      Buffer.from(signatureB64, "base64url")
    )
  } catch {
    validSignature = false
  }

  if (!validSignature) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google identity token signature is invalid"
    )
  }

  const nowSeconds = Math.floor(Date.now() / 1000)

  if (typeof claims.iss !== "string" || !GOOGLE_ISSUERS.has(claims.iss)) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google identity token issuer is invalid"
    )
  }

  const audValid =
    claims.aud === env.GOOGLE_CLIENT_ID ||
    (Array.isArray(claims.aud) &&
      claims.aud.includes(env.GOOGLE_CLIENT_ID) &&
      claims.azp === env.GOOGLE_CLIENT_ID)

  if (!audValid) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google identity token audience does not match"
    )
  }

  if (
    typeof claims.exp !== "number" ||
    claims.exp < nowSeconds - CLOCK_SKEW_SECONDS
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google identity token has expired"
    )
  }

  if (
    typeof claims.nbf === "number" &&
    claims.nbf > nowSeconds + CLOCK_SKEW_SECONDS
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google identity token is not yet valid"
    )
  }

  if (
    typeof claims.nonce !== "string" ||
    !safeStringEqual(claims.nonce, expectedNonce)
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google sign-in nonce mismatch"
    )
  }

  if (
    typeof claims.sub !== "string" ||
    claims.sub.length === 0 ||
    typeof claims.email !== "string" ||
    claims.email.trim().length === 0
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google account did not return an email address"
    )
  }

  if (claims.email_verified !== true) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Google account email address must be verified"
    )
  }

  const email = claims.email.trim().toLowerCase()
  const rawName = typeof claims.name === "string" ? claims.name.trim() : ""
  const fallbackName = email.split("@")[0] || "Merchant"
  const name = (rawName || fallbackName).slice(0, 80)
  const picture =
    typeof claims.picture === "string" && claims.picture.trim().length > 0
      ? claims.picture.trim()
      : null

  return {
    sub: claims.sub,
    email,
    name,
    picture,
  }
}
