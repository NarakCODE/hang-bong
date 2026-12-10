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
