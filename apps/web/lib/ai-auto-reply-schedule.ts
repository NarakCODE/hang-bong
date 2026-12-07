import type { AiAutoReplyConfig, AiAutoReplyMode } from "@hangbong/contracts"

export const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

export function parseHhmmMinutes(value: string): number | null {
  const match = HHMM_RE.exec(value.trim())
  if (!match) return null
  return Number.parseInt(match[1]!, 10) * 60 + Number.parseInt(match[2]!, 10)
}

export function getPhnomPenhMinutesNow(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Phnom_Penh",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)
  const hour = Number.parseInt(
    parts.find((part) => part.type === "hour")?.value ?? "0",
    10
  )
  const minute = Number.parseInt(
    parts.find((part) => part.type === "minute")?.value ?? "0",
    10
  )
  return hour * 60 + minute
}

export function isWithinIctWindow(
  startTime: string,
  endTime: string,
  minutesNow: number
): boolean {
  const start = parseHhmmMinutes(startTime)
  const end = parseHhmmMinutes(endTime)
  if (start === null || end === null || start === end) return false
  return start < end
    ? minutesNow >= start && minutesNow < end
    : minutesNow >= start || minutesNow < end
}

export type AiAutoReplyScheduleStatus =
  | "off"
  | "on_demand"
  | "active_always"
  | "scheduled_pending"
  | "active_window"
  | "outside_hours"

export function getAiAutoReplyScheduleState(
  config: Pick<
    AiAutoReplyConfig,
    "enabled" | "mode" | "activeStartTime" | "activeEndTime"
  >,
  ictMinutes: number | null
): AiAutoReplyScheduleStatus {
  if (!config.enabled) return "off"
  if (config.mode === "on_demand_support") return "on_demand"
  if (config.mode === "always_when_unpaused") return "active_always"
  if (ictMinutes === null) return "scheduled_pending"
  return isWithinIctWindow(config.activeStartTime, config.activeEndTime, ictMinutes)
    ? "active_window"
    : "outside_hours"
}

export function resolveNextAiModeOnEnable(input: {
  currentEnabled: boolean
  draftMode: AiAutoReplyMode
  userSelectedAfterHours: boolean
}): AiAutoReplyMode {
  if (
    !input.currentEnabled &&
    input.draftMode === "after_hours_only" &&
    !input.userSelectedAfterHours
  ) {
    return "always_when_unpaused"
  }
  return input.draftMode
}

export function formatBotAutomationStatusLabel(input: {
  locale: "en" | "km"
  isPaused: boolean
  handoverResumeLabel?: string | null
  aiAutoReplyConfig?: Pick<
    AiAutoReplyConfig,
    "enabled" | "mode" | "activeStartTime" | "activeEndTime"
  >
  ictMinutes: number | null
}): { label: string; isAmber: boolean } {
  const isKm = input.locale === "km"
  if (input.isPaused) {
    if (input.handoverResumeLabel) {
      return {
        label: isKm
          ? `ផ្អាកបូត · ${input.handoverResumeLabel}`
          : `Bot paused · ${input.handoverResumeLabel.replace(/^Bot\s+/i, "")}`,
        isAmber: true,
      }
    }
    return {
      label: isKm ? "ផ្អាកបូត" : "Bot paused",
      isAmber: true,
    }
  }

  if (input.aiAutoReplyConfig) {
    const schedule = getAiAutoReplyScheduleState(
      input.aiAutoReplyConfig,
      input.ictMinutes
    )
    if (schedule === "on_demand") {
      return {
        label: isKm ? "AI តាម /support" : "AI via /support",
        isAmber: false,
      }
    }
    if (schedule === "outside_hours") {
      return {
        label: isKm
          ? `AI ផ្អាកដល់ ${input.aiAutoReplyConfig.activeStartTime} ICT`
          : `AI paused until ${input.aiAutoReplyConfig.activeStartTime} ICT`,
        isAmber: true,
      }
    }
  }

  return {
    label: isKm ? "បូតកំពុងសកម្ម" : "Bot active",
    isAmber: false,
  }
}
