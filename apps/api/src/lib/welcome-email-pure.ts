import { escapeHtml } from "./html.js"

export const WELCOME_EMAIL_SUBJECT =
  "Welcome to HangBong — your Telegram storefront is ready"

const WELCOME_STEPS = [
  {
    number: "1",
    title: "Create your storefront",
    description: "Add products, pricing, and delivery zones in minutes.",
  },
  {
    number: "2",
    title: "Connect your Telegram bot",
    description: "Receive orders and send automatic status updates.",
  },
  {
    number: "3",
    title: "Enable KHQR checkout",
    description: "Get instant settlement notifications on every payment.",
  },
] as const

export function buildWelcomeDashboardUrl(appBaseUrl: string): string {
  return `${appBaseUrl.trim().replace(/\/+$/, "")}/dashboard`
}

export function buildWelcomeEmail(input: {
  displayName: string
  dashboardUrl: string
}): { subject: string; html: string; text: string } {
  const name = input.displayName.trim() || "there"
  const safeName = escapeHtml(name)
  const safeUrl = escapeHtml(input.dashboardUrl)

  const stepRowsHtml = WELCOME_STEPS.map((step, index) => {
    const borderBottom =
      index < WELCOME_STEPS.length - 1
        ? "border-bottom:1px solid #e6e6ea;"
        : ""
    return [
      `<tr>`,
      `<td style="padding:14px 16px;${borderBottom}vertical-align:top;width:32px;">`,
      `<span style="display:inline-block;width:22px;height:22px;line-height:22px;text-align:center;border-radius:6px;background-color:#eef2ff;color:#1647ff;font-size:12px;font-weight:600;">${step.number}</span>`,
      `</td>`,
      `<td style="padding:14px 16px 14px 4px;${borderBottom}vertical-align:top;">`,
      `<div style="font-size:14px;font-weight:600;color:#111827;line-height:20px;margin:0 0 2px;">${step.title}</div>`,
      `<div style="font-size:13px;color:#6b7280;line-height:19px;margin:0;">${step.description}</div>`,
      `</td>`,
      `</tr>`,
    ].join("")
  }).join("\n")

  const html = [
    `<!doctype html>`,
    `<html lang="en">`,
    `<body style="margin:0;padding:0;background-color:#f7f7f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">`,
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Launch your Telegram Mini App storefront, accept KHQR payments, and manage orders in one workspace.</div>`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f7f7f8;padding:32px 16px;">`,
    `<tr><td align="center">`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e6e6ea;border-radius:12px;">`,
    `<tr><td style="padding:32px 32px 24px;">`,
    `<div style="margin:0 0 24px;font-size:16px;font-weight:600;color:#111827;letter-spacing:-0.01em;">`,
    `<span style="display:inline-block;width:10px;height:10px;border-radius:3px;background-color:#1647ff;margin-right:8px;vertical-align:middle;"></span>`,
    `<span style="vertical-align:middle;">HangBong</span>`,
    `</div>`,
    `<h1 style="margin:0 0 10px;font-size:22px;font-weight:600;line-height:28px;color:#111827;letter-spacing:-0.02em;">Welcome to HangBong, ${safeName}</h1>`,
    `<p style="margin:0 0 24px;font-size:14px;line-height:22px;color:#4b5563;">Thanks for joining HangBong. Launch your Telegram Mini App storefront, accept KHQR payments, and manage orders in one workspace.</p>`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6e6ea;border-radius:10px;border-collapse:separate;border-spacing:0;margin:0 0 24px;">`,
    stepRowsHtml,
    `</table>`,
    `<div style="margin:0 0 24px;">`,
    `<a href="${safeUrl}" style="display:inline-block;padding:11px 20px;background-color:#1647ff;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:500;">Open your dashboard &rarr;</a>`,
    `</div>`,
    `<div style="border-top:1px solid #e6e6ea;padding-top:18px;font-size:12px;line-height:18px;color:#6b7280;">`,
    `Need help getting started? Reply directly to this email.<br />`,
    `HangBong &middot; Phnom Penh, Cambodia`,
    `</div>`,
    `</td></tr>`,
    `</table>`,
    `</td></tr>`,
    `</table>`,
    `</body>`,
    `</html>`,
  ].join("\n")

  const text = [
    `Welcome to HangBong, ${name}`,
    "",
    "Thanks for joining HangBong. Launch your Telegram Mini App storefront, accept KHQR payments, and manage orders in one workspace.",
    "",
    ...WELCOME_STEPS.map(
      (step) => `${step.number}. ${step.title} — ${step.description}`
    ),
    "",
    `Open your dashboard: ${input.dashboardUrl}`,
    "",
    "Need help getting started? Reply directly to this email.",
    "HangBong · Phnom Penh, Cambodia",
  ].join("\n")

  return {
    subject: WELCOME_EMAIL_SUBJECT,
    html,
    text,
  }
}
