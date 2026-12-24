import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  SIGNUP_COMPLETE_REDIS_PREFIX,
  SIGNUP_OTP_EMAIL_SUBJECT,
  SIGNUP_OTP_MAX_ATTEMPTS,
  SIGNUP_OTP_MAX_RESENDS,
  SIGNUP_OTP_REDIS_PREFIX,
  SIGNUP_OTP_RESEND_COOLDOWN_SECONDS,
  SIGNUP_OTP_TTL_SECONDS,
  buildSignupCompleteRedisKey,
  buildSignupOtpEmailHtml,
  buildSignupOtpEmailText,
  buildSignupOtpRedisKey,
  evaluateSignupOtpAttempt,
  evaluateSignupOtpResend,
  formatSixDigitOtp,
  generateSixDigitOtp,
  hashSignupOtpValue,
  parsePendingSignupRecord,
  parseVerifiedSignupRecord,
  resolveRemainingTtlSeconds,
  verifySignupOtpHash,
} from "../../src/lib/signup-otp-pure.js"

describe("signup OTP pure helpers", () => {
  it("formats and generates 6-digit numeric OTP codes with zero padding", () => {
    assert.equal(formatSixDigitOtp(0), "000000")
    assert.equal(formatSixDigitOtp(7), "000007")
    assert.equal(formatSixDigitOtp(4201), "004201")
    assert.equal(formatSixDigitOtp(999_999), "999999")

    assert.throws(() => formatSixDigitOtp(-1), RangeError)
    assert.throws(() => formatSixDigitOtp(1_000_000), RangeError)
    assert.throws(() => formatSixDigitOtp(12.5), RangeError)
    assert.throws(() => formatSixDigitOtp(Number.NaN), RangeError)

    for (let i = 0; i < 50; i += 1) {
      const code = generateSixDigitOtp()
      assert.match(code, /^\d{6}$/)
    }
  })

  it("builds hashed Redis keys without embedding raw tokens", () => {
    const token = "raw-secret-verification-token-12345"
    const key = buildSignupOtpRedisKey(token)
    assert.ok(key.startsWith(SIGNUP_OTP_REDIS_PREFIX))
    assert.equal(key.includes(token), false)
    assert.equal(
      key,
      `${SIGNUP_OTP_REDIS_PREFIX}${hashSignupOtpValue(token)}`
    )
    assert.equal(
      key.slice(SIGNUP_OTP_REDIS_PREFIX.length).length,
      64
    )

    const completeToken = "raw-secret-completion-token-12345"
    const completeKey = buildSignupCompleteRedisKey(completeToken)
    assert.ok(completeKey.startsWith(SIGNUP_COMPLETE_REDIS_PREFIX))
    assert.equal(completeKey.includes(completeToken), false)
    assert.equal(
      completeKey,
      `${SIGNUP_COMPLETE_REDIS_PREFIX}${hashSignupOtpValue(completeToken)}`
    )
    assert.equal(
      completeKey.slice(SIGNUP_COMPLETE_REDIS_PREFIX.length).length,
      64
    )
  })

  it("verifies OTP hashes in constant time and handles invalid hashes safely", () => {
    const code = "048291"
    const otpHash = hashSignupOtpValue(code)

    assert.equal(verifySignupOtpHash("048291", otpHash), true)
    assert.equal(verifySignupOtpHash(" 048291 ", otpHash), true)
    assert.equal(verifySignupOtpHash("048292", otpHash), false)
    assert.equal(verifySignupOtpHash("000000", otpHash), false)
    assert.equal(verifySignupOtpHash("048291", "short-hash"), false)
    assert.equal(verifySignupOtpHash("048291", ""), false)
  })

  it("parses valid pending and verified signup records and rejects malformed payloads", () => {
    const valid = {
      email: "merchant@example.com",
      displayName: "Sokha",
      otpHash: hashSignupOtpValue("123456"),
      attempts: 1,
      resendCount: 0,
      lastSentAt: 1_700_000_000_000,
    }
    assert.deepEqual(parsePendingSignupRecord(JSON.stringify(valid)), valid)

    assert.equal(parsePendingSignupRecord(null), null)
    assert.equal(parsePendingSignupRecord("not-json"), null)
    assert.equal(parsePendingSignupRecord("null"), null)
    assert.equal(parsePendingSignupRecord("{}"), null)
    assert.equal(
      parsePendingSignupRecord(JSON.stringify({ ...valid, email: "" })),
      null
    )
    assert.equal(
      parsePendingSignupRecord(JSON.stringify({ ...valid, attempts: -1 })),
      null
    )
    assert.equal(
      parsePendingSignupRecord(JSON.stringify({ ...valid, attempts: 1.5 })),
      null
    )
    assert.equal(
      parsePendingSignupRecord(JSON.stringify({ ...valid, resendCount: -1 })),
      null
    )
    assert.equal(
      parsePendingSignupRecord(JSON.stringify({ ...valid, lastSentAt: -10 })),
      null
    )

    const verified = {
      email: "merchant@example.com",
      displayName: "Sokha",
    }
    assert.deepEqual(
      parseVerifiedSignupRecord(JSON.stringify(verified)),
      verified
    )
    assert.equal(parseVerifiedSignupRecord(null), null)
    assert.equal(parseVerifiedSignupRecord("not-json"), null)
    assert.equal(
      parseVerifiedSignupRecord(JSON.stringify({ email: "", displayName: "Sokha" })),
      null
    )
    // An empty name is fine: it is asked for after the email is verified.
    assert.deepEqual(
      parseVerifiedSignupRecord(JSON.stringify({ email: "a@b.com", displayName: "" })),
      { email: "a@b.com", displayName: "" }
    )
  })

  it("enforces resend cooldown (60s) and max resends (3)", () => {
    const sentAt = 1_700_000_000_000

    assert.deepEqual(
      evaluateSignupOtpResend({ resendCount: 0, lastSentAt: sentAt }, sentAt),
      { allowed: false, reason: "cooldown", retryAfterSeconds: 60 }
    )
    assert.deepEqual(
      evaluateSignupOtpResend(
        { resendCount: 0, lastSentAt: sentAt },
        sentAt + 15_200
      ),
      { allowed: false, reason: "cooldown", retryAfterSeconds: 45 }
    )
    assert.deepEqual(
      evaluateSignupOtpResend(
        { resendCount: 1, lastSentAt: sentAt },
        sentAt + 59_999
      ),
      { allowed: false, reason: "cooldown", retryAfterSeconds: 1 }
    )
    assert.deepEqual(
      evaluateSignupOtpResend(
        { resendCount: 0, lastSentAt: sentAt },
        sentAt - 5_000
      ),
      { allowed: false, reason: "cooldown", retryAfterSeconds: 60 }
    )
    assert.deepEqual(
      evaluateSignupOtpResend(
        { resendCount: 2, lastSentAt: sentAt },
        sentAt + SIGNUP_OTP_RESEND_COOLDOWN_SECONDS * 1000
      ),
      { allowed: true }
    )
    assert.deepEqual(
      evaluateSignupOtpResend(
        { resendCount: SIGNUP_OTP_MAX_RESENDS, lastSentAt: sentAt },
        sentAt + 120_000
      ),
      { allowed: false, reason: "max_resends" }
    )
    assert.deepEqual(
      evaluateSignupOtpResend(
        { resendCount: SIGNUP_OTP_MAX_RESENDS, lastSentAt: sentAt },
        sentAt + 5_000
      ),
      { allowed: false, reason: "max_resends" }
    )
  })

  it("evaluates verification attempts up to the cap of 5 and preserves remaining TTL", () => {
    assert.equal(SIGNUP_OTP_MAX_ATTEMPTS, 5)
    assert.deepEqual(evaluateSignupOtpAttempt(0), {
      exhausted: false,
      nextAttempts: 1,
      remainingAttempts: 4,
    })
    assert.deepEqual(evaluateSignupOtpAttempt(3), {
      exhausted: false,
      nextAttempts: 4,
      remainingAttempts: 1,
    })
    assert.deepEqual(evaluateSignupOtpAttempt(4), {
      exhausted: true,
      nextAttempts: 5,
      remainingAttempts: 0,
    })

    assert.equal(resolveRemainingTtlSeconds(420), 420)
    assert.equal(resolveRemainingTtlSeconds(12.2), 13)
    assert.equal(resolveRemainingTtlSeconds(0), SIGNUP_OTP_TTL_SECONDS)
    assert.equal(resolveRemainingTtlSeconds(-1), SIGNUP_OTP_TTL_SECONDS)
    assert.equal(resolveRemainingTtlSeconds(-2), SIGNUP_OTP_TTL_SECONDS)
  })

  it("builds escaped HTML and plain-text verification emails with OTP and expiry", () => {
    assert.equal(SIGNUP_OTP_EMAIL_SUBJECT, "Your HangBong verification code")

    const displayName = `Dara <script>alert("xss")</script> & 'Co'`
    const code = "093412"

    const html = buildSignupOtpEmailHtml(displayName, code)
    assert.equal(html.includes("<script>"), false)
    assert.ok(
      html.includes(
        "Dara &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;Co&#39;"
      )
    )
    assert.ok(html.includes(code))
    assert.ok(html.includes("10 minutes"))
    assert.ok(html.includes("-webkit-user-select:all;user-select:all"))
    assert.ok(html.includes(`>${code}</span>`))
    assert.ok(html.includes(`${code} is your HangBong verification code`))

    const text = buildSignupOtpEmailText("Dara", code)
    assert.ok(text.includes("Hi Dara,"))
    assert.ok(text.includes(`\n${code}\n`))
    assert.ok(text.includes("10 minutes"))
  })
})
