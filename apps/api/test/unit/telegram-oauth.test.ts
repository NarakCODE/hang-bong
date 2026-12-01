import assert from "node:assert/strict"
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto"
import { afterEach, beforeEach, describe, it } from "node:test"

import { ERROR_CODES } from "@hangbong/contracts"

import { AppError } from "../../src/lib/errors.js"
import {
  buildAllowedTelegramRedirectUris,
  deriveTelegramDisplayName,
  normalizeTelegramScopes,
  parseTelegramRedirectUris,
  resolveTelegramRedirectUriWithConfig,
} from "../../src/lib/telegram-oauth-pure.js"

// Ensure env.ts can load cleanly even in environments without a .env file.
process.env.REDIS_URL ??= "redis://127.0.0.1:6379"
process.env.JWT_SECRET ??= "test-jwt-secret-for-telegram-oauth"

const { clearTelegramJwksCache, verifyTelegramIdToken } = await import(
  "../../src/lib/telegram-oauth.js"
)

const CLIENT_ID = "1234567890"
const TELEGRAM_ISSUER = "https://oauth.telegram.org"

function base64urlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url")
}

function signJwtToken(
  header: Record<string, unknown>,
  claims: Record<string, unknown>,
  privateKey: KeyObject | null,
  alg: "RS256" | "ES256" | "none"
): string {
  const encodedHeader = base64urlJson(header)
  const encodedPayload = base64urlJson(claims)
  const signingInput = Buffer.from(`${encodedHeader}.${encodedPayload}`, "utf8")

  if (alg === "none" || !privateKey) {
    return `${encodedHeader}.${encodedPayload}.unsigned`
  }

  const signature =
    alg === "RS256"
      ? sign("RSA-SHA256", signingInput, privateKey)
      : sign("sha256", signingInput, {
          key: privateKey,
          dsaEncoding: "ieee-p1363",
        })

  return `${encodedHeader}.${encodedPayload}.${signature.toString("base64url")}`
}

describe("telegram oauth pure helpers", () => {
  it("parses comma-separated redirect URIs and strips trailing slashes", () => {
    assert.deepEqual(
      parseTelegramRedirectUris(
        " http://localhost:3000/api/auth/telegram/callback/ , https://preprod.example.com/api/auth/telegram/callback , http://localhost:3000/api/auth/telegram/callback "
      ),
      [
        "http://localhost:3000/api/auth/telegram/callback",
        "https://preprod.example.com/api/auth/telegram/callback",
      ]
    )
  })

  it("allows loopback equivalence in development but keeps production strict", () => {
    const devConfig = {
      telegramRedirectUri: "http://localhost:3000/api/auth/telegram/callback",
      miniAppBaseUrl: "http://localhost:3000",
      corsOrigin: "http://localhost:3000",
      nodeEnv: "development",
    }
    const devAllowed = buildAllowedTelegramRedirectUris(devConfig)
    assert.equal(
      devAllowed.has("http://127.0.0.1:3000/api/auth/telegram/callback"),
      true
    )

    assert.deepEqual(
      resolveTelegramRedirectUriWithConfig(
        devConfig,
        "http://127.0.0.1:3000/api/auth/telegram/callback"
      ),
      {
        ok: true,
        redirectUri: "http://127.0.0.1:3000/api/auth/telegram/callback",
      }
    )

    const prodConfig = {
      telegramRedirectUri:
        "https://preprod.hangbong.app/api/auth/telegram/callback,https://hangbong-preprod.vercel.app/api/auth/telegram/callback",
      miniAppBaseUrl: "https://hangbong-preprod.vercel.app",
      corsOrigin: "https://hangbong-preprod.vercel.app",
      nodeEnv: "production",
    }
    assert.deepEqual(resolveTelegramRedirectUriWithConfig(prodConfig), {
      ok: true,
      redirectUri: "https://preprod.hangbong.app/api/auth/telegram/callback",
    })
    assert.deepEqual(
      resolveTelegramRedirectUriWithConfig(
        prodConfig,
        "https://hangbong-preprod.vercel.app/api/auth/telegram/callback/"
      ),
      {
        ok: true,
        redirectUri:
          "https://hangbong-preprod.vercel.app/api/auth/telegram/callback",
      }
    )
    assert.deepEqual(
      resolveTelegramRedirectUriWithConfig(
        prodConfig,
        "https://evil.example.com/api/auth/telegram/callback"
      ),
      {
        ok: false,
        message: "Telegram OAuth redirect URI is not allowed",
      }
    )
  })

  it("normalizes Telegram OIDC scopes with openid first and defaults empty input", () => {
    assert.equal(normalizeTelegramScopes(), "openid profile")
    assert.equal(normalizeTelegramScopes("   "), "openid profile")
    assert.equal(normalizeTelegramScopes("openid"), "openid")
    assert.equal(
      normalizeTelegramScopes("profile phone openid profile unknown telegram:bot_access"),
      "openid profile phone telegram:bot_access"
    )
  })

  it("derives display names with fallback order and 80-char truncation", () => {
    assert.equal(
      deriveTelegramDisplayName({
        name: "  Sokha Chan  ",
        givenName: "Sokha",
        preferredUsername: "@sokha",
      }),
      "Sokha Chan"
    )
    assert.equal(
      deriveTelegramDisplayName({
        name: "   ",
        givenName: "  Dara ",
        familyName: " Meas ",
        preferredUsername: "dara",
      }),
      "Dara Meas"
    )
    assert.equal(
      deriveTelegramDisplayName({
        preferredUsername: "@khmershop",
      }),
      "@khmershop"
    )
    assert.equal(
      deriveTelegramDisplayName({
        preferredUsername: "khmershop",
      }),
      "@khmershop"
    )
    assert.equal(
      deriveTelegramDisplayName({
        name: "",
        preferredUsername: "@",
      }),
      "Telegram user"
    )
    assert.equal(
      deriveTelegramDisplayName({
        name: "A".repeat(100),
      }).length,
      80
    )
  })
})

describe("verifyTelegramIdToken", () => {
  const rsaKeys = generateKeyPairSync("rsa", { modulusLength: 2048 })
  const ecKeys = generateKeyPairSync("ec", { namedCurve: "P-256" })

  const rsaJwk = {
    ...(rsaKeys.publicKey.export({ format: "jwk" }) as Record<string, unknown>),
    kid: "rsa-key-1",
    alg: "RS256",
    use: "sig",
  }
  const ecJwk = {
    ...(ecKeys.publicKey.export({ format: "jwk" }) as Record<string, unknown>),
    kid: "ec-key-1",
    alg: "ES256",
    use: "sig",
  }

  const originalFetch = globalThis.fetch

  beforeEach(() => {
    clearTelegramJwksCache()
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ keys: [rsaJwk, ecJwk] }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "cache-control": "public, max-age=300",
        },
      })) as typeof fetch
  })

  afterEach(() => {
    clearTelegramJwksCache()
    globalThis.fetch = originalFetch
  })

  it("verifies a valid RS256 ID token with nonce and extracts profile fields", async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = signJwtToken(
      { alg: "RS256", kid: "rsa-key-1", typ: "JWT" },
      {
        iss: TELEGRAM_ISSUER,
        aud: CLIENT_ID,
        sub: "tg-sub-42",
        id: 987654321,
        name: "Sokha Meas",
        preferred_username: "@sokha_meas",
        picture: "https://t.me/i/userpic/320/sokha.jpg",
        phone_number: "+85512345678",
        nonce: "nonce-123",
        iat: now,
        exp: now + 300,
      },
      rsaKeys.privateKey,
      "RS256"
    )

    const profile = await verifyTelegramIdToken(token, "nonce-123", {
      clientId: CLIENT_ID,
    })

    assert.deepEqual(profile, {
      sub: "tg-sub-42",
      telegramId: "987654321",
      name: "Sokha Meas",
      username: "sokha_meas",
      picture: "https://t.me/i/userpic/320/sokha.jpg",
      phoneNumber: "+85512345678",
    })
  })

  it("verifies a valid RS256 ID token when nonce claim is omitted", async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = signJwtToken(
      { alg: "RS256", kid: "rsa-key-1", typ: "JWT" },
      {
        iss: TELEGRAM_ISSUER,
        aud: CLIENT_ID,
        sub: "tg-sub-43",
        id: "11223344",
        given_name: "Vanna",
        family_name: "Keo",
        iat: now,
        exp: now + 300,
      },
      rsaKeys.privateKey,
      "RS256"
    )

    const profile = await verifyTelegramIdToken(token, "expected-nonce", {
      clientId: CLIENT_ID,
    })

    assert.deepEqual(profile, {
      sub: "tg-sub-43",
      telegramId: "11223344",
      name: "Vanna Keo",
      username: null,
      picture: null,
      phoneNumber: null,
    })
  })

  it("verifies a valid ES256 ID token using ieee-p1363 signatures", async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = signJwtToken(
      { alg: "ES256", kid: "ec-key-1", typ: "JWT" },
      {
        iss: TELEGRAM_ISSUER,
        aud: [CLIENT_ID, "other-aud"],
        azp: CLIENT_ID,
        sub: "tg-sub-ec",
        preferred_username: "ec_user",
        nonce: "ec-nonce",
        iat: now,
        exp: now + 300,
      },
      ecKeys.privateKey,
      "ES256"
    )

    const profile = await verifyTelegramIdToken(token, "ec-nonce", {
      clientId: CLIENT_ID,
    })

    assert.deepEqual(profile, {
      sub: "tg-sub-ec",
      telegramId: null,
      name: "@ec_user",
      username: "ec_user",
      picture: null,
      phoneNumber: null,
    })
  })

  it("rejects expired tokens beyond clock skew", async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = signJwtToken(
      { alg: "RS256", kid: "rsa-key-1" },
      {
        iss: TELEGRAM_ISSUER,
        aud: CLIENT_ID,
        sub: "tg-sub-exp",
        nonce: "n1",
        exp: now - 120,
      },
      rsaKeys.privateKey,
      "RS256"
    )

    await assert.rejects(
      () => verifyTelegramIdToken(token, "n1", { clientId: CLIENT_ID }),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.OAUTH_FAILED &&
        err.statusCode === 401
    )
  })

  it("rejects wrong issuer", async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = signJwtToken(
      { alg: "RS256", kid: "rsa-key-1" },
      {
        iss: "https://evil.example.com",
        aud: CLIENT_ID,
        sub: "tg-sub-iss",
        nonce: "n1",
        exp: now + 300,
      },
      rsaKeys.privateKey,
      "RS256"
    )

    await assert.rejects(
      () => verifyTelegramIdToken(token, "n1", { clientId: CLIENT_ID }),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.OAUTH_FAILED &&
        err.statusCode === 401
    )
  })

  it("rejects wrong audience", async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = signJwtToken(
      { alg: "RS256", kid: "rsa-key-1" },
      {
        iss: TELEGRAM_ISSUER,
        aud: "wrong-client-id",
        sub: "tg-sub-aud",
        nonce: "n1",
        exp: now + 300,
      },
      rsaKeys.privateKey,
      "RS256"
    )

    await assert.rejects(
      () => verifyTelegramIdToken(token, "n1", { clientId: CLIENT_ID }),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.OAUTH_FAILED &&
        err.statusCode === 401
    )
  })

  it("rejects tampered signatures", async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = signJwtToken(
      { alg: "RS256", kid: "rsa-key-1" },
      {
        iss: TELEGRAM_ISSUER,
        aud: CLIENT_ID,
        sub: "tg-sub-tamper",
        nonce: "n1",
        exp: now + 300,
      },
      rsaKeys.privateKey,
      "RS256"
    )
    const [h, p] = token.split(".")
    const tampered = `${h}.${base64urlJson({
      iss: TELEGRAM_ISSUER,
      aud: CLIENT_ID,
      sub: "attacker",
      nonce: "n1",
      exp: now + 300,
    })}.${token.split(".")[2]}`
    assert.notEqual(p, tampered.split(".")[1])

    await assert.rejects(
      () => verifyTelegramIdToken(tampered, "n1", { clientId: CLIENT_ID }),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.OAUTH_FAILED &&
        err.statusCode === 401
    )
  })

  it("rejects nonce mismatch", async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = signJwtToken(
      { alg: "RS256", kid: "rsa-key-1" },
      {
        iss: TELEGRAM_ISSUER,
        aud: CLIENT_ID,
        sub: "tg-sub-nonce",
        nonce: "wrong-nonce",
        exp: now + 300,
      },
      rsaKeys.privateKey,
      "RS256"
    )

    await assert.rejects(
      () => verifyTelegramIdToken(token, "expected-nonce", { clientId: CLIENT_ID }),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.OAUTH_FAILED &&
        err.statusCode === 401
    )
  })

  it("rejects alg: none tokens", async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = signJwtToken(
      { alg: "none", kid: "rsa-key-1" },
      {
        iss: TELEGRAM_ISSUER,
        aud: CLIENT_ID,
        sub: "tg-sub-none",
        nonce: "n1",
        exp: now + 300,
      },
      null,
      "none"
    )

    await assert.rejects(
      () => verifyTelegramIdToken(token, "n1", { clientId: CLIENT_ID }),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.OAUTH_FAILED &&
        err.statusCode === 401
    )
  })

  it("rejects when JWK alg disagrees with token header alg", async () => {
    const now = Math.floor(Date.now() / 1000)
    // Sign with ES256 key but present kid of RS256 JWK or vice versa
    const token = signJwtToken(
      { alg: "RS256", kid: "ec-key-1" },
      {
        iss: TELEGRAM_ISSUER,
        aud: CLIENT_ID,
        sub: "tg-sub-alg-mismatch",
        nonce: "n1",
        exp: now + 300,
      },
      rsaKeys.privateKey,
      "RS256"
    )

    await assert.rejects(
      () => verifyTelegramIdToken(token, "n1", { clientId: CLIENT_ID }),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.OAUTH_FAILED &&
        err.statusCode === 401
    )
  })

  it("refreshes JWKS once on unknown kid when cache is warm", async () => {
    const rotatedKeys = generateKeyPairSync("rsa", { modulusLength: 2048 })
    const rotatedJwk = {
      ...(rotatedKeys.publicKey.export({ format: "jwk" }) as Record<
        string,
        unknown
      >),
      kid: "rsa-key-2",
      alg: "RS256",
      use: "sig",
    }

    let fetchCount = 0
    globalThis.fetch = (async () => {
      fetchCount += 1
      const keys = fetchCount === 1 ? [rsaJwk] : [rsaJwk, rotatedJwk]
      return new Response(JSON.stringify({ keys }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "cache-control": "public, max-age=300",
        },
      })
    }) as typeof fetch

    const now = Math.floor(Date.now() / 1000)
    const firstToken = signJwtToken(
      { alg: "RS256", kid: "rsa-key-1" },
      {
        iss: TELEGRAM_ISSUER,
        aud: CLIENT_ID,
        sub: "tg-sub-1",
        nonce: "n1",
        exp: now + 300,
      },
      rsaKeys.privateKey,
      "RS256"
    )
    await verifyTelegramIdToken(firstToken, "n1", { clientId: CLIENT_ID })
    assert.equal(fetchCount, 1)

    // Warm cache hit does not fetch again
    await verifyTelegramIdToken(firstToken, "n1", { clientId: CLIENT_ID })
    assert.equal(fetchCount, 1)

    // Unknown kid triggers one forced refresh and succeeds
    const rotatedToken = signJwtToken(
      { alg: "RS256", kid: "rsa-key-2" },
      {
        iss: TELEGRAM_ISSUER,
        aud: CLIENT_ID,
        sub: "tg-sub-2",
        nonce: "n2",
        exp: now + 300,
      },
      rotatedKeys.privateKey,
      "RS256"
    )
    const profile = await verifyTelegramIdToken(rotatedToken, "n2", {
      clientId: CLIENT_ID,
    })
    assert.equal(fetchCount, 2)
    assert.equal(profile.sub, "tg-sub-2")
  })
})
