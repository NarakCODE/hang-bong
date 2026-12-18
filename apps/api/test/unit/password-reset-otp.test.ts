import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  evaluateOtpAttempt,
  evaluateOtpResend,
  hashOtpValue,
  resolveRemainingTtlSeconds,
  verifyOtpHash,
} from "../../src/lib/otp-pure.js"
import {
  PASSWORD_CHANGED_EMAIL_SUBJECT,
  PASSWORD_RESET_OTP_EMAIL_SUBJECT,
  PASSWORD_RESET_OTP_MAX_ATTEMPTS,
  PASSWORD_RESET_OTP_MAX_RESENDS,
  PASSWORD_RESET_OTP_REDIS_PREFIX,
  PASSWORD_RESET_OTP_RESEND_COOLDOWN_SECONDS,
  PASSWORD_RESET_OTP_TTL_SECONDS,
  PASSWORD_RESET_TOKEN_TTL_SECONDS,
  buildPasswordChangedEmailHtml,
  buildPasswordChangedEmailText,
  buildPasswordResetOtpEmailHtml,
  buildPasswordResetOtpEmailText,
  buildPasswordResetOtpRedisKey,
  parsePendingPasswordResetRecord,
} from "../../src/lib/password-reset-otp-pure.js"

describe("password-reset OTP pure helpers", () => {
  it("exports expected password-reset OTP constants", () => {
    assert.equal(PASSWORD_RESET_OTP_TTL_SECONDS, 600)
    assert.equal(PASSWORD_RESET_TOKEN_TTL_SECONDS, 900)
    assert.equal(PASSWORD_RESET_OTP_RESEND_COOLDOWN_SECONDS, 60)
    assert.equal(PASSWORD_RESET_OTP_MAX_ATTEMPTS, 5)
    assert.equal(PASSWORD_RESET_OTP_MAX_RESENDS, 3)
    assert.equal(PASSWORD_RESET_OTP_REDIS_PREFIX, "hb:pwreset:otp:")
    assert.equal(
      PASSWORD_RESET_OTP_EMAIL_SUBJECT,
      "Your HangBong password reset code"
    )
    assert.equal(
      PASSWORD_CHANGED_EMAIL_SUBJECT,
      "Your HangBong password was changed"
    )
  })

  it("builds hashed Redis keys without embedding raw verification tokens", () => {
    const token = "raw-pwreset-verification-token-12345"
    const key = buildPasswordResetOtpRedisKey(token)
    assert.ok(key.startsWith(PASSWORD_RESET_OTP_REDIS_PREFIX))
    assert.equal(key.includes(token), false)
    assert.equal(
      key,
      `${PASSWORD_RESET_OTP_REDIS_PREFIX}${hashOtpValue(token)}`
    )
    assert.equal(key.slice(PASSWORD_RESET_OTP_REDIS_PREFIX.length).length, 64)
  })

  it("parses valid real and decoy pending password reset records and rejects malformed payloads", () => {
    const realRecord = {
      userId: "user-123",
      email: "merchant@example.com",
      displayName: "Sokha",
      otpHash: hashOtpValue("654321"),
      attempts: 1,
      resendCount: 2,
      lastSentAt: 1_700_000_000_000,
    }
    assert.deepEqual(
      parsePendingPasswordResetRecord(JSON.stringify(realRecord)),
      realRecord
    )

    const decoyRecord = {
      userId: null,
      email: "unknown@example.com",
      displayName: null,
      otpHash: hashOtpValue("decoy-random-seed"),
      attempts: 0,
      resendCount: 0,
      lastSentAt: 1_700_000_000_000,
    }
    assert.deepEqual(
      parsePendingPasswordResetRecord(JSON.stringify(decoyRecord)),
      decoyRecord
    )

    assert.equal(parsePendingPasswordResetRecord(null), null)
    assert.equal(parsePendingPasswordResetRecord("not-json"), null)
    assert.equal(parsePendingPasswordResetRecord("null"), null)
    assert.equal(parsePendingPasswordResetRecord("{}"), null)
    assert.equal(
      parsePendingPasswordResetRecord(
        JSON.stringify({ ...realRecord, userId: "" })
      ),
      null
    )
    assert.equal(
      parsePendingPasswordResetRecord(
        JSON.stringify({ ...realRecord, userId: 42 })
      ),
      null
    )
    assert.equal(
      parsePendingPasswordResetRecord(
        JSON.stringify({ ...realRecord, email: "" })
      ),
      null
    )
    assert.equal(
      parsePendingPasswordResetRecord(
        JSON.stringify({ ...realRecord, displayName: 123 })
      ),
      null
    )
    assert.equal(
      parsePendingPasswordResetRecord(
        JSON.stringify({ ...realRecord, otpHash: "" })
      ),
      null
    )
    assert.equal(
      parsePendingPasswordResetRecord(
        JSON.stringify({ ...realRecord, attempts: -1 })
      ),
      null
    )
    assert.equal(
      parsePendingPasswordResetRecord(
        JSON.stringify({ ...realRecord, attempts: 1.5 })
      ),
      null
    )
    assert.equal(
      parsePendingPasswordResetRecord(
        JSON.stringify({ ...realRecord, resendCount: -1 })
      ),
      null
    )
    assert.equal(
      parsePendingPasswordResetRecord(
        JSON.stringify({ ...realRecord, resendCount: 0.5 })
      ),
      null
    )
    assert.equal(
      parsePendingPasswordResetRecord(
        JSON.stringify({ ...realRecord, lastSentAt: -1 })
      ),
      null
    )
  })

  it("enforces resend cooldown (60s), max resends (3), 5-attempt lockout, and remaining TTL", () => {
    const sentAt = 1_700_000_000_000
    const resendOptions = {
      cooldownSeconds: PASSWORD_RESET_OTP_RESEND_COOLDOWN_SECONDS,
      maxResends: PASSWORD_RESET_OTP_MAX_RESENDS,
    }

    assert.deepEqual(
      evaluateOtpResend({ resendCount: 0, lastSentAt: sentAt }, sentAt, resendOptions),
      { allowed: false, reason: "cooldown", retryAfterSeconds: 60 }
    )
    assert.deepEqual(
      evaluateOtpResend(
        { resendCount: 1, lastSentAt: sentAt },
        sentAt + 59_999,
        resendOptions
      ),
      { allowed: false, reason: "cooldown", retryAfterSeconds: 1 }
    )
    assert.deepEqual(
      evaluateOtpResend(
        { resendCount: 2, lastSentAt: sentAt },
        sentAt + 60_000,
        resendOptions
      ),
      { allowed: true }
    )
    assert.deepEqual(
      evaluateOtpResend(
        { resendCount: PASSWORD_RESET_OTP_MAX_RESENDS, lastSentAt: sentAt },
        sentAt + 120_000,
        resendOptions
      ),
      { allowed: false, reason: "max_resends" }
    )

    assert.deepEqual(evaluateOtpAttempt(0, PASSWORD_RESET_OTP_MAX_ATTEMPTS), {
      exhausted: false,
      nextAttempts: 1,
      remainingAttempts: 4,
    })
    assert.deepEqual(evaluateOtpAttempt(3, PASSWORD_RESET_OTP_MAX_ATTEMPTS), {
      exhausted: false,
      nextAttempts: 4,
      remainingAttempts: 1,
    })
    assert.deepEqual(evaluateOtpAttempt(4, PASSWORD_RESET_OTP_MAX_ATTEMPTS), {
      exhausted: true,
      nextAttempts: 5,
      remainingAttempts: 0,
    })

    const otpHash = hashOtpValue("004219")
    assert.equal(verifyOtpHash("004219", otpHash), true)
    assert.equal(verifyOtpHash(" 004219 ", otpHash), true)
    assert.equal(verifyOtpHash("004218", otpHash), false)

    assert.equal(
      resolveRemainingTtlSeconds(480, PASSWORD_RESET_OTP_TTL_SECONDS),
      480
    )
    assert.equal(
      resolveRemainingTtlSeconds(11.1, PASSWORD_RESET_OTP_TTL_SECONDS),
      12
    )
    assert.equal(
      resolveRemainingTtlSeconds(-1, PASSWORD_RESET_OTP_TTL_SECONDS),
      PASSWORD_RESET_OTP_TTL_SECONDS
    )
  })

  it("escapes HTML and includes required details in OTP and password-changed emails", () => {
    const displayName = `Bob <script>alert("xss")</script> & 'Co'`
    const code = "093412"

    const otpHtml = buildPasswordResetOtpEmailHtml(displayName, code)
    assert.equal(otpHtml.includes("<script>"), false)
    assert.ok(
      otpHtml.includes(
        "Bob &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;Co&#39;"
      )
    )
    assert.ok(otpHtml.includes(code))
    assert.ok(otpHtml.includes("10 minutes"))
    assert.ok(otpHtml.includes("-webkit-user-select:all;user-select:all"))
    assert.ok(otpHtml.includes(`>${code}</span>`))
    assert.ok(otpHtml.includes(`${code} is your HangBong password reset code`))

    const otpText = buildPasswordResetOtpEmailText("Bob", code)
    assert.ok(otpText.includes("Hi Bob,"))
    assert.ok(otpText.includes(`\n${code}\n`))
    assert.ok(otpText.includes("10 minutes"))

    const changedAt = new Date("2026-12-02T14:30:00.000Z")
    const changedHtml = buildPasswordChangedEmailHtml(displayName, changedAt)
    assert.equal(changedHtml.includes("<script>"), false)
    assert.ok(
      changedHtml.includes(
        "Bob &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;Co&#39;"
      )
    )
    assert.ok(changedHtml.includes("2026-12-02T14:30:00.000Z"))
    assert.match(changedHtml, /signed out/i)
    assert.match(changedHtml, /reset your password immediately/i)

    const changedText = buildPasswordChangedEmailText("Bob", changedAt)
    assert.ok(changedText.includes("Hi Bob,"))
    assert.ok(changedText.includes("2026-12-02T14:30:00.000Z"))
    assert.match(changedText, /signed out/i)
    assert.match(changedText, /reset your password immediately/i)
  })
})
