import { isPrivateMediaKey, safeMediaKey } from "../../lib/media-pure.js"

export function shouldRunBotAutomation(
  conversation: { automationPausedAt: Date | string | null } | null,
  options?: { isCommand?: boolean; isAwaitingSlipPhoto?: boolean }
): boolean {
  if (options?.isCommand) return true
  if (options?.isAwaitingSlipPhoto) return true
  if (!conversation) return true
  return conversation.automationPausedAt === null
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

export function normalizeQuickReplyShortcut(shortcut: string): string {
  return shortcut.trim().replace(/^\/+/, "").toLowerCase()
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
