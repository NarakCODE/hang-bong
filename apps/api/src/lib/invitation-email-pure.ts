import type { StoreRole } from "@hangbong/contracts"

import { escapeHtml } from "./html.js"

const ROLE_LABELS: Record<StoreRole, string> = {
  owner: "owner",
  manager: "manager",
  cashier: "cashier",
  fulfillment: "fulfillment staff",
  catalog_editor: "catalog editor",
}

function singleLine(value: string): string {
  return value.replace(/\s+/g, " ").trim()
}

export function buildInvitationUrl(appBaseUrl: string, token: string): string {
  return `${appBaseUrl.trim().replace(/\/+$/, "")}/invite/${encodeURIComponent(token)}`
}

export function buildInvitationEmail(input: {
  storeName: string
  inviterName: string
  email: string
  role: StoreRole
  inviteUrl: string
  expiresAt: Date
}): { subject: string; html: string; text: string } {
  const storeName = singleLine(input.storeName) || "a store"
  const inviterName = singleLine(input.inviterName) || "The store owner"
  const role = ROLE_LABELS[input.role]
  const expires = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Phnom_Penh",
  }).format(input.expiresAt)

  const subject = `Join ${storeName} on HangBong`
  const intro = `${inviterName} invited you to join ${storeName} on HangBong as ${role}.`
  const accountNote = `Use ${input.email} when you sign in or create your account.`
  const expiryNote = `This invitation expires on ${expires}. If you were not expecting it, you can ignore this email.`
  const safeUrl = escapeHtml(input.inviteUrl)

  const html = [
    `<!doctype html>`,
    `<html lang="en">`,
    `<body style="margin:0;padding:0;background-color:#f7f7f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f7f7f8;padding:32px 16px;">`,
    `<tr><td align="center">`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e6e6ea;border-radius:12px;">`,
    `<tr><td style="padding:32px;">`,
    `<div style="margin:0 0 24px;font-size:16px;font-weight:600;color:#111827;">HangBong</div>`,
    `<h1 style="margin:0 0 10px;font-size:22px;font-weight:600;line-height:28px;color:#111827;">Join ${escapeHtml(storeName)}</h1>`,
    `<p style="margin:0 0 8px;font-size:14px;line-height:22px;color:#4b5563;">${escapeHtml(intro)}</p>`,
    `<p style="margin:0 0 24px;font-size:14px;line-height:22px;color:#4b5563;">${escapeHtml(accountNote)}</p>`,
    `<div style="margin:0 0 24px;">`,
    `<a href="${safeUrl}" style="display:inline-block;padding:11px 20px;background-color:#1647ff;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:500;">View invitation</a>`,
    `</div>`,
    `<p style="margin:0 0 24px;font-size:12px;line-height:18px;color:#6b7280;word-break:break-all;">Or open this link: <a href="${safeUrl}" style="color:#1647ff;">${safeUrl}</a></p>`,
    `<div style="border-top:1px solid #e6e6ea;padding-top:18px;font-size:12px;line-height:18px;color:#6b7280;">${escapeHtml(expiryNote)}</div>`,
    `</td></tr>`,
    `</table>`,
    `</td></tr>`,
    `</table>`,
    `</body>`,
    `</html>`,
  ].join("\n")

  const text = [
    intro,
    accountNote,
    "",
    `View invitation: ${input.inviteUrl}`,
    "",
    expiryNote,
  ].join("\n")

  return { subject, html, text }
}
