import { formatMinor } from "@hangbong/contracts"

export interface DailyOpsSnapshot {
  batchId: string
  serviceEnv: string
  windowLabel: string
  executedAtLabel: string
  timeZone: string
  orders: {
    paid: number
    awaitingVerification: number
    pendingPayment: number
    expired: number
    rejected: number
    cancelled: number
    other: number
  }
  payments: {
    succeededCount: number
    failedCount: number
    rejectedCount: number
    pendingCount: number
    settledUsdMinor: number
    settledKhrMinor: number
    stuckTier2Expired: number
  }
  queues: {
    telegramFailed: number
    khqrFailed: number
    reservationFailed: number
  }
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

interface ZonedParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
  const parts = formatter.formatToParts(date)
  const map: Record<string, number> = {}
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = Number(part.value)
    }
  }
  return {
    year: map.year ?? 1970,
    month: map.month ?? 1,
    day: map.day ?? 1,
    hour: map.hour === 24 ? 0 : (map.hour ?? 0),
    minute: map.minute ?? 0,
    second: map.second ?? 0,
  }
}

function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const p = getZonedParts(date, timeZone)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  const roundedNow = Math.floor(date.getTime() / 1000) * 1000
  return asUtc - roundedNow
}

function zonedMidnightToUtc(
  year: number,
  month: number,
  day: number,
  timeZone: string
): Date {
  const utcGuess = Date.UTC(year, month - 1, day, 0, 0, 0)
  const offset1 = getTimeZoneOffsetMs(new Date(utcGuess), timeZone)
  const offset2 = getTimeZoneOffsetMs(new Date(utcGuess - offset1), timeZone)
  return new Date(utcGuess - offset2)
}

function formatDateLabel(year: number, month: number, day: number): string {
  const dd = String(day).padStart(2, "0")
  const mon = MONTHS[month - 1] ?? "Jan"
  return `${dd}-${mon}-${year}`
}

export function formatExecutedAtLabel(date: Date, timeZone: string): string {
  const p = getZonedParts(date, timeZone)
  const dateLabel = formatDateLabel(p.year, p.month, p.day)
  const period = p.hour >= 12 ? "PM" : "AM"
  const hour12 = p.hour % 12 === 0 ? 12 : p.hour % 12
  const min = String(p.minute).padStart(2, "0")
  return `${dateLabel} | ${hour12}:${min} ${period}`
}

export function computePreviousDayWindow(
  now: Date,
  timeZone: string,
  lookbackHours = 24
): {
  start: Date
  end: Date
  windowLabel: string
  executedAtLabel: string
} {
  const executedAtLabel = formatExecutedAtLabel(now, timeZone)
  if (lookbackHours !== 24) {
    const start = new Date(now.getTime() - lookbackHours * 3_600_000)
    return {
      start,
      end: now,
      windowLabel: `Last ${lookbackHours}h`,
      executedAtLabel,
    }
  }

  const today = getZonedParts(now, timeZone)
  const end = zonedMidnightToUtc(today.year, today.month, today.day, timeZone)
  const prevUtc = new Date(
    Date.UTC(today.year, today.month - 1, today.day) - 86_400_000
  )
  const prevYear = prevUtc.getUTCFullYear()
  const prevMonth = prevUtc.getUTCMonth() + 1
  const prevDay = prevUtc.getUTCDate()
  const start = zonedMidnightToUtc(prevYear, prevMonth, prevDay, timeZone)

  return {
    start,
    end,
    windowLabel: formatDateLabel(prevYear, prevMonth, prevDay),
    executedAtLabel,
  }
}

export function escapeTelegramHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

export function hasDailyOpsWarnings(snapshot: DailyOpsSnapshot): boolean {
  return (
    snapshot.payments.stuckTier2Expired > 0 ||
    snapshot.payments.failedCount > 0 ||
    snapshot.queues.telegramFailed > 0 ||
    snapshot.queues.khqrFailed > 0 ||
    snapshot.queues.reservationFailed > 0
  )
}

export function formatDailyOpsTelegramHtml(snapshot: DailyOpsSnapshot): string {
  const icon = hasDailyOpsWarnings(snapshot) ? "⚠️" : "✅"
  const usdText = formatMinor(snapshot.payments.settledUsdMinor, "USD")
  const khrText = formatMinor(snapshot.payments.settledKhrMinor, "KHR")

  const lines = [
    `<b>Title:</b> Daily Ops &amp; KHQR Reconciliation`,
    `<b>Service:</b> <code>hangbong-worker</code> (${escapeTelegramHtml(snapshot.serviceEnv)})`,
    `<b>Message:</b> ${icon} Summary for ${escapeTelegramHtml(snapshot.windowLabel)} (<code>batchId=${escapeTelegramHtml(snapshot.batchId)}</code>)`,
    `• Orders: ${snapshot.orders.paid} paid | ${snapshot.orders.awaitingVerification} awaiting_verification | ${snapshot.orders.pendingPayment} pending_payment | ${snapshot.orders.expired} expired | ${snapshot.orders.rejected} rejected`,
    `• Settled payments: ${escapeTelegramHtml(usdText)} · ${escapeTelegramHtml(khrText)} (${snapshot.payments.succeededCount} succeeded, ${snapshot.payments.failedCount} failed)`,
    `• Stuck pending Tier-2 KHQR (past expiry): ${snapshot.payments.stuckTier2Expired}`,
    `• BullMQ failed jobs: telegram=${snapshot.queues.telegramFailed}, khqr=${snapshot.queues.khqrFailed}, reservation=${snapshot.queues.reservationFailed}`,
    `<b>Time:</b> ${escapeTelegramHtml(snapshot.executedAtLabel)} (${escapeTelegramHtml(snapshot.timeZone)})`,
  ]
  return lines.join("\n")
}

export function formatDailyOpsFailureHtml(params: {
  batchId: string
  serviceEnv: string
  errorName: string
  executedAtLabel: string
  timeZone: string
}): string {
  return [
    `<b>Title:</b> Daily Ops &amp; KHQR Reconciliation`,
    `<b>Service:</b> <code>hangbong-worker</code> (${escapeTelegramHtml(params.serviceEnv)})`,
    `<b>Message:</b> ❌ Reconciliation failed (${escapeTelegramHtml(params.errorName)}, <code>batchId=${escapeTelegramHtml(params.batchId)}</code>)`,
    `<b>Time:</b> ${escapeTelegramHtml(params.executedAtLabel)} (${escapeTelegramHtml(params.timeZone)})`,
  ].join("\n")
}
