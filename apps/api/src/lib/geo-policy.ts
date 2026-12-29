import { createHmac } from "node:crypto"
import { and, gt, isNull, sql } from "drizzle-orm"
import type { FastifyRequest } from "fastify"

import {
  countryAccessPolicyOverrideSchema,
  ERROR_CODES,
  type CountryAccessMode,
} from "@hangbong/contracts"
import { getDb, storeInvitations } from "@hangbong/db"

import { env } from "../env.js"
import { AppError } from "./errors.js"
import {
  COUNTRY_ACCESS_OVERRIDE_REDIS_KEY,
  evaluateRegistrationGeoPolicy,
  GEO_NONCE_TTL_SECONDS,
  hashPrivacyIdentifier,
  normalizeCountryCode,
  parseAllowedCountries,
  SIGNED_GEO_HEADER_NAME,
  verifyClientGeoHeader,
  verifyGeoVerificationToken,
  type GeoPolicyDecision,
  type GeoSource,
} from "./geo-policy-pure.js"
import { redis } from "./redis.js"

export interface GeoRequestContext {
  countryCode: string | null
  geoSource: GeoSource
  ipHash: string | null
  proxySource?: string
}

export interface EffectiveCountryPolicyConfig {
  mode: CountryAccessMode
  allowedCountries: string[]
  source: "env" | "override"
  envDefaults: {
    mode: CountryAccessMode
    allowedCountries: string[]
  }
  updatedAt: string | null
}

export function getGeoForwardSecret(): string {
  if (env.GEO_FORWARD_SECRET) return env.GEO_FORWARD_SECRET
  return createHmac("sha256", env.JWT_SECRET)
    .update("hangbong:geo-forward:v1")
    .digest("hex")
}

export async function getEffectiveCountryPolicyConfig(): Promise<EffectiveCountryPolicyConfig> {
  const defaultAllowed = parseAllowedCountries(env.ALLOWED_SIGNUP_COUNTRIES)
  const envDefaults = {
    mode: env.COUNTRY_ACCESS_MODE,
    allowedCountries: defaultAllowed,
  }

  try {
    const rawOverride = await redis.get(COUNTRY_ACCESS_OVERRIDE_REDIS_KEY)
    if (rawOverride) {
      const parsedJson = JSON.parse(rawOverride) as Record<string, unknown>
      const validated = countryAccessPolicyOverrideSchema.safeParse(parsedJson)
      if (validated.success) {
        return {
          mode: validated.data.mode ?? envDefaults.mode,
          allowedCountries:
            validated.data.allowedCountries ?? envDefaults.allowedCountries,
          source: "override",
          envDefaults,
          updatedAt:
            typeof parsedJson.updatedAt === "string"
              ? parsedJson.updatedAt
              : null,
        }
      }
    }
  } catch {
    // Fall back safely to static env defaults if runtime override cannot be parsed.
  }

  return {
    mode: envDefaults.mode,
    allowedCountries: envDefaults.allowedCountries,
    source: "env",
    envDefaults,
    updatedAt: null,
  }
}

export async function setCountryPolicyRuntimeOverride(override: {
  mode?: CountryAccessMode
  allowedCountries?: string[]
}): Promise<EffectiveCountryPolicyConfig> {
  const existing = await getEffectiveCountryPolicyConfig()
  const payload = {
    mode: override.mode ?? existing.mode,
    allowedCountries: override.allowedCountries ?? existing.allowedCountries,
    updatedAt: new Date().toISOString(),
  }
  await redis.set(COUNTRY_ACCESS_OVERRIDE_REDIS_KEY, JSON.stringify(payload))
  return getEffectiveCountryPolicyConfig()
}

export async function clearCountryPolicyRuntimeOverride(): Promise<EffectiveCountryPolicyConfig> {
  await redis.del(COUNTRY_ACCESS_OVERRIDE_REDIS_KEY)
  return getEffectiveCountryPolicyConfig()
}

export async function resolveRequestGeoContext(
  request: FastifyRequest
): Promise<GeoRequestContext> {
  const rawSignedHeader = request.headers[SIGNED_GEO_HEADER_NAME]
  const ipHash = hashPrivacyIdentifier(request.ip)

  if (rawSignedHeader !== undefined) {
    if (Array.isArray(rawSignedHeader)) {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        403,
        "Invalid geolocation attestation header"
      )
    }
    const verified = verifyClientGeoHeader(rawSignedHeader, getGeoForwardSecret())
    const nonceKey = `geo:nonce:${verified.jti}`
    const nonceSet = await redis.set(
      nonceKey,
      "1",
      "EX",
      GEO_NONCE_TTL_SECONDS,
      "NX"
    )
    if (nonceSet !== "OK") {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        403,
        "Geolocation attestation replay detected"
      )
    }
    return {
      countryCode: verified.countryCode,
      geoSource: "signed_header",
      ipHash: verified.ipHash ?? ipHash,
      proxySource: verified.source,
    }
  }

  if (env.TRUSTED_GEO_HEADER) {
    const rawTrusted = request.headers[env.TRUSTED_GEO_HEADER]
    const headerVal = Array.isArray(rawTrusted) ? rawTrusted[0] : rawTrusted
    const countryCode = normalizeCountryCode(headerVal)
    if (countryCode) {
      return {
        countryCode,
        geoSource: "trusted_proxy",
        ipHash,
        proxySource: env.TRUSTED_GEO_HEADER,
      }
    }
  }

  return {
    countryCode: null,
    geoSource: "unknown",
    ipHash,
  }
}

export async function hasPendingStaffInvitation(
  email: string
): Promise<boolean> {
  const normalized = email.trim().toLowerCase()
  if (!normalized) return false
  const db = getDb()
  const [invite] = await db
    .select({ id: storeInvitations.id })
    .from(storeInvitations)
    .where(
      and(
        sql`lower(${storeInvitations.email}) = ${normalized}`,
        isNull(storeInvitations.acceptedAt),
        gt(storeInvitations.expiresAt, new Date())
      )
    )
    .limit(1)
  return Boolean(invite)
}

export interface GeoPolicyLogger {
  info: (obj: Record<string, unknown>, msg: string) => void
  warn?: (obj: Record<string, unknown>, msg: string) => void
}

export async function enforceRegistrationGeoPolicy(input: {
  flow:
    | "register"
    | "register_start"
    | "register_complete"
    | "oauth_google"
    | "oauth_telegram"
    | "oauth_facebook"
  geoContext: GeoRequestContext
  email?: string | null
  subjectIdentifier?: string | null
  geoVerificationToken?: string
  logger?: GeoPolicyLogger
}): Promise<{ signupCountryCode: string | null; decision: GeoPolicyDecision }> {
  let verifiedTokenCountryCode: string | null = null
  let hasValidVerificationToken = false

  if (input.geoVerificationToken) {
    const verified = verifyGeoVerificationToken(
      input.geoVerificationToken,
      getGeoForwardSecret()
    )
    hasValidVerificationToken = true
    verifiedTokenCountryCode = verified.countryCode
  }

  const policy = await getEffectiveCountryPolicyConfig()
  const needsExemptionLookup =
    policy.mode !== "off" &&
    !hasValidVerificationToken &&
    !policy.allowedCountries.includes("*") &&
    (input.geoContext.countryCode === null ||
      !policy.allowedCountries.includes(input.geoContext.countryCode)) &&
    Boolean(input.email)

  const hasStaffInvitation =
    needsExemptionLookup && input.email
      ? await hasPendingStaffInvitation(input.email)
      : false

  const decision = evaluateRegistrationGeoPolicy({
    mode: policy.mode,
    allowedCountries: policy.allowedCountries,
    countryCode: input.geoContext.countryCode,
    geoSource: input.geoContext.geoSource,
    hasStaffInvitation,
    hasValidVerificationToken,
  })

  const effectiveCountryCode =
    verifiedTokenCountryCode ?? input.geoContext.countryCode
  const auditPayload = {
    scope: "geo_access_audit",
    flow: input.flow,
    mode: policy.mode,
    outcome: decision.outcome,
    countryCode: effectiveCountryCode,
    geoSource: input.geoContext.geoSource,
    ipHash: input.geoContext.ipHash,
    subjectHash: hashPrivacyIdentifier(input.email ?? input.subjectIdentifier),
  }

  if (decision.allowed) {
    input.logger?.info(auditPayload, "country access policy evaluated")
  } else {
    if (input.logger?.warn) {
      input.logger.warn(auditPayload, "country access policy blocked registration")
    } else {
      input.logger?.info(auditPayload, "country access policy blocked registration")
    }
    throw new AppError(
      decision.errorCode ?? ERROR_CODES.REGION_NOT_SUPPORTED,
      403,
      decision.message ?? "Registration is not available in your region."
    )
  }

  return {
    signupCountryCode: effectiveCountryCode,
    decision,
  }
}
