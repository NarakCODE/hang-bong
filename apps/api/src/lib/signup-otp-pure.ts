import { createHash, randomInt, timingSafeEqual } from "node:crypto"

import { escapeHtml } from "./html.js"

export const SIGNUP_OTP_TTL_SECONDS = 10 * 60
export const SIGNUP_COMPLETE_TTL_SECONDS = 15 * 60
export const SIGNUP_OTP_RESEND_COOLDOWN_SECONDS = 60
export const SIGNUP_OTP_MAX_ATTEMPTS = 5
export const SIGNUP_OTP_MAX_RESENDS = 3
export const SIGNUP_OTP_REDIS_PREFIX = "hb:signup:otp:"
export const SIGNUP_COMPLETE_REDIS_PREFIX = "hb:signup:complete:"
export const SIGNUP_OTP_EMAIL_SUBJECT = "Your HangBong verification code"

export interface PendingSignupRecord {
  email: string
  displayName: string
  otpHash: string
  attempts: number
  resendCount: number
  lastSentAt: number
}

export interface VerifiedSignupRecord {
  email: string
  displayName: string
}

export type SignupOtpResendDecision =
  | { allowed: true }
  | { allowed: false; reason: "cooldown"; retryAfterSeconds: number }
  | { allowed: false; reason: "max_resends" }

export interface SignupOtpAttemptDecision {
  exhausted: boolean
  nextAttempts: number
  remainingAttempts: number
}

export function formatSixDigitOtp(value: number): string {
  if (!Number.isInteger(value) || value < 0 || value >= 1_000_000) {
    throw new RangeError(
      `OTP value must be an integer between 0 and 999999, received ${value}`
    )
  }
  return String(value).padStart(6, "0")
}

export function generateSixDigitOtp(): string {
  return formatSixDigitOtp(randomInt(0, 1_000_000))
}

export function hashSignupOtpValue(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex")
}

export function buildSignupOtpRedisKey(verificationToken: string): string {
  return `${SIGNUP_OTP_REDIS_PREFIX}${hashSignupOtpValue(verificationToken)}`
}

export function buildSignupCompleteRedisKey(completionToken: string): string {
  return `${SIGNUP_COMPLETE_REDIS_PREFIX}${hashSignupOtpValue(completionToken)}`
}

export function verifySignupOtpHash(
  code: string,
  expectedOtpHash: string
): boolean {
  const actual = Buffer.from(hashSignupOtpValue(code.trim()), "utf8")
  const expected = Buffer.from(expectedOtpHash, "utf8")
  if (actual.length !== expected.length) {
    return false
  }
  return timingSafeEqual(actual, expected)
}

export function parsePendingSignupRecord(
  raw: string | null
): PendingSignupRecord | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null) return null
    const candidate = parsed as Record<string, unknown>
    if (
      typeof candidate.email !== "string" ||
      candidate.email.length === 0 ||
      typeof candidate.displayName !== "string" ||
      candidate.displayName.length === 0 ||
      typeof candidate.otpHash !== "string" ||
      candidate.otpHash.length === 0 ||
      typeof candidate.attempts !== "number" ||
      !Number.isInteger(candidate.attempts) ||
      candidate.attempts < 0 ||
      typeof candidate.resendCount !== "number" ||
      !Number.isInteger(candidate.resendCount) ||
      candidate.resendCount < 0 ||
      typeof candidate.lastSentAt !== "number" ||
      !Number.isFinite(candidate.lastSentAt) ||
      candidate.lastSentAt < 0
    ) {
      return null
    }
    return {
      email: candidate.email,
      displayName: candidate.displayName,
      otpHash: candidate.otpHash,
      attempts: candidate.attempts,
      resendCount: candidate.resendCount,
      lastSentAt: candidate.lastSentAt,
    }
  } catch {
    return null
  }
}

export function parseVerifiedSignupRecord(
  raw: string | null
): VerifiedSignupRecord | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null) return null
    const candidate = parsed as Record<string, unknown>
    if (
      typeof candidate.email !== "string" ||
      candidate.email.length === 0 ||
      typeof candidate.displayName !== "string" ||
      candidate.displayName.length === 0
    ) {
      return null
    }
    return {
      email: candidate.email,
      displayName: candidate.displayName,
    }
  } catch {
    return null
  }
}

export function evaluateSignupOtpResend(
  record: Pick<PendingSignupRecord, "resendCount" | "lastSentAt">,
  nowMs: number
): SignupOtpResendDecision {
  if (record.resendCount >= SIGNUP_OTP_MAX_RESENDS) {
    return { allowed: false, reason: "max_resends" }
  }
  const cooldownMs = SIGNUP_OTP_RESEND_COOLDOWN_SECONDS * 1000
  const elapsedMs = Math.max(0, nowMs - record.lastSentAt)
  if (elapsedMs < cooldownMs) {
    return {
      allowed: false,
      reason: "cooldown",
      retryAfterSeconds: Math.ceil((cooldownMs - elapsedMs) / 1000),
    }
  }
  return { allowed: true }
}

export function evaluateSignupOtpAttempt(
  currentAttempts: number
): SignupOtpAttemptDecision {
  const safeAttempts =
    Number.isInteger(currentAttempts) && currentAttempts >= 0
      ? currentAttempts
      : 0
  const nextAttempts = safeAttempts + 1
  return {
    exhausted: nextAttempts >= SIGNUP_OTP_MAX_ATTEMPTS,
    nextAttempts,
    remainingAttempts: Math.max(0, SIGNUP_OTP_MAX_ATTEMPTS - nextAttempts),
  }
}

export function resolveRemainingTtlSeconds(ttlSeconds: number): number {
  return Number.isFinite(ttlSeconds) && ttlSeconds > 0
    ? Math.ceil(ttlSeconds)
    : SIGNUP_OTP_TTL_SECONDS
}

export function buildSignupOtpEmailHtml(
  displayName: string,
  code: string
): string {
  const safeName = escapeHtml(displayName)
  const safeCode = escapeHtml(code)
  return [
    `<p>Hi ${safeName},</p>`,
    "<p>Use this 6-digit verification code to finish creating your HangBong account. This code expires in 10 minutes.</p>",
    `<p style="font-size:24px;font-weight:600;letter-spacing:4px;font-family:monospace;">${safeCode}</p>`,
    "<p>If you did not request this code, you can safely ignore this email.</p>",
  ].join("\n")
}

export function buildSignupOtpEmailText(
  displayName: string,
  code: string
): string {
  return [
    `Hi ${displayName},`,
    "",
    "Use this 6-digit verification code to finish creating your HangBong account. This code expires in 10 minutes.",
    "",
    `Verification code: ${code}`,
    "",
    "If you did not request this code, you can safely ignore this email.",
  ].join("\n")
}
