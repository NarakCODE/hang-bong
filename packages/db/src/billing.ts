import { randomInt } from "node:crypto"
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm"

import {
  DEFAULT_USD_TO_KHR_RATE,
  computeManualSubscriptionPeriod,
  computeNextSubscriptionPeriod,
  convertMinorWithRate,
  normalizeTransactionRef,
  planUpgradeRequestSchema,
  type AdminAssignedUserPlanDto,
  type AdminBillingSubmissionsQuery,
  type AdminPlanActivationStatus,
  type AdminPlanAssignmentInput,
  type AdminPlanDurationMode,
  type CreatePlatformQrAccountBody,
  type CreateSubscriptionInvoiceBody,
  type Currency,
  type PatchPlatformQrAccountBody,
  type PatchSubscriptionPlanBody,
  type PlanUpgradeRequestDto,
  type PlatformQrAccountDto,
  type PlatformRevenueQuery,
  type PlatformRevenueResponse,
  type StoreBillingOverviewDto,
  type StoreSubscriptionDto,
  type SubscriptionBillingCycle,
  type SubscriptionInvoiceDto,
  type SubscriptionPaymentSubmissionDto,
  type SubscriptionPlanCode,
  type SubscriptionPlanDto,
} from "@hangbong/contracts"

import { getDb, type Database, type Transaction } from "./client.js"
import { CommerceError } from "./commerce.js"
import {
  platformAuditLogs,
  platformQrAccounts,
  products,
  storeEntitlements,
  storeMembers,
  storeSubscriptions,
  stores,
  subscriptionInvoices,
  subscriptionPaymentSubmissions,
  subscriptionPlans,
  users,
  type PlatformQrAccount,
  type StoreEntitlement,
  type StoreSubscription,
  type SubscriptionInvoice,
  type SubscriptionPaymentSubmission,
  type SubscriptionPlan,
  type User,
} from "./schema.js"

const INVOICE_DUE_DAYS = 7
const EXPIRING_SOON_DAYS = 7
const GRACE_PERIOD_DAYS = 3
const UPGRADE_REQUEST_OPEN_DAYS = 30

export const PLAN_UPGRADE_REQUESTED_ACTION = "subscription.upgrade_requested"

/** Either of these answers an upgrade request, so it is no longer open. */
const PLAN_CHANGED_ACTIONS = [
  "store.plan_activated",
  "subscription.payment_approved",
]

function isPgUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  if ("code" in error && (error as { code?: unknown }).code === "23505") {
    return true
  }
  if ("cause" in error) {
    return isPgUniqueViolation((error as { cause?: unknown }).cause)
  }
  return false
}

export function toPlatformQrAccountDto(
  row: PlatformQrAccount
): PlatformQrAccountDto {
  return {
    id: row.id,
    bankName: row.bankName,
    accountName: row.accountName,
    accountNumberMasked: row.accountNumberMasked ?? null,
    currency: row.currency as Currency,
    qrImageUrl: row.qrImageUrl,
    instructions: row.instructions,
    isDefault: row.isDefault,
    active: row.active,
    sortOrder: row.sortOrder,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function toSubscriptionPlanDto(
  row: SubscriptionPlan
): SubscriptionPlanDto {
  return {
    code: row.code,
    name: row.name,
    tagline: row.tagline,
    monthlyPriceUsdMinor: row.monthlyPriceUsdMinor,
    yearlyPriceUsdMinor: row.yearlyPriceUsdMinor,
    maxStores: row.maxStores,
    maxProducts: row.maxProducts,
    maxStaff: row.maxStaff,
    maxBroadcastsPerMonth: row.maxBroadcastsPerMonth,
    maxMediaStorageMb: row.maxMediaStorageMb,
    maxMediaAssets: row.maxMediaAssets,
    khqrTier: row.khqrTier,
    walletEnabled: row.walletEnabled,
    features: Array.isArray(row.featuresJson) ? row.featuresJson : [],
    active: row.active,
    sortOrder: row.sortOrder,
  }
}

export function toStoreSubscriptionDto(
  row: StoreSubscription,
  now: Date = new Date()
): StoreSubscriptionDto {
  const daysRemaining = row.currentPeriodEnd
    ? Math.ceil(
        (row.currentPeriodEnd.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)
      )
    : null
  const isExpiringSoon =
    row.planCode !== "free" &&
    (row.status === "active" || row.status === "trialing") &&
    daysRemaining !== null &&
    daysRemaining <= EXPIRING_SOON_DAYS &&
    daysRemaining >= 0
  return {
    storeId: row.storeId,
    planCode: row.planCode,
    billingCycle: row.billingCycle,
    status: row.status,
    currentPeriodStart: row.currentPeriodStart.toISOString(),
    currentPeriodEnd: row.currentPeriodEnd
      ? row.currentPeriodEnd.toISOString()
      : null,
    graceEndsAt: row.graceEndsAt ? row.graceEndsAt.toISOString() : null,
    lastRemindedAt: row.lastRemindedAt
      ? row.lastRemindedAt.toISOString()
      : null,
    daysRemaining,
    isExpiringSoon,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export function toSubscriptionSubmissionDto(
  row: SubscriptionPaymentSubmission,
  extra?: {
    invoiceNumber?: string
    storeName?: string
    storeSlug?: string
    ownerEmail?: string
    planCode?: SubscriptionPlanCode
    billingCycle?: "monthly" | "yearly"
    invoiceAmountMinor?: number
    invoiceCurrency?: Currency
    reviewedByEmail?: string | null
    slipImageUrl?: string | null
    duplicateSlipCount?: number
  }
): SubscriptionPaymentSubmissionDto {
  return {
    id: row.id,
    invoiceId: row.invoiceId,
    ...(extra?.invoiceNumber ? { invoiceNumber: extra.invoiceNumber } : {}),
    storeId: row.storeId,
    ...(extra?.storeName ? { storeName: extra.storeName } : {}),
    ...(extra?.storeSlug ? { storeSlug: extra.storeSlug } : {}),
    ...(extra?.ownerEmail !== undefined ? { ownerEmail: extra.ownerEmail } : {}),
    ...(extra?.planCode ? { planCode: extra.planCode } : {}),
    ...(extra?.billingCycle ? { billingCycle: extra.billingCycle } : {}),
    ...(extra?.invoiceAmountMinor !== undefined
      ? { invoiceAmountMinor: extra.invoiceAmountMinor }
      : {}),
    ...(extra?.invoiceCurrency
      ? { invoiceCurrency: extra.invoiceCurrency }
      : {}),
    platformQrAccountId: row.platformQrAccountId ?? null,
    submittedByUserId: row.submittedByUserId ?? null,
    transactionRef: row.transactionRef,
    senderBankName: row.senderBankName,
    senderAccountName: row.senderAccountName ?? null,
    transferredAmountMinor: row.transferredAmountMinor,
    currency: row.currency as Currency,
    transferredAt: row.transferredAt ? row.transferredAt.toISOString() : null,
    slipImageUrl: extra?.slipImageUrl ?? null,
    hasSlipImage: Boolean(row.slipObjectKey),
    slipHashSha256: row.slipHashSha256 ?? null,
    duplicateSlipCount: extra?.duplicateSlipCount ?? 0,
    status: row.status,
    reviewedByUserId: row.reviewedByUserId ?? null,
    reviewedByEmail: extra?.reviewedByEmail ?? null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewNote: row.reviewNote ?? null,
    bankStatementRef: row.bankStatementRef ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

export function toSubscriptionInvoiceDto(
  row: SubscriptionInvoice,
  planName: string,
  extra?: {
    storeName?: string
    storeSlug?: string
    latestSubmission?: SubscriptionPaymentSubmissionDto | null
  }
): SubscriptionInvoiceDto {
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    storeId: row.storeId,
    ...(extra?.storeName ? { storeName: extra.storeName } : {}),
    ...(extra?.storeSlug ? { storeSlug: extra.storeSlug } : {}),
    planCode: row.planCode,
    planName,
    billingCycle: row.billingCycle,
    currency: row.currency as Currency,
    amountMinor: row.amountMinor,
    usdToKhrRate: row.usdToKhrRate,
    periodStart: row.periodStart.toISOString(),
    periodEnd: row.periodEnd.toISOString(),
    status: row.status,
    platformQrAccountId: row.platformQrAccountId ?? null,
    qrBankName: row.qrBankName ?? null,
    qrAccountName: row.qrAccountName ?? null,
    qrAccountNumberMasked: row.qrAccountNumberMasked ?? null,
    qrImageUrl: row.qrImageUrl ?? null,
    qrInstructions: row.qrInstructions ?? null,
    dueAt: row.dueAt.toISOString(),
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    latestSubmission: extra?.latestSubmission ?? null,
  }
}

export async function listPlatformQrAccounts(options?: {
  activeOnly?: boolean
  currency?: Currency
}): Promise<PlatformQrAccount[]> {
  const conditions: SQL[] = [isNull(platformQrAccounts.archivedAt)]
  if (options?.activeOnly) {
    conditions.push(eq(platformQrAccounts.active, true))
  }
  if (options?.currency) {
    conditions.push(eq(platformQrAccounts.currency, options.currency))
  }
  return getDb()
    .select()
    .from(platformQrAccounts)
    .where(and(...conditions))
    .orderBy(
      desc(platformQrAccounts.isDefault),
      asc(platformQrAccounts.sortOrder),
      asc(platformQrAccounts.createdAt)
    )
}

export async function createPlatformQrAccount(
  actorUserId: string,
  input: CreatePlatformQrAccountBody
): Promise<PlatformQrAccount> {
  return getDb().transaction(async (tx) => {
    const existing = await tx
      .select({ id: platformQrAccounts.id })
      .from(platformQrAccounts)
      .where(isNull(platformQrAccounts.archivedAt))
      .limit(1)
    const shouldBeDefault = input.isDefault ?? existing.length === 0
    const now = new Date()

    if (shouldBeDefault) {
      await tx
        .update(platformQrAccounts)
        .set({ isDefault: false, updatedAt: now })
        .where(
          and(
            eq(platformQrAccounts.isDefault, true),
            isNull(platformQrAccounts.archivedAt)
          )
        )
    }

    const [created] = await tx
      .insert(platformQrAccounts)
      .values({
        bankName: input.bankName.trim(),
        accountName: input.accountName.trim(),
        accountNumberMasked: input.accountNumberMasked?.trim() || null,
        currency: input.currency,
        qrImageUrl: input.qrImageUrl.trim(),
        instructions: input.instructions?.trim() ?? "",
        isDefault: shouldBeDefault,
        active: input.active ?? true,
        sortOrder: input.sortOrder ?? 0,
        createdByUserId: actorUserId,
        createdAt: now,
        updatedAt: now,
      })
      .returning()

    if (!created) {
      throw new CommerceError("INTERNAL", "Failed to create platform QR account")
    }
    return created
  })
}

export async function updatePlatformQrAccount(
  qrAccountId: string,
  patch: PatchPlatformQrAccountBody
): Promise<PlatformQrAccount> {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(platformQrAccounts)
      .where(
        and(
          eq(platformQrAccounts.id, qrAccountId),
          isNull(platformQrAccounts.archivedAt)
        )
      )
      .for("update")

    if (!existing) {
      throw new CommerceError("NOT_FOUND", "Platform QR account not found")
    }

    const now = new Date()
    if (patch.isDefault === true) {
      await tx
        .update(platformQrAccounts)
        .set({ isDefault: false, updatedAt: now })
        .where(
          and(
            eq(platformQrAccounts.isDefault, true),
            ne(platformQrAccounts.id, qrAccountId),
            isNull(platformQrAccounts.archivedAt)
          )
        )
    }

    const [updated] = await tx
      .update(platformQrAccounts)
      .set({
        ...(patch.bankName !== undefined ? { bankName: patch.bankName.trim() } : {}),
        ...(patch.accountName !== undefined
          ? { accountName: patch.accountName.trim() }
          : {}),
        ...(patch.accountNumberMasked !== undefined
          ? { accountNumberMasked: patch.accountNumberMasked?.trim() || null }
          : {}),
        ...(patch.currency !== undefined ? { currency: patch.currency } : {}),
        ...(patch.qrImageUrl !== undefined
          ? { qrImageUrl: patch.qrImageUrl.trim() }
          : {}),
        ...(patch.instructions !== undefined
          ? { instructions: patch.instructions.trim() }
          : {}),
        ...(patch.isDefault !== undefined ? { isDefault: patch.isDefault } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
        ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
        updatedAt: now,
      })
      .where(eq(platformQrAccounts.id, qrAccountId))
      .returning()

    if (!updated) {
      throw new CommerceError("NOT_FOUND", "Platform QR account not found")
    }
    return updated
  })
}

export async function archivePlatformQrAccount(
  qrAccountId: string
): Promise<{ id: string; archived: true }> {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(platformQrAccounts)
      .where(
        and(
          eq(platformQrAccounts.id, qrAccountId),
          isNull(platformQrAccounts.archivedAt)
        )
      )
      .for("update")

    if (!existing) {
      throw new CommerceError("NOT_FOUND", "Platform QR account not found")
    }

    const now = new Date()
    await tx
      .update(platformQrAccounts)
      .set({ active: false, isDefault: false, archivedAt: now, updatedAt: now })
      .where(eq(platformQrAccounts.id, qrAccountId))

    if (existing.isDefault) {
      const [fallback] = await tx
        .select({ id: platformQrAccounts.id })
        .from(platformQrAccounts)
        .where(
          and(
            eq(platformQrAccounts.active, true),
            isNull(platformQrAccounts.archivedAt)
          )
        )
        .orderBy(asc(platformQrAccounts.sortOrder), asc(platformQrAccounts.createdAt))
        .limit(1)
      if (fallback) {
        await tx
          .update(platformQrAccounts)
          .set({ isDefault: true, updatedAt: now })
          .where(eq(platformQrAccounts.id, fallback.id))
      }
    }

    return { id: qrAccountId, archived: true }
  })
}

export async function listSubscriptionPlans(options?: {
  activeOnly?: boolean
}): Promise<SubscriptionPlan[]> {
  return getDb()
    .select()
    .from(subscriptionPlans)
    .where(options?.activeOnly ? eq(subscriptionPlans.active, true) : undefined)
    .orderBy(asc(subscriptionPlans.sortOrder))
}

export async function updateSubscriptionPlan(
  code: SubscriptionPlanCode,
  patch: PatchSubscriptionPlanBody
): Promise<SubscriptionPlan> {
  const [updated] = await getDb()
    .update(subscriptionPlans)
    .set({
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.tagline !== undefined ? { tagline: patch.tagline.trim() } : {}),
      ...(patch.monthlyPriceUsdMinor !== undefined
        ? { monthlyPriceUsdMinor: patch.monthlyPriceUsdMinor }
        : {}),
      ...(patch.yearlyPriceUsdMinor !== undefined
        ? { yearlyPriceUsdMinor: patch.yearlyPriceUsdMinor }
        : {}),
      ...(patch.maxStores !== undefined ? { maxStores: patch.maxStores } : {}),
      ...(patch.maxProducts !== undefined
        ? { maxProducts: patch.maxProducts }
        : {}),
      ...(patch.maxStaff !== undefined ? { maxStaff: patch.maxStaff } : {}),
      ...(patch.maxBroadcastsPerMonth !== undefined
        ? { maxBroadcastsPerMonth: patch.maxBroadcastsPerMonth }
        : {}),
      ...(patch.maxMediaStorageMb !== undefined
        ? { maxMediaStorageMb: patch.maxMediaStorageMb }
        : {}),
      ...(patch.maxMediaAssets !== undefined
        ? { maxMediaAssets: patch.maxMediaAssets }
        : {}),
      ...(patch.khqrTier !== undefined ? { khqrTier: patch.khqrTier } : {}),
      ...(patch.walletEnabled !== undefined
        ? { walletEnabled: patch.walletEnabled }
        : {}),
      ...(patch.features !== undefined ? { featuresJson: patch.features } : {}),
      ...(patch.active !== undefined ? { active: patch.active } : {}),
      updatedAt: new Date(),
    })
    .where(eq(subscriptionPlans.code, code))
    .returning()

  if (!updated) {
    throw new CommerceError("NOT_FOUND", "Subscription plan not found")
  }
  return updated
}

export async function ensureStoreSubscription(
  executor: Database | Transaction,
  storeId: string
): Promise<StoreSubscription> {
  const [existing] = await executor
    .select()
    .from(storeSubscriptions)
    .where(eq(storeSubscriptions.storeId, storeId))
    .limit(1)
  if (existing) return existing

  const [entitlement] = await executor
    .select()
    .from(storeEntitlements)
    .where(eq(storeEntitlements.storeId, storeId))
    .limit(1)

  const planCode = entitlement?.plan ?? "free"
  const now = new Date()
  const periodEnd =
    planCode === "free"
      ? null
      : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)

  const [created] = await executor
    .insert(storeSubscriptions)
    .values({
      storeId,
      planCode,
      billingCycle: "monthly",
      status: "active",
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
    })
    .onConflictDoNothing({ target: storeSubscriptions.storeId })
    .returning()

  if (created) return created

  const [reloaded] = await executor
    .select()
    .from(storeSubscriptions)
    .where(eq(storeSubscriptions.storeId, storeId))
    .limit(1)
  if (!reloaded) {
    throw new CommerceError("INTERNAL", "Failed to initialize store subscription")
  }
  return reloaded
}

/**
 * The store's newest upgrade request, read from the platform audit log. It
 * stays open until a plan is activated for the store or 30 days pass.
 */
export async function getPendingPlanUpgradeRequest(
  storeId: string,
  now = new Date()
): Promise<PlanUpgradeRequestDto | null> {
  const [latest] = await getDb()
    .select()
    .from(platformAuditLogs)
    .where(
      and(
        eq(platformAuditLogs.storeId, storeId),
        inArray(platformAuditLogs.action, [
          PLAN_UPGRADE_REQUESTED_ACTION,
          ...PLAN_CHANGED_ACTIONS,
        ]),
        gte(
          platformAuditLogs.createdAt,
          new Date(now.getTime() - UPGRADE_REQUEST_OPEN_DAYS * 86_400_000)
        )
      )
    )
    .orderBy(desc(platformAuditLogs.createdAt), desc(platformAuditLogs.id))
    .limit(1)
  if (!latest || latest.action !== PLAN_UPGRADE_REQUESTED_ACTION) return null

  const parsed = planUpgradeRequestSchema.safeParse({
    ...latest.metadata,
    id: latest.id,
    createdAt: latest.createdAt.toISOString(),
  })
  return parsed.success ? parsed.data : null
}

export async function getStoreBillingOverview(
  storeId: string,
  options?: {
    buildSlipUrl?: (invoiceId: string) => string
  }
): Promise<StoreBillingOverviewDto> {
  const db = getDb()
  const [
    subscription,
    [entitlement],
    plans,
    invoiceRows,
    qrRows,
    [productCount],
    [staffCount],
    [storeRow],
    pendingUpgradeRequest,
  ] = await Promise.all([
    ensureStoreSubscription(db, storeId),
    db
      .select()
      .from(storeEntitlements)
      .where(eq(storeEntitlements.storeId, storeId))
      .limit(1),
    listSubscriptionPlans({ activeOnly: true }),
    db
      .select()
      .from(subscriptionInvoices)
      .where(eq(subscriptionInvoices.storeId, storeId))
      .orderBy(desc(subscriptionInvoices.createdAt))
      .limit(30),
    listPlatformQrAccounts({ activeOnly: true }),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(products)
      .where(eq(products.storeId, storeId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(storeMembers)
      .where(eq(storeMembers.storeId, storeId)),
    db
      .select({ organizationId: stores.organizationId })
      .from(stores)
      .where(eq(stores.id, storeId))
      .limit(1),
    getPendingPlanUpgradeRequest(storeId),
  ])

  let storesCount = 1
  if (storeRow?.organizationId) {
    const [orgStores] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(stores)
      .where(
        and(
          eq(stores.organizationId, storeRow.organizationId),
          isNull(stores.deletedAt)
        )
      )
    storesCount = Math.max(1, orgStores?.count ?? 1)
  }

  const planNameMap = new Map(plans.map((p) => [p.code, p.name]))
  const invoiceIds = invoiceRows.map((i) => i.id)
  const latestSubmissionByInvoice = new Map<string, SubscriptionPaymentSubmission>()
  if (invoiceIds.length > 0) {
    const subs = await db
      .select()
      .from(subscriptionPaymentSubmissions)
      .where(inArray(subscriptionPaymentSubmissions.invoiceId, invoiceIds))
      .orderBy(desc(subscriptionPaymentSubmissions.createdAt))
    for (const sub of subs) {
      if (!latestSubmissionByInvoice.has(sub.invoiceId)) {
        latestSubmissionByInvoice.set(sub.invoiceId, sub)
      }
    }
  }

  return {
    subscription: toStoreSubscriptionDto(subscription),
    entitlement: {
      plan: entitlement?.plan ?? subscription.planCode,
      maxProducts: entitlement?.maxProducts ?? 20,
      khqrTier: entitlement?.khqrTier ?? "tier1",
      walletEnabled: entitlement?.walletEnabled ?? true,
    },
    usage: {
      productsCount: productCount?.count ?? 0,
      staffCount: staffCount?.count ?? 0,
      storesCount,
    },
    plans: plans.map(toSubscriptionPlanDto),
    invoices: invoiceRows.map((inv) => {
      const sub = latestSubmissionByInvoice.get(inv.id)
      return toSubscriptionInvoiceDto(
        inv,
        planNameMap.get(inv.planCode) ?? inv.planCode,
        {
          latestSubmission: sub
            ? toSubscriptionSubmissionDto(sub, {
                slipImageUrl:
                  sub.slipObjectKey && options?.buildSlipUrl
                    ? options.buildSlipUrl(inv.id)
                    : null,
              })
            : null,
        }
      )
    }),
    platformQrAccounts: qrRows.map(toPlatformQrAccountDto),
    pendingUpgradeRequest,
    usdToKhrRate: DEFAULT_USD_TO_KHR_RATE,
  }
}

function generateInvoiceNumber(now: Date): string {
  const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}`
  const suffix = randomInt(0, 36 ** 5)
    .toString(36)
    .toUpperCase()
    .padStart(5, "0")
  return `HB-INV-${ym}-${suffix}`
}

export async function createSubscriptionInvoice(input: {
  storeId: string
  actorUserId: string
  body: CreateSubscriptionInvoiceBody
}): Promise<{ invoice: SubscriptionInvoice; plan: SubscriptionPlan }> {
  return getDb().transaction(async (tx) => {
    const [plan] = await tx
      .select()
      .from(subscriptionPlans)
      .where(
        and(
          eq(subscriptionPlans.code, input.body.planCode),
          eq(subscriptionPlans.active, true)
        )
      )
      .limit(1)
    if (!plan) {
      throw new CommerceError("NOT_FOUND", "Subscription plan is unavailable")
    }

    const usdAmountMinor =
      input.body.billingCycle === "yearly"
        ? plan.yearlyPriceUsdMinor
        : plan.monthlyPriceUsdMinor
    if (usdAmountMinor <= 0) {
      throw new CommerceError(
        "VALIDATION_ERROR",
        "Selected plan does not require payment"
      )
    }

    const qrConditions: SQL[] = [
      eq(platformQrAccounts.active, true),
      isNull(platformQrAccounts.archivedAt),
    ]
    if (input.body.platformQrAccountId) {
      qrConditions.push(eq(platformQrAccounts.id, input.body.platformQrAccountId))
    }
    const qrCandidates = await tx
      .select()
      .from(platformQrAccounts)
      .where(and(...qrConditions))
      .orderBy(
        desc(platformQrAccounts.isDefault),
        asc(platformQrAccounts.sortOrder),
        asc(platformQrAccounts.createdAt)
      )

    if (input.body.platformQrAccountId && qrCandidates.length === 0) {
      throw new CommerceError(
        "QR_ACCOUNT_UNAVAILABLE",
        "Selected HangBong payment QR is unavailable"
      )
    }

    const chosenQr =
      qrCandidates.find((q) => q.currency === input.body.currency && q.isDefault) ??
      qrCandidates.find((q) => q.currency === input.body.currency) ??
      qrCandidates[0] ??
      null

    if (!chosenQr) {
      throw new CommerceError(
        "PAYMENT_NOT_CONFIGURED",
        "HangBong payment QR accounts are not configured yet"
      )
    }

    const currency = input.body.currency
    const usdToKhrRate = DEFAULT_USD_TO_KHR_RATE
    const amountMinor =
      currency === "KHR"
        ? convertMinorWithRate(usdAmountMinor, "USD", usdToKhrRate).amountMinor
        : usdAmountMinor

    const subscription = await ensureStoreSubscription(tx, input.storeId)
    const now = new Date()
    const isSamePlanRenewal =
      subscription.planCode === plan.code && subscription.status === "active"
    const { periodStart, periodEnd } = computeNextSubscriptionPeriod(
      isSamePlanRenewal ? subscription.currentPeriodEnd : null,
      now,
      input.body.billingCycle
    )
    const dueAt = new Date(now.getTime() + INVOICE_DUE_DAYS * 24 * 60 * 60 * 1000)

    // Void prior open (unsubmitted) invoices for the same store so only the latest open invoice is active
    await tx
      .update(subscriptionInvoices)
      .set({ status: "void", updatedAt: now })
      .where(
        and(
          eq(subscriptionInvoices.storeId, input.storeId),
          eq(subscriptionInvoices.status, "open")
        )
      )

    let created: SubscriptionInvoice | undefined
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const [row] = await tx
          .insert(subscriptionInvoices)
          .values({
            invoiceNumber: generateInvoiceNumber(now),
            storeId: input.storeId,
            planCode: plan.code,
            billingCycle: input.body.billingCycle,
            currency,
            amountMinor,
            usdToKhrRate,
            periodStart,
            periodEnd,
            status: "open",
            platformQrAccountId: chosenQr.id,
            qrBankName: chosenQr.bankName,
            qrAccountName: chosenQr.accountName,
            qrAccountNumberMasked: chosenQr.accountNumberMasked,
            qrImageUrl: chosenQr.qrImageUrl,
            qrInstructions: chosenQr.instructions,
            dueAt,
            createdByUserId: input.actorUserId,
            createdAt: now,
            updatedAt: now,
          })
          .returning()
        created = row
        break
      } catch (error) {
        if (!isPgUniqueViolation(error) || attempt === 4) throw error
      }
    }

    if (!created) {
      throw new CommerceError("INTERNAL", "Failed to generate billing invoice")
    }
    return { invoice: created, plan }
  })
}

export async function submitSubscriptionPaymentProof(input: {
  storeId: string
  invoiceId: string
  actorUserId: string
  platformQrAccountId?: string | null
  transactionRef: string
  senderBankName: string
  senderAccountName?: string | null
  transferredAmountMinor: number
  currency: Currency
  transferredAt?: Date | null
  slipObjectKey?: string | null
  slipHashSha256?: string | null
}): Promise<{
  invoice: SubscriptionInvoice
  submission: SubscriptionPaymentSubmission
  duplicateSlipCount: number
}> {
  const normalizedTxRef = normalizeTransactionRef(input.transactionRef)
  if (!normalizedTxRef) {
    throw new CommerceError("VALIDATION_ERROR", "Transaction reference is required")
  }

  return getDb().transaction(async (tx) => {
    const [invoice] = await tx
      .select()
      .from(subscriptionInvoices)
      .where(
        and(
          eq(subscriptionInvoices.id, input.invoiceId),
          eq(subscriptionInvoices.storeId, input.storeId)
        )
      )
      .for("update")

    if (!invoice) {
      throw new CommerceError("NOT_FOUND", "Billing invoice not found")
    }
    if (
      invoice.status !== "open" &&
      invoice.status !== "rejected"
    ) {
      throw new CommerceError(
        "SUBSCRIPTION_INVOICE_NOT_PAYABLE",
        `Invoice in status '${invoice.status}' cannot accept a payment submission`
      )
    }

    const now = new Date()
    if (invoice.dueAt.getTime() < now.getTime()) {
      await tx
        .update(subscriptionInvoices)
        .set({ status: "expired", updatedAt: now })
        .where(eq(subscriptionInvoices.id, invoice.id))
      throw new CommerceError(
        "SUBSCRIPTION_INVOICE_NOT_PAYABLE",
        "Invoice has expired; please generate a new invoice"
      )
    }

    const [dupTx] = await tx
      .select({ id: subscriptionPaymentSubmissions.id })
      .from(subscriptionPaymentSubmissions)
      .where(
        and(
          eq(subscriptionPaymentSubmissions.normalizedTxRef, normalizedTxRef),
          inArray(subscriptionPaymentSubmissions.status, ["pending", "approved"])
        )
      )
      .limit(1)
    if (dupTx) {
      throw new CommerceError(
        "DUPLICATE_TX_REF",
        "This transaction reference has already been submitted"
      )
    }

    let duplicateSlipCount = 0
    if (input.slipHashSha256) {
      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(subscriptionPaymentSubmissions)
        .where(
          and(
            eq(subscriptionPaymentSubmissions.slipHashSha256, input.slipHashSha256),
            inArray(subscriptionPaymentSubmissions.status, ["pending", "approved"])
          )
        )
      duplicateSlipCount = countRow?.count ?? 0
    }

    let submission: SubscriptionPaymentSubmission | undefined
    try {
      const [row] = await tx
        .insert(subscriptionPaymentSubmissions)
        .values({
          invoiceId: invoice.id,
          storeId: input.storeId,
          platformQrAccountId:
            input.platformQrAccountId ?? invoice.platformQrAccountId ?? null,
          submittedByUserId: input.actorUserId,
          transactionRef: input.transactionRef.trim(),
          normalizedTxRef,
          senderBankName: input.senderBankName.trim(),
          senderAccountName: input.senderAccountName?.trim() || null,
          transferredAmountMinor: input.transferredAmountMinor,
          currency: input.currency,
          transferredAt: input.transferredAt ?? null,
          slipObjectKey: input.slipObjectKey ?? null,
          slipHashSha256: input.slipHashSha256 ?? null,
          status: "pending",
          createdAt: now,
          updatedAt: now,
        })
        .returning()
      submission = row
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new CommerceError(
          "DUPLICATE_TX_REF",
          "This transaction reference has already been submitted"
        )
      }
      throw error
    }

    if (!submission) {
      throw new CommerceError("INTERNAL", "Failed to create payment submission")
    }

    const [updatedInvoice] = await tx
      .update(subscriptionInvoices)
      .set({ status: "awaiting_verification", updatedAt: now })
      .where(eq(subscriptionInvoices.id, invoice.id))
      .returning()

    return {
      invoice: updatedInvoice ?? invoice,
      submission,
      duplicateSlipCount,
    }
  })
}

export async function getSubscriptionInvoiceLatestSlip(
  invoiceId: string,
  storeId?: string
): Promise<{
  submissionId: string
  storeId: string
  slipObjectKey: string
} | null> {
  const conditions: SQL[] = [
    eq(subscriptionPaymentSubmissions.invoiceId, invoiceId),
    isNotNull(subscriptionPaymentSubmissions.slipObjectKey),
  ]
  if (storeId) {
    conditions.push(eq(subscriptionPaymentSubmissions.storeId, storeId))
  }
  const [row] = await getDb()
    .select({
      submissionId: subscriptionPaymentSubmissions.id,
      storeId: subscriptionPaymentSubmissions.storeId,
      slipObjectKey: subscriptionPaymentSubmissions.slipObjectKey,
    })
    .from(subscriptionPaymentSubmissions)
    .where(and(...conditions))
    .orderBy(desc(subscriptionPaymentSubmissions.createdAt))
    .limit(1)
  if (!row || !row.slipObjectKey) return null
  return {
    submissionId: row.submissionId,
    storeId: row.storeId,
    slipObjectKey: row.slipObjectKey,
  }
}

export async function getSubscriptionSubmissionSlipById(
  submissionId: string
): Promise<{ submissionId: string; storeId: string; slipObjectKey: string } | null> {
  const [row] = await getDb()
    .select({
      submissionId: subscriptionPaymentSubmissions.id,
      storeId: subscriptionPaymentSubmissions.storeId,
      slipObjectKey: subscriptionPaymentSubmissions.slipObjectKey,
    })
    .from(subscriptionPaymentSubmissions)
    .where(eq(subscriptionPaymentSubmissions.id, submissionId))
    .limit(1)
  if (!row || !row.slipObjectKey) return null
  return {
    submissionId: row.submissionId,
    storeId: row.storeId,
    slipObjectKey: row.slipObjectKey,
  }
}

export async function listAdminBillingSubmissions(
  query: AdminBillingSubmissionsQuery & {
    cursorDate?: Date
    cursorId?: string
    buildSlipUrl?: (submissionId: string) => string
  }
): Promise<{
  items: SubscriptionPaymentSubmissionDto[]
  hasMore: boolean
  lastRow: { createdAt: Date; id: string } | null
}> {
  const db = getDb()
  const conditions: SQL[] = []
  if (query.status) {
    conditions.push(eq(subscriptionPaymentSubmissions.status, query.status))
  }
  if (query.storeId) {
    conditions.push(eq(subscriptionPaymentSubmissions.storeId, query.storeId))
  }
  if (query.cursorDate && query.cursorId) {
    conditions.push(
      or(
        lt(subscriptionPaymentSubmissions.createdAt, query.cursorDate),
        and(
          eq(subscriptionPaymentSubmissions.createdAt, query.cursorDate),
          lt(subscriptionPaymentSubmissions.id, query.cursorId)
        )
      )!
    )
  }

  const rows = await db
    .select({
      submission: subscriptionPaymentSubmissions,
      invoiceNumber: subscriptionInvoices.invoiceNumber,
      planCode: subscriptionInvoices.planCode,
      billingCycle: subscriptionInvoices.billingCycle,
      invoiceAmountMinor: subscriptionInvoices.amountMinor,
      invoiceCurrency: subscriptionInvoices.currency,
      storeName: stores.name,
      storeSlug: stores.slug,
      reviewerEmail: users.email,
    })
    .from(subscriptionPaymentSubmissions)
    .innerJoin(
      subscriptionInvoices,
      eq(subscriptionInvoices.id, subscriptionPaymentSubmissions.invoiceId)
    )
    .innerJoin(stores, eq(stores.id, subscriptionPaymentSubmissions.storeId))
    .leftJoin(
      users,
      eq(users.id, subscriptionPaymentSubmissions.reviewedByUserId)
    )
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(
      desc(subscriptionPaymentSubmissions.createdAt),
      desc(subscriptionPaymentSubmissions.id)
    )
    .limit(query.limit + 1)

  const page = rows.slice(0, query.limit)
  const storeIds = [...new Set(page.map((r) => r.submission.storeId))]
  const hashes = [
    ...new Set(
      page
        .map((r) => r.submission.slipHashSha256)
        .filter((h): h is string => typeof h === "string" && h.length > 0)
    ),
  ]

  const [owners, hashCounts] = await Promise.all([
    storeIds.length > 0
      ? db
          .select({
            storeId: storeMembers.storeId,
            email: users.email,
          })
          .from(storeMembers)
          .innerJoin(users, eq(users.id, storeMembers.userId))
          .where(
            and(
              inArray(storeMembers.storeId, storeIds),
              eq(storeMembers.role, "owner")
            )
          )
      : Promise.resolve([]),
    hashes.length > 0
      ? db
          .select({
            hash: subscriptionPaymentSubmissions.slipHashSha256,
            count: sql<number>`count(*)::int`,
          })
          .from(subscriptionPaymentSubmissions)
          .where(
            and(
              inArray(subscriptionPaymentSubmissions.slipHashSha256, hashes),
              inArray(subscriptionPaymentSubmissions.status, ["pending", "approved"])
            )
          )
          .groupBy(subscriptionPaymentSubmissions.slipHashSha256)
      : Promise.resolve([]),
  ])

  const ownerEmailMap = new Map(owners.map((o) => [o.storeId, o.email ?? ""]))
  const hashCountMap = new Map(
    hashCounts
      .filter((h): h is { hash: string; count: number } => Boolean(h.hash))
      .map((h) => [h.hash, h.count])
  )

  const last = page.at(-1)?.submission ?? null

  return {
    items: page.map((row) => {
      const totalHash = row.submission.slipHashSha256
        ? (hashCountMap.get(row.submission.slipHashSha256) ?? 0)
        : 0
      const selfCount =
        row.submission.status === "pending" || row.submission.status === "approved"
          ? 1
          : 0
      return toSubscriptionSubmissionDto(row.submission, {
        invoiceNumber: row.invoiceNumber,
        storeName: row.storeName,
        storeSlug: row.storeSlug,
        ownerEmail: ownerEmailMap.get(row.submission.storeId) ?? "",
        planCode: row.planCode,
        billingCycle: row.billingCycle,
        invoiceAmountMinor: row.invoiceAmountMinor,
        invoiceCurrency: row.invoiceCurrency as Currency,
        reviewedByEmail: row.reviewerEmail ?? null,
        slipImageUrl:
          row.submission.slipObjectKey && query.buildSlipUrl
            ? query.buildSlipUrl(row.submission.id)
            : null,
        duplicateSlipCount: Math.max(0, totalHash - selfCount),
      })
    }),
    hasMore: rows.length > query.limit,
    lastRow: last ? { createdAt: last.createdAt, id: last.id } : null,
  }
}

export async function reviewSubscriptionPaymentSubmission(input: {
  submissionId: string
  actorUserId: string
  decision: "approved" | "rejected"
  bankStatementRef?: string | null
  reviewNote?: string | null
}): Promise<{
  alreadyReviewed: boolean
  submission: SubscriptionPaymentSubmission
  invoice: SubscriptionInvoice
  subscription: StoreSubscription
  storeSlug: string
  storeName: string
}> {
  return getDb().transaction(async (tx) => {
    const [submission] = await tx
      .select()
      .from(subscriptionPaymentSubmissions)
      .where(eq(subscriptionPaymentSubmissions.id, input.submissionId))
      .for("update")

    if (!submission) {
      throw new CommerceError("NOT_FOUND", "Payment submission not found")
    }

    const [invoice] = await tx
      .select()
      .from(subscriptionInvoices)
      .where(eq(subscriptionInvoices.id, submission.invoiceId))
      .for("update")

    if (!invoice) {
      throw new CommerceError("NOT_FOUND", "Billing invoice not found")
    }

    const [store] = await tx
      .select({ id: stores.id, slug: stores.slug, name: stores.name })
      .from(stores)
      .where(eq(stores.id, submission.storeId))
      .limit(1)
    if (!store) {
      throw new CommerceError("NOT_FOUND", "Store not found")
    }

    const existingSub = await ensureStoreSubscription(tx, submission.storeId)
    const [lockedSub] = await tx
      .select()
      .from(storeSubscriptions)
      .where(eq(storeSubscriptions.storeId, submission.storeId))
      .for("update")
    const currentSub = lockedSub ?? existingSub

    if (submission.status !== "pending") {
      if (submission.status === input.decision) {
        return {
          alreadyReviewed: true,
          submission,
          invoice,
          subscription: currentSub,
          storeSlug: store.slug,
          storeName: store.name,
        }
      }
      throw new CommerceError(
        "CONFLICT",
        `Submission was already ${submission.status}`
      )
    }

    const now = new Date()

    if (input.decision === "rejected") {
      const [updatedSubmission] = await tx
        .update(subscriptionPaymentSubmissions)
        .set({
          status: "rejected",
          reviewedByUserId: input.actorUserId,
          reviewedAt: now,
          reviewNote: input.reviewNote?.trim() || null,
          updatedAt: now,
        })
        .where(eq(subscriptionPaymentSubmissions.id, submission.id))
        .returning()

      const [updatedInvoice] = await tx
        .update(subscriptionInvoices)
        .set({
          status: "rejected",
          updatedAt: now,
        })
        .where(eq(subscriptionInvoices.id, invoice.id))
        .returning()

      return {
        alreadyReviewed: false,
        submission: updatedSubmission ?? submission,
        invoice: updatedInvoice ?? invoice,
        subscription: currentSub,
        storeSlug: store.slug,
        storeName: store.name,
      }
    }

    if (invoice.status === "paid") {
      throw new CommerceError("CONFLICT", "Invoice is already paid")
    }

    const [plan] = await tx
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.code, invoice.planCode))
      .limit(1)
    if (!plan) {
      throw new CommerceError("NOT_FOUND", "Subscription plan not found")
    }

    const isSamePlanRenewal =
      currentSub.planCode === invoice.planCode && currentSub.status === "active"
    const { periodStart, periodEnd } = computeNextSubscriptionPeriod(
      isSamePlanRenewal ? currentSub.currentPeriodEnd : null,
      now,
      invoice.billingCycle
    )

    const [updatedSubmission] = await tx
      .update(subscriptionPaymentSubmissions)
      .set({
        status: "approved",
        reviewedByUserId: input.actorUserId,
        reviewedAt: now,
        reviewNote: input.reviewNote?.trim() || null,
        bankStatementRef: input.bankStatementRef?.trim() || null,
        updatedAt: now,
      })
      .where(eq(subscriptionPaymentSubmissions.id, submission.id))
      .returning()

    const [updatedInvoice] = await tx
      .update(subscriptionInvoices)
      .set({
        status: "paid",
        periodStart,
        periodEnd,
        paidAt: now,
        updatedAt: now,
      })
      .where(eq(subscriptionInvoices.id, invoice.id))
      .returning()

    const [updatedSub] = await tx
      .update(storeSubscriptions)
      .set({
        planCode: plan.code,
        billingCycle: invoice.billingCycle,
        status: "active",
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        graceEndsAt: null,
        lastRemindedAt: null,
        updatedAt: now,
      })
      .where(eq(storeSubscriptions.storeId, submission.storeId))
      .returning()

    await tx
      .update(storeEntitlements)
      .set({
        plan: plan.code,
        maxProducts: plan.maxProducts,
        khqrTier: plan.khqrTier,
        walletEnabled: plan.walletEnabled,
        updatedByUserId: input.actorUserId,
        updatedAt: now,
      })
      .where(eq(storeEntitlements.storeId, submission.storeId))

    return {
      alreadyReviewed: false,
      submission: updatedSubmission ?? submission,
      invoice: updatedInvoice ?? invoice,
      subscription: updatedSub ?? currentSub,
      storeSlug: store.slug,
      storeName: store.name,
    }
  })
}

export async function getPlatformSubscriptionRevenue(
  query: PlatformRevenueQuery,
  now: Date = new Date()
): Promise<PlatformRevenueResponse> {
  const db = getDb()
  const endStr = query.to ?? now.toISOString().slice(0, 10)
  const startDate = new Date(now.getTime() - 29 * 86_400_000)
  const startStr = query.from ?? startDate.toISOString().slice(0, 10)
  const from = startStr <= endStr ? startStr : endStr
  const to = startStr <= endStr ? endStr : startStr

  const fromDate = new Date(`${from}T00:00:00.000Z`)
  const toEndExclusive = new Date(
    new Date(`${to}T00:00:00.000Z`).getTime() + 86_400_000
  )
  const expiringCutoff = new Date(
    now.getTime() + EXPIRING_SOON_DAYS * 24 * 60 * 60 * 1000
  )

  const paidDayExpr = sql<string>`to_char(${subscriptionInvoices.paidAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`

  const [
    dailyRows,
    activePlanCounts,
    [pendingCount],
    [expiringCount],
    plans,
  ] = await Promise.all([
    db
      .select({
        date: paidDayExpr,
        currency: subscriptionInvoices.currency,
        collectedMinor: sql<number>`coalesce(sum(${subscriptionInvoices.amountMinor}), 0)::bigint`,
        invoiceCount: sql<number>`count(*)::int`,
      })
      .from(subscriptionInvoices)
      .where(
        and(
          eq(subscriptionInvoices.status, "paid"),
          isNotNull(subscriptionInvoices.paidAt),
          gte(subscriptionInvoices.paidAt, fromDate),
          lt(subscriptionInvoices.paidAt, toEndExclusive)
        )
      )
      .groupBy(paidDayExpr, subscriptionInvoices.currency)
      .orderBy(asc(paidDayExpr), asc(subscriptionInvoices.currency)),
    db
      .select({
        planCode: storeSubscriptions.planCode,
        billingCycle: storeSubscriptions.billingCycle,
        count: sql<number>`count(*)::int`,
      })
      .from(storeSubscriptions)
      .innerJoin(stores, eq(stores.id, storeSubscriptions.storeId))
      .where(
        and(
          isNull(stores.deletedAt),
          eq(storeSubscriptions.status, "active")
        )
      )
      .groupBy(storeSubscriptions.planCode, storeSubscriptions.billingCycle),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(subscriptionPaymentSubmissions)
      .where(eq(subscriptionPaymentSubmissions.status, "pending")),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(storeSubscriptions)
      .innerJoin(stores, eq(stores.id, storeSubscriptions.storeId))
      .where(
        and(
          isNull(stores.deletedAt),
          ne(stores.status, "suspended"),
          inArray(storeSubscriptions.status, ["active", "trialing"]),
          ne(storeSubscriptions.planCode, "free"),
          isNotNull(storeSubscriptions.currentPeriodEnd),
          gte(storeSubscriptions.currentPeriodEnd, now),
          lte(storeSubscriptions.currentPeriodEnd, expiringCutoff)
        )
      ),
    listSubscriptionPlans(),
  ])

  const totalsByCurrency: PlatformRevenueResponse["totalsByCurrency"] = {
    USD: { collectedMinor: 0, invoiceCount: 0 },
    KHR: { collectedMinor: 0, invoiceCount: 0 },
  }
  const dailySeries = dailyRows.map((row) => {
    const currency = row.currency as Currency
    const collectedMinor = Number(row.collectedMinor ?? 0)
    const invoiceCount = Number(row.invoiceCount ?? 0)
    totalsByCurrency[currency].collectedMinor += collectedMinor
    totalsByCurrency[currency].invoiceCount += invoiceCount
    return { date: row.date, currency, collectedMinor, invoiceCount }
  })

  const planMap = new Map(plans.map((p) => [p.code, p]))
  const activeSubscriptionsByPlan: PlatformRevenueResponse["activeSubscriptionsByPlan"] =
    { free: 0, starter: 0, growth: 0, pro: 0 }
  let mrrEstimatedUsdMinor = 0

  for (const row of activePlanCounts) {
    activeSubscriptionsByPlan[row.planCode] += row.count
    const plan = planMap.get(row.planCode)
    if (!plan) continue
    const monthlyEquiv =
      row.billingCycle === "yearly"
        ? Math.round(plan.yearlyPriceUsdMinor / 12)
        : plan.monthlyPriceUsdMinor
    mrrEstimatedUsdMinor += monthlyEquiv * row.count
  }

  return {
    from,
    to,
    totalsByCurrency,
    activeSubscriptionsByPlan,
    pendingSubmissionsCount: pendingCount?.count ?? 0,
    expiringSoonCount: expiringCount?.count ?? 0,
    mrrEstimatedUsdMinor,
    dailySeries,
  }
}

export async function expireDueSubscriptionInvoices(
  now: Date = new Date(),
  limit = 100
): Promise<number> {
  const db = getDb()
  const due = await db
    .select({ id: subscriptionInvoices.id })
    .from(subscriptionInvoices)
    .where(
      and(
        eq(subscriptionInvoices.status, "open"),
        lt(subscriptionInvoices.dueAt, now)
      )
    )
    .limit(limit)
  if (due.length === 0) return 0
  const updated = await db
    .update(subscriptionInvoices)
    .set({ status: "expired", updatedAt: now })
    .where(
      and(
        inArray(
          subscriptionInvoices.id,
          due.map((r) => r.id)
        ),
        eq(subscriptionInvoices.status, "open")
      )
    )
    .returning({ id: subscriptionInvoices.id })
  return updated.length
}

export async function processSubscriptionExpirationsAndReminders(
  now: Date = new Date()
): Promise<{
  remindedStoreIds: string[]
  pastDueStoreIds: string[]
  expiredStoreIds: string[]
}> {
  const db = getDb()
  const reminderCutoff = new Date(
    now.getTime() + EXPIRING_SOON_DAYS * 24 * 60 * 60 * 1000
  )
  const reminderCooldown = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000)

  const [freePlan] = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.code, "free"))
    .limit(1)

  const expiringSoon = await db
    .select({ storeId: storeSubscriptions.storeId })
    .from(storeSubscriptions)
    .innerJoin(stores, eq(stores.id, storeSubscriptions.storeId))
    .where(
      and(
        isNull(stores.deletedAt),
        ne(stores.status, "suspended"),
        inArray(storeSubscriptions.status, ["active", "trialing"]),
        ne(storeSubscriptions.planCode, "free"),
        isNotNull(storeSubscriptions.currentPeriodEnd),
        gte(storeSubscriptions.currentPeriodEnd, now),
        lte(storeSubscriptions.currentPeriodEnd, reminderCutoff),
        or(
          isNull(storeSubscriptions.lastRemindedAt),
          lt(storeSubscriptions.lastRemindedAt, reminderCooldown)
        )
      )
    )
    .limit(100)

  const remindedStoreIds: string[] = []
  if (expiringSoon.length > 0) {
    const ids = expiringSoon.map((r) => r.storeId)
    await db
      .update(storeSubscriptions)
      .set({ lastRemindedAt: now, updatedAt: now })
      .where(inArray(storeSubscriptions.storeId, ids))
    remindedStoreIds.push(...ids)
  }

  // Active subscriptions past period end move to past_due with grace window
  const newlyPastDue = await db
    .select({ storeId: storeSubscriptions.storeId })
    .from(storeSubscriptions)
    .where(
      and(
        eq(storeSubscriptions.status, "active"),
        ne(storeSubscriptions.planCode, "free"),
        isNotNull(storeSubscriptions.currentPeriodEnd),
        lt(storeSubscriptions.currentPeriodEnd, now)
      )
    )
    .limit(100)

  const pastDueStoreIds: string[] = []
  if (newlyPastDue.length > 0) {
    const ids = newlyPastDue.map((r) => r.storeId)
    const graceEndsAt = new Date(
      now.getTime() + GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000
    )
    await db
      .update(storeSubscriptions)
      .set({ status: "past_due", graceEndsAt, updatedAt: now })
      .where(
        and(
          inArray(storeSubscriptions.storeId, ids),
          eq(storeSubscriptions.status, "active")
        )
      )
    pastDueStoreIds.push(...ids)
  }

  // Overdue trials downgrade immediately to free entitlements without a grace window
  const expiredTrials = await db
    .select({ storeId: storeSubscriptions.storeId })
    .from(storeSubscriptions)
    .where(
      and(
        eq(storeSubscriptions.status, "trialing"),
        isNotNull(storeSubscriptions.currentPeriodEnd),
        lt(storeSubscriptions.currentPeriodEnd, now)
      )
    )
    .limit(100)

  const expiredStoreIds: string[] = []
  if (expiredTrials.length > 0) {
    const ids = expiredTrials.map((r) => r.storeId)
    await db.transaction(async (tx) => {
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
      const updatedIds = updated.map((row) => row.storeId)
      if (updatedIds.length > 0) {
        await tx
          .update(storeEntitlements)
          .set({
            plan: "free",
            maxProducts: freePlan?.maxProducts ?? 20,
            khqrTier: freePlan?.khqrTier ?? "tier1",
            walletEnabled: freePlan?.walletEnabled ?? true,
            updatedAt: now,
          })
          .where(inArray(storeEntitlements.storeId, updatedIds))
        expiredStoreIds.push(...updatedIds)
      }
    })
  }

  // Past-due subscriptions whose grace period elapsed downgrade to free entitlements
  const newlyExpired = await db
    .select({ storeId: storeSubscriptions.storeId })
    .from(storeSubscriptions)
    .where(
      and(
        eq(storeSubscriptions.status, "past_due"),
        isNotNull(storeSubscriptions.graceEndsAt),
        lt(storeSubscriptions.graceEndsAt, now)
      )
    )
    .limit(100)

  if (newlyExpired.length > 0) {
    const ids = newlyExpired.map((r) => r.storeId)
    await db.transaction(async (tx) => {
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
      const updatedIds = updated.map((row) => row.storeId)
      if (updatedIds.length > 0) {
        await tx
          .update(storeEntitlements)
          .set({
            plan: "free",
            maxProducts: freePlan?.maxProducts ?? 20,
            khqrTier: freePlan?.khqrTier ?? "tier1",
            walletEnabled: freePlan?.walletEnabled ?? true,
            updatedAt: now,
          })
          .where(inArray(storeEntitlements.storeId, updatedIds))
        expiredStoreIds.push(...updatedIds)
      }
    })
  }

  return { remindedStoreIds, pastDueStoreIds, expiredStoreIds }
}

const DEFAULT_PLAN_ENTITLEMENTS: Record<
  SubscriptionPlanCode,
  { maxProducts: number; khqrTier: "tier1" | "tier2"; walletEnabled: boolean }
> = {
  free: { maxProducts: 20, khqrTier: "tier1", walletEnabled: true },
  starter: { maxProducts: 100, khqrTier: "tier1", walletEnabled: true },
  growth: { maxProducts: 500, khqrTier: "tier2", walletEnabled: true },
  pro: { maxProducts: 5000, khqrTier: "tier2", walletEnabled: true },
}

export function resolveUserAssignedPlanColumns(
  assignedPlan: AdminPlanAssignmentInput | null | undefined
): {
  assignedPlanCode: SubscriptionPlanCode | null
  assignedPlanCycle: SubscriptionBillingCycle | null
  assignedPlanDurationDays: number | null
  assignedPlanNoExpiry: boolean
  assignedPlanStatus: AdminPlanActivationStatus
} {
  if (!assignedPlan) {
    return {
      assignedPlanCode: null,
      assignedPlanCycle: null,
      assignedPlanDurationDays: null,
      assignedPlanNoExpiry: false,
      assignedPlanStatus: "active",
    }
  }
  const durationMode = assignedPlan.durationMode ?? "cycle"
  const billingCycle =
    assignedPlan.planCode === "free"
      ? "monthly"
      : (assignedPlan.billingCycle ?? "monthly")
  const noExpiry =
    assignedPlan.planCode === "free" || durationMode === "no_expiry"
  const durationDays =
    assignedPlan.planCode !== "free" && durationMode === "custom_days"
      ? (assignedPlan.durationDays ?? 30)
      : null
  const assignedPlanStatus: AdminPlanActivationStatus =
    !noExpiry && assignedPlan.subscriptionStatus === "trialing"
      ? "trialing"
      : "active"
  return {
    assignedPlanCode: assignedPlan.planCode,
    assignedPlanCycle: billingCycle,
    assignedPlanDurationDays: durationDays,
    assignedPlanNoExpiry: noExpiry,
    assignedPlanStatus,
  }
}

export function toUserAssignedPlanDto(
  row: Pick<
    User,
    | "assignedPlanCode"
    | "assignedPlanCycle"
    | "assignedPlanDurationDays"
    | "assignedPlanNoExpiry"
    | "assignedPlanAppliedAt"
  > & {
    assignedPlanStatus?: User["assignedPlanStatus"] | null
  }
): AdminAssignedUserPlanDto | null {
  if (!row.assignedPlanCode) return null
  const durationMode: AdminPlanDurationMode =
    row.assignedPlanNoExpiry || row.assignedPlanCode === "free"
      ? "no_expiry"
      : row.assignedPlanDurationDays != null
        ? "custom_days"
        : "cycle"
  const subscriptionStatus: AdminPlanActivationStatus =
    durationMode !== "no_expiry" &&
    row.assignedPlanCode !== "free" &&
    row.assignedPlanStatus === "trialing"
      ? "trialing"
      : "active"
  return {
    planCode: row.assignedPlanCode,
    billingCycle: row.assignedPlanCycle ?? "monthly",
    durationMode,
    durationDays: row.assignedPlanDurationDays ?? null,
    subscriptionStatus,
    appliedAt: row.assignedPlanAppliedAt
      ? row.assignedPlanAppliedAt.toISOString()
      : null,
  }
}

async function applyStorePlanActivationInTx(
  tx: Transaction,
  input: {
    storeId: string
    actorUserId: string | null
    planCode: SubscriptionPlanCode
    billingCycle?: SubscriptionBillingCycle
    durationMode?: AdminPlanDurationMode
    durationDays?: number | null
    subscriptionStatus?: AdminPlanActivationStatus
    extendCurrentPeriod?: boolean
    preserveExistingPaidPeriod?: boolean
    maxProducts?: number
    khqrTier?: "tier1" | "tier2"
    walletEnabled?: boolean
    overrides?: Record<string, unknown>
    now?: Date
  }
): Promise<{
  entitlement: StoreEntitlement
  subscription: StoreSubscription
}> {
  const now = input.now ?? new Date()
  const [planRow] = await tx
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.code, input.planCode))
    .limit(1)
  const fallback = DEFAULT_PLAN_ENTITLEMENTS[input.planCode]
  const resolvedMaxProducts =
    input.maxProducts ?? planRow?.maxProducts ?? fallback.maxProducts
  const resolvedKhqrTier =
    input.khqrTier ?? planRow?.khqrTier ?? fallback.khqrTier
  const resolvedWalletEnabled =
    input.walletEnabled ?? planRow?.walletEnabled ?? fallback.walletEnabled

  const existingSub = await ensureStoreSubscription(tx, input.storeId)
  const [lockedSub] = await tx
    .select()
    .from(storeSubscriptions)
    .where(eq(storeSubscriptions.storeId, input.storeId))
    .for("update")
  const currentSub = lockedSub ?? existingSub

  const [existingEntitlement] = await tx
    .select()
    .from(storeEntitlements)
    .where(eq(storeEntitlements.storeId, input.storeId))
    .for("update")
  if (!existingEntitlement) {
    throw new CommerceError("NOT_FOUND", "Store entitlement not found")
  }

  const preservePaidPeriod =
    Boolean(input.preserveExistingPaidPeriod) &&
    input.planCode !== "free" &&
    currentSub.planCode === input.planCode &&
    (currentSub.status === "active" || currentSub.status === "trialing") &&
    (input.subscriptionStatus === undefined ||
      input.subscriptionStatus === currentSub.status)

  const billingCycle: SubscriptionBillingCycle =
    input.planCode === "free"
      ? "monthly"
      : preservePaidPeriod
        ? currentSub.billingCycle
        : (input.billingCycle ?? "monthly")
  const durationMode: AdminPlanDurationMode =
    input.durationMode ?? "cycle"

  const { periodStart, periodEnd } = preservePaidPeriod
    ? {
        periodStart: currentSub.currentPeriodStart,
        periodEnd: currentSub.currentPeriodEnd,
      }
    : computeManualSubscriptionPeriod({
        planCode: input.planCode,
        billingCycle,
        durationMode,
        durationDays: input.durationDays,
        currentPeriodEnd: currentSub.currentPeriodEnd,
        extendCurrentPeriod: input.extendCurrentPeriod,
        now,
      })

  const resolvedStatus: AdminPlanActivationStatus =
    input.planCode === "free"
      ? "active"
      : (input.subscriptionStatus ??
        (preservePaidPeriod && currentSub.status === "trialing"
          ? "trialing"
          : "active"))

  if (resolvedStatus === "trialing" && periodEnd === null) {
    throw new CommerceError(
      "VALIDATION_ERROR",
      "Trial subscriptions require an expiration date"
    )
  }

  const [updatedSub] = await tx
    .update(storeSubscriptions)
    .set({
      planCode: input.planCode,
      billingCycle,
      status: resolvedStatus,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      graceEndsAt: null,
      lastRemindedAt: null,
      updatedAt: now,
    })
    .where(eq(storeSubscriptions.storeId, input.storeId))
    .returning()

  const [updatedEntitlement] = await tx
    .update(storeEntitlements)
    .set({
      plan: input.planCode,
      maxProducts: resolvedMaxProducts,
      khqrTier: resolvedKhqrTier,
      walletEnabled: resolvedWalletEnabled,
      ...(input.overrides !== undefined ? { overridesJson: input.overrides } : {}),
      updatedByUserId: input.actorUserId,
      updatedAt: now,
    })
    .where(eq(storeEntitlements.storeId, input.storeId))
    .returning()

  if (!updatedSub || !updatedEntitlement) {
    throw new CommerceError("INTERNAL", "Failed to update store plan")
  }
  return { entitlement: updatedEntitlement, subscription: updatedSub }
}

export async function activateStoreSubscriptionPlan(
  input: {
    storeId: string
    actorUserId: string | null
    planCode: SubscriptionPlanCode
    billingCycle?: SubscriptionBillingCycle
    durationMode?: AdminPlanDurationMode
    durationDays?: number | null
    subscriptionStatus?: AdminPlanActivationStatus
    extendCurrentPeriod?: boolean
    preserveExistingPaidPeriod?: boolean
    maxProducts?: number
    khqrTier?: "tier1" | "tier2"
    walletEnabled?: boolean
    overrides?: Record<string, unknown>
    now?: Date
  },
  options?: { tx?: Transaction }
): Promise<{
  entitlement: StoreEntitlement
  subscription: StoreSubscription
}> {
  if (options?.tx) {
    return applyStorePlanActivationInTx(options.tx, input)
  }
  return getDb().transaction((tx) => applyStorePlanActivationInTx(tx, input))
}
