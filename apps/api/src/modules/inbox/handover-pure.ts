import { RESERVED_INBOX_SLASH_COMMANDS } from "@hangbong/contracts"

import { isPrivateMediaKey, safeMediaKey } from "../../lib/media-pure.js"

export function shouldRunBotAutomation(
  conversation: {
    automationPausedAt: Date | string | null
    automationPauseExpiresAt?: Date | string | null
  } | null,
  options?: {
    isCommand?: boolean
    isAwaitingSlipPhoto?: boolean
    now?: Date
  }
): boolean {
  if (options?.isCommand) return true
  if (options?.isAwaitingSlipPhoto) return true
  if (!conversation) return true
  if (conversation.automationPausedAt === null) return true
  if (conversation.automationPauseExpiresAt != null) {
    const expiresAtMs =
      conversation.automationPauseExpiresAt instanceof Date
        ? conversation.automationPauseExpiresAt.getTime()
        : Date.parse(conversation.automationPauseExpiresAt)
    const nowMs = (options?.now ?? new Date()).getTime()
    if (!Number.isNaN(expiresAtMs) && expiresAtMs <= nowMs) {
      return true
    }
  }
  return false
}

export type InboundMessageNoiseReason =
  | "slash_command"
  | "persistent_keyboard"
  | "awaiting_search"
  | "awaiting_topup_amount"

/**
 * Classifies private Telegram messages so mechanical bot UI interactions are
 * not persisted as customer inbox messages while preserving real human inputs.
 */
export function classifyInboundPrivateMessage(input: {
  hasPhoto: boolean
  text?: string | null
  isPersistentKeyboardTap?: boolean
  awaitingSearch?: boolean
  awaitingTopupAmount?: boolean
  conversation: {
    automationPausedAt: Date | string | null
    automationPauseExpiresAt?: Date | string | null
  } | null
  now?: Date
}): {
  shouldRecord: boolean
  reason: InboundMessageNoiseReason | null
  automationAllowed: boolean
} {
  const automationAllowed = shouldRunBotAutomation(input.conversation, {
    isCommand: false,
    now: input.now,
  })

  if (input.hasPhoto) {
    return { shouldRecord: true, reason: null, automationAllowed }
  }

  const trimmed = input.text?.trim() ?? ""
  if (trimmed.startsWith("/")) {
    return {
      shouldRecord: false,
      reason: "slash_command",
      automationAllowed,
    }
  }

  if (input.isPersistentKeyboardTap) {
    return {
      shouldRecord: false,
      reason: "persistent_keyboard",
      automationAllowed,
    }
  }

  if (automationAllowed) {
    if (input.awaitingSearch) {
      return {
        shouldRecord: false,
        reason: "awaiting_search",
        automationAllowed,
      }
    }
    if (input.awaitingTopupAmount) {
      return {
        shouldRecord: false,
        reason: "awaiting_topup_amount",
        automationAllowed,
      }
    }
  }

  return { shouldRecord: true, reason: null, automationAllowed }
}

export function deriveCustomerLabel(customer: {
  firstName?: string | null
  lastName?: string | null
  telegramUsername?: string | null
  telegramUserId?: number | null
}): string {
  const fullName = [customer.firstName?.trim(), customer.lastName?.trim()]
    .filter((part): part is string => Boolean(part))
    .join(" ")
  if (fullName) return fullName
  const handle = customer.telegramUsername?.trim().replace(/^@+/, "")
  if (handle) return `@${handle}`
  if (typeof customer.telegramUserId === "number") {
    return `Telegram #${customer.telegramUserId}`
  }
  return "Customer"
}

const RESERVED_SHORTCUT_SET = new Set<string>(RESERVED_INBOX_SLASH_COMMANDS)

export function normalizeQuickReplyShortcut(shortcut: string): string {
  return shortcut.trim().replace(/^\/+/, "").toLowerCase()
}

export function isReservedInboxSlashCommand(shortcut: string): boolean {
  return RESERVED_SHORTCUT_SET.has(normalizeQuickReplyShortcut(shortcut))
}

export function normalizeEntryKitBotUsername(
  botUsername: string | null | undefined
): string | null {
  const clean = botUsername?.trim().replace(/^@+/, "") ?? ""
  return clean.length > 0 ? clean : null
}

export function isStoreInboxAttachmentKey(
  storeId: string,
  objectKey: string
): boolean {
  const safeKey = safeMediaKey(objectKey)
  if (!safeKey || !isPrivateMediaKey(safeKey)) return false
  return safeKey.startsWith(`private/inbox/${storeId}/`)
}
