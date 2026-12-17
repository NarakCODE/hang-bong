import { randomUUID } from "node:crypto"

import {
  ERROR_CODES,
  SUBSCRIPTION_ALERT_CHANNELS,
  type AdminTriggerSubscriptionReminderResponse,
  type NotificationItem,
  type SubscriptionAlertChannel,
  type SubscriptionAlertDeliveryDto,
  type SubscriptionAlertMilestone,
  type TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  buildBillingDashboardUrl,
  buildSubscriptionAlertEmail,
  buildSubscriptionAlertInAppPayload,
  buildSubscriptionAlertPeriodKey,
  buildSubscriptionAlertTelegramMessage,
  toSubscriptionAlertDeliveryDto,
  type ClaimSubscriptionAlertDeliveryInput,
  type CreateNotificationPayload,
  type EmailTransport,
  type StoreSubscriptionAlertContext,
  type SubscriptionAlertDelivery,
} from "@hangbong/db"

import { AppError } from "../../lib/errors.js"

export interface ManualSubscriptionReminderInput {
  storeId: string
  actorUserId: string
  requestId: string
  milestone: SubscriptionAlertMilestone
  channels?: SubscriptionAlertChannel[]
  note?: string
  now?: Date
}

export interface ManualSubscriptionReminderDeps {
  appBaseUrl: string
  emailTransport: EmailTransport
  logger?: { error: (obj: Record<string, unknown>, msg: string) => void }
  resolveContext: (
    storeId: string
  ) => Promise<StoreSubscriptionAlertContext | null>
  claimDelivery: (
    input: ClaimSubscriptionAlertDeliveryInput
  ) => Promise<SubscriptionAlertDelivery | null>
  completeDelivery: (
    id: string,
    input: {
      status: "sent" | "failed" | "skipped"
      providerMessageId?: string | null
      errorMessage?: string | null
      now?: Date
    }
  ) => Promise<SubscriptionAlertDelivery | null>
  createNotificationForUsers: (
    input: CreateNotificationPayload & { userIds: string[] }
  ) => Promise<NotificationItem[]>
  publishUserNotifications: (items: NotificationItem[]) => void
  enqueueTelegram: (job: TelegramOutboundJob) => Promise<void>
  markLastReminded: (storeId: string, now?: Date) => Promise<void>
  writeAudit: (input: {
    actorUserId: string
    action: string
    targetType: string
    targetId: string
    storeId?: string | null
    requestId: string
    metadata: Record<string, unknown>
  }) => Promise<void>
}

function toSafeErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.trim().slice(0, 500)
  }
  return fallback
}

export async function executeManualSubscriptionReminder(
  input: ManualSubscriptionReminderInput,
  deps: ManualSubscriptionReminderDeps
): Promise<AdminTriggerSubscriptionReminderResponse> {
  const context = await deps.resolveContext(input.storeId)
  if (!context) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Store not found")
  }
  if (context.store.deletedAt !== null) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Cannot send subscription reminders for a deleted store"
    )
  }

  const now = input.now ?? new Date()
  const normalizedNote = input.note?.trim() || null
  const requestedChannels: SubscriptionAlertChannel[] = Array.from(
    new Set(
      input.channels && input.channels.length > 0
        ? input.channels
        : [...SUBSCRIPTION_ALERT_CHANNELS]
    )
  )

  // Always namespace manual triggers under manual:<uuid> so they never collide with automated period dedupe.
  const periodKey = buildSubscriptionAlertPeriodKey({
    milestone: "manual",
    manualToken: randomUUID(),
    now,
  })
  const isTrial = context.subscription.status === "trialing"

  const templateInput = {
    storeName: context.store.name,
    planCode: context.subscription.planCode,
    planName: context.planName,
    milestone: input.milestone,
    isTrial,
    expiresAt: context.subscription.currentPeriodEnd,
    graceEndsAt: context.subscription.graceEndsAt,
    activeProductCount: context.activeProductCount,
    freeMaxProducts: context.freeMaxProducts,
    billingUrl: buildBillingDashboardUrl(deps.appBaseUrl),
    note: normalizedNote,
  }

  const emailPayload = buildSubscriptionAlertEmail(templateInput)
  const inAppPayload = buildSubscriptionAlertInAppPayload(templateInput)
  const telegramPayload = buildSubscriptionAlertTelegramMessage(templateInput)
  const deliveryMeta: Record<string, unknown> = {
    manual: true,
    planCode: context.subscription.planCode,
    isTrial,
    ...(normalizedNote ? { note: normalizedNote } : {}),
  }

  const deliveries: SubscriptionAlertDeliveryDto[] = []
  let emailSentCount = 0
  let telegramSentCount = 0
  let inAppSentCount = 0

  const recordSkipped = async (
    channel: SubscriptionAlertChannel,
    recipient: string,
    errorMessage: string
  ) => {
    const claimed = await deps.claimDelivery({
      storeId: input.storeId,
      periodKey,
      milestone: input.milestone,
      channel,
      recipient,
      metadata: deliveryMeta,
      triggeredByUserId: input.actorUserId,
      now,
    })
    if (!claimed) return
    const completed = await deps.completeDelivery(claimed.id, {
      status: "skipped",
      errorMessage,
      now,
    })
    deliveries.push(toSubscriptionAlertDeliveryDto(completed ?? claimed))
  }

  if (requestedChannels.includes("email")) {
    if (context.emails.length === 0) {
      await recordSkipped("email", "none", "No billing email recipients found")
    } else {
      for (const email of context.emails) {
        const claimed = await deps.claimDelivery({
          storeId: input.storeId,
          periodKey,
          milestone: input.milestone,
          channel: "email",
          recipient: email,
          metadata: deliveryMeta,
          triggeredByUserId: input.actorUserId,
          now,
        })
        if (!claimed) continue

        if (!deps.emailTransport.isEmailConfigured()) {
          const completed = await deps.completeDelivery(claimed.id, {
            status: "skipped",
            errorMessage: "Email transport not configured",
            now,
          })
          deliveries.push(toSubscriptionAlertDeliveryDto(completed ?? claimed))
          continue
        }

        try {
          const sent = await deps.emailTransport.sendEmail({
            to: email,
            subject: emailPayload.subject,
            html: emailPayload.html,
            text: emailPayload.text,
          })
          const completed = await deps.completeDelivery(claimed.id, {
            status: "sent",
            providerMessageId: sent.id,
            now,
          })
          emailSentCount += 1
          deliveries.push(toSubscriptionAlertDeliveryDto(completed ?? claimed))
        } catch (error) {
          const errorMessage = toSafeErrorMessage(
            error,
            "Email delivery failed"
          )
          deps.logger?.error(
            {
              storeId: input.storeId,
              milestone: input.milestone,
              channel: "email",
              error: errorMessage,
            },
            "Failed to send manual subscription reminder email"
          )
          const completed = await deps.completeDelivery(claimed.id, {
            status: "failed",
            errorMessage,
            now,
          })
          deliveries.push(toSubscriptionAlertDeliveryDto(completed ?? claimed))
        }
      }
    }
  }

  if (requestedChannels.includes("in_app")) {
    if (context.userIds.length === 0) {
      await recordSkipped(
        "in_app",
        "none",
        "No eligible billing users found"
      )
    } else {
      for (const userId of context.userIds) {
        const claimed = await deps.claimDelivery({
          storeId: input.storeId,
          periodKey,
          milestone: input.milestone,
          channel: "in_app",
          recipient: `user:${userId}`,
          metadata: deliveryMeta,
          triggeredByUserId: input.actorUserId,
          now,
        })
        if (!claimed) continue

        try {
          const inserted = await deps.createNotificationForUsers({
            userIds: [userId],
            storeId: input.storeId,
            type: inAppPayload.type,
            severity: inAppPayload.severity,
            title: inAppPayload.title,
            body: inAppPayload.body,
            href: inAppPayload.href,
            entityType: "store_subscription",
            entityId: input.storeId,
            metadata: {
              milestone: input.milestone,
              planCode: context.subscription.planCode,
              isTrial,
              periodKey,
              manual: true,
              note: normalizedNote,
            },
            dedupeKey: `sub:${input.milestone}:${input.storeId}:${periodKey}`,
          })
          if (inserted.length === 0) {
            const completed = await deps.completeDelivery(claimed.id, {
              status: "skipped",
              errorMessage: "Duplicate in-app notification already exists",
              now,
            })
            deliveries.push(
              toSubscriptionAlertDeliveryDto(completed ?? claimed)
            )
            continue
          }
          deps.publishUserNotifications(inserted)
          const completed = await deps.completeDelivery(claimed.id, {
            status: "sent",
            providerMessageId: inserted[0]!.id,
            now,
          })
          inAppSentCount += 1
          deliveries.push(toSubscriptionAlertDeliveryDto(completed ?? claimed))
        } catch (error) {
          const errorMessage = toSafeErrorMessage(
            error,
            "In-app notification delivery failed"
          )
          deps.logger?.error(
            {
              storeId: input.storeId,
              milestone: input.milestone,
              channel: "in_app",
              error: errorMessage,
            },
            "Failed to send manual subscription reminder in-app notification"
          )
          const completed = await deps.completeDelivery(claimed.id, {
            status: "failed",
            errorMessage,
            now,
          })
          deliveries.push(toSubscriptionAlertDeliveryDto(completed ?? claimed))
        }
      }
    }
  }

  if (requestedChannels.includes("telegram")) {
    if (!context.hasActiveTelegramBot) {
      await recordSkipped(
        "telegram",
        "none",
        "Store has no active Telegram bot"
      )
    } else if (context.telegramChatIds.length === 0) {
      await recordSkipped(
        "telegram",
        "none",
        "No linked Telegram chat IDs for billing members"
      )
    } else {
      for (const chatId of context.telegramChatIds) {
        const claimed = await deps.claimDelivery({
          storeId: input.storeId,
          periodKey,
          milestone: input.milestone,
          channel: "telegram",
          recipient: `tg:${chatId}`,
          metadata: deliveryMeta,
          triggeredByUserId: input.actorUserId,
          now,
        })
        if (!claimed) continue

        try {
          await deps.enqueueTelegram({
            groupKey: input.storeId,
            storeId: input.storeId,
            chatId,
            kind: "text",
            text: telegramPayload.textHtml,
            replyUrlButtons: [
              {
                text: telegramPayload.buttonText,
                url: telegramPayload.buttonUrl,
              },
            ],
          })
          const completed = await deps.completeDelivery(claimed.id, {
            status: "sent",
            now,
          })
          telegramSentCount += 1
          deliveries.push(toSubscriptionAlertDeliveryDto(completed ?? claimed))
        } catch (error) {
          const errorMessage = toSafeErrorMessage(
            error,
            "Telegram delivery enqueue failed"
          )
          deps.logger?.error(
            {
              storeId: input.storeId,
              milestone: input.milestone,
              channel: "telegram",
              error: errorMessage,
            },
            "Failed to enqueue manual subscription reminder Telegram DM"
          )
          const completed = await deps.completeDelivery(claimed.id, {
            status: "failed",
            errorMessage,
            now,
          })
          deliveries.push(toSubscriptionAlertDeliveryDto(completed ?? claimed))
        }
      }
    }
  }

  if (emailSentCount + telegramSentCount + inAppSentCount > 0) {
    await deps.markLastReminded(input.storeId, now)
  }

  await deps.writeAudit({
    actorUserId: input.actorUserId,
    action: "subscription.reminder_sent",
    targetType: "store",
    targetId: input.storeId,
    storeId: input.storeId,
    requestId: input.requestId,
    metadata: {
      milestone: input.milestone,
      periodKey,
      channels: requestedChannels,
      emailSentCount,
      telegramSentCount,
      inAppSentCount,
      note: normalizedNote,
    },
  })

  return {
    storeId: input.storeId,
    milestone: input.milestone,
    periodKey,
    emailSentCount,
    telegramSentCount,
    inAppSentCount,
    deliveries,
  }
}
