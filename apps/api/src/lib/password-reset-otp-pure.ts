import { escapeHtml } from "./html.js"
import { hashOtpValue } from "./otp-pure.js"

export const PASSWORD_RESET_OTP_TTL_SECONDS = 10 * 60
export const PASSWORD_RESET_TOKEN_TTL_SECONDS = 15 * 60
export const PASSWORD_RESET_OTP_RESEND_COOLDOWN_SECONDS = 60
export const PASSWORD_RESET_OTP_MAX_ATTEMPTS = 5
export const PASSWORD_RESET_OTP_MAX_RESENDS = 3
export const PASSWORD_RESET_OTP_REDIS_PREFIX = "hb:pwreset:otp:"
export const PASSWORD_RESET_OTP_EMAIL_SUBJECT =
  "Your HangBong password reset code"
export const PASSWORD_CHANGED_EMAIL_SUBJECT =
  "Your HangBong password was changed"

export interface PendingPasswordResetRecord {
  userId: string | null
  email: string
  displayName: string | null
  otpHash: string
  attempts: number
  resendCount: number
  lastSentAt: number
}

export function buildPasswordResetOtpRedisKey(
  verificationToken: string
): string {
  return `${PASSWORD_RESET_OTP_REDIS_PREFIX}${hashOtpValue(verificationToken)}`
}

export function parsePendingPasswordResetRecord(
  raw: string | null
): PendingPasswordResetRecord | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null) return null
    const candidate = parsed as Record<string, unknown>
    if (
      (candidate.userId !== null &&
        (typeof candidate.userId !== "string" ||
          candidate.userId.length === 0)) ||
      typeof candidate.email !== "string" ||
      candidate.email.length === 0 ||
      (candidate.displayName !== null &&
        typeof candidate.displayName !== "string") ||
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
      userId: candidate.userId,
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

export function buildPasswordResetOtpEmailHtml(
  displayName: string,
  code: string
): string {
  const safeName = escapeHtml(displayName)
  const safeCode = escapeHtml(code)
  return [
    `<p>Hi ${safeName},</p>`,
    "<p>Use this 6-digit verification code to reset your HangBong password. This code expires in 10 minutes.</p>",
    `<p style="font-size:24px;font-weight:600;letter-spacing:4px;font-family:monospace;">${safeCode}</p>`,
    "<p>If you did not request a password reset, you can safely ignore this email.</p>",
  ].join("\n")
}

export function buildPasswordResetOtpEmailText(
  displayName: string,
  code: string
): string {
  return [
    `Hi ${displayName},`,
    "",
    "Use this 6-digit verification code to reset your HangBong password. This code expires in 10 minutes.",
    "",
    `Verification code: ${code}`,
    "",
    "If you did not request a password reset, you can safely ignore this email.",
  ].join("\n")
}

export function buildPasswordChangedEmailHtml(
  displayName: string,
  changedAt: Date
): string {
  const safeName = escapeHtml(displayName)
  const safeTimestamp = escapeHtml(changedAt.toISOString())
  return [
    `<p>Hi ${safeName},</p>`,
    `<p>Your HangBong password was changed on <strong>${safeTimestamp}</strong> (UTC).</p>`,
    "<p>All active sessions have been signed out for your security.</p>",
    "<p>If you did not make this change, secure your account and reset your password immediately.</p>",
  ].join("\n")
}

export function buildPasswordChangedEmailText(
  displayName: string,
  changedAt: Date
): string {
  const timestamp = changedAt.toISOString()
  return [
    `Hi ${displayName},`,
    "",
    `Your HangBong password was changed on ${timestamp} (UTC).`,
    "All active sessions have been signed out for your security.",
    "",
    "If you did not make this change, secure your account and reset your password immediately.",
  ].join("\n")
}
