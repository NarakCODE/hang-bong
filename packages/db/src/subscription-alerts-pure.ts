import type {
  SubscriptionAlertMilestone,
  SubscriptionPlanCode,
} from "@hangbong/contracts"

export const DEFAULT_SUBSCRIPTION_ALERT_TIMEZONE = "Asia/Phnom_Penh"
export const DEFAULT_SUBSCRIPTION_ALERT_WINDOW_START_HOUR = 9
export const DEFAULT_SUBSCRIPTION_ALERT_WINDOW_END_HOUR = 20
export const DEFAULT_SUBSCRIPTION_ALERT_MAX_ATTEMPTS = 3

const MS_PER_DAY = 86_400_000

const PLAN_LABELS: Record<SubscriptionPlanCode, string> = {
  free: "Free",
  starter: "Starter",
  growth: "Growth",
  pro: "Pro",
}

export interface SubscriptionAlertTemplateInput {
  storeName: string
  planCode: SubscriptionPlanCode
  planName?: string
  milestone: SubscriptionAlertMilestone
  isTrial: boolean
  expiresAt?: Date | string | null
  graceEndsAt?: Date | string | null
  activeProductCount?: number
  freeMaxProducts?: number
  billingUrl: string
  note?: string | null
  timeZone?: string
}

export interface SubscriptionAlertEmailPayload {
  subject: string
  html: string
  text: string
}

export interface SubscriptionAlertTelegramPayload {
  textHtml: string
  buttonText: string
  buttonUrl: string
}

export interface SubscriptionAlertInAppPayload {
  type:
    | "subscription.expiring_soon"
    | "subscription.past_due"
    | "subscription.expired"
  severity: "warning" | "critical"
  title: string
  body: string
  href: "/dashboard/billing"
}

export function escapeAlertHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

export function buildBillingDashboardUrl(appBaseUrl: string): string {
  return `${appBaseUrl.trim().replace(/\/+$/, "")}/dashboard/billing`
}

export function isWithinAlertSendWindow(
  now: Date,
  options?: { timeZone?: string; startHour?: number; endHour?: number }
): boolean {
  const timeZone = options?.timeZone ?? DEFAULT_SUBSCRIPTION_ALERT_TIMEZONE
  const startHour =
    options?.startHour ?? DEFAULT_SUBSCRIPTION_ALERT_WINDOW_START_HOUR
  const endHour = options?.endHour ?? DEFAULT_SUBSCRIPTION_ALERT_WINDOW_END_HOUR

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(now)
  const rawHour = Number(parts.find((part) => part.type === "hour")?.value)
  if (!Number.isFinite(rawHour)) return false
  const hour = rawHour === 24 ? 0 : rawHour
  return hour >= startHour && hour < endHour
}

export interface PreExpiryDeliveryStateRow {
  storeId: string
  periodKey: string
  milestone: string
  status: string
  attempt?: number | null
}

export function resolveCompletedPreExpiryMilestones(
  rows: readonly PreExpiryDeliveryStateRow[],
  maxAttempts: number = DEFAULT_SUBSCRIPTION_ALERT_MAX_ATTEMPTS
): Map<string, Set<string>> {
  const states = new Map<
    string,
    {
      storePeriodKey: string
      milestone: string
      hasSentOrPending: boolean
      hasRetryableFailure: boolean
    }
  >()

  for (const row of rows) {
    const storePeriodKey = `${row.storeId}::${row.periodKey}`
    const stateKey = `${storePeriodKey}::${row.milestone}`
    let state = states.get(stateKey)
    if (!state) {
      state = {
        storePeriodKey,
        milestone: row.milestone,
        hasSentOrPending: false,
        hasRetryableFailure: false,
      }
      states.set(stateKey, state)
    }
    if (row.status === "sent" || row.status === "pending") {
      state.hasSentOrPending = true
    } else if (row.status === "failed") {
      const attempt = Number(row.attempt ?? 1)
      if (!Number.isFinite(attempt) || attempt < maxAttempts) {
        state.hasRetryableFailure = true
      }
    }
  }

  const completed = new Map<string, Set<string>>()
  for (const state of states.values()) {
    if (!state.hasSentOrPending || state.hasRetryableFailure) continue
    let set = completed.get(state.storePeriodKey)
    if (!set) {
      set = new Set<string>()
      completed.set(state.storePeriodKey, set)
    }
    set.add(state.milestone)
  }
  return completed
}

export function selectPreExpiryMilestone(
  daysRemainingMs: number,
  sentMilestones: ReadonlySet<string>
): "7d" | "3d" | "1d" | null {
  if (daysRemainingMs <= 0 || daysRemainingMs > 7 * MS_PER_DAY) {
    return null
  }
  const bucket: "7d" | "3d" | "1d" =
    daysRemainingMs <= MS_PER_DAY
      ? "1d"
      : daysRemainingMs <= 3 * MS_PER_DAY
        ? "3d"
        : "7d"
  return sentMilestones.has(bucket) ? null : bucket
}

export function buildSubscriptionAlertPeriodKey(input: {
  milestone: SubscriptionAlertMilestone
  currentPeriodEnd?: Date | null
  graceEndsAt?: Date | null
  now?: Date
  manualToken?: string
}): string {
  const now = input.now ?? new Date()
  if (input.milestone === "manual") {
    const token = input.manualToken?.trim()
    return `manual:${token && token.length > 0 ? token : now.toISOString()}`
  }
  if (input.currentPeriodEnd) {
    return `period:${input.currentPeriodEnd.toISOString()}`
  }
  if (input.graceEndsAt) {
    return `grace:${input.graceEndsAt.toISOString()}`
  }
  return `${input.milestone}:${now.toISOString().slice(0, 10)}`
}

export function formatAlertDateInTimeZone(
  date: Date | string,
  timeZone: string = DEFAULT_SUBSCRIPTION_ALERT_TIMEZONE
): string {
  const parsed = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(parsed.getTime())) return ""

  if (timeZone === "Asia/Phnom_Penh") {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(parsed)
    return `${formatted} ICT`
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(parsed)
}

interface ResolvedCopy {
  storeName: string
  planLabel: string
  subject: string
  headline: string
  summary: string
  impactText: string
  ctaLabel: string
  statusBadge: string
  statusColor: string
  statusBg: string
  dateLabel: string | null
  dateValue: string | null
  note: string | null
}

function resolveAlertCopy(input: SubscriptionAlertTemplateInput): ResolvedCopy {
  const storeName = input.storeName.trim() || "your store"
  const basePlanName =
    input.planName?.trim() || PLAN_LABELS[input.planCode] || input.planCode
  const planLabel = input.isTrial
    ? `${basePlanName} trial`
    : `${basePlanName} plan`
  const timeZone = input.timeZone ?? DEFAULT_SUBSCRIPTION_ALERT_TIMEZONE
  const formattedExpires = input.expiresAt
    ? formatAlertDateInTimeZone(input.expiresAt, timeZone)
    : ""
  const formattedGrace = input.graceEndsAt
    ? formatAlertDateInTimeZone(input.graceEndsAt, timeZone)
    : ""
  const freeLimit = input.freeMaxProducts ?? 20
  const activeCount = input.activeProductCount ?? 0
  const overFreeLimit = activeCount > freeLimit

  const impactText = overFreeLimit
    ? `${storeName} currently has ${activeCount} active products, above the Free plan limit of ${freeLimit} products. Existing products stay safe, but adding new products and paid plan features will be paused on the Free plan until you upgrade.`
    : `On the Free plan, stores are capped at ${freeLimit} products and paid plan features (such as higher product limits and Tier 2 KHQR automation) are disabled.`

  const note = input.note?.trim() || null

  if (input.milestone === "expired") {
    const subject = input.isTrial
      ? `[HangBong] Your ${planLabel} for ${storeName} has ended`
      : `[HangBong] Your ${planLabel} for ${storeName} has expired`
    const headline = input.isTrial
      ? `Your ${planLabel} has ended`
      : `Your ${planLabel} has expired`
    const summary = input.isTrial
      ? `${storeName}'s ${planLabel} ended${formattedExpires ? ` on ${formattedExpires}` : ""} and has moved to the Free plan.`
      : `${storeName}'s ${planLabel} grace period ended${formattedGrace ? ` on ${formattedGrace}` : formattedExpires ? ` on ${formattedExpires}` : ""} and your store has moved to the Free plan.`
    return {
      storeName,
      planLabel,
      subject,
      headline,
      summary,
      impactText,
      ctaLabel: input.isTrial ? "Upgrade plan" : "Renew subscription",
      statusBadge: "Expired",
      statusColor: "#b91c1c",
      statusBg: "#fef2f2",
      dateLabel: input.isTrial ? "Trial ended" : "Expired on",
      dateValue: formattedGrace || formattedExpires || null,
      note,
    }
  }

  if (input.milestone === "past_due") {
    const subject = `[HangBong] Action required: ${storeName}'s ${planLabel} is past due`
    const headline = `Your ${planLabel} is past due`
    const summary = formattedGrace
      ? `${storeName}'s ${planLabel} billing period ended${formattedExpires ? ` on ${formattedExpires}` : ""}. Renew before ${formattedGrace} to avoid moving to the Free plan.`
      : `${storeName}'s ${planLabel} is past due. Renew soon during your 3-day grace period to avoid moving to the Free plan.`
    return {
      storeName,
      planLabel,
      subject,
      headline,
      summary,
      impactText,
      ctaLabel: "Renew now",
      statusBadge: "Past due",
      statusColor: "#b91c1c",
      statusBg: "#fef2f2",
      dateLabel: formattedGrace ? "Grace period ends" : "Period ended",
      dateValue: formattedGrace || formattedExpires || null,
      note,
    }
  }

  if (input.milestone === "1d") {
    const subject = input.isTrial
      ? `[HangBong] Final day of your ${planLabel} for ${storeName}`
      : `[HangBong] Your ${planLabel} for ${storeName} expires in 1 day`
    const headline = input.isTrial
      ? `Your ${planLabel} ends tomorrow`
      : `Your ${planLabel} expires in 1 day`
    const summary = input.isTrial
      ? `${storeName}'s ${planLabel} ends${formattedExpires ? ` on ${formattedExpires}` : " within 24 hours"}. Trials move directly to the Free plan with no grace period — upgrade now to avoid interruption.`
      : `${storeName}'s ${planLabel} expires${formattedExpires ? ` on ${formattedExpires}` : " within 24 hours"}. Renew now to keep uninterrupted access to your plan features.`
    return {
      storeName,
      planLabel,
      subject,
      headline,
      summary,
      impactText,
      ctaLabel: input.isTrial ? "Upgrade before trial ends" : "Renew now",
      statusBadge: input.isTrial ? "Trial ending soon" : "Expires in 1 day",
      statusColor: "#b91c1c",
      statusBg: "#fef2f2",
      dateLabel: input.isTrial ? "Trial ends" : "Renews / expires",
      dateValue: formattedExpires || null,
      note,
    }
  }

  if (input.milestone === "3d") {
    const subject = input.isTrial
      ? `[HangBong] 3 days left in your ${planLabel} for ${storeName}`
      : `[HangBong] Your ${planLabel} for ${storeName} expires in 3 days`
    const headline = input.isTrial
      ? `3 days left in your ${planLabel}`
      : `Your ${planLabel} expires in 3 days`
    const summary = input.isTrial
      ? `${storeName}'s ${planLabel} ends${formattedExpires ? ` on ${formattedExpires}` : " in 3 days"}. Upgrade before it ends so your storefront stays on ${basePlanName} without moving to the Free plan.`
      : `${storeName}'s ${planLabel} expires${formattedExpires ? ` on ${formattedExpires}` : " in 3 days"}. Submit your renewal payment from Billing to stay uninterrupted.`
    return {
      storeName,
      planLabel,
      subject,
      headline,
      summary,
      impactText,
      ctaLabel: input.isTrial ? "Upgrade plan" : "Renew subscription",
      statusBadge: input.isTrial ? "3 days left in trial" : "Expires in 3 days",
      statusColor: "#b45309",
      statusBg: "#fffbeb",
      dateLabel: input.isTrial ? "Trial ends" : "Expires on",
      dateValue: formattedExpires || null,
      note,
    }
  }

  if (input.milestone === "7d") {
    const subject = input.isTrial
      ? `[HangBong] 7 days left in your ${planLabel} for ${storeName}`
      : `[HangBong] Your ${planLabel} for ${storeName} expires in 7 days`
    const headline = input.isTrial
      ? `7 days left in your ${planLabel}`
      : `Your ${planLabel} expires in 7 days`
    const summary = input.isTrial
      ? `${storeName}'s ${planLabel} is scheduled to end${formattedExpires ? ` on ${formattedExpires}` : " in 7 days"}. Upgrade anytime to keep your current limits and features.`
      : `${storeName}'s ${planLabel} is scheduled to expire${formattedExpires ? ` on ${formattedExpires}` : " in 7 days"}. Renew early to keep your storefront running smoothly.`
    return {
      storeName,
      planLabel,
      subject,
      headline,
      summary,
      impactText,
      ctaLabel: input.isTrial ? "Choose a plan" : "Renew subscription",
      statusBadge: input.isTrial ? "7 days left in trial" : "Expires in 7 days",
      statusColor: "#b45309",
      statusBg: "#fffbeb",
      dateLabel: input.isTrial ? "Trial ends" : "Expires on",
      dateValue: formattedExpires || null,
      note,
    }
  }

  // manual reminder
  const subject = input.isTrial
    ? `[HangBong] Reminder about your ${planLabel} for ${storeName}`
    : `[HangBong] Billing reminder for ${storeName} (${planLabel})`
  const headline = input.isTrial
    ? `Reminder about your ${planLabel}`
    : `Billing reminder for ${storeName}`
  const summary = formattedExpires
    ? `This is a reminder that ${storeName}'s ${planLabel} is active until ${formattedExpires}. Review your billing page to upgrade or renew.`
    : `This is a billing reminder for ${storeName} (${planLabel}). Review your billing page to manage your plan.`
  return {
    storeName,
    planLabel,
    subject,
    headline,
    summary,
    impactText,
    ctaLabel: "Open billing",
    statusBadge: input.isTrial ? "Trial reminder" : "Billing reminder",
    statusColor: "#1647ff",
    statusBg: "#eef2ff",
    dateLabel: formattedExpires
      ? input.isTrial
        ? "Trial ends"
        : "Expires on"
      : null,
    dateValue: formattedExpires || null,
    note,
  }
}

export function buildSubscriptionAlertEmail(
  input: SubscriptionAlertTemplateInput
): SubscriptionAlertEmailPayload {
  const copy = resolveAlertCopy(input)
  const safeStore = escapeAlertHtml(copy.storeName)
  const safePlan = escapeAlertHtml(copy.planLabel)
  const safeHeadline = escapeAlertHtml(copy.headline)
  const safeSummary = escapeAlertHtml(copy.summary)
  const safeImpact = escapeAlertHtml(copy.impactText)
  const safeCta = escapeAlertHtml(copy.ctaLabel)
  const safeUrl = escapeAlertHtml(input.billingUrl)
  const safeBadge = escapeAlertHtml(copy.statusBadge)

  const detailRows: Array<{ label: string; value: string }> = [
    { label: "Store", value: copy.storeName },
    { label: "Plan", value: copy.planLabel },
  ]
  if (copy.dateLabel && copy.dateValue) {
    detailRows.push({ label: copy.dateLabel, value: copy.dateValue })
  }
  if (input.activeProductCount !== undefined) {
    detailRows.push({
      label: "Active products",
      value: `${input.activeProductCount} (Free plan limit: ${input.freeMaxProducts ?? 20})`,
    })
  }

  const detailRowsHtml = detailRows
    .map((row, index) => {
      const borderBottom =
        index < detailRows.length - 1
          ? "border-bottom:1px solid #e6e6ea;"
          : ""
      return [
        `<tr>`,
        `<td style="padding:11px 16px;${borderBottom}font-size:13px;color:#6b7280;width:40%;">${escapeAlertHtml(row.label)}</td>`,
        `<td style="padding:11px 16px;${borderBottom}font-size:13px;font-weight:500;color:#111827;text-align:right;">${escapeAlertHtml(row.value)}</td>`,
        `</tr>`,
      ].join("")
    })
    .join("\n")

  const noteHtml = copy.note
    ? `<div style="margin:0 0 20px;padding:12px 14px;background-color:#f9fafb;border:1px solid #e6e6ea;border-radius:8px;font-size:13px;line-height:19px;color:#374151;"><strong style="color:#111827;">Note from HangBong:</strong> ${escapeAlertHtml(copy.note)}</div>`
    : ""

  const html = [
    `<!doctype html>`,
    `<html lang="en">`,
    `<body style="margin:0;padding:0;background-color:#f7f7f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">`,
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safeSummary}</div>`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f7f7f8;padding:32px 16px;">`,
    `<tr><td align="center">`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e6e6ea;border-radius:12px;">`,
    `<tr><td style="padding:32px 32px 24px;">`,
    `<div style="margin:0 0 20px;font-size:16px;font-weight:600;color:#111827;letter-spacing:-0.01em;">`,
    `<span style="display:inline-block;width:10px;height:10px;border-radius:3px;background-color:#1647ff;margin-right:8px;vertical-align:middle;"></span>`,
    `<span style="vertical-align:middle;">HangBong</span>`,
    `</div>`,
    `<div style="margin:0 0 12px;">`,
    `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:${copy.statusBg};color:${copy.statusColor};font-size:12px;font-weight:600;">${safeBadge}</span>`,
    `</div>`,
    `<h1 style="margin:0 0 10px;font-size:22px;font-weight:600;line-height:28px;color:#111827;letter-spacing:-0.02em;">${safeHeadline}</h1>`,
    `<p style="margin:0 0 20px;font-size:14px;line-height:22px;color:#4b5563;">${safeSummary}</p>`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e6e6ea;border-radius:10px;border-collapse:separate;border-spacing:0;margin:0 0 20px;">`,
    detailRowsHtml,
    `</table>`,
    `<p style="margin:0 0 20px;font-size:13px;line-height:20px;color:#4b5563;">${safeImpact}</p>`,
    noteHtml,
    `<div style="margin:0 0 24px;">`,
    `<a href="${safeUrl}" style="display:inline-block;padding:11px 20px;background-color:#1647ff;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:500;">${safeCta} &rarr;</a>`,
    `</div>`,
    `<div style="border-top:1px solid #e6e6ea;padding-top:18px;font-size:12px;line-height:18px;color:#6b7280;">`,
    `Billing notice for ${safeStore} (${safePlan}). Need help? Reply directly to this email.<br />`,
    `HangBong &middot; Phnom Penh, Cambodia`,
    `</div>`,
    `</td></tr>`,
    `</table>`,
    `</td></tr>`,
    `</table>`,
    `</body>`,
    `</html>`,
  ]
    .filter((line) => line.length > 0)
    .join("\n")

  const textLines = [
    copy.headline,
    "",
    copy.summary,
    "",
    ...detailRows.map((row) => `${row.label}: ${row.value}`),
    "",
    copy.impactText,
  ]
  if (copy.note) {
    textLines.push("", `Note from HangBong: ${copy.note}`)
  }
  textLines.push(
    "",
    `${copy.ctaLabel}: ${input.billingUrl}`,
    "",
    "Need help? Reply directly to this email.",
    "HangBong · Phnom Penh, Cambodia"
  )

  return {
    subject: copy.subject,
    html,
    text: textLines.join("\n"),
  }
}

export function buildSubscriptionAlertTelegramMessage(
  input: SubscriptionAlertTemplateInput
): SubscriptionAlertTelegramPayload {
  const copy = resolveAlertCopy(input)
  const lines: string[] = [
    `<b>${escapeAlertHtml(copy.headline)}</b>`,
    "",
    escapeAlertHtml(copy.summary),
    "",
    `Store: <b>${escapeAlertHtml(copy.storeName)}</b>`,
    `Plan: <b>${escapeAlertHtml(copy.planLabel)}</b>`,
  ]
  if (copy.dateLabel && copy.dateValue) {
    lines.push(
      `${escapeAlertHtml(copy.dateLabel)}: <b>${escapeAlertHtml(copy.dateValue)}</b>`
    )
  }
  if (input.activeProductCount !== undefined) {
    lines.push(
      `Products: ${input.activeProductCount} (Free limit: ${input.freeMaxProducts ?? 20})`
    )
  }
  lines.push("", escapeAlertHtml(copy.impactText))
  if (copy.note) {
    lines.push("", `<i>Note: ${escapeAlertHtml(copy.note)}</i>`)
  }

  return {
    textHtml: lines.join("\n"),
    buttonText: copy.ctaLabel,
    buttonUrl: input.billingUrl,
  }
}

export function buildSubscriptionAlertInAppPayload(
  input: SubscriptionAlertTemplateInput
): SubscriptionAlertInAppPayload {
  const copy = resolveAlertCopy(input)
  const type: SubscriptionAlertInAppPayload["type"] =
    input.milestone === "expired"
      ? "subscription.expired"
      : input.milestone === "past_due"
        ? "subscription.past_due"
        : "subscription.expiring_soon"

  const severity: SubscriptionAlertInAppPayload["severity"] =
    input.milestone === "expired" ||
    input.milestone === "past_due" ||
    input.milestone === "1d"
      ? "critical"
      : "warning"

  const freeLimit = input.freeMaxProducts ?? 20
  const activeCount = input.activeProductCount ?? 0
  const productNote =
    activeCount > freeLimit
      ? ` (${activeCount} active products vs ${freeLimit} Free limit)`
      : ""

  return {
    type,
    severity,
    title: copy.headline,
    body: `${copy.summary}${productNote}`,
    href: "/dashboard/billing",
  }
}
