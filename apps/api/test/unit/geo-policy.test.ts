import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  ERROR_CODES,
  getMarketCapability,
  isSupportedMarketCountry,
  MARKET_CAPABILITIES,
} from "@hangbong/contracts"

import { AppError } from "../../src/lib/errors.js"
import {
  evaluateRegistrationGeoPolicy,
  GEO_HEADER_MAX_AGE_SECONDS,
  hashPrivacyIdentifier,
  issueGeoVerificationToken,
  normalizeCountryCode,
  parseAllowedCountries,
  signClientGeoHeader,
  verifyClientGeoHeader,
  verifyGeoVerificationToken,
} from "../../src/lib/geo-policy-pure.js"

const TEST_SECRET = "unit-test-geo-signing-secret-32chars"

describe("geo-policy pure helpers", () => {
  it("normalizes country codes and rejects unknown sentinel codes", () => {
    assert.equal(normalizeCountryCode("kh"), "KH")
    assert.equal(normalizeCountryCode(" us "), "US")
    assert.equal(normalizeCountryCode("XX"), null)
    assert.equal(normalizeCountryCode("T1"), null)
    assert.equal(normalizeCountryCode("ZZ"), null)
    assert.equal(normalizeCountryCode("KHM"), null)
    assert.equal(normalizeCountryCode(""), null)
  })

  it("parses allowed signup country lists with safe fallback", () => {
    assert.deepEqual(parseAllowedCountries("kh, th, us, kh"), ["KH", "TH", "US"])
    assert.deepEqual(parseAllowedCountries("*"), ["*"])
    assert.deepEqual(parseAllowedCountries(""), ["KH"])
    assert.deepEqual(parseAllowedCountries("invalid"), ["KH"])
  })

  it("hashes identifiers consistently for privacy-conscious audit logs", () => {
    const hashA = hashPrivacyIdentifier("  Owner@Example.com ")
    const hashB = hashPrivacyIdentifier("owner@example.com")
    assert.equal(hashA, hashB)
    assert.ok(hashA && hashA.length === 16)
    assert.equal(hashPrivacyIdentifier(""), null)
  })

  it("signs, verifies, and rejects tampered or stale client geo headers", () => {
    const nowSec = 1_800_000_000
    const header = signClientGeoHeader(
      {
        countryCode: "kh",
        source: "cf-ipcountry",
        ipHash: "abcd1234abcd1234",
        iat: nowSec,
        jti: "nonce-12345678",
      },
      TEST_SECRET
    )

    const verified = verifyClientGeoHeader(header, TEST_SECRET, nowSec + 10)
    assert.equal(verified.countryCode, "KH")
    assert.equal(verified.source, "cf-ipcountry")
    assert.equal(verified.jti, "nonce-12345678")

    const [payloadB64, sigB64] = header.split(".")
    assert.throws(
      () =>
        verifyClientGeoHeader(
          `${payloadB64}.${sigB64}tamper`,
          TEST_SECRET,
          nowSec
        ),
      (err: unknown) => err instanceof AppError && err.statusCode === 403
    )

    assert.throws(
      () =>
        verifyClientGeoHeader(
          header,
          TEST_SECRET,
          nowSec + GEO_HEADER_MAX_AGE_SECONDS + 5
        ),
      (err: unknown) => err instanceof AppError && err.statusCode === 403
    )
  })

  it("issues and verifies region verification tokens with expiry enforcement", () => {
    const nowSec = 1_800_000_000
    const issued = issueGeoVerificationToken(
      { countryCode: "KH", ttlSeconds: 300, nowSec, jti: "vtok-12345678" },
      TEST_SECRET
    )
    const verified = verifyGeoVerificationToken(
      issued.token,
      TEST_SECRET,
      nowSec + 60
    )
    assert.equal(verified.countryCode, "KH")
    assert.equal(verified.jti, "vtok-12345678")

    assert.throws(
      () => verifyGeoVerificationToken(issued.token, "wrong-secret", nowSec + 60),
      (err: unknown) => err instanceof AppError && err.statusCode === 403
    )
    assert.throws(
      () => verifyGeoVerificationToken(issued.token, TEST_SECRET, nowSec + 305),
      (err: unknown) => err instanceof AppError && err.statusCode === 403
    )
  })

  it("evaluates monitor, enforce, unknown verification, invitation, token, and wildcard policies", () => {
    const monitorBlocked = evaluateRegistrationGeoPolicy({
      mode: "monitor",
      allowedCountries: ["KH"],
      countryCode: "US",
      geoSource: "signed_header",
      hasStaffInvitation: false,
      hasValidVerificationToken: false,
    })
    assert.equal(monitorBlocked.allowed, true)
    assert.equal(monitorBlocked.outcome, "monitor_would_block")

    const monitorUnknown = evaluateRegistrationGeoPolicy({
      mode: "monitor",
      allowedCountries: ["KH"],
      countryCode: null,
      geoSource: "unknown",
      hasStaffInvitation: false,
      hasValidVerificationToken: false,
    })
    assert.equal(monitorUnknown.allowed, true)
    assert.equal(monitorUnknown.outcome, "monitor_would_verify")

    const enforceBlocked = evaluateRegistrationGeoPolicy({
      mode: "enforce",
      allowedCountries: ["KH"],
      countryCode: "US",
      geoSource: "signed_header",
      hasStaffInvitation: false,
      hasValidVerificationToken: false,
    })
    assert.equal(enforceBlocked.allowed, false)
    assert.equal(enforceBlocked.errorCode, ERROR_CODES.REGION_NOT_SUPPORTED)

    const enforceUnknown = evaluateRegistrationGeoPolicy({
      mode: "enforce",
      allowedCountries: ["KH"],
      countryCode: null,
      geoSource: "unknown",
      hasStaffInvitation: false,
      hasValidVerificationToken: false,
    })
    assert.equal(enforceUnknown.allowed, false)
    assert.equal(
      enforceUnknown.errorCode,
      ERROR_CODES.REGION_VERIFICATION_REQUIRED
    )

    const staffExempt = evaluateRegistrationGeoPolicy({
      mode: "enforce",
      allowedCountries: ["KH"],
      countryCode: "SG",
      geoSource: "signed_header",
      hasStaffInvitation: true,
      hasValidVerificationToken: false,
    })
    assert.equal(staffExempt.allowed, true)
    assert.equal(staffExempt.outcome, "exempt_invitation")

    const tokenVerified = evaluateRegistrationGeoPolicy({
      mode: "enforce",
      allowedCountries: ["KH"],
      countryCode: null,
      geoSource: "unknown",
      hasStaffInvitation: false,
      hasValidVerificationToken: true,
    })
    assert.equal(tokenVerified.allowed, true)
    assert.equal(tokenVerified.outcome, "verified_token")

    const offMode = evaluateRegistrationGeoPolicy({
      mode: "off",
      allowedCountries: ["KH"],
      countryCode: "US",
      geoSource: "signed_header",
      hasStaffInvitation: false,
      hasValidVerificationToken: false,
    })
    assert.equal(offMode.allowed, true)
    assert.equal(offMode.outcome, "disabled")
  })

  it("keeps market capabilities and payment rails in contracts registry", () => {
    const kh = getMarketCapability("kh")
    assert.ok(kh)
    assert.equal(kh.defaultCurrency, "USD")
    assert.ok(kh.supportedPaymentRails.includes("khqr_direct"))
    assert.equal(isSupportedMarketCountry("KH"), true)
    assert.equal(isSupportedMarketCountry("US"), false)
    assert.ok(MARKET_CAPABILITIES.KH)
  })
})
