import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto"

import { ERROR_CODES, type CountryAccessMode } from "@hangbong/contracts"

import { AppError } from "./errors.js"

export const SIGNED_GEO_HEADER_NAME = "x-hangbong-client-geo"
export const GEO_HEADER_MAX_AGE_SECONDS = 60
export const GEO_NONCE_TTL_SECONDS = 90
export const COUNTRY_ACCESS_OVERRIDE_REDIS_KEY =
  "country_access:policy_override"

const UNKNOWN_COUNTRY_CODES = new Set(["XX", "T1", "ZZ"])

export type GeoSource = "signed_header" | "trusted_proxy" | "unknown"

export type GeoPolicyOutcome =
  | "disabled"
  | "allowed"
  | "exempt_invitation"
  | "exempt_existing_user"
  | "verified_token"
  | "monitor_would_block"
  | "monitor_would_verify"
  | "blocked"
  | "verification_required"

export interface VerifiedClientGeoHeader {
  countryCode: string | null
  source: string
  ipHash: string | null
  iat: number
  jti: string
}

export interface VerifiedGeoToken {
  countryCode: string | null
  iat: number
  exp: number
  jti: string
}

export interface GeoPolicyDecision {
  allowed: boolean
  outcome: GeoPolicyOutcome
  errorCode?: "REGION_NOT_SUPPORTED" | "REGION_VERIFICATION_REQUIRED"
  message?: string
}

export function normalizeCountryCode(
  value: string | null | undefined
): string | null {
  if (!value) return null
  const upper = value.trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(upper) || UNKNOWN_COUNTRY_CODES.has(upper)) {
    return null
  }
  return upper
}

export function parseAllowedCountries(raw: string | null | undefined): string[] {
  if (!raw) return ["KH"]
  const entries = raw
    .split(",")
    .map((part) => part.trim().toUpperCase())
    .filter((part) => part === "*" || /^[A-Z]{2}$/.test(part))
  if (entries.length === 0) return ["KH"]
  return Array.from(new Set(entries))
}

export function hashPrivacyIdentifier(
  value: string | null | undefined
): string | null {
  if (!value) return null
  const normalized = value.trim().toLowerCase()
  if (!normalized) return null
  return createHash("sha256").update(normalized).digest("hex").slice(0, 16)
}

function hmacSign(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url")
}

function hmacVerify(
  encodedPayload: string,
  signature: string,
  secret: string
): boolean {
  const expected = hmacSign(encodedPayload, secret)
  const sigBuf = Buffer.from(signature, "utf8")
  const expBuf = Buffer.from(expected, "utf8")
  if (sigBuf.length !== expBuf.length) return false
  return timingSafeEqual(sigBuf, expBuf)
}

export function signClientGeoHeader(
  input: {
    countryCode: string | null
    source?: string
    ipHash?: string | null
    iat?: number
    jti?: string
  },
  secret: string
): string {
  const payload = {
    v: 1,
    cc: input.countryCode ? normalizeCountryCode(input.countryCode) : null,
    src: input.source ?? "trusted_proxy",
    iph: input.ipHash ?? null,
    iat: input.iat ?? Math.floor(Date.now() / 1000),
    jti: input.jti ?? randomUUID(),
  }
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  )
  return `${encoded}.${hmacSign(encoded, secret)}`
}

export function verifyClientGeoHeader(
  headerValue: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000)
): VerifiedClientGeoHeader {
  const parts = headerValue.split(".")
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Invalid geolocation attestation format"
    )
  }
  const [encoded, signature] = parts
  if (!hmacVerify(encoded, signature, secret)) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Invalid geolocation attestation signature"
    )
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"))
  } catch {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Malformed geolocation attestation payload"
    )
  }

  if (!parsed || typeof parsed !== "object") {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Malformed geolocation attestation payload"
    )
  }

  const record = parsed as Record<string, unknown>
  if (
    record.v !== 1 ||
    typeof record.iat !== "number" ||
    !Number.isInteger(record.iat) ||
    typeof record.jti !== "string" ||
    record.jti.length < 8
  ) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Invalid geolocation attestation claims"
    )
  }

  if (Math.abs(nowSec - record.iat) > GEO_HEADER_MAX_AGE_SECONDS) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Geolocation attestation expired"
    )
  }

  if (record.cc !== null && typeof record.cc !== "string") {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Invalid geolocation country claim"
    )
  }

  const normalizedCc =
    typeof record.cc === "string" ? normalizeCountryCode(record.cc) : null
  if (typeof record.cc === "string" && normalizedCc === null) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Invalid geolocation country code"
    )
  }

  return {
    countryCode: normalizedCc,
    source: typeof record.src === "string" ? record.src : "signed_header",
    ipHash: typeof record.iph === "string" ? record.iph : null,
    iat: record.iat,
    jti: record.jti,
  }
}

export function issueGeoVerificationToken(
  input: {
    countryCode?: string | null
    ttlSeconds?: number
    nowSec?: number
    jti?: string
  },
  secret: string
): { token: string; expiresAt: string; countryCode: string | null } {
  const iat = input.nowSec ?? Math.floor(Date.now() / 1000)
  const ttl = Math.max(60, Math.min(86_400, input.ttlSeconds ?? 900))
  const exp = iat + ttl
  const cc = input.countryCode
    ? normalizeCountryCode(input.countryCode)
    : null
  const payload = {
    typ: "geo_verify",
    v: 1,
    cc,
    iat,
    exp,
    jti: input.jti ?? randomUUID(),
  }
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  )
  return {
    token: `${encoded}.${hmacSign(encoded, secret)}`,
    expiresAt: new Date(exp * 1000).toISOString(),
    countryCode: cc,
  }
}

export function verifyGeoVerificationToken(
  token: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000)
): VerifiedGeoToken {
  const parts = token.split(".")
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Invalid region verification token"
    )
  }
  const [encoded, signature] = parts
  if (!hmacVerify(encoded, signature, secret)) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Invalid region verification token"
    )
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"))
  } catch {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Malformed region verification token"
    )
  }

  if (!parsed || typeof parsed !== "object") {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Malformed region verification token"
    )
  }
  const record = parsed as Record<string, unknown>
  if (
    record.typ !== "geo_verify" ||
    record.v !== 1 ||
    typeof record.iat !== "number" ||
    typeof record.exp !== "number" ||
    typeof record.jti !== "string"
  ) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Invalid region verification claims"
    )
  }
  if (nowSec > record.exp || nowSec < record.iat - 30) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Region verification token expired"
    )
  }

  const cc =
    typeof record.cc === "string" ? normalizeCountryCode(record.cc) : null
  return {
    countryCode: cc,
    iat: record.iat,
    exp: record.exp,
    jti: record.jti,
  }
}

export function evaluateRegistrationGeoPolicy(input: {
  mode: CountryAccessMode
  allowedCountries: readonly string[]
  countryCode: string | null
  geoSource: GeoSource
  hasStaffInvitation: boolean
  hasValidVerificationToken: boolean
}): GeoPolicyDecision {
  if (input.mode === "off") {
    return { allowed: true, outcome: "disabled" }
  }
  if (input.hasStaffInvitation) {
    return { allowed: true, outcome: "exempt_invitation" }
  }
  if (input.hasValidVerificationToken) {
    return { allowed: true, outcome: "verified_token" }
  }
  if (input.allowedCountries.includes("*")) {
    return { allowed: true, outcome: "allowed" }
  }

  if (input.countryCode === null) {
    if (input.mode === "monitor") {
      return { allowed: true, outcome: "monitor_would_verify" }
    }
    return {
      allowed: false,
      outcome: "verification_required",
      errorCode: "REGION_VERIFICATION_REQUIRED",
      message:
        "Additional region verification is required to register a new merchant account.",
    }
  }

  if (input.allowedCountries.includes(input.countryCode)) {
    return { allowed: true, outcome: "allowed" }
  }

  if (input.mode === "monitor") {
    return { allowed: true, outcome: "monitor_would_block" }
  }

  return {
    allowed: false,
    outcome: "blocked",
    errorCode: "REGION_NOT_SUPPORTED",
    message: `Registration is not currently available in your region (${input.countryCode}). HangBong currently supports Cambodia (KH).`,
  }
}
