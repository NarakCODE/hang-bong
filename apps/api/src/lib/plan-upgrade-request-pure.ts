import type { SubscriptionBillingCycle } from "@hangbong/contracts"

import { escapeHtml } from "./html.js"

interface PlanUpgradeRequestSummaryInput {
  planName: string
  billingCycle: SubscriptionBillingCycle
  contact: string
  message: string | null
}

/** The in-app alert's text: how to reach the shop comes before its message. */
export function buildPlanUpgradeRequestSummary(
  input: PlanUpgradeRequestSummaryInput
): string {
  const summary = `Wants ${input.planName} (${input.billingCycle}). Contact: ${input.contact}`
  return input.message ? `${summary}. Message: ${input.message}` : summary
}

export function buildPlanUpgradeRequestEmail(
  input: PlanUpgradeRequestSummaryInput & {
    storeName: string
    requestedBy: string
    adminUrl: string
  }
): { subject: string; html: string; text: string } {
  const rows: Array<[string, string]> = [
    ["Store", input.storeName],
    ["Plan", `${input.planName} (${input.billingCycle})`],
    ["Contact", input.contact],
    ...(input.message
      ? ([["Message", input.message]] as Array<[string, string]>)
      : []),
    ["Requested by", input.requestedBy],
  ]
  const safeUrl = escapeHtml(input.adminUrl)
  const rowsHtml = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#6b7280;font-weight:500;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#111827;word-break:break-word;white-space:pre-line;">${escapeHtml(value)}</td></tr>`
    )
    .join("\n")

  return {
    subject: `[HangBong] Plan request: ${input.storeName} wants ${input.planName}`,
    html: [
      `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;color:#111827;">`,
      `<h2 style="font-size:18px;font-weight:500;margin:0 0 12px;">A shop asked for a plan change</h2>`,
      `<table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;font-size:13px;"><tbody>`,
      rowsHtml,
      `</tbody></table>`,
      `<p style="margin:20px 0 0;"><a href="${safeUrl}" style="display:inline-block;padding:10px 16px;background-color:#1647ff;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:500;">Open the store's plan</a></p>`,
      `</div>`,
    ].join("\n"),
    text: [
      "A shop asked for a plan change",
      "",
      ...rows.map(([label, value]) => `${label}: ${value}`),
      "",
      `Open the store's plan: ${input.adminUrl}`,
    ].join("\n"),
  }
}
