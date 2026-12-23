import {
  isValidBotButtonUrl,
  resolveReviewConfig,
  type BotUiConfig,
  type LiveCommentCaptureConfig,
  type UnpaidReminderConfig,
  type UpdateStoreGrowthConfigBody,
} from "@hangbong/contracts"

/** Tabs of the Auto-replies page, in the order they are shown. */
export const AUTO_REPLY_TABS = [
  "keywords",
  "comments",
  "ai",
  "follow-ups",
] as const
export type AutoReplyTab = (typeof AUTO_REPLY_TABS)[number]

export const AUTO_REPLIES_HREF = "/dashboard/auto-replies"

export interface AutoReplyAccess {
  /** `builder:edit`: keyword, comment and reminder settings. */
  canEditReplies: boolean
  /** `settings:bot`: the AI assistant and review requests. */
  canManageBot: boolean
}

export function autoReplyTabHref(tab: AutoReplyTab): string {
  return `${AUTO_REPLIES_HREF}?tab=${tab}`
}

export function visibleAutoReplyTabs(access: AutoReplyAccess): AutoReplyTab[] {
  return AUTO_REPLY_TABS.filter((tab) => {
    if (tab === "ai") return access.canManageBot
    if (tab === "follow-ups")
      return access.canEditReplies || access.canManageBot
    return access.canEditReplies
  })
}

/** The requested tab, or the first one this person can open. */
export function resolveAutoReplyTab(
  requested: string | null,
  visible: readonly AutoReplyTab[]
): AutoReplyTab | null {
  return visible.find((tab) => tab === requested) ?? visible[0] ?? null
}

/** Where the old Automation & webhooks page sends each person. */
export function resolveOldWebhooksHref(canManageWebhooks: boolean): string {
  return canManageWebhooks ? "/settings/developer" : AUTO_REPLIES_HREF
}

export interface ReminderForm {
  enabled: boolean
  /** Text while it is being typed; clamped when saved. */
  delayMinutes: string
  messageTemplate: string
}

export function toReminderForm(saved: UnpaidReminderConfig): ReminderForm {
  return {
    enabled: saved.enabled,
    delayMinutes: String(saved.delayMinutes),
    messageTemplate: saved.messageTemplate,
  }
}

function clampWhole(
  value: string,
  min: number,
  max: number,
  fallback: number
): number {
  return Math.min(max, Math.max(min, Number.parseInt(value, 10) || fallback))
}

/** Only the reminder, so saving it cannot change the other auto-replies. */
export function buildReminderPatch(
  form: ReminderForm
): UpdateStoreGrowthConfigBody {
  return {
    unpaidReminder: {
      enabled: form.enabled,
      delayMinutes: clampWhole(form.delayMinutes, 5, 1440, 30),
      // The API rejects empty text; leaving it out keeps the saved message.
      messageTemplate: form.messageTemplate.trim() || undefined,
    },
  }
}

/** Only the comment replies, so saving them cannot change the reminder. */
export function buildCommentsPatch(
  form: LiveCommentCaptureConfig
): UpdateStoreGrowthConfigBody {
  return {
    liveCommentCapture: {
      ...form,
      publicReplyTemplate: form.publicReplyTemplate.trim() || undefined,
      replyTemplate: form.replyTemplate.trim() || undefined,
      defaultReplyTemplate: form.defaultReplyTemplate.trim() || undefined,
    },
  }
}

export interface ReviewForm {
  url: string
  delayMinutes: string
  cooldownDays: string
}

export function toReviewForm(config: BotUiConfig): ReviewForm {
  const saved = resolveReviewConfig(config)
  return {
    url: saved.googleMapsReviewUrl ?? "",
    delayMinutes: String(saved.delayMinutes),
    cooldownDays: String(saved.cooldownDays),
  }
}

/** The bot config with new review settings, or null when the link is invalid. */
export function applyReviewForm(
  config: BotUiConfig,
  form: ReviewForm
): BotUiConfig | null {
  const url = form.url.trim() || null
  if (url && !isValidBotButtonUrl(url)) return null
  return {
    ...config,
    googleMapsReviewUrl: url,
    reviewPromptDelayMinutes: clampWhole(form.delayMinutes, 1, 10_080, 30),
    reviewCooldownDays: clampWhole(form.cooldownDays, 1, 365, 30),
  }
}
