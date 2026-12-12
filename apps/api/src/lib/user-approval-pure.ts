import {
  ERROR_CODES,
  type PlatformRole,
  type UserApprovalStatus,
} from "@hangbong/contracts"

import { escapeHtml } from "./html.js"

export type UserApprovalAccessDecision =
  | { allowed: true }
  | {
      allowed: false
      code:
        | typeof ERROR_CODES.ACCOUNT_PENDING_APPROVAL
        | typeof ERROR_CODES.ACCOUNT_REJECTED
      message: string
    }

export function evaluateUserApprovalAccess(user: {
  approvalStatus: UserApprovalStatus
  reviewNote?: string | null
}): UserApprovalAccessDecision {
  if (user.approvalStatus === "approved") {
    return { allowed: true }
  }
  if (user.approvalStatus === "rejected") {
    const detail = user.reviewNote?.trim()
    return {
      allowed: false,
      code: ERROR_CODES.ACCOUNT_REJECTED,
      message: detail
        ? `Your merchant account was rejected: ${detail}`
        : "Your merchant account was rejected by an administrator",
    }
  }
  return {
    allowed: false,
    code: ERROR_CODES.ACCOUNT_PENDING_APPROVAL,
    message: "Your merchant account is pending super admin approval",
  }
}

export type ReviewTargetValidation =
  | { ok: true }
  | {
      ok: false
      statusCode: 409
      code: typeof ERROR_CODES.CONFLICT
      message: string
    }

export function validateUserApprovalReviewTarget(
  target: {
    id: string
    platformRole: PlatformRole
  },
  actorUserId: string,
  decision: UserApprovalStatus
): ReviewTargetValidation {
  if (target.id === actorUserId) {
    return {
      ok: false,
      statusCode: 409,
      code: ERROR_CODES.CONFLICT,
      message: "You cannot review your own account",
    }
  }
  if (target.platformRole !== "user" && decision !== "approved") {
    return {
      ok: false,
      statusCode: 409,
      code: ERROR_CODES.CONFLICT,
      message: "Platform staff accounts cannot be marked pending or rejected",
    }
  }
  return { ok: true }
}

export const SUPER_ADMIN_NOTIFY_EMAIL = "channarakluy@gmail.com"

export type SuperAdminMerchantReviewEmailInput = {
  merchantId: string
  displayName: string
  businessNames: readonly string[]
  email: string | null
  signupCountryCode: string | null
  oauthContacts: ReadonlyArray<{
    provider: string
    email: string | null
    username: string | null
  }>
  supportHandles: readonly string[]
  submittedAt: string
  approvalStatus: UserApprovalStatus
  reviewNote: string | null
  reviewUrl: string
  requestedBy: string
}

function formatApprovalStatusLabel(status: UserApprovalStatus): string {
  if (status === "approved") return "Approved"
  if (status === "rejected") return "Rejected"
  return "Pending"
}

export function buildSuperAdminMerchantReviewEmail(
  input: SuperAdminMerchantReviewEmailInput
): { subject: string; html: string; text: string } {
  const merchantName = input.displayName.trim() || "Unnamed merchant"
  const businessName =
    input.businessNames.length > 0
      ? input.businessNames.join(", ")
      : merchantName
  const statusLabel = formatApprovalStatusLabel(input.approvalStatus)
  const submittedDate = (() => {
    const parsed = new Date(input.submittedAt)
    return Number.isNaN(parsed.getTime())
      ? input.submittedAt
      : parsed.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC")
  })()

  const contactParts: string[] = []
  if (input.email?.trim()) {
    contactParts.push(`Email: ${input.email.trim()}`)
  }
  for (const oauth of input.oauthContacts) {
    if (oauth.username?.trim()) {
      const handle = oauth.username.trim().startsWith("@")
        ? oauth.username.trim()
        : `@${oauth.username.trim()}`
      contactParts.push(`${oauth.provider}: ${handle}`)
    } else if (oauth.email?.trim() && oauth.email.trim() !== input.email?.trim()) {
      contactParts.push(`${oauth.provider}: ${oauth.email.trim()}`)
    }
  }
  for (const handle of input.supportHandles) {
    if (handle.trim()) {
      contactParts.push(`Store support: ${handle.trim()}`)
    }
  }
  if (input.signupCountryCode?.trim()) {
    contactParts.push(`Country: ${input.signupCountryCode.trim().toUpperCase()}`)
  }
  const contactSummary =
    contactParts.length > 0 ? contactParts.join(" · ") : "No contact info on file"

  const rows: Array<[string, string]> = [
    ["Business name", businessName],
    ...(businessName !== merchantName
      ? ([["Merchant name", merchantName]] as Array<[string, string]>)
      : []),
    ["Merchant ID", input.merchantId],
    ["Contact information", contactSummary],
    ["Submission date", submittedDate],
    ["Approval status", statusLabel],
    ...(input.reviewNote?.trim()
      ? ([["Review note", input.reviewNote.trim()]] as Array<[string, string]>)
      : []),
    ["Requested by", input.requestedBy],
  ]

  const safeReviewUrl = escapeHtml(input.reviewUrl)
  const tableRowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#6b7280;font-weight:500;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#111827;word-break:break-word;">${escapeHtml(value)}</td></tr>`
    )
    .join("\n")

  const subject = `[HangBong] Merchant review (${statusLabel}): ${businessName}`
  const html = [
    `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;color:#111827;">`,
    `<h2 style="font-size:18px;font-weight:500;margin:0 0 12px;">Merchant approval summary</h2>`,
    `<p style="margin:0 0 16px;color:#4b5563;font-size:14px;">A Super Admin review notification was requested for the merchant below.</p>`,
    `<table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;font-size:13px;">`,
    `<tbody>`,
    tableRowsHtml,
    `</tbody>`,
    `</table>`,
    `<p style="margin:20px 0 8px;">`,
    `<a href="${safeReviewUrl}" style="display:inline-block;padding:10px 16px;background-color:#1647ff;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:500;">Open merchant review page</a>`,
    `</p>`,
    `<p style="margin:0;color:#6b7280;font-size:12px;word-break:break-all;">Direct link: <a href="${safeReviewUrl}" style="color:#1647ff;">${safeReviewUrl}</a></p>`,
    `</div>`,
  ].join("\n")

  const text = [
    "HangBong — Merchant approval summary",
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    `Direct review link: ${input.reviewUrl}`,
  ].join("\n")

  return { subject, html, text }
}

export function buildUserApprovalEmail(input: {
  displayName: string
  decision: "approved" | "rejected"
  note?: string | null
}): { subject: string; html: string; text: string } {
  const name = input.displayName.trim() || "Merchant"
  const safeName = escapeHtml(name)
  const trimmedNote = input.note?.trim() || null

  if (input.decision === "approved") {
    const noteHtml = trimmedNote
      ? `<p>Note from our team: ${escapeHtml(trimmedNote)}</p>`
      : ""
    const noteText = trimmedNote ? `\n\nNote from our team: ${trimmedNote}` : ""
    return {
      subject: "Your HangBong merchant account is approved",
      html: [
        `<p>Hi ${safeName},</p>`,
        "<p>Your HangBong merchant account has been authorized by a super admin. You can now sign in and set up your store.</p>",
        noteHtml,
      ]
        .filter(Boolean)
        .join("\n"),
      text: `Hi ${name},\n\nYour HangBong merchant account has been authorized by a super admin. You can now sign in and set up your store.${noteText}`,
    }
  }

  const reasonHtml = trimmedNote
    ? `<p>Reason: ${escapeHtml(trimmedNote)}</p>`
    : ""
  const reasonText = trimmedNote ? `\n\nReason: ${trimmedNote}` : ""
  return {
    subject: "Update on your HangBong merchant registration",
    html: [
      `<p>Hi ${safeName},</p>`,
      "<p>Your HangBong merchant registration was not approved at this time.</p>",
      reasonHtml,
    ]
      .filter(Boolean)
      .join("\n"),
    text: `Hi ${name},\n\nYour HangBong merchant registration was not approved at this time.${reasonText}`,
  }
}
