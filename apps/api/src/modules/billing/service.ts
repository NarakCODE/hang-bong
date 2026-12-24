import { randomUUID } from "node:crypto"
import { and, desc, eq, gte, isNotNull, lt } from "drizzle-orm"

import {
  ERROR_CODES,
  formatMinor,
  type AdminBillingSubmissionsQuery,
  type CreatePlanUpgradeRequestBody,
  type CreatePlatformQrAccountBody,
  type CreateSubscriptionInvoiceBody,
  type Currency,
  type PatchPlatformQrAccountBody,
  type PatchSubscriptionPlanBody,
  type PlanUpgradeRequestDto,
  type PlatformQrAccountDto,
  type PlatformRevenueQuery,
  type PlatformRevenueResponse,
  type ReviewSubscriptionSubmissionBody,
  type StoreBillingOverviewDto,
  type SubmitSubscriptionPaymentProofBody,
  type SubscriptionInvoiceDto,
  type SubscriptionPlanCode,
  type SubscriptionPlanDto,
} from "@hangbong/contracts"
import {
  archivePlatformQrAccount,
  createPlatformQrAccount,
  createSubscriptionInvoice,
  getDb,
  getPlatformSubscriptionRevenue,
  getStoreBillingOverview,
  getSubscriptionInvoiceLatestSlip,
  getSubscriptionSubmissionSlipById,
  listAdminBillingSubmissions,
  listPlatformQrAccounts,
  listSubscriptionPlans,
  PLAN_UPGRADE_REQUESTED_ACTION,
  platformAuditLogs,
  reviewSubscriptionPaymentSubmission,
  stores,
  submitSubscriptionPaymentProof,
  subscriptionInvoices,
  toPlatformQrAccountDto,
  toSubscriptionInvoiceDto,
  toSubscriptionPlanDto,
  toSubscriptionSubmissionDto,
  updatePlatformQrAccount,
  updateSubscriptionPlan,
  users,
} from "@hangbong/db"

import { env } from "../../env.js"
import { decodeCursor, encodeCursor } from "../../lib/cursor.js"
import { isEmailConfigured, sendEmail } from "../../lib/email.js"
import { AppError, toAppError } from "../../lib/errors.js"
import {
  readMedia,
  resolveMediaUrlSync,
  uploadMedia,
  uploadPrivateMedia,
} from "../../lib/media.js"
import { publishStoreBillingUpdatedEvent } from "../../lib/order-events.js"
import {
  buildPlanUpgradeRequestEmail,
  buildPlanUpgradeRequestSummary,
} from "../../lib/plan-upgrade-request-pure.js"
import { redis } from "../../lib/redis.js"
import { SUPER_ADMIN_NOTIFY_EMAIL } from "../../lib/user-approval-pure.js"
import { invalidateStoreAccess } from "../../middleware/rbac.js"
import { CSV_UTF8_BOM, escapeCsvCell } from "../finance/export-pure.js"
import { normalizeUploadedImage } from "../manual-qr/service.js"
import {
  emitPlatformNotifications,
  emitStoreNotifications,
} from "../notifications/service.js"
import { invalidateStoreCache, loadStore } from "../stores/service.js"

const db = getDb()

const UPGRADE_REQUEST_COOLDOWN_SECONDS = 60

function buildMerchantInvoiceSlipPath(storeId: string, invoiceId: string): string {
  return `/api/v1/stores/${encodeURIComponent(storeId)}/billing/invoices/${encodeURIComponent(invoiceId)}/slip`
}

function buildAdminSubmissionSlipPath(submissionId: string): string {
  return `/api/v1/admin/billing/submissions/${encodeURIComponent(submissionId)}/slip`
}

function presentPlatformQr(
  row: Parameters<typeof toPlatformQrAccountDto>[0]
): PlatformQrAccountDto {
  const dto = toPlatformQrAccountDto(row)
  return {
    ...dto,
    qrImageUrl: resolveMediaUrlSync(dto.qrImageUrl) ?? dto.qrImageUrl,
  }
}

async function writeBillingAudit(input: {
  actorUserId: string
  action: string
  targetType: string
  targetId: string
  storeId?: string | null
  requestId: string
  metadata: Record<string, unknown>
}) {
  await db.insert(platformAuditLogs).values({
    actorUserId: input.actorUserId,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    storeId: input.storeId ?? null,
    requestId: input.requestId,
    metadata: input.metadata,
  })
}

export async function getMerchantStoreBillingOverview(
  storeId: string
): Promise<StoreBillingOverviewDto> {
  await loadStore(storeId)
  const overview = await getStoreBillingOverview(storeId, {
    buildSlipUrl: (invoiceId) => buildMerchantInvoiceSlipPath(storeId, invoiceId),
  })
  return {
    ...overview,
    platformQrAccounts: overview.platformQrAccounts.map((qr) => ({
      ...qr,
      qrImageUrl: resolveMediaUrlSync(qr.qrImageUrl) ?? qr.qrImageUrl,
    })),
    invoices: overview.invoices.map((inv) => ({
      ...inv,
      qrImageUrl: inv.qrImageUrl
        ? (resolveMediaUrlSync(inv.qrImageUrl) ?? inv.qrImageUrl)
        : null,
    })),
  }
}

export async function createMerchantBillingInvoice(input: {
  storeId: string
  actorUserId: string
  body: CreateSubscriptionInvoiceBody
}): Promise<SubscriptionInvoiceDto> {
  await loadStore(input.storeId)
  try {
    const { invoice, plan } = await createSubscriptionInvoice(input)
    publishStoreBillingUpdatedEvent(input.storeId, {
      planCode: plan.code,
      status: invoice.status,
    })
    const dto = toSubscriptionInvoiceDto(invoice, plan.name)
    return {
      ...dto,
      qrImageUrl: dto.qrImageUrl
        ? (resolveMediaUrlSync(dto.qrImageUrl) ?? dto.qrImageUrl)
        : null,
    }
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }
}

/**
 * Asks the super admins for a plan change. The audit log row is the record of
 * the request; the in-app alert and the email point the super admin to it.
 */
export async function createMerchantPlanUpgradeRequest(
  input: {
    storeId: string
    actorUserId: string
    requestId: string
    body: CreatePlanUpgradeRequestBody
  },
  deps: {
    logger: { error: (obj: Record<string, unknown>, msg: string) => void }
  }
): Promise<PlanUpgradeRequestDto> {
  const { store } = await loadStore(input.storeId)
  const plans = await listSubscriptionPlans({ activeOnly: true })
  const plan = plans.find((item) => item.code === input.body.planCode)
  if (!plan) {
    throw new AppError(
      ERROR_CODES.NOT_FOUND,
      404,
      "Subscription plan is unavailable"
    )
  }

  const lockKey = `billing:upgrade_request:${input.storeId}`
  const acquired = await redis
    .set(lockKey, "1", "EX", UPGRADE_REQUEST_COOLDOWN_SECONDS, "NX")
    .catch(() => "OK")
  if (acquired !== "OK") {
    throw new AppError(
      ERROR_CODES.RATE_LIMITED,
      429,
      "Your request was just sent. Wait a minute before sending another."
    )
  }

  const { planCode, billingCycle, contact } = input.body
  const message = input.body.message || null
  const [row] = await db
    .insert(platformAuditLogs)
    .values({
      actorUserId: input.actorUserId,
      action: PLAN_UPGRADE_REQUESTED_ACTION,
      targetType: "store_subscription",
      targetId: input.storeId,
      storeId: input.storeId,
      requestId: input.requestId,
      metadata: { planCode, billingCycle, contact, message },
    })
    .returning({
      id: platformAuditLogs.id,
      createdAt: platformAuditLogs.createdAt,
    })
    .catch(async (error: unknown) => {
      await redis.del(lockKey).catch(() => {})
      throw error
    })
  if (!row) {
    throw new AppError(ERROR_CODES.INTERNAL, 500, "Failed to save the request")
  }

  const adminPath = `/admin/stores?store=${encodeURIComponent(input.storeId)}&tab=entitlements`
  await emitPlatformNotifications({
    permission: "billing:verify",
    storeId: null,
    type: "subscription.upgrade_requested",
    severity: "warning",
    title: `Plan request · ${store.name}`,
    body: buildPlanUpgradeRequestSummary({
      planName: plan.name,
      billingCycle,
      contact,
      message,
    }),
    href: adminPath,
    entityType: "store_subscription",
    entityId: input.storeId,
    metadata: { storeId: input.storeId, planCode, billingCycle, contact },
    dedupeKey: `sub:upgrade_request:${row.id}`,
  })

  if (isEmailConfigured()) {
    const [actor] = await db
      .select({ displayName: users.displayName, email: users.email })
      .from(users)
      .where(eq(users.id, input.actorUserId))
      .limit(1)
    // Not awaited: a slow mail server must not hold up the shop's request.
    void sendEmail({
      to: SUPER_ADMIN_NOTIFY_EMAIL,
      ...(actor?.email ? { replyTo: actor.email } : {}),
      ...buildPlanUpgradeRequestEmail({
        storeName: store.name,
        planName: plan.name,
        billingCycle,
        contact,
        message,
        requestedBy: actor
          ? [actor.displayName, actor.email].filter(Boolean).join(" · ")
          : "Unknown",
        adminUrl: `${env.MINI_APP_BASE_URL.replace(/\/$/, "")}${adminPath}`,
      }),
    }).catch((error: unknown) => {
      deps.logger.error(
        {
          storeId: input.storeId,
          error: error instanceof Error ? error.message : "Unknown error",
        },
        "Failed to email the super admin about a plan upgrade request"
      )
    })
  }

  return {
    id: row.id,
    planCode,
    billingCycle,
    contact,
    message,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function submitMerchantBillingProof(input: {
  storeId: string
  invoiceId: string
  actorUserId: string
  body: SubmitSubscriptionPaymentProofBody
}) {
  const { store } = await loadStore(input.storeId)

  let slipObjectKey: string | null = null
  let slipHashSha256: string | null = null
  if (input.body.imageBase64 && input.body.contentType) {
    const normalized = await normalizeUploadedImage({
      imageBase64: input.body.imageBase64,
      contentType: input.body.contentType,
    })
    slipObjectKey = await uploadPrivateMedia(
      `private/platform-billing/${input.storeId}/${randomUUID()}.${normalized.ext}`,
      normalized.buffer,
      normalized.contentType
    )
    slipHashSha256 = normalized.sha256
  }

  try {
    const { invoice, submission, duplicateSlipCount } =
      await submitSubscriptionPaymentProof({
        storeId: input.storeId,
        invoiceId: input.invoiceId,
        actorUserId: input.actorUserId,
        platformQrAccountId: input.body.platformQrAccountId ?? null,
        transactionRef: input.body.transactionRef,
        senderBankName: input.body.senderBankName,
        senderAccountName: input.body.senderAccountName ?? null,
        transferredAmountMinor: input.body.transferredAmountMinor,
        currency: input.body.currency,
        transferredAt: input.body.transferredAt
          ? new Date(input.body.transferredAt)
          : null,
        slipObjectKey,
        slipHashSha256,
      })

    publishStoreBillingUpdatedEvent(input.storeId, {
      planCode: invoice.planCode,
      status: invoice.status,
    })

    await emitPlatformNotifications({
      permission: "billing:verify",
      excludeUserId: input.actorUserId,
      storeId: null,
      type: "subscription.payment_submitted",
      severity: "warning",
      title: `Subscription payment · ${store.name}`,
      body: `${invoice.invoiceNumber} (${formatMinor(submission.transferredAmountMinor, submission.currency as Currency)}) · Ref ${submission.transactionRef}`,
      href: "/admin/billing",
      entityType: "subscription_payment_submission",
      entityId: submission.id,
      metadata: {
        storeId: input.storeId,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        submissionId: submission.id,
        planCode: invoice.planCode,
        amountMinor: submission.transferredAmountMinor,
        currency: submission.currency,
      },
      dedupeKey: `sub:proof:${submission.id}`,
    })

    return {
      invoice: toSubscriptionInvoiceDto(invoice, invoice.planCode),
      submission: toSubscriptionSubmissionDto(submission, {
        invoiceNumber: invoice.invoiceNumber,
        storeName: store.name,
        storeSlug: store.slug,
        planCode: invoice.planCode,
        billingCycle: invoice.billingCycle,
        invoiceAmountMinor: invoice.amountMinor,
        invoiceCurrency: invoice.currency as Currency,
        slipImageUrl: submission.slipObjectKey
          ? buildMerchantInvoiceSlipPath(input.storeId, invoice.id)
          : null,
        duplicateSlipCount,
      }),
    }
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }
}

export async function readMerchantInvoiceSlipImage(
  storeId: string,
  invoiceId: string
): Promise<{ body: Buffer; contentType: string }> {
  const slip = await getSubscriptionInvoiceLatestSlip(invoiceId, storeId)
  if (!slip || !slip.slipObjectKey.startsWith(`private/platform-billing/${storeId}/`)) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment slip not found")
  }
  const media = await readMedia(slip.slipObjectKey)
  if (!media) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment slip file not found")
  }
  return media
}

export async function listAdminPlatformQrs(options?: {
  activeOnly?: boolean
  currency?: Currency
}): Promise<PlatformQrAccountDto[]> {
  const rows = await listPlatformQrAccounts(options)
  return rows.map(presentPlatformQr)
}

export async function createAdminPlatformQr(input: {
  actorUserId: string
  requestId: string
  body: CreatePlatformQrAccountBody
}): Promise<PlatformQrAccountDto> {
  const created = await createPlatformQrAccount(input.actorUserId, input.body)
  await writeBillingAudit({
    actorUserId: input.actorUserId,
    action: "platform_qr.create",
    targetType: "platform_qr_account",
    targetId: created.id,
    requestId: input.requestId,
    metadata: {
      bankName: created.bankName,
      accountName: created.accountName,
      currency: created.currency,
      isDefault: created.isDefault,
    },
  })
  return presentPlatformQr(created)
}

export async function patchAdminPlatformQr(input: {
  qrAccountId: string
  actorUserId: string
  requestId: string
  body: PatchPlatformQrAccountBody
}): Promise<PlatformQrAccountDto> {
  try {
    const updated = await updatePlatformQrAccount(input.qrAccountId, input.body)
    await writeBillingAudit({
      actorUserId: input.actorUserId,
      action: "platform_qr.update",
      targetType: "platform_qr_account",
      targetId: updated.id,
      requestId: input.requestId,
      metadata: {
        bankName: updated.bankName,
        currency: updated.currency,
        active: updated.active,
        isDefault: updated.isDefault,
      },
    })
    return presentPlatformQr(updated)
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }
}

export async function deleteAdminPlatformQr(input: {
  qrAccountId: string
  actorUserId: string
  requestId: string
}): Promise<{ id: string; archived: true }> {
  try {
    const res = await archivePlatformQrAccount(input.qrAccountId)
    await writeBillingAudit({
      actorUserId: input.actorUserId,
      action: "platform_qr.archive",
      targetType: "platform_qr_account",
      targetId: input.qrAccountId,
      requestId: input.requestId,
      metadata: { archived: true },
    })
    return res
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }
}

export async function uploadAdminPlatformQrImage(input: {
  imageBase64: string
  contentType: string
}): Promise<{ url: string }> {
  const normalized = await normalizeUploadedImage({
    ...input,
    maxDimension: 1200,
  })
  const key = `platform/qr-accounts/${randomUUID()}.${normalized.ext}`
  const stored = await uploadMedia(key, normalized.buffer, normalized.contentType)
  return { url: resolveMediaUrlSync(stored) ?? stored }
}

export async function listAdminPlans(): Promise<SubscriptionPlanDto[]> {
  const rows = await listSubscriptionPlans()
  return rows.map(toSubscriptionPlanDto)
}

export async function patchAdminPlan(input: {
  code: SubscriptionPlanCode
  actorUserId: string
  requestId: string
  body: PatchSubscriptionPlanBody
}): Promise<SubscriptionPlanDto> {
  try {
    const updated = await updateSubscriptionPlan(input.code, input.body)
    await writeBillingAudit({
      actorUserId: input.actorUserId,
      action: "subscription_plan.update",
      targetType: "subscription_plan",
      targetId: updated.code,
      requestId: input.requestId,
      metadata: {
        monthlyPriceUsdMinor: updated.monthlyPriceUsdMinor,
        yearlyPriceUsdMinor: updated.yearlyPriceUsdMinor,
        maxProducts: updated.maxProducts,
        maxStaff: updated.maxStaff,
        active: updated.active,
      },
    })
    return toSubscriptionPlanDto(updated)
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }
}

export async function listAdminBillingSubmissionPage(
  query: AdminBillingSubmissionsQuery
) {
  const cursor = query.cursor ? decodeCursor(query.cursor) : null
  const result = await listAdminBillingSubmissions({
    ...query,
    cursorDate: cursor?.createdAt,
    cursorId: cursor?.id,
    buildSlipUrl: (id) => buildAdminSubmissionSlipPath(id),
  })
  return {
    data: result.items,
    meta: {
      hasMore: result.hasMore,
      nextCursor:
        result.hasMore && result.lastRow
          ? encodeCursor(result.lastRow.createdAt, result.lastRow.id)
          : null,
    },
  }
}

export async function readAdminSubmissionSlipImage(
  submissionId: string
): Promise<{ body: Buffer; contentType: string }> {
  const slip = await getSubscriptionSubmissionSlipById(submissionId)
  if (!slip || !slip.slipObjectKey.startsWith("private/platform-billing/")) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment slip not found")
  }
  const media = await readMedia(slip.slipObjectKey)
  if (!media) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 404, "Payment slip file not found")
  }
  return media
}

export async function reviewAdminBillingSubmission(input: {
  submissionId: string
  actorUserId: string
  requestId: string
  body: ReviewSubscriptionSubmissionBody
}) {
  try {
    const result = await reviewSubscriptionPaymentSubmission({
      submissionId: input.submissionId,
      actorUserId: input.actorUserId,
      decision: input.body.decision,
      bankStatementRef: input.body.bankStatementRef ?? null,
      reviewNote: input.body.reviewNote ?? null,
    })

    if (!result.alreadyReviewed) {
      invalidateStoreCache(result.submission.storeId, result.storeSlug)
      await invalidateStoreAccess(result.submission.storeId).catch(() => {})

      await writeBillingAudit({
        actorUserId: input.actorUserId,
        action:
          input.body.decision === "approved"
            ? "subscription.payment_approved"
            : "subscription.payment_rejected",
        targetType: "subscription_payment_submission",
        targetId: result.submission.id,
        storeId: result.submission.storeId,
        requestId: input.requestId,
        metadata: {
          invoiceId: result.invoice.id,
          invoiceNumber: result.invoice.invoiceNumber,
          planCode: result.invoice.planCode,
          billingCycle: result.invoice.billingCycle,
          amountMinor: result.invoice.amountMinor,
          currency: result.invoice.currency,
          transactionRef: result.submission.transactionRef,
          bankStatementRef: input.body.bankStatementRef ?? null,
          reviewNote: input.body.reviewNote ?? null,
          periodEnd: result.subscription.currentPeriodEnd?.toISOString() ?? null,
        },
      })

      publishStoreBillingUpdatedEvent(result.submission.storeId, {
        planCode: result.subscription.planCode,
        status: result.subscription.status,
      })

      await emitStoreNotifications({
        storeId: result.submission.storeId,
        permission: "settings:billing",
        excludeUserId: input.actorUserId,
        type:
          input.body.decision === "approved"
            ? "subscription.approved"
            : "subscription.rejected",
        severity: input.body.decision === "approved" ? "success" : "warning",
        title:
          input.body.decision === "approved"
            ? `Subscription activated · ${result.invoice.planCode.toUpperCase()}`
            : `Subscription payment rejected · ${result.invoice.invoiceNumber}`,
        body:
          input.body.decision === "approved"
            ? `Invoice ${result.invoice.invoiceNumber} verified. Plan active through ${result.subscription.currentPeriodEnd?.toISOString().slice(0, 10) ?? "active"}.`
            : input.body.reviewNote?.trim() ||
              "Your subscription payment could not be verified. Please resubmit proof.",
        href: "/dashboard/billing",
        entityType: "subscription_invoice",
        entityId: result.invoice.id,
        metadata: {
          invoiceId: result.invoice.id,
          invoiceNumber: result.invoice.invoiceNumber,
          planCode: result.subscription.planCode,
          decision: input.body.decision,
        },
        dedupeKey: `sub:reviewed:${result.submission.id}`,
      })
    }

    return {
      alreadyReviewed: result.alreadyReviewed,
      submission: toSubscriptionSubmissionDto(result.submission, {
        invoiceNumber: result.invoice.invoiceNumber,
        storeName: result.storeName,
        storeSlug: result.storeSlug,
        planCode: result.invoice.planCode,
        billingCycle: result.invoice.billingCycle,
        invoiceAmountMinor: result.invoice.amountMinor,
        invoiceCurrency: result.invoice.currency as Currency,
        slipImageUrl: result.submission.slipObjectKey
          ? buildAdminSubmissionSlipPath(result.submission.id)
          : null,
      }),
      invoice: toSubscriptionInvoiceDto(result.invoice, result.invoice.planCode),
    }
  } catch (error) {
    const mapped = toAppError(error)
    if (mapped) throw mapped
    throw error
  }
}

export async function getAdminPlatformRevenue(
  query: PlatformRevenueQuery
): Promise<PlatformRevenueResponse> {
  return getPlatformSubscriptionRevenue(query)
}

export async function exportAdminPlatformRevenueCsv(
  query: PlatformRevenueQuery
): Promise<{ filename: string; contentType: string; body: string }> {
  const now = new Date()
  const endStr = query.to ?? now.toISOString().slice(0, 10)
  const startDate = new Date(now.getTime() - 29 * 86_400_000)
  const startStr = query.from ?? startDate.toISOString().slice(0, 10)
  const from = startStr <= endStr ? startStr : endStr
  const to = startStr <= endStr ? endStr : startStr
  const fromDate = new Date(`${from}T00:00:00.000Z`)
  const toEndExclusive = new Date(
    new Date(`${to}T00:00:00.000Z`).getTime() + 86_400_000
  )

  const rows = await db
    .select({
      invoiceNumber: subscriptionInvoices.invoiceNumber,
      storeName: stores.name,
      storeSlug: stores.slug,
      planCode: subscriptionInvoices.planCode,
      billingCycle: subscriptionInvoices.billingCycle,
      currency: subscriptionInvoices.currency,
      amountMinor: subscriptionInvoices.amountMinor,
      paidAt: subscriptionInvoices.paidAt,
      periodStart: subscriptionInvoices.periodStart,
      periodEnd: subscriptionInvoices.periodEnd,
    })
    .from(subscriptionInvoices)
    .innerJoin(stores, eq(stores.id, subscriptionInvoices.storeId))
    .where(
      and(
        eq(subscriptionInvoices.status, "paid"),
        isNotNull(subscriptionInvoices.paidAt),
        gte(subscriptionInvoices.paidAt, fromDate),
        lt(subscriptionInvoices.paidAt, toEndExclusive)
      )
    )
    .orderBy(desc(subscriptionInvoices.paidAt))
    .limit(5_000)

  const header = [
    "Invoice Number",
    "Store Name",
    "Store Slug",
    "Plan",
    "Billing Cycle",
    "Currency",
    "Amount Minor",
    "Amount",
    "Paid At",
    "Period Start",
    "Period End",
  ]
  const lines = [
    `${CSV_UTF8_BOM}${header.map(escapeCsvCell).join(",")}`,
    ...rows.map((row) =>
      [
        row.invoiceNumber,
        row.storeName,
        row.storeSlug,
        row.planCode,
        row.billingCycle,
        row.currency,
        row.amountMinor,
        row.currency === "KHR"
          ? String(row.amountMinor)
          : (row.amountMinor / 100).toFixed(2),
        row.paidAt?.toISOString() ?? "",
        row.periodStart.toISOString(),
        row.periodEnd.toISOString(),
      ]
        .map(escapeCsvCell)
        .join(",")
    ),
  ]

  return {
    filename: `hangbong-subscription-revenue-${from}-${to}.csv`,
    contentType: "text/csv; charset=utf-8",
    body: `${lines.join("\r\n")}\r\n`,
  }
}
