import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  sql,
} from "drizzle-orm"

import {
  hasStorePermission,
  type SubscriptionAlertChannel,
  type SubscriptionAlertDeliveryDto,
  type SubscriptionAlertMilestone,
  type SubscriptionPlanCode,
} from "@hangbong/contracts"

import { ensureStoreSubscription } from "./billing.js"
import { getDb } from "./client.js"
import {
  channelConnections,
  channelCredentials,
  organizations,
  products,
  storeEntitlements,
  storeMembers,
  storeSubscriptions,
  stores,
  subscriptionAlertDeliveries,
  subscriptionInvoices,
  subscriptionPlans,
  users,
  type Store,
  type StoreSubscription,
  type SubscriptionAlertDelivery,
} from "./schema.js"
import {
  buildSubscriptionAlertPeriodKey,
  isWithinAlertSendWindow,
  resolveCompletedPreExpiryMilestones,
  selectPreExpiryMilestone,
} from "./subscription-alerts-pure.js"

const MS_PER_DAY = 86_400_000
const GRACE_PERIOD_DAYS = 3
const PRE_EXPIRY_WINDOW_DAYS = 7

export interface RunSubscriptionLifecycleSweepOptions {
  now?: Date
  limit?: number
  includePreExpiry?: boolean
  timeZone?: string
  windowStartHour?: number
  windowEndHour?: number
}

export interface PastDueTransitionTarget {
  storeId: string
  planCode: SubscriptionPlanCode
  wasTrial: false
  currentPeriodEnd: Date
  graceEndsAt: Date
}

export interface ExpiredTransitionTarget {
  storeId: string
  previousPlanCode: SubscriptionPlanCode
  wasTrial: boolean
  endedAt: Date
}

export interface PreExpiryAlertTarget {
  storeId: string
  planCode: SubscriptionPlanCode
  status: "active" | "trialing"
  isTrial: boolean
  currentPeriodEnd: Date
  milestone: "7d" | "3d" | "1d"
  periodKey: string
}

export interface SubscriptionLifecycleSweepResult {
  now: Date
  withinSendWindow: boolean
  transitionedPastDueStoreIds: string[]
  transitionedExpiredStoreIds: string[]
  pastDueTargets: PastDueTransitionTarget[]
  expiredTargets: ExpiredTransitionTarget[]
  preExpiryTargets: PreExpiryAlertTarget[]
}

export interface StoreSubscriptionAlertContext {
  store: {
    id: string
    name: string
    slug: string
    status: Store["status"]
    deletedAt: Date | null
    organizationId: string | null
  }
  subscription: StoreSubscription
  planName: string
  freeMaxProducts: number
  activeProductCount: number
  emails: string[]
  telegramChatIds: number[]
  userIds: string[]
  hasActiveTelegramBot: boolean
}

export interface ClaimSubscriptionAlertDeliveryInput {
  storeId: string
  periodKey: string
  milestone: SubscriptionAlertMilestone
  channel: SubscriptionAlertChannel
  recipient: string
  metadata?: Record<string, unknown>
  triggeredByUserId?: string | null
  maxAttempts?: number
  now?: Date
}

export function toSubscriptionAlertDeliveryDto(
  row: SubscriptionAlertDelivery
): SubscriptionAlertDeliveryDto {
  return {
    id: row.id,
    storeId: row.storeId,
    periodKey: row.periodKey,
    milestone: row.milestone,
    channel: row.channel,
    recipient: row.recipient,
    status: row.status,
    providerMessageId: row.providerMessageId ?? null,
    errorMessage: row.errorMessage ?? null,
    metadata: row.metadataJson ?? {},
    triggeredByUserId: row.triggeredByUserId ?? null,
    sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function runSubscriptionLifecycleSweep(
  options?: RunSubscriptionLifecycleSweepOptions
): Promise<SubscriptionLifecycleSweepResult> {
  const db = getDb()
  const now = options?.now ?? new Date()
  const limit = Math.max(1, Math.min(200, Math.trunc(options?.limit ?? 100)))
  const withinSendWindow = isWithinAlertSendWindow(now, {
    timeZone: options?.timeZone,
    startHour: options?.windowStartHour,
    endHour: options?.windowEndHour,
  })
  const includePreExpiry = options?.includePreExpiry ?? withinSendWindow

  const [freePlan] = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.code, "free"))
    .limit(1)

  const transitionedPastDueStoreIds: string[] = []
  const transitionedExpiredStoreIds: string[] = []
  const pastDueTargets: PastDueTransitionTarget[] = []
  const expiredTargets: ExpiredTransitionTarget[] = []
  const preExpiryTargets: PreExpiryAlertTarget[] = []

  // Transition 1: Paid active past period end -> past_due (3-day grace window)
  const overdueActive = await db
    .select({
      storeId: storeSubscriptions.storeId,
      planCode: storeSubscriptions.planCode,
      currentPeriodEnd: storeSubscriptions.currentPeriodEnd,
      storeStatus: stores.status,
      storeDeletedAt: stores.deletedAt,
    })
    .from(storeSubscriptions)
    .innerJoin(stores, eq(stores.id, storeSubscriptions.storeId))
    .where(
      and(
        eq(storeSubscriptions.status, "active"),
        ne(storeSubscriptions.planCode, "free"),
        isNotNull(storeSubscriptions.currentPeriodEnd),
        lt(storeSubscriptions.currentPeriodEnd, now)
      )
    )
    .limit(limit)

  if (overdueActive.length > 0) {
    const ids = overdueActive.map((row) => row.storeId)
    const graceEndsAt = new Date(now.getTime() + GRACE_PERIOD_DAYS * MS_PER_DAY)
    const updated = await db
      .update(storeSubscriptions)
      .set({ status: "past_due", graceEndsAt, updatedAt: now })
      .where(
        and(
          inArray(storeSubscriptions.storeId, ids),
          eq(storeSubscriptions.status, "active")
        )
      )
      .returning({ storeId: storeSubscriptions.storeId })
    const updatedSet = new Set(updated.map((row) => row.storeId))

    for (const row of overdueActive) {
      if (!updatedSet.has(row.storeId) || !row.currentPeriodEnd) continue
      transitionedPastDueStoreIds.push(row.storeId)
      if (row.storeDeletedAt === null && row.storeStatus !== "suspended") {
        pastDueTargets.push({
          storeId: row.storeId,
          planCode: row.planCode,
          wasTrial: false,
          currentPeriodEnd: row.currentPeriodEnd,
          graceEndsAt,
        })
      }
    }
  }

  // Transition 2: Overdue trials -> immediate downgrade to Free + expired (no grace)
  const overdueTrials = await db
    .select({
      storeId: storeSubscriptions.storeId,
      planCode: storeSubscriptions.planCode,
      currentPeriodEnd: storeSubscriptions.currentPeriodEnd,
      storeStatus: stores.status,
      storeDeletedAt: stores.deletedAt,
    })
    .from(storeSubscriptions)
    .innerJoin(stores, eq(stores.id, storeSubscriptions.storeId))
    .where(
      and(
        eq(storeSubscriptions.status, "trialing"),
        isNotNull(storeSubscriptions.currentPeriodEnd),
        lt(storeSubscriptions.currentPeriodEnd, now)
      )
    )
    .limit(limit)

  if (overdueTrials.length > 0) {
    const ids = overdueTrials.map((row) => row.storeId)
    const updatedIds = await db.transaction(async (tx) => {
      const updated = await tx
        .update(storeSubscriptions)
        .set({
          planCode: "free",
          status: "expired",
          currentPeriodEnd: null,
          graceEndsAt: null,
          updatedAt: now,
        })
        .where(
          and(
            inArray(storeSubscriptions.storeId, ids),
            eq(storeSubscriptions.status, "trialing")
          )
        )
        .returning({ storeId: storeSubscriptions.storeId })
      const claimed = updated.map((row) => row.storeId)
      if (claimed.length > 0) {
        await tx
          .update(storeEntitlements)
          .set({
            plan: "free",
            maxProducts: freePlan?.maxProducts ?? 20,
            khqrTier: freePlan?.khqrTier ?? "tier1",
            walletEnabled: freePlan?.walletEnabled ?? true,
            updatedAt: now,
          })
          .where(inArray(storeEntitlements.storeId, claimed))
      }
      return claimed
    })
    const updatedSet = new Set(updatedIds)

    for (const row of overdueTrials) {
      if (!updatedSet.has(row.storeId) || !row.currentPeriodEnd) continue
      transitionedExpiredStoreIds.push(row.storeId)
      if (row.storeDeletedAt === null && row.storeStatus !== "suspended") {
        expiredTargets.push({
          storeId: row.storeId,
          previousPlanCode: row.planCode,
          wasTrial: true,
          endedAt: row.currentPeriodEnd,
        })
      }
    }
  }

  // Transition 3: Paid past_due after graceEndsAt -> downgrade to Free + expired
  const overduePastDue = await db
    .select({
      storeId: storeSubscriptions.storeId,
      planCode: storeSubscriptions.planCode,
      graceEndsAt: storeSubscriptions.graceEndsAt,
      storeStatus: stores.status,
      storeDeletedAt: stores.deletedAt,
    })
    .from(storeSubscriptions)
    .innerJoin(stores, eq(stores.id, storeSubscriptions.storeId))
    .where(
      and(
        eq(storeSubscriptions.status, "past_due"),
        isNotNull(storeSubscriptions.graceEndsAt),
        lt(storeSubscriptions.graceEndsAt, now)
      )
    )
    .limit(limit)

  if (overduePastDue.length > 0) {
    const ids = overduePastDue.map((row) => row.storeId)
    const updatedIds = await db.transaction(async (tx) => {
      const updated = await tx
        .update(storeSubscriptions)
        .set({
          planCode: "free",
          status: "expired",
          currentPeriodEnd: null,
          graceEndsAt: null,
          updatedAt: now,
        })
        .where(
          and(
            inArray(storeSubscriptions.storeId, ids),
            eq(storeSubscriptions.status, "past_due")
          )
        )
        .returning({ storeId: storeSubscriptions.storeId })
      const claimed = updated.map((row) => row.storeId)
      if (claimed.length > 0) {
        await tx
          .update(storeEntitlements)
          .set({
            plan: "free",
            maxProducts: freePlan?.maxProducts ?? 20,
            khqrTier: freePlan?.khqrTier ?? "tier1",
            walletEnabled: freePlan?.walletEnabled ?? true,
            updatedAt: now,
          })
          .where(inArray(storeEntitlements.storeId, claimed))
      }
      return claimed
    })
    const updatedSet = new Set(updatedIds)

    for (const row of overduePastDue) {
      if (!updatedSet.has(row.storeId) || !row.graceEndsAt) continue
      transitionedExpiredStoreIds.push(row.storeId)
      if (row.storeDeletedAt === null && row.storeStatus !== "suspended") {
        expiredTargets.push({
          storeId: row.storeId,
          previousPlanCode: row.planCode,
          wasTrial: false,
          endedAt: row.graceEndsAt,
        })
      }
    }
  }

  // Pre-expiry sweep (only during send window unless overridden)
  if (includePreExpiry) {
    const preExpiryCutoff = new Date(
      now.getTime() + PRE_EXPIRY_WINDOW_DAYS * MS_PER_DAY
    )
    const candidates = await db
      .select({
        storeId: storeSubscriptions.storeId,
        planCode: storeSubscriptions.planCode,
        status: storeSubscriptions.status,
        currentPeriodEnd: storeSubscriptions.currentPeriodEnd,
      })
      .from(storeSubscriptions)
      .innerJoin(stores, eq(stores.id, storeSubscriptions.storeId))
      .where(
        and(
          inArray(storeSubscriptions.status, ["active", "trialing"]),
          ne(storeSubscriptions.planCode, "free"),
          isNotNull(storeSubscriptions.currentPeriodEnd),
          gte(storeSubscriptions.currentPeriodEnd, now),
          lte(storeSubscriptions.currentPeriodEnd, preExpiryCutoff),
          isNull(stores.deletedAt),
          ne(stores.status, "suspended"),
          sql`NOT EXISTS (
            SELECT 1 FROM ${subscriptionInvoices}
            WHERE ${subscriptionInvoices.storeId} = ${storeSubscriptions.storeId}
              AND ${subscriptionInvoices.status} = 'awaiting_verification'
          )`
        )
      )
      .limit(limit)

    if (candidates.length > 0) {
      const candidateEntries = candidates.flatMap((row) => {
        if (
          !row.currentPeriodEnd ||
          (row.status !== "active" && row.status !== "trialing")
        ) {
          return []
        }
        const periodKey = buildSubscriptionAlertPeriodKey({
          milestone: "7d",
          currentPeriodEnd: row.currentPeriodEnd,
        })
        return [
          {
            storeId: row.storeId,
            planCode: row.planCode,
            status: row.status as "active" | "trialing",
            currentPeriodEnd: row.currentPeriodEnd,
            periodKey,
          },
        ]
      })

      if (candidateEntries.length > 0) {
        const storeIds = [...new Set(candidateEntries.map((c) => c.storeId))]
        const periodKeys = [
          ...new Set(candidateEntries.map((c) => c.periodKey)),
        ]
        const existingDeliveries = await db
          .select({
            storeId: subscriptionAlertDeliveries.storeId,
            periodKey: subscriptionAlertDeliveries.periodKey,
            milestone: subscriptionAlertDeliveries.milestone,
            status: subscriptionAlertDeliveries.status,
            attempt: sql<number>`coalesce((${subscriptionAlertDeliveries.metadataJson}->>'attempt')::int, 1)`,
          })
          .from(subscriptionAlertDeliveries)
          .where(
            and(
              inArray(subscriptionAlertDeliveries.storeId, storeIds),
              inArray(subscriptionAlertDeliveries.periodKey, periodKeys),
              inArray(subscriptionAlertDeliveries.milestone, [
                "7d",
                "3d",
                "1d",
              ]),
              inArray(subscriptionAlertDeliveries.status, [
                "sent",
                "pending",
                "failed",
              ])
            )
          )

        const sentByStorePeriod =
          resolveCompletedPreExpiryMilestones(existingDeliveries)

        for (const candidate of candidateEntries) {
          const sentSet =
            sentByStorePeriod.get(
              `${candidate.storeId}::${candidate.periodKey}`
            ) ?? new Set<string>()
          const daysRemainingMs =
            candidate.currentPeriodEnd.getTime() - now.getTime()
          const milestone = selectPreExpiryMilestone(daysRemainingMs, sentSet)
          if (!milestone) continue
          preExpiryTargets.push({
            storeId: candidate.storeId,
            planCode: candidate.planCode,
            status: candidate.status,
            isTrial: candidate.status === "trialing",
            currentPeriodEnd: candidate.currentPeriodEnd,
            milestone,
            periodKey: candidate.periodKey,
          })
        }
      }
    }
  }

  return {
    now,
    withinSendWindow,
    transitionedPastDueStoreIds,
    transitionedExpiredStoreIds,
    pastDueTargets,
    expiredTargets,
    preExpiryTargets,
  }
}

export async function resolveStoreSubscriptionAlertContext(
  storeId: string
): Promise<StoreSubscriptionAlertContext | null> {
  const db = getDb()
  const [store] = await db
    .select({
      id: stores.id,
      name: stores.name,
      slug: stores.slug,
      status: stores.status,
      deletedAt: stores.deletedAt,
      organizationId: stores.organizationId,
    })
    .from(stores)
    .where(eq(stores.id, storeId))
    .limit(1)

  if (!store) return null

  const [
    subscription,
    [productCountRow],
    memberRows,
    orgRows,
    botRows,
  ] = await Promise.all([
    ensureStoreSubscription(db, storeId),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(products)
      .where(and(eq(products.storeId, storeId), isNull(products.archivedAt))),
    db
      .select({
        userId: storeMembers.userId,
        role: storeMembers.role,
        telegramChatId: storeMembers.telegramChatId,
        email: users.email,
      })
      .from(storeMembers)
      .innerJoin(users, eq(users.id, storeMembers.userId))
      .where(eq(storeMembers.storeId, storeId)),
    store.organizationId
      ? db
          .select({ billingEmail: organizations.billingEmail })
          .from(organizations)
          .where(eq(organizations.id, store.organizationId))
          .limit(1)
      : Promise.resolve([]),
    db
      .select({ id: channelConnections.id })
      .from(channelConnections)
      .innerJoin(
        channelCredentials,
        and(
          eq(channelCredentials.connectionId, channelConnections.id),
          eq(channelCredentials.storeId, channelConnections.storeId),
          isNull(channelCredentials.revokedAt)
        )
      )
      .where(
        and(
          eq(channelConnections.storeId, storeId),
          eq(channelConnections.provider, "telegram"),
          eq(channelConnections.status, "active"),
          isNull(channelConnections.deletedAt)
        )
      )
      .limit(1),
  ])

  const planCodesToLoad: SubscriptionPlanCode[] =
    subscription.planCode === "free"
      ? ["free"]
      : [subscription.planCode, "free"]
  const planRows = await db
    .select({
      code: subscriptionPlans.code,
      name: subscriptionPlans.name,
      maxProducts: subscriptionPlans.maxProducts,
    })
    .from(subscriptionPlans)
    .where(inArray(subscriptionPlans.code, planCodesToLoad))

  const currentPlanRow = planRows.find((p) => p.code === subscription.planCode)
  const freePlanRow = planRows.find((p) => p.code === "free")

  const billingMembers = memberRows.filter((member) =>
    hasStorePermission(member.role, "settings:billing")
  )

  const emailSeen = new Set<string>()
  const emails: string[] = []
  const addEmail = (raw: string | null | undefined) => {
    const normalized = raw?.trim().toLowerCase()
    if (!normalized || emailSeen.has(normalized)) return
    emailSeen.add(normalized)
    emails.push(normalized)
  }

  addEmail(orgRows[0]?.billingEmail)
  for (const member of billingMembers) {
    addEmail(member.email)
  }

  const chatIdSet = new Set<number>()
  const telegramChatIds: number[] = []
  const userIdSet = new Set<string>()
  const userIds: string[] = []

  for (const member of billingMembers) {
    if (!userIdSet.has(member.userId)) {
      userIdSet.add(member.userId)
      userIds.push(member.userId)
    }
    if (
      member.telegramChatId !== null &&
      Number.isSafeInteger(member.telegramChatId) &&
      !chatIdSet.has(member.telegramChatId)
    ) {
      chatIdSet.add(member.telegramChatId)
      telegramChatIds.push(member.telegramChatId)
    }
  }

  return {
    store,
    subscription,
    planName: currentPlanRow?.name ?? subscription.planCode,
    freeMaxProducts: freePlanRow?.maxProducts ?? 20,
    activeProductCount: productCountRow?.count ?? 0,
    emails,
    telegramChatIds,
    userIds,
    hasActiveTelegramBot: botRows.length > 0,
  }
}

export async function claimSubscriptionAlertDelivery(
  input: ClaimSubscriptionAlertDeliveryInput
): Promise<SubscriptionAlertDelivery | null> {
  const db = getDb()
  const now = input.now ?? new Date()
  const maxAttempts = Math.max(1, Math.trunc(input.maxAttempts ?? 3))
  const recipient =
    input.channel === "email"
      ? input.recipient.trim().toLowerCase()
      : input.recipient.trim()
  const extraMeta = input.metadata ?? {}

  const [inserted] = await db
    .insert(subscriptionAlertDeliveries)
    .values({
      storeId: input.storeId,
      periodKey: input.periodKey,
      milestone: input.milestone,
      channel: input.channel,
      recipient,
      status: "pending",
      metadataJson: { ...extraMeta, attempt: 1 },
      triggeredByUserId: input.triggeredByUserId ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({
      target: [
        subscriptionAlertDeliveries.storeId,
        subscriptionAlertDeliveries.periodKey,
        subscriptionAlertDeliveries.milestone,
        subscriptionAlertDeliveries.channel,
        subscriptionAlertDeliveries.recipient,
      ],
    })
    .returning()

  if (inserted) return inserted

  // Allow atomic reclaim only if the prior delivery failed and attempt < maxAttempts
  const [reclaimed] = await db
    .update(subscriptionAlertDeliveries)
    .set({
      status: "pending",
      errorMessage: null,
      metadataJson: sql`coalesce(${subscriptionAlertDeliveries.metadataJson}, '{}'::jsonb) || ${JSON.stringify(extraMeta)}::jsonb || jsonb_build_object('attempt', coalesce((${subscriptionAlertDeliveries.metadataJson}->>'attempt')::int, 1) + 1)`,
      ...(input.triggeredByUserId !== undefined
        ? { triggeredByUserId: input.triggeredByUserId }
        : {}),
      updatedAt: now,
    })
    .where(
      and(
        eq(subscriptionAlertDeliveries.storeId, input.storeId),
        eq(subscriptionAlertDeliveries.periodKey, input.periodKey),
        eq(subscriptionAlertDeliveries.milestone, input.milestone),
        eq(subscriptionAlertDeliveries.channel, input.channel),
        eq(subscriptionAlertDeliveries.recipient, recipient),
        eq(subscriptionAlertDeliveries.status, "failed"),
        sql`coalesce((${subscriptionAlertDeliveries.metadataJson}->>'attempt')::int, 1) < ${maxAttempts}`
      )
    )
    .returning()

  return reclaimed ?? null
}

export async function completeSubscriptionAlertDelivery(
  id: string,
  input: {
    status: "sent" | "failed" | "skipped"
    providerMessageId?: string | null
    errorMessage?: string | null
    now?: Date
  }
): Promise<SubscriptionAlertDelivery | null> {
  const now = input.now ?? new Date()
  const [updated] = await getDb()
    .update(subscriptionAlertDeliveries)
    .set({
      status: input.status,
      providerMessageId: input.providerMessageId ?? null,
      errorMessage: input.errorMessage ?? null,
      sentAt: input.status === "sent" ? now : null,
      updatedAt: now,
    })
    .where(eq(subscriptionAlertDeliveries.id, id))
    .returning()

  return updated ?? null
}

export async function markSubscriptionLastReminded(
  storeId: string,
  now: Date = new Date()
): Promise<void> {
  await getDb()
    .update(storeSubscriptions)
    .set({ lastRemindedAt: now, updatedAt: now })
    .where(eq(storeSubscriptions.storeId, storeId))
}

export async function listStoreSubscriptionAlertDeliveries(
  storeId: string,
  limit = 30
): Promise<SubscriptionAlertDeliveryDto[]> {
  const clampedLimit = Math.max(1, Math.min(100, Math.trunc(limit)))
  const rows = await getDb()
    .select()
    .from(subscriptionAlertDeliveries)
    .where(eq(subscriptionAlertDeliveries.storeId, storeId))
    .orderBy(
      desc(subscriptionAlertDeliveries.createdAt),
      desc(subscriptionAlertDeliveries.id)
    )
    .limit(clampedLimit)

  return rows.map(toSubscriptionAlertDeliveryDto)
}
