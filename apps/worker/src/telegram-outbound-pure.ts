import { DelayedError, UnrecoverableError } from "bullmq"

import type { InboxMessage, WsServerFrame } from "@hangbong/contracts"

const TELEGRAM_SECRET_PATTERN =
  /(?:https?:\/\/api\.telegram\.org\/file\/bot[^\s"'<>]+|\bbot\d{5,}:[A-Za-z0-9_-]{15,}\b|\b\d{6,16}:[A-Za-z0-9_-]{20,}\b)/gi

export function redactOutboundSecrets(value: string): string {
  return value.replace(TELEGRAM_SECRET_PATTERN, "[REDACTED_TELEGRAM_SECRET]")
}

export function storeInboxChannel(storeId: string): string {
  return `ws:store:${storeId}:inbox`
}

export function buildInboxStatusChangedFrame(
  storeId: string,
  conversationId: string,
  message: InboxMessage
): Extract<WsServerFrame, { type: "inbox.message.status_changed" }> {
  return {
    type: "inbox.message.status_changed",
    storeId,
    conversationId,
    messageId: message.id,
    deliveryStatus: message.deliveryStatus,
    providerMessageId: message.providerMessageId,
    deliveryError: message.deliveryError,
  }
}

export function isFinalOutboundFailure(
  error: unknown,
  attemptsMade: number,
  maxAttempts: number
): boolean {
  if (error instanceof DelayedError) return false
  if (error instanceof UnrecoverableError) return true
  return attemptsMade + 1 >= Math.max(1, maxAttempts)
}
