import type { TelegramOutboundJob } from "@hangbong/contracts"

function escapeTelegramHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
}

export type ScheduledBroadcastContent = {
  id: string
  storeId: string
  messageText: string
  photoUrl: string | null
  attachmentObjectKey: string | null
  ctaLabel: string | null
  ctaUrl: string | null
}

/** One Telegram message per recipient, worded the same as "Send now". */
export function buildScheduledBroadcastJobs(
  broadcast: ScheduledBroadcastContent,
  recipients: readonly {
    id: string
    externalUserId: string
    firstName: string | null
  }[]
): TelegramOutboundJob[] {
  const ctaLabel = broadcast.ctaLabel?.trim()
  const ctaUrl = broadcast.ctaUrl?.trim()
  const replyUrlButtons =
    ctaLabel && ctaUrl ? [{ text: ctaLabel, url: ctaUrl }] : undefined
  const hasPhoto = Boolean(broadcast.attachmentObjectKey || broadcast.photoUrl)

  const jobs: TelegramOutboundJob[] = []
  for (const recipient of recipients) {
    const chatId = Number(recipient.externalUserId)
    if (!Number.isSafeInteger(chatId)) continue
    const firstName = recipient.firstName?.trim() || "there"
    // A function, so "$" in a name is not read as a replacement pattern.
    const personalized = broadcast.messageText.replaceAll(
      "{{first_name}}",
      () => firstName
    )
    const text = replyUrlButtons
      ? escapeTelegramHtml(personalized)
      : personalized
    jobs.push({
      groupKey: broadcast.storeId,
      storeId: broadcast.storeId,
      chatId,
      kind: hasPhoto ? "photo" : "text",
      text: hasPhoto ? text.slice(0, 1024) : text.slice(0, 4000),
      ...(broadcast.attachmentObjectKey
        ? { attachmentObjectKey: broadcast.attachmentObjectKey }
        : broadcast.photoUrl
          ? { photoUrl: broadcast.photoUrl }
          : {}),
      ...(replyUrlButtons ? { replyUrlButtons } : {}),
      broadcastId: broadcast.id,
      broadcastRecipientId: recipient.id,
    })
  }
  return jobs
}
