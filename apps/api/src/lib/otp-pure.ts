import { createHash, randomInt, timingSafeEqual } from "node:crypto"

export type OtpResendDecision =
  | { allowed: true }
  | { allowed: false; reason: "cooldown"; retryAfterSeconds: number }
  | { allowed: false; reason: "max_resends" }

export interface OtpAttemptDecision {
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

export function hashOtpValue(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex")
}

export function verifyOtpHash(code: string, expectedOtpHash: string): boolean {
  const actual = Buffer.from(hashOtpValue(code.trim()), "utf8")
  const expected = Buffer.from(expectedOtpHash, "utf8")
  if (actual.length !== expected.length) {
    return false
  }
  return timingSafeEqual(actual, expected)
}

export function evaluateOtpResend(
  record: { resendCount: number; lastSentAt: number },
  nowMs: number,
  options: { cooldownSeconds: number; maxResends: number }
): OtpResendDecision {
  if (record.resendCount >= options.maxResends) {
    return { allowed: false, reason: "max_resends" }
  }
  const cooldownMs = options.cooldownSeconds * 1000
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

export function evaluateOtpAttempt(
  currentAttempts: number,
  maxAttempts: number
): OtpAttemptDecision {
  const safeAttempts =
    Number.isInteger(currentAttempts) && currentAttempts >= 0
      ? currentAttempts
      : 0
  const nextAttempts = safeAttempts + 1
  return {
    exhausted: nextAttempts >= maxAttempts,
    nextAttempts,
    remainingAttempts: Math.max(0, maxAttempts - nextAttempts),
  }
}

export function resolveRemainingTtlSeconds(
  ttlSeconds: number,
  fallbackTtlSeconds: number
): number {
  return Number.isFinite(ttlSeconds) && ttlSeconds > 0
    ? Math.ceil(ttlSeconds)
    : fallbackTtlSeconds
}
