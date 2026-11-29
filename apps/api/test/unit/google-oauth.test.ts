import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  buildAllowedGoogleRedirectUris,
  parseGoogleRedirectUris,
  resolveGoogleRedirectUriWithConfig,
} from "../../src/lib/google-oauth-pure.js"

describe("google oauth redirect uri helpers", () => {
  it("parses comma-separated redirect URIs and strips trailing slashes", () => {
    assert.deepEqual(
      parseGoogleRedirectUris(
        " http://localhost:3000/api/auth/google/callback/ , https://preprod.example.com/api/auth/google/callback , http://localhost:3000/api/auth/google/callback "
      ),
      [
        "http://localhost:3000/api/auth/google/callback",
        "https://preprod.example.com/api/auth/google/callback",
      ]
    )
  })

  it("allows loopback equivalence in development but keeps production strict", () => {
    const devConfig = {
      googleRedirectUri: "http://localhost:3000/api/auth/google/callback",
      miniAppBaseUrl: "http://localhost:3000",
      corsOrigin: "http://localhost:3000",
      nodeEnv: "development",
    }
    const devAllowed = buildAllowedGoogleRedirectUris(devConfig)
    assert.equal(
      devAllowed.has("http://127.0.0.1:3000/api/auth/google/callback"),
      true
    )

    assert.deepEqual(
      resolveGoogleRedirectUriWithConfig(
        devConfig,
        "http://127.0.0.1:3000/api/auth/google/callback"
      ),
      {
        ok: true,
        redirectUri: "http://127.0.0.1:3000/api/auth/google/callback",
      }
    )

    const prodConfig = {
      googleRedirectUri:
        "https://preprod.hangbong.app/api/auth/google/callback,https://hangbong-preprod.vercel.app/api/auth/google/callback",
      miniAppBaseUrl: "https://hangbong-preprod.vercel.app",
      corsOrigin: "https://hangbong-preprod.vercel.app",
      nodeEnv: "production",
    }
    assert.deepEqual(resolveGoogleRedirectUriWithConfig(prodConfig), {
      ok: true,
      redirectUri: "https://preprod.hangbong.app/api/auth/google/callback",
    })
    assert.deepEqual(
      resolveGoogleRedirectUriWithConfig(
        prodConfig,
        "https://hangbong-preprod.vercel.app/api/auth/google/callback/"
      ),
      {
        ok: true,
        redirectUri: "https://hangbong-preprod.vercel.app/api/auth/google/callback",
      }
    )
    assert.deepEqual(
      resolveGoogleRedirectUriWithConfig(
        prodConfig,
        "https://evil.example.com/api/auth/google/callback"
      ),
      {
        ok: false,
        message: "Google OAuth redirect URI is not allowed",
      }
    )
  })
})
