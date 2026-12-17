import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import { describe, it } from "node:test"

import { ERROR_CODES } from "@hangbong/contracts"

import { AppError } from "../../src/lib/errors.js"
import {
  buildAllowedFacebookRedirectUris,
  computeFacebookAppSecretProof,
  deriveFacebookDisplayName,
  extractFacebookPictureUrl,
  normalizeFacebookEmail,
  normalizeFacebookScopes,
  parseFacebookRedirectUris,
  resolveFacebookRedirectUriWithConfig,
} from "../../src/lib/facebook-oauth-pure.js"

process.env.REDIS_URL ??= "redis://127.0.0.1:6379"
process.env.JWT_SECRET ??= "test-jwt-secret-for-facebook-oauth"

const { exchangeFacebookCode, fetchFacebookProfile } = await import(
  "../../src/lib/facebook-oauth.js"
)

describe("facebook oauth helpers", () => {
  it("parses and validates redirect URIs across dev loopback and strict prod", () => {
    assert.deepEqual(
      parseFacebookRedirectUris(
        " http://localhost:3000/api/auth/facebook/callback/ , https://preprod.example.com/api/auth/facebook/callback , http://localhost:3000/api/auth/facebook/callback "
      ),
      [
        "http://localhost:3000/api/auth/facebook/callback",
        "https://preprod.example.com/api/auth/facebook/callback",
      ]
    )

    const devConfig = {
      facebookRedirectUri: "http://localhost:3000/api/auth/facebook/callback",
      miniAppBaseUrl: "http://localhost:3000",
      corsOrigin: "http://localhost:3000",
      nodeEnv: "development",
    }
    assert.equal(
      buildAllowedFacebookRedirectUris(devConfig).has(
        "http://127.0.0.1:3000/api/auth/facebook/callback"
      ),
      true
    )
    assert.deepEqual(
      resolveFacebookRedirectUriWithConfig(
        devConfig,
        "http://127.0.0.1:3000/api/auth/facebook/callback"
      ),
      {
        ok: true,
        redirectUri: "http://127.0.0.1:3000/api/auth/facebook/callback",
      }
    )

    const prodConfig = {
      facebookRedirectUri:
        "https://preprod.hangbong.app/api/auth/facebook/callback,https://hangbong-preprod.vercel.app/api/auth/facebook/callback",
      miniAppBaseUrl: "https://hangbong-preprod.vercel.app",
      corsOrigin: "https://hangbong-preprod.vercel.app",
      nodeEnv: "production",
    }
    assert.deepEqual(resolveFacebookRedirectUriWithConfig(prodConfig), {
      ok: true,
      redirectUri: "https://preprod.hangbong.app/api/auth/facebook/callback",
    })
    assert.deepEqual(
      resolveFacebookRedirectUriWithConfig(
        prodConfig,
        "https://evil.example.com/api/auth/facebook/callback"
      ),
      {
        ok: false,
        message: "Facebook OAuth redirect URI is not allowed",
      }
    )
  })

  it("normalizes scopes, display names, emails, pictures, and appsecret_proof", () => {
    assert.equal(normalizeFacebookScopes(), "public_profile,email")
    assert.equal(normalizeFacebookScopes("  "), "public_profile,email")
    assert.equal(
      normalizeFacebookScopes("email, pages_show_list, public_profile, unknown"),
      "public_profile,email"
    )

    assert.equal(
      deriveFacebookDisplayName({
        name: "  Sokha Chan  ",
        firstName: "Sokha",
        email: "sokha@example.com",
      }),
      "Sokha Chan"
    )
    assert.equal(
      deriveFacebookDisplayName({
        name: "  ",
        firstName: " Dara ",
        lastName: " Meas ",
      }),
      "Dara Meas"
    )
    assert.equal(
      deriveFacebookDisplayName({ email: "merchant.shop@example.com" }),
      "merchant.shop"
    )
    assert.equal(deriveFacebookDisplayName({}), "Facebook user")
    assert.equal(
      deriveFacebookDisplayName({ name: "A".repeat(120) }).length,
      80
    )

    assert.equal(normalizeFacebookEmail(" Owner@Example.COM "), "owner@example.com")
    assert.equal(normalizeFacebookEmail("bad email@example.com"), null)
    assert.equal(normalizeFacebookEmail("not-an-email"), null)

    assert.equal(
      extractFacebookPictureUrl({
        data: {
          url: "https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=123",
          is_silhouette: false,
        },
      }),
      "https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=123"
    )
    assert.equal(
      extractFacebookPictureUrl({
        data: {
          url: "https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=123",
          is_silhouette: true,
        },
      }),
      null
    )
    assert.equal(
      extractFacebookPictureUrl({
        data: { url: "http://insecure.example.com/a.jpg", is_silhouette: false },
      }),
      null
    )

    const expectedProof = createHmac("sha256", "fb-secret")
      .update("fb-token")
      .digest("hex")
    assert.equal(
      computeFacebookAppSecretProof("fb-token", "fb-secret"),
      expectedProof
    )
  })

  it("exchanges code via POST form body and fetches verified profile with Bearer + appsecret_proof", async () => {
    const exchanged = await exchangeFacebookCode(
      {
        code: "fb-auth-code",
        redirectUri: "https://hangbong.app/api/auth/facebook/callback",
      },
      {
        clientId: "fb-app-id",
        clientSecret: "fb-app-secret",
        graphVersion: "v21.0",
        fetchImpl: async (input, init) => {
          const url = new URL(String(input))
          assert.equal(url.pathname, "/v21.0/oauth/access_token")
          assert.equal(url.search, "")
          assert.equal(init?.method, "POST")
          assert.equal(init?.redirect, "error")
          const body = new URLSearchParams(String(init?.body))
          assert.equal(body.get("client_id"), "fb-app-id")
          assert.equal(body.get("client_secret"), "fb-app-secret")
          assert.equal(body.get("code"), "fb-auth-code")
          assert.equal(
            body.get("redirect_uri"),
            "https://hangbong.app/api/auth/facebook/callback"
          )
          return new Response(JSON.stringify({ access_token: "fb-user-token" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
        },
      }
    )
    assert.deepEqual(exchanged, { accessToken: "fb-user-token" })

    await assert.rejects(
      () =>
        exchangeFacebookCode(
          {
            code: "bad-code",
            redirectUri: "https://hangbong.app/api/auth/facebook/callback",
          },
          {
            clientId: "fb-app-id",
            clientSecret: "fb-app-secret",
            fetchImpl: async () =>
              new Response(JSON.stringify({ error: { message: "bad code" } }), {
                status: 400,
                headers: { "content-type": "application/json" },
              }),
          }
        ),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.OAUTH_FAILED &&
        err.statusCode === 401
    )

    await assert.rejects(
      () =>
        exchangeFacebookCode(
          {
            code: "net-code",
            redirectUri: "https://hangbong.app/api/auth/facebook/callback",
          },
          {
            clientId: "fb-app-id",
            clientSecret: "fb-app-secret",
            fetchImpl: async () => {
              throw new Error("ECONNREFUSED")
            },
          }
        ),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.OAUTH_FAILED &&
        err.statusCode === 502
    )

    const profile = await fetchFacebookProfile("fb-user-token", {
      clientSecret: "fb-app-secret",
      graphVersion: "v21.0",
      fetchImpl: async (input, init) => {
        const url = new URL(String(input))
        assert.equal(url.pathname, "/v21.0/me")
        assert.equal(url.searchParams.get("access_token"), null)
        assert.equal(
          url.searchParams.get("appsecret_proof"),
          computeFacebookAppSecretProof("fb-user-token", "fb-app-secret")
        )
        const headers = new Headers(init?.headers)
        assert.equal(headers.get("authorization"), "Bearer fb-user-token")
        return new Response(
          JSON.stringify({
            id: "102200330044",
            first_name: "Sokha",
            last_name: "Meas",
            picture: {
              data: {
                url: "https://platform-lookaside.fbsbx.com/pic.jpg",
                is_silhouette: false,
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      },
    })
    assert.deepEqual(profile, {
      id: "102200330044",
      email: null,
      name: "Sokha Meas",
      picture: "https://platform-lookaside.fbsbx.com/pic.jpg",
    })

    await assert.rejects(
      () =>
        fetchFacebookProfile("fb-user-token", {
          clientSecret: "fb-app-secret",
          fetchImpl: async () =>
            new Response(JSON.stringify({ name: "No Id" }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
        }),
      (err: unknown) =>
        err instanceof AppError &&
        err.code === ERROR_CODES.OAUTH_FAILED &&
        err.statusCode === 401
    )
  })
})
