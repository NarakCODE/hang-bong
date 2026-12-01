import {
  createPublicKey,
  timingSafeEqual,
  verify as verifySignature,
  type JsonWebKey as CryptoJsonWebKey,
} from "node:crypto"

import { ERROR_CODES } from "@hangbong/contracts"

import { env } from "../env.js"
import { AppError } from "./errors.js"
import {
  deriveTelegramDisplayName,
  normalizeTelegramScopes,
  resolveTelegramRedirectUriWithConfig,
} from "./telegram-oauth-pure.js"

const TELEGRAM_AUTH_ENDPOINT = "https://oauth.telegram.org/auth"
const TELEGRAM_TOKEN_ENDPOINT = "https://oauth.telegram.org/token"
const TELEGRAM_JWKS_ENDPOINT = "https://oauth.telegram.org/.well-known/jwks.json"
const TELEGRAM_ISSUER = "https://oauth.telegram.org"
const CLOCK_SKEW_SECONDS = 60

type TelegramJwk = CryptoJsonWebKey & {
  kid?: string
  kty?: string
  alg?: string
  use?: string
}

type JwksCache = {
  keys: Map<string, TelegramJwk>
  expiresAt: number
}

let jwksCache: JwksCache | null = null

export type TelegramProfile = {
  sub: string
  telegramId: string | null
  name: string
  username: string | null
  picture: string | null
  phoneNumber: string | null
}

export function isTelegramOAuthConfigured(): boolean {
  return Boolean(env.TELEGRAM_CLIENT_ID && env.TELEGRAM_CLIENT_SECRET)
}

export function resolveTelegramRedirectUri(requested?: string): string {
  const resolved = resolveTelegramRedirectUriWithConfig(
    {
      telegramRedirectUri: env.TELEGRAM_REDIRECT_URI,
      miniAppBaseUrl: env.MINI_APP_BASE_URL,
      corsOrigin: env.CORS_ORIGIN,
      nodeEnv: env.NODE_ENV,
    },
    requested
  )
  if (!resolved.ok) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, resolved.message)
  }
  return resolved.redirectUri
}

export function buildTelegramAuthUrl(input: {
  state: string
  codeChallenge: string
  nonce: string
  redirectUri: string
}): string {
  if (!env.TELEGRAM_CLIENT_ID) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Telegram sign-in is not configured"
    )
  }
  const url = new URL(TELEGRAM_AUTH_ENDPOINT)
  url.searchParams.set("client_id", env.TELEGRAM_CLIENT_ID)
  url.searchParams.set("redirect_uri", input.redirectUri)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("scope", normalizeTelegramScopes(env.TELEGRAM_OAUTH_SCOPES))
  url.searchParams.set("state", input.state)
  url.searchParams.set("nonce", input.nonce)
  url.searchParams.set("code_challenge", input.codeChallenge)
  url.searchParams.set("code_challenge_method", "S256")
  return url.toString()
}

export async function exchangeTelegramCode(input: {
  code: string
  codeVerifier: string
  redirectUri: string
}): Promise<{ idToken: string }> {
  if (!env.TELEGRAM_CLIENT_ID || !env.TELEGRAM_CLIENT_SECRET) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Telegram sign-in is not configured"
    )
  }

  const credentials = Buffer.from(
    `${env.TELEGRAM_CLIENT_ID}:${env.TELEGRAM_CLIENT_SECRET}`
  ).toString("base64")

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: input.redirectUri,
    client_id: env.TELEGRAM_CLIENT_ID,
    code_verifier: input.codeVerifier,
  })

  let response: Response
  try {
    response = await fetch(TELEGRAM_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        authorization: `Basic ${credentials}`,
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
      "Could not reach Telegram authentication servers"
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
      "Telegram sign-in could not be completed"
    )
  }

  return { idToken: payload.id_token }
}

export function clearTelegramJwksCache(): void {
  jwksCache = null
}

function parseMaxAge(cacheControl: string | null): number {
  if (!cacheControl) return 3600
  const match = cacheControl.match(/max-age=(\d+)/i)
  if (!match?.[1]) return 3600
  const parsed = Number.parseInt(match[1], 10)
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 86_400) : 3600
}

async function fetchTelegramJwk(
  kid: string,
  forceRefresh = false
): Promise<{ jwk: TelegramJwk | null; fromCache: boolean }> {
  const now = Date.now()
  if (!forceRefresh && jwksCache && jwksCache.expiresAt > now) {
    return { jwk: jwksCache.keys.get(kid) ?? null, fromCache: true }
  }

  let response: Response
  try {
    response = await fetch(TELEGRAM_JWKS_ENDPOINT, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      502,
      "Could not verify Telegram sign-in keys"
    )
  }

  if (!response.ok) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      502,
      "Could not verify Telegram sign-in keys"
    )
  }

  const data = (await response.json().catch(() => null)) as {
    keys?: unknown
  } | null
  if (!data || !Array.isArray(data.keys)) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      502,
      "Telegram signing keys response was invalid"
    )
  }

  const map = new Map<string, TelegramJwk>()
  for (const entry of data.keys) {
    if (
      entry &&
      typeof entry === "object" &&
      "kid" in entry &&
      typeof entry.kid === "string"
    ) {
      map.set(entry.kid, entry as TelegramJwk)
    }
  }
  const ttlMs = parseMaxAge(response.headers.get("cache-control")) * 1000
  jwksCache = { keys: map, expiresAt: now + ttlMs }
  return { jwk: map.get(kid) ?? null, fromCache: false }
}

function safeStringEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8")
  const b = Buffer.from(right, "utf8")
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function verifyTelegramIdToken(
  idToken: string,
  expectedNonce: string,
  options?: { clientId?: string }
): Promise<TelegramProfile> {
  const clientId = options?.clientId ?? env.TELEGRAM_CLIENT_ID
  if (!clientId) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Telegram sign-in is not configured"
    )
  }

  const parts = idToken.split(".")
  if (parts.length !== 3) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram identity token is invalid"
    )
  }

  const [headerB64, payloadB64, signatureB64] = parts
  if (!headerB64 || !payloadB64 || !signatureB64) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram identity token is invalid"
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
    id?: unknown
    name?: unknown
    given_name?: unknown
    family_name?: unknown
    preferred_username?: unknown
    picture?: unknown
    phone_number?: unknown
  }

  try {
    const parsedHeader = JSON.parse(
      Buffer.from(headerB64, "base64url").toString("utf8")
    ) as unknown
    const parsedClaims = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as unknown
    if (
      !parsedHeader ||
      typeof parsedHeader !== "object" ||
      !parsedClaims ||
      typeof parsedClaims !== "object"
    ) {
      throw new Error("Invalid token JSON")
    }
    header = parsedHeader as typeof header
    claims = parsedClaims as typeof claims
  } catch {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram identity token could not be decoded"
    )
  }

  if (
    (header.alg !== "RS256" && header.alg !== "ES256") ||
    typeof header.kid !== "string" ||
    header.kid.length === 0
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram identity token signature algorithm is unsupported"
    )
  }

  const initialLookup = await fetchTelegramJwk(header.kid, false)
  let jwk = initialLookup.jwk
  if (!jwk && initialLookup.fromCache) {
    jwk = (await fetchTelegramJwk(header.kid, true)).jwk
  }
  if (!jwk) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram identity token signing key was not found"
    )
  }

  if (jwk.alg !== undefined && jwk.alg !== header.alg) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram identity token signing key algorithm mismatch"
    )
  }

  let validSignature = false
  try {
    const publicKey = createPublicKey({ key: jwk, format: "jwk" })
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8")
    const signatureBytes = Buffer.from(signatureB64, "base64url")
    if (header.alg === "RS256") {
      validSignature = verifySignature(
        "RSA-SHA256",
        signingInput,
        publicKey,
        signatureBytes
      )
    } else {
      validSignature = verifySignature(
        "sha256",
        signingInput,
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        signatureBytes
      )
    }
  } catch {
    validSignature = false
  }

  if (!validSignature) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram identity token signature is invalid"
    )
  }

  const nowSeconds = Math.floor(Date.now() / 1000)

  if (claims.iss !== TELEGRAM_ISSUER) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram identity token issuer is invalid"
    )
  }

  const audValid =
    claims.aud === clientId ||
    (Array.isArray(claims.aud) &&
      claims.aud.includes(clientId) &&
      claims.azp === clientId)

  if (!audValid) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram identity token audience does not match"
    )
  }

  if (
    typeof claims.exp !== "number" ||
    !Number.isFinite(claims.exp) ||
    claims.exp < nowSeconds - CLOCK_SKEW_SECONDS
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram identity token has expired"
    )
  }

  if (
    claims.nbf !== undefined &&
    (typeof claims.nbf !== "number" ||
      !Number.isFinite(claims.nbf) ||
      claims.nbf > nowSeconds + CLOCK_SKEW_SECONDS)
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram identity token is not yet valid"
    )
  }

  if (
    claims.nonce !== undefined &&
    (typeof claims.nonce !== "string" ||
      !safeStringEqual(claims.nonce, expectedNonce))
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram sign-in nonce mismatch"
    )
  }

  if (typeof claims.sub !== "string" || claims.sub.trim().length === 0) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Telegram identity token subject is missing"
    )
  }

  let telegramId: string | null = null
  if (typeof claims.id === "number" && Number.isInteger(claims.id)) {
    telegramId = String(claims.id)
  } else if (typeof claims.id === "string" && /^\d+$/.test(claims.id.trim())) {
    telegramId = claims.id.trim()
  }

  const rawUsername =
    typeof claims.preferred_username === "string"
      ? claims.preferred_username.trim().replace(/^@/, "")
      : ""
  const username = rawUsername.length > 0 ? rawUsername : null

  const picture =
    typeof claims.picture === "string" && claims.picture.trim().length > 0
      ? claims.picture.trim()
      : null

  const phoneNumber =
    typeof claims.phone_number === "string" &&
    claims.phone_number.trim().length > 0
      ? claims.phone_number.trim()
      : null

  const name = deriveTelegramDisplayName({
    name: claims.name,
    givenName: claims.given_name,
    familyName: claims.family_name,
    preferredUsername: claims.preferred_username,
  })

  return {
    sub: claims.sub,
    telegramId,
    name,
    username,
    picture,
    phoneNumber,
  }
}
