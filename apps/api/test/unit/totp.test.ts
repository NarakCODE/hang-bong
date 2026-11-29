import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  generateTotpSecret,
  otpauthUrl,
  totpCode,
  verifyTotp,
} from "../../src/lib/totp.js"

describe("TOTP helpers", () => {
  it("generates base32 secrets and verifies codes within +/- 1 window", () => {
    const secret = generateTotpSecret()
    assert.match(secret, /^[A-Z2-7]{32}$/)

    const now = 1_700_000_000_000
    const current = totpCode(secret, now)
    const prev = totpCode(secret, now - 30_000)
    const next = totpCode(secret, now + 30_000)
    const tooOld = totpCode(secret, now - 90_000)

    assert.match(current, /^\d{6}$/)
    assert.equal(verifyTotp(secret, current, now), true)
    assert.equal(verifyTotp(secret, prev, now), true)
    assert.equal(verifyTotp(secret, next, now), true)
    if (tooOld !== current && tooOld !== prev && tooOld !== next) {
      assert.equal(verifyTotp(secret, tooOld, now), false)
    }
    assert.equal(verifyTotp(secret, "abcdef", now), false)
    assert.equal(verifyTotp(secret, "12345", now), false)
  })

  it("formats otpauth URL with encoded email", () => {
    const url = otpauthUrl("JBSWY3DPEHPK3PXP", "owner+1@example.com")
    assert.equal(
      url,
      "otpauth://totp/HangBong%3Aowner%2B1%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=HangBong&digits=6&period=30"
    )
  })
})
