import type {
  NotificationItem,
  SubscriptionAlertMilestone,
  SubscriptionPlanCode,
  TelegramOutboundJob,
} from "@hangbong/contracts"
import {
  buildBillingDashboardUrl,
  buildSubscriptionAlertEmail,
  buildSubscriptionAlertInAppPayload,
  buildSubscriptionAlertPeriodKey,
  buildSubscriptionAlertTelegramMessage,
  type ClaimSubscriptionAlertDeliveryInput,
  type CreateNotificationPayload,
  type EmailTransport,
  type RunSubscriptionLifecycleSweepOptions,
  type StoreSubscriptionAlertContext,
  type SubscriptionAlertDelivery,
  type SubscriptionLifecycleSweepResult,
} from "@hangbong/db"

const PLAN_DISPLAY_NAMES: Record<SubscriptionPlanCode, string> = {
  free: "Free",
  starter: "Starter",
  growth: "Growth",
  pro: "Pro",
}

export function resolveSubscriptionPlanDisplayName(
  planCode: SubscriptionPlanCode
): string {
  return PLAN_DISPLAY_NAMES[planCode] ?? planCode
}

export interface SubscriptionAlertDispatchTarget {
  storeId: string
  planCode: SubscriptionPlanCode
  planName?: string
  milestone: SubscriptionAlertMilestone
  periodKey: string
  isTrial: boolean
  expiresAt?: Date | null
  graceEndsAt?: Date | null
  now?: Date
}

export interface SubscriptionAlertDispatchDeps {
  appBaseUrl: string
  timeZone: string
  emailTransport: EmailTransport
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
  publishUserNotification: (item: NotificationItem) => Promise<void>
  enqueueTelegram: (job: TelegramOutboundJob) => Promise<void>
}

export interface SubscriptionAlertDispatchResult {
  skippedStore: boolean
  emailSent: number
  inAppSent: number
  telegramSent: number
  anySent: boolean
}

export interface SubscriptionLifecycleJobDeps
  extends SubscriptionAlertDispatchDeps {
  windowStartHour: number
  windowEndHour: number
  runSweep: (
    options?: RunSubscriptionLifecycleSweepOptions
  ) => Promise<SubscriptionLifecycleSweepResult>
  markLastReminded: (storeId: string, now?: Date) => Promise<void>
  logError?: (payload: Record<string, unknown>) => void
}

export interface SubscriptionLifecycleJobResult {
  withinSendWindow: boolean
  transitionedPastDue: number
  transitionedExpired: number
  preExpiryTargets: number
  emailSent: number
  inAppSent: number
  telegramSent: number
  errors: number
}

function toSafeErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message.trim().slice(0, 500)
  }
  return fallback
}

export async function dispatchSubscriptionAlertWith(
  target: SubscriptionAlertDispatchTarget,
  deps: SubscriptionAlertDispatchDeps
): Promise<SubscriptionAlertDispatchResult> {
  const context = await deps.resolveContext(target.storeId)
  if (
    !context ||
    context.store.deletedAt !== null ||
    context.store.status === "suspended"
  ) {
    return {
      skippedStore: true,
      emailSent: 0,
      inAppSent: 0,
      telegramSent: 0,
      anySent: false,
    }
  }

  const now = target.now ?? new Date()
  const resolvedPlanName =
    target.planName?.trim() ||
    (context.subscription.planCode === target.planCode
      ? context.planName
      : resolveSubscriptionPlanDisplayName(target.planCode))

  const templateInput = {
    storeName: context.store.name,
    planCode: target.planCode,
    planName: resolvedPlanName,
    milestone: target.milestone,
    isTrial: target.isTrial,
    expiresAt: target.expiresAt ?? null,
    graceEndsAt: target.graceEndsAt ?? null,
    activeProductCount: context.activeProductCount,
    freeMaxProducts: context.freeMaxProducts,
    billingUrl: buildBillingDashboardUrl(deps.appBaseUrl),
    timeZone: deps.timeZone,
  }

  const emailPayload = buildSubscriptionAlertEmail(templateInput)
  const inAppPayload = buildSubscriptionAlertInAppPayload(templateInput)
  const telegramPayload = buildSubscriptionAlertTelegramMessage(templateInput)
  const deliveryMeta = {
    planCode: target.planCode,
    isTrial: target.isTrial,
  }

  let emailSent = 0
  let inAppSent = 0
  let telegramSent = 0

  for (const email of context.emails) {
    const claimed = await deps.claimDelivery({
      storeId: target.storeId,
      periodKey: target.periodKey,
      milestone: target.milestone,
      channel: "email",
      recipient: email,
      metadata: deliveryMeta,
      now,
    })
    if (!claimed) continue

    if (!deps.emailTransport.isEmailConfigured()) {
      await deps.completeDelivery(claimed.id, {
        status: "skipped",
        errorMessage: "Email transport not configured",
        now,
      })
      continue
    }

    try {
      const sent = await deps.emailTransport.sendEmail({
        to: email,
        subject: emailPayload.subject,
        html: emailPayload.html,
        text: emailPayload.text,
      })
      await deps.completeDelivery(claimed.id, {
        status: "sent",
        providerMessageId: sent.id,
        now,
      })
      emailSent += 1
    } catch (error) {
      await deps
        .completeDelivery(claimed.id, {
          status: "failed",
          errorMessage: toSafeErrorMessage(error, "Email delivery failed"),
          now,
        })
        .catch(() => {})
    }
  }

  for (const userId of context.userIds) {
    const claimed = await deps.claimDelivery({
      storeId: target.storeId,
      periodKey: target.periodKey,
      milestone: target.milestone,
      channel: "in_app",
      recipient: `user:${userId}`,
      metadata: deliveryMeta,
      now,
    })
    if (!claimed) continue

    try {
      const inserted = await deps.createNotificationForUsers({
        userIds: [userId],
        storeId: target.storeId,
        type: inAppPayload.type,
        severity: inAppPayload.severity,
        title: inAppPayload.title,
        body: inAppPayload.body,
        href: inAppPayload.href,
        entityType: "store_subscription",
        entityId: target.storeId,
        metadata: {
          milestone: target.milestone,
          planCode: target.planCode,
          isTrial: target.isTrial,
          periodKey: target.periodKey,
        },
        dedupeKey: `sub:${target.milestone}:${target.storeId}:${target.periodKey}`,
      })
      if (inserted.length === 0) {
        await deps.completeDelivery(claimed.id, {
          status: "skipped",
          errorMessage: "Duplicate in-app notification already exists",
          now,
        })
        continue
      }
      await Promise.all(
        inserted.map((item) => deps.publishUserNotification(item).catch(() => {}))
      )
      await deps.completeDelivery(claimed.id, {
        status: "sent",
        providerMessageId: inserted[0]!.id,
        now,
      })
      inAppSent += 1
    } catch (error) {
      await deps
        .completeDelivery(claimed.id, {
          status: "failed",
          errorMessage: toSafeErrorMessage(
            error,
            "In-app notification delivery failed"
          ),
          now,
        })
        .catch(() => {})
    }
  }

  if (context.hasActiveTelegramBot && context.telegramChatIds.length > 0) {
    for (const chatId of context.telegramChatIds) {
      const claimed = await deps.claimDelivery({
        storeId: target.storeId,
        periodKey: target.periodKey,
        milestone: target.milestone,
        channel: "telegram",
        recipient: `tg:${chatId}`,
        metadata: deliveryMeta,
        now,
      })
      if (!claimed) continue

      try {
        await deps.enqueueTelegram({
          groupKey: target.storeId,
          storeId: target.storeId,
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
        await deps.completeDelivery(claimed.id, {
          status: "sent",
          now,
        })
        telegramSent += 1
      } catch (error) {
        await deps
          .completeDelivery(claimed.id, {
            status: "failed",
            errorMessage: toSafeErrorMessage(
              error,
              "Telegram delivery enqueue failed"
            ),
            now,
          })
          .catch(() => {})
      }
    }
  }

  return {
    skippedStore: false,
    emailSent,
    inAppSent,
    telegramSent,
    anySent: emailSent + inAppSent + telegramSent > 0,
  }
}

export async function runSubscriptionLifecycleJobWith(
  options: { limit?: number; now?: Date },
  deps: SubscriptionLifecycleJobDeps
): Promise<SubscriptionLifecycleJobResult> {
  const sweep = await deps.runSweep({
    limit: options.limit ?? 100,
    now: options.now,
    timeZone: deps.timeZone,
    windowStartHour: deps.windowStartHour,
    windowEndHour: deps.windowEndHour,
  })

  let emailSent = 0
  let inAppSent = 0
  let telegramSent = 0
  let errors = 0

  const handleTarget = async (
    target: SubscriptionAlertDispatchTarget,
    markReminded: boolean
  ) => {
    try {
      const res = await dispatchSubscriptionAlertWith(target, deps)
      emailSent += res.emailSent
      inAppSent += res.inAppSent
      telegramSent += res.telegramSent
      if (markReminded && res.anySent) {
        await deps.markLastReminded(target.storeId, sweep.now)
      }
    } catch (error) {
      errors += 1
      deps.logError?.({
        scope: "subscription-lifecycle",
        storeId: target.storeId,
        milestone: target.milestone,
        name: error instanceof Error ? error.name : "Error",
        message: toSafeErrorMessage(error, "Unknown error"),
      })
    }
  }

  for (const target of sweep.pastDueTargets) {
    await handleTarget(
      {
        storeId: target.storeId,
        planCode: target.planCode,
        milestone: "past_due",
        periodKey: buildSubscriptionAlertPeriodKey({
          milestone: "past_due",
          currentPeriodEnd: target.currentPeriodEnd,
          graceEndsAt: target.graceEndsAt,
          now: sweep.now,
        }),
        isTrial: false,
        expiresAt: target.currentPeriodEnd,
        graceEndsAt: target.graceEndsAt,
        now: sweep.now,
      },
      false
    )
  }

  for (const target of sweep.expiredTargets) {
    await handleTarget(
      {
        storeId: target.storeId,
        planCode: target.previousPlanCode,
        planName: resolveSubscriptionPlanDisplayName(target.previousPlanCode),
        milestone: "expired",
        periodKey: buildSubscriptionAlertPeriodKey({
          milestone: "expired",
          graceEndsAt: target.endedAt,
          now: sweep.now,
        }),
        isTrial: target.wasTrial,
        expiresAt: target.endedAt,
        now: sweep.now,
      },
      false
    )
  }

  for (const target of sweep.preExpiryTargets) {
    await handleTarget(
      {
        storeId: target.storeId,
        planCode: target.planCode,
        milestone: target.milestone,
        periodKey: target.periodKey,
        isTrial: target.isTrial,
        expiresAt: target.currentPeriodEnd,
        now: sweep.now,
      },
      true
    )
  }

  return {
    withinSendWindow: sweep.withinSendWindow,
    transitionedPastDue: sweep.transitionedPastDueStoreIds.length,
    transitionedExpired: sweep.transitionedExpiredStoreIds.length,
    preExpiryTargets: sweep.preExpiryTargets.length,
    emailSent,
    inAppSent,
    telegramSent,
    errors,
  }
}
