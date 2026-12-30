import {
  KHMER_BUYING_INTENT_PRESETS,
  isValidBotButtonUrl,
  resolveReviewConfig,
  type BotUiConfig,
  type KeywordRule,
  type KhmerBuyingIntentPreset,
  type LiveCommentCaptureConfig,
  type UnpaidReminderConfig,
  type UpdateStoreGrowthConfigBody,
} from "@hangbong/contracts"

/** Tabs of the Automation page, in the order they are shown. */
export const AUTO_REPLY_TABS = [
  "keywords",
  "comments",
  "ai",
  "follow-ups",
  "quick-replies",
] as const
export type AutoReplyTab = (typeof AUTO_REPLY_TABS)[number]

export const AUTOMATION_HREF = "/dashboard/automation"
export const AUTO_REPLIES_HREF = AUTOMATION_HREF

export interface AutoReplyAccess {
  /** `builder:edit`: keyword, comment and reminder settings. */
  canEditReplies: boolean
  /** `settings:bot`: the AI assistant and review requests. */
  canManageBot: boolean
  /** `inbox:view`: saved /slash quick replies used in Inbox. */
  canViewQuickReplies?: boolean
}

export function autoReplyTabHref(tab: AutoReplyTab): string {
  return `${AUTO_REPLIES_HREF}?tab=${tab}`
}

export function autoReplyPostRuleHref(options: {
  plannedPostId?: string | null
  externalPostId?: string | null
}): string {
  const params = new URLSearchParams({ tab: "keywords" })
  if (options.plannedPostId) params.set("plannedPostId", options.plannedPostId)
  if (options.externalPostId) {
    params.set("externalPostId", options.externalPostId)
  }
  return `${AUTO_REPLIES_HREF}?${params.toString()}`
}

export function visibleAutoReplyTabs(access: AutoReplyAccess): AutoReplyTab[] {
  return AUTO_REPLY_TABS.filter((tab) => {
    if (tab === "ai") return access.canManageBot
    if (tab === "follow-ups")
      return access.canEditReplies || access.canManageBot
    if (tab === "quick-replies") return Boolean(access.canViewQuickReplies)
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

function normalizedKeywordSignature(keywords: readonly string[]): string {
  return keywords
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join("|")
}

/** Non-destructively merges missing Khmer & English buying-intent presets into existing rules. */
export function mergeKhmerBuyingIntentPresets(
  existingRules: readonly KeywordRule[],
  presets: readonly KhmerBuyingIntentPreset[] = KHMER_BUYING_INTENT_PRESETS
): { rules: KeywordRule[]; addedCount: number } {
  const existingIds = new Set(existingRules.map((rule) => rule.id))
  const existingSignatures = new Set(
    existingRules.map((rule) => normalizedKeywordSignature(rule.keywords))
  )

  const toAdd: KeywordRule[] = []
  for (const preset of presets) {
    const signature = normalizedKeywordSignature(preset.keywords)
    if (existingIds.has(preset.id) || existingSignatures.has(signature)) {
      continue
    }
    toAdd.push({
      id: preset.id,
      enabled: preset.enabled,
      matchType: preset.matchType,
      keywords: [...preset.keywords],
      replyText: preset.replyText,
      productId: preset.productId,
      attachStorefrontButton: preset.attachStorefrontButton,
      externalPostId: preset.externalPostId ?? null,
      plannedPostId: preset.plannedPostId ?? null,
    })
  }

  return {
    rules: [...existingRules, ...toAdd],
    addedCount: toAdd.length,
  }
}
