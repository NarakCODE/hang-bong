import { createHash, randomInt, timingSafeEqual } from "node:crypto"

import { escapeHtml } from "./html.js"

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

export function buildOtpEmailHtml(input: {
  displayName: string
  code: string
  heading: string
  preheader: string
  intro: string
  ignoreNote: string
  expiryMinutes?: number
}): string {
  const safeName = escapeHtml(input.displayName.trim() || "there")
  const safeCode = escapeHtml(input.code.trim())
  const safeHeading = escapeHtml(input.heading)
  const safePreheader = escapeHtml(input.preheader)
  const safeIntro = escapeHtml(input.intro)
  const safeIgnore = escapeHtml(input.ignoreNote)
  const expiryMinutes = input.expiryMinutes ?? 10

  return [
    `<!doctype html>`,
    `<html lang="en">`,
    `<head>`,
    `<meta charset="utf-8" />`,
    `<meta name="viewport" content="width=device-width,initial-scale=1" />`,
    `<meta name="color-scheme" content="light" />`,
    `</head>`,
    `<body style="margin:0;padding:0;background-color:#f7f7f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">`,
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${safePreheader}</div>`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f7f7f8;padding:32px 16px;">`,
    `<tr><td align="center">`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background-color:#ffffff;border:1px solid #e6e6ea;border-radius:12px;">`,
    `<tr><td style="padding:32px 32px 24px;">`,
    `<div style="margin:0 0 24px;font-size:16px;font-weight:600;color:#111827;letter-spacing:-0.01em;">`,
    `<span style="display:inline-block;width:10px;height:10px;border-radius:3px;background-color:#2563ff;margin-right:8px;vertical-align:middle;"></span>`,
    `<span style="vertical-align:middle;">HangBong</span>`,
    `</div>`,
    `<h1 style="margin:0 0 8px;font-size:20px;font-weight:600;line-height:26px;color:#111827;letter-spacing:-0.015em;">${safeHeading}</h1>`,
    `<p style="margin:0 0 20px;font-size:14px;line-height:22px;color:#4b5563;">Hi ${safeName}, ${safeIntro}</p>`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 12px;">`,
    `<tr><td align="center" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:20px 24px;">`,
    `<span style="display:inline-block;font-family:'SF Mono',SFMono-Regular,Menlo,Monaco,Consolas,'Liberation Mono','Courier New',monospace;font-size:32px;font-weight:600;line-height:40px;letter-spacing:0.25em;padding-left:0.25em;color:#0f172a;-webkit-user-select:all;user-select:all;cursor:pointer;">${safeCode}</span>`,
    `</td></tr>`,
    `</table>`,
    `<p style="margin:0 0 24px;text-align:center;font-size:12px;line-height:18px;color:#6b7280;">Tap or click the code to select. Expires in ${expiryMinutes} minutes.</p>`,
    `<div style="border-top:1px solid #e6e6ea;padding-top:16px;font-size:12px;line-height:18px;color:#6b7280;">`,
    `${safeIgnore}<br />`,
    `HangBong &middot; Phnom Penh, Cambodia`,
    `</div>`,
    `</td></tr>`,
    `</table>`,
    `</td></tr>`,
    `</table>`,
    `</body>`,
    `</html>`,
  ].join("\n")
}
