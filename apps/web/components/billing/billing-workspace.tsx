"use client"

import * as React from "react"
import {
  formatMinor,
  type Currency,
  type PaidSubscriptionPlanCode,
  type PlatformQrAccountDto,
  type SubscriptionBillingCycle,
  type SubscriptionInvoiceDto,
  type SubscriptionInvoiceStatus,
} from "@hangbong/contracts"
import {
  QrCodeIcon,
  UploadIcon,
} from "lucide-react"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Card } from "@workspace/ui/components/ui/card"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { LinearProgress } from "@workspace/ui/components/ui/progress-bar"
import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import { SubscriptionPlanMatrix } from "@/components/billing/subscription-plan-matrix"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  runServerAction,
  useInvalidateStoreBilling,
  useStoreBilling,
} from "@/hooks"
import {
  createStoreBillingInvoice,
  submitStoreBillingProof,
} from "@/lib/api/billing"
import { computeYearlySavingsPercent } from "@/lib/billing-plan-matrix"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { File01Icon, RepeatIcon } from "@hugeicons/core-free-icons";

const INVOICE_STATUS_META: Record<
  SubscriptionInvoiceStatus,
  { label: string; type: BadgeType }
> = {
  open: { label: "Awaiting payment", type: "amber" },
  awaiting_verification: { label: "Under review", type: "blue" },
  paid: { label: "Paid", type: "green" },
  rejected: { label: "Rejected", type: "red" },
  void: { label: "Void", type: "gray" },
  expired: { label: "Expired", type: "gray" },
}

const SUB_STATUS_META: Record<string, { label: string; type: BadgeType }> = {
  active: { label: "Active", type: "green" },
  trialing: { label: "Trial", type: "blue" },
  past_due: { label: "Past due", type: "amber" },
  expired: { label: "Expired", type: "red" },
  cancelled: { label: "Cancelled", type: "gray" },
}

const ACCEPTED_SLIP_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/heic",
  "image/heif",
])

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "—"
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return iso
  return new Date(parsed).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error("Could not read file"))
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : ""
      const comma = result.indexOf(",")
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.readAsDataURL(file)
  })
}

export function BillingWorkspace({
  embedded = false,
}: {
  embedded?: boolean
}) {
  const { activeStore, role } = useHangBong()
  const impersonation = useImpersonationSession()
  const canManageBilling =
    !impersonation && hasStorePermission(role, "settings:billing")

  const billingQuery = useStoreBilling(activeStore.id, {
    enabled: Boolean(activeStore.id),
    impersonationSessionId: impersonation?.id,
  })
  const invalidateBilling = useInvalidateStoreBilling(activeStore.id, {
    impersonationSessionId: impersonation?.id,
  })

  const [billingCycle, setBillingCycle] =
    React.useState<SubscriptionBillingCycle>("monthly")
  const [payCurrency, setPayCurrency] = React.useState<Currency>("USD")
  const [creatingPlan, setCreatingPlan] =
    React.useState<PaidSubscriptionPlanCode | null>(null)
  const [activeInvoice, setActiveInvoice] =
    React.useState<SubscriptionInvoiceDto | null>(null)

  const overview = billingQuery.data ?? null

  const currentPlan = React.useMemo(() => {
    if (!overview) return null
    return (
      overview.plans.find((p) => p.code === overview.subscription.planCode) ??
      overview.plans[0] ??
      null
    )
  }, [overview])

  const openInvoice = React.useMemo(() => {
    if (!overview) return null
    return (
      overview.invoices.find(
        (inv) =>
          inv.status === "open" ||
          inv.status === "awaiting_verification" ||
          inv.status === "rejected"
      ) ?? null
    )
  }, [overview])

  const handleSelectPlan = async (planCode: PaidSubscriptionPlanCode) => {
    if (!activeStore.id || !canManageBilling || creatingPlan) return
    setCreatingPlan(planCode)
    try {
      const matchingQr = overview?.platformQrAccounts.find(
        (qr) => qr.active && qr.currency === payCurrency && qr.isDefault
      )
      const res = await runServerAction(() =>
        createStoreBillingInvoice(activeStore.id, {
          planCode,
          billingCycle,
          currency: payCurrency,
          platformQrAccountId: matchingQr?.id,
        })
      )
      if (!res.ok) {
        toast.error({ heading: res.message })
        return
      }
      await invalidateBilling()
      setActiveInvoice(res.data)
      toast.success({
        heading: `Invoice ${res.data.invoiceNumber} created`,
      })
    } finally {
      setCreatingPlan(null)
    }
  }

  if (billingQuery.loading) {
    return (
      <div
        className={cn(
          "flex flex-1 flex-col gap-6",
          !embedded && "mx-auto w-full max-w-6xl p-4 md:p-6"
        )}
      >
        <SkeletonGroup label="Loading billing overview" className="flex flex-col gap-4">
          <Skeleton width="220px" height="28px" />
          <div className="grid gap-4 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <Skeleton key={idx} width="100%" height="140px" className="rounded-xl" />
            ))}
          </div>
          <Skeleton width="100%" height="240px" className="rounded-xl" />
        </SkeletonGroup>
      </div>
    )
  }

  if (billingQuery.error || !overview) {
    return (
      <div
        className={cn(
          "flex flex-1 flex-col",
          !embedded && "mx-auto w-full max-w-3xl p-4 md:p-6"
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-border bg-red-muted-fill px-4 py-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-body-small-medium text-red-emphasis">
              Could not load subscription billing
            </span>
            <span className="text-body-mini-regular text-red-emphasis">
              {billingQuery.error?.message ??
                "Billing details are temporarily unavailable."}
            </span>
          </div>
          <Button
            type="button"
            mode="secondary"
            iconStart={<HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />}
            loading={{ isLoading: billingQuery.refreshing }}
            onClick={() => void billingQuery.refresh()}
          >
            Retry
          </Button>
        </div>
      </div>
    )
  }

  const sub = overview.subscription
  const subBadge = SUB_STATUS_META[sub.status] ?? {
    label: sub.status,
    type: "gray" as BadgeType,
  }
  const usdRate = overview.usdToKhrRate
  const yearlySavingsPercent = computeYearlySavingsPercent(overview.plans)
  const yearlyLabel =
    yearlySavingsPercent > 0
      ? `Yearly (save ${yearlySavingsPercent}%)`
      : "Yearly"
  const quotaItems = [
    {
      label: "Catalog products",
      used: overview.usage.productsCount,
      limit: overview.entitlement.maxProducts,
    },
    {
      label: "Team members",
      used: overview.usage.staffCount,
      limit: currentPlan?.maxStaff ?? 5,
    },
    {
      label: "Stores",
      used: overview.usage.storesCount,
      limit: currentPlan?.maxStores ?? 1,
    },
  ]

  return (
    <div
      className={cn(
        "flex flex-1 flex-col gap-6",
        !embedded && "mx-auto w-full max-w-6xl p-4 md:p-6"
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          {!embedded ? (
            <h1 className="text-title-mini-medium text-text-primary">
              Subscription & billing
            </h1>
          ) : null}
          <Badge title={subBadge.label} type={subBadge.type} size="small" />
          {sub.isExpiringSoon && sub.daysRemaining !== null ? (
            <Badge
              title={`Expires in ${sub.daysRemaining}d`}
              type="amber"
              size="small"
            />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Dropdown.Root>
            <Dropdown.Trigger
              buttonWithChevron
              aria-label={`${billingCycle === "yearly" ? yearlyLabel : "Monthly"} — Billing cycle`}
              className="min-w-36 justify-between"
            >
              {billingCycle === "yearly" ? yearlyLabel : "Monthly"}
            </Dropdown.Trigger>
            <Dropdown.Content align="end" size={180}>
              <Dropdown.RadioGroup
                value={billingCycle}
                onValueChange={(next) =>
                  setBillingCycle(next as SubscriptionBillingCycle)
                }
              >
                <Dropdown.RadioItem value="monthly">
                  Monthly
                </Dropdown.RadioItem>
                <Dropdown.RadioItem value="yearly">
                  {yearlyLabel}
                </Dropdown.RadioItem>
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>

          <Dropdown.Root>
            <Dropdown.Trigger
              buttonWithChevron
              aria-label={`${payCurrency === "KHR" ? "KHR (៛)" : "USD ($)"} — Payment currency`}
              className="min-w-28 justify-between"
            >
              {payCurrency === "KHR" ? "KHR (៛)" : "USD ($)"}
            </Dropdown.Trigger>
            <Dropdown.Content align="end" size={140}>
              <Dropdown.RadioGroup
                value={payCurrency}
                onValueChange={(next) => setPayCurrency(next as Currency)}
              >
                <Dropdown.RadioItem value="USD">
                  USD ($)
                </Dropdown.RadioItem>
                <Dropdown.RadioItem value="KHR">
                  KHR (៛)
                </Dropdown.RadioItem>
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown.Root>
        </div>
      </div>

      {openInvoice ? (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-border bg-amber-muted-fill px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-0.5">
            <span className="text-body-small-medium text-amber-emphasis">
              {openInvoice.status === "awaiting_verification"
                ? `Invoice ${openInvoice.invoiceNumber} is under review`
                : openInvoice.status === "rejected"
                  ? `Invoice ${openInvoice.invoiceNumber} proof was rejected`
                  : `Invoice ${openInvoice.invoiceNumber} awaiting transfer`}
            </span>
            <span className="text-body-mini-regular text-amber-emphasis tabular-nums">
              {openInvoice.planName} ({openInvoice.billingCycle}) ·{" "}
              {formatMinor(openInvoice.amountMinor, openInvoice.currency)} · Due{" "}
              {formatDateShort(openInvoice.dueAt)}
            </span>
          </div>
          <Button
            type="button"
            mode="secondary"
            iconStart={<QrCodeIcon aria-hidden="true" />}
            onClick={() => setActiveInvoice(openInvoice)}
          >
            {openInvoice.status === "awaiting_verification"
              ? "View submission"
              : "Pay & submit proof"}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card
          padding="md"
          className="flex flex-col justify-between gap-4 border border-border-gray bg-bg-primary shadow-none"
        >
          <div className="flex flex-col gap-1">
            <span className="text-body-mini-medium text-text-secondary">
              Current plan
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-title-small-medium text-text-primary">
                {currentPlan?.name ?? sub.planCode}
              </span>
              <span className="text-body-mini-regular text-text-tertiary">
                {sub.billingCycle}
              </span>
            </div>
            <span className="text-body-mini-regular text-text-secondary tabular-nums">
              {sub.currentPeriodEnd
                ? `Renews / expires ${formatDateShort(sub.currentPeriodEnd)}${sub.daysRemaining !== null ? ` (${sub.daysRemaining}d left)` : ""}`
                : sub.planCode === "free"
                  ? "No expiration on Free plan"
                  : "Active plan — no expiration"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-body-micro-regular text-text-tertiary">
            <span>
              KHQR:{" "}
              {overview.entitlement.khqrTier === "tier2"
                ? "Automated Tier 2"
                : "Standard Tier 1"}
            </span>
            <span>·</span>
            <span>
              Wallet: {overview.entitlement.walletEnabled ? "Enabled" : "Off"}
            </span>
          </div>
        </Card>

        <Card
          padding="md"
          className="flex flex-col gap-3 border border-border-gray bg-bg-primary shadow-none lg:col-span-2"
        >
          <span className="text-body-mini-medium text-text-secondary">
            Plan usage & entitlements
          </span>
          <div className="grid gap-4 sm:grid-cols-3">
            {quotaItems.map((item) => {
              const pct =
                item.limit > 0
                  ? Math.min(100, Math.round((item.used / item.limit) * 100))
                  : 0
              return (
                <div key={item.label} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-body-mini-regular text-text-secondary">
                      {item.label}
                    </span>
                    <span className="text-body-mini-medium text-text-primary tabular-nums">
                      {item.used} / {item.limit}
                    </span>
                  </div>
                  <LinearProgress value={pct} />
                </div>
              )
            })}
          </div>
        </Card>
      </div>

      <SubscriptionPlanMatrix
        plans={overview.plans}
        subscription={sub}
        invoices={overview.invoices}
        billingCycle={billingCycle}
        currency={payCurrency}
        usdToKhrRate={usdRate}
        canManageBilling={canManageBilling}
        creatingPlan={creatingPlan}
        onSelectPlan={(planCode) => void handleSelectPlan(planCode)}
        onOpenInvoice={setActiveInvoice}
      />

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-body-regular-medium text-text-primary">
            Billing invoices & payment history
          </h2>
          <Button
            type="button"
            mode="ghost"
            iconStart={<HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />}
            loading={{ isLoading: billingQuery.refreshing }}
            onClick={() => void billingQuery.refresh()}
          >
            Refresh
          </Button>
        </div>

        {overview.invoices.length === 0 ? (
          <div className="rounded-xl border border-border-gray bg-bg-primary p-4">
            <EmptyState
              size="inline"
              icon="receipt"
              title="No subscription invoices yet"
              description="Select a paid plan above to generate a HangBong QR invoice and submit your bank transfer proof."
            />
          </div>
        ) : (
          <>
            <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden">
              {overview.invoices.map((inv) => {
                const statusMeta = INVOICE_STATUS_META[inv.status]
                const canPay =
                  canManageBilling &&
                  (inv.status === "open" || inv.status === "rejected")
                return (
                  <div key={inv.id} className="flex flex-col gap-2.5 p-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate font-mono text-body-small-medium text-text-primary tabular-nums">
                        {inv.invoiceNumber}
                      </span>
                      <span className="shrink-0 text-body-small-medium text-text-primary tabular-nums">
                        {formatMinor(inv.amountMinor, inv.currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-body-small-regular text-text-secondary">
                        {inv.planName} · {inv.billingCycle}
                      </span>
                      <Badge
                        title={statusMeta.label}
                        type={statusMeta.type}
                        size="small"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-body-micro-regular text-text-tertiary tabular-nums">
                        {formatDateShort(inv.periodStart)} –{" "}
                        {formatDateShort(inv.periodEnd)}
                      </span>
                      <Button
                        type="button"
                        mode={canPay ? "secondary" : "ghost"}
                        size="micro"
                        iconStart={
                          canPay ? (
                            <QrCodeIcon aria-hidden="true" />
                          ) : (
                            <HugeiconsIcon icon={File01Icon} strokeWidth={2} aria-hidden="true" />
                          )
                        }
                        onClick={() => setActiveInvoice(inv)}
                      >
                        {canPay ? "Pay invoice" : "Details"}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-label="Billing invoices table"
              className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:block"
            >
              <table className="w-full table-fixed border-collapse text-left">
                <colgroup>
                  <col className="w-[22%]" />
                  <col className="w-[19%]" />
                  <col className="w-[15%]" />
                  <col className="w-[14%]" />
                  <col className="w-[16%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-border-gray text-body-mini-medium text-text-secondary">
                    <th className="px-4 py-2.5 font-medium">Invoice</th>
                    <th className="px-4 py-2.5 font-medium">Plan</th>
                    <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Period</th>
                    <th className="px-4 py-2.5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-gray">
                  {overview.invoices.map((inv) => {
                    const statusMeta = INVOICE_STATUS_META[inv.status]
                    const canPay =
                      canManageBilling &&
                      (inv.status === "open" || inv.status === "rejected")
                    return (
                      <tr
                        key={inv.id}
                        className="transition-none hover:bg-brand-tint-subtle"
                      >
                        <td className="px-4 py-3">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="block truncate font-mono text-body-small-medium text-text-primary tabular-nums">
                              {inv.invoiceNumber}
                            </span>
                            <span className="block truncate text-body-micro-regular text-text-tertiary">
                              {formatDateShort(inv.createdAt)}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="block truncate text-body-small-regular text-text-primary">
                            {inv.planName} · {inv.billingCycle}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-body-small-medium text-text-primary tabular-nums">
                          {formatMinor(inv.amountMinor, inv.currency)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            title={statusMeta.label}
                            type={statusMeta.type}
                            size="small"
                          />
                        </td>
                        <td className="px-4 py-3 text-body-mini-regular text-text-secondary tabular-nums">
                          <span className="block truncate">
                            {formatDateShort(inv.periodStart)} –{" "}
                            {formatDateShort(inv.periodEnd)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            type="button"
                            mode={canPay ? "secondary" : "ghost"}
                            size="micro"
                            iconStart={
                              canPay ? (
                                <QrCodeIcon aria-hidden="true" />
                              ) : (
                                <HugeiconsIcon icon={File01Icon} strokeWidth={2} aria-hidden="true" />
                              )
                            }
                            onClick={() => setActiveInvoice(inv)}
                          >
                            {canPay ? "Pay invoice" : "Details"}
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <BillingInvoiceDialog
        invoice={activeInvoice}
        storeId={activeStore.id}
        platformQrs={overview.platformQrAccounts}
        canManageBilling={canManageBilling}
        impersonationSessionId={impersonation?.id}
        onClose={() => setActiveInvoice(null)}
        onSubmitted={async (updated) => {
          setActiveInvoice(updated)
          await invalidateBilling()
        }}
      />
    </div>
  )
}

function BillingInvoiceDialog({
  invoice,
  storeId,
  platformQrs,
  canManageBilling,
  impersonationSessionId,
  onClose,
  onSubmitted,
}: {
  invoice: SubscriptionInvoiceDto | null
  storeId: string
  platformQrs: readonly PlatformQrAccountDto[]
  canManageBilling: boolean
  impersonationSessionId?: string
  onClose: () => void
  onSubmitted: (updated: SubscriptionInvoiceDto) => Promise<void>
}) {
  const [retainedInvoice, setRetainedInvoice] =
    React.useState<SubscriptionInvoiceDto | null>(invoice)
  if (invoice && invoice !== retainedInvoice) {
    setRetainedInvoice(invoice)
  }
  const display = invoice ?? retainedInvoice
  const [submitting, setSubmitting] = React.useState(false)

  return (
    <Dialog
      open={Boolean(invoice)}
      onOpenChange={(next) => {
        if (!next && !submitting) onClose()
      }}
    >
      <DialogContent
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
      >
        {display ? (
          <BillingInvoiceDialogBody
            key={display.id}
            invoice={display}
            storeId={storeId}
            platformQrs={platformQrs}
            canManageBilling={canManageBilling}
            impersonationSessionId={impersonationSessionId}
            submitting={submitting}
            setSubmitting={setSubmitting}
            onClose={onClose}
            onSubmitted={onSubmitted}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function BillingInvoiceDialogBody({
  invoice,
  storeId,
  platformQrs,
  canManageBilling,
  impersonationSessionId,
  submitting,
  setSubmitting,
  onClose,
  onSubmitted,
}: {
  invoice: SubscriptionInvoiceDto
  storeId: string
  platformQrs: readonly PlatformQrAccountDto[]
  canManageBilling: boolean
  impersonationSessionId?: string
  submitting: boolean
  setSubmitting: React.Dispatch<React.SetStateAction<boolean>>
  onClose: () => void
  onSubmitted: (updated: SubscriptionInvoiceDto) => Promise<void>
}) {
  const [selectedQrId, setSelectedQrId] = React.useState(
    invoice.platformQrAccountId ?? platformQrs[0]?.id ?? ""
  )
  const [transactionRef, setTransactionRef] = React.useState("")
  const [senderBankName, setSenderBankName] = React.useState("")
  const [senderAccountName, setSenderAccountName] = React.useState("")
  const [slipBase64, setSlipBase64] = React.useState<string | null>(null)
  const [slipContentType, setSlipContentType] = React.useState<
    | "image/png"
    | "image/jpeg"
    | "image/webp"
    | "image/gif"
    | "image/avif"
    | "image/heic"
    | "image/heif"
    | null
  >(null)
  const [slipFileName, setSlipFileName] = React.useState<string | null>(null)
  const [formError, setFormError] = React.useState<string | null>(null)
  const fileRef = React.useRef<HTMLInputElement | null>(null)

  const selectedQr =
    platformQrs.find((qr) => qr.id === selectedQrId) ?? null
  const qrBankName = selectedQr?.bankName ?? invoice.qrBankName
  const qrAccountName = selectedQr?.accountName ?? invoice.qrAccountName
  const qrAccountNumberMasked =
    selectedQr?.accountNumberMasked ?? invoice.qrAccountNumberMasked
  const qrInstructions = selectedQr?.instructions ?? invoice.qrInstructions
  const qrImageUrl = toSafeMediaUrl(selectedQr?.qrImageUrl ?? invoice.qrImageUrl)

  const statusMeta = INVOICE_STATUS_META[invoice.status]
  const canSubmit =
    canManageBilling &&
    (invoice.status === "open" || invoice.status === "rejected")
  const slipProxyUrl = invoice.latestSubmission?.hasSlipImage
    ? `/api/stores/${encodeURIComponent(storeId)}/billing/invoices/${encodeURIComponent(invoice.id)}/slip${
        impersonationSessionId
          ? `?impersonationSessionId=${encodeURIComponent(impersonationSessionId)}`
          : ""
      }`
    : null

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    if (!ACCEPTED_SLIP_TYPES.has(file.type)) {
      setFormError("Upload a PNG, JPEG, or WebP transfer screenshot.")
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError("Transfer screenshot must be 5 MB or smaller.")
      return
    }
    try {
      const base64 = await readFileBase64(file)
      setSlipBase64(base64)
      setSlipContentType(
        file.type as NonNullable<typeof slipContentType>
      )
      setSlipFileName(file.name)
      setFormError(null)
    } catch {
      setFormError(
        "Could not read the screenshot file. Choose another PNG, JPEG, or WebP image and try again."
      )
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (submitting || !canSubmit) return
    if (transactionRef.trim().length < 2) {
      setFormError("Enter the bank transaction reference from your transfer.")
      return
    }
    if (!senderBankName.trim()) {
      setFormError("Enter your sending bank name.")
      return
    }
    setFormError(null)
    setSubmitting(true)
    try {
      const res = await runServerAction(() =>
        submitStoreBillingProof(storeId, invoice.id, {
          platformQrAccountId: selectedQr?.id,
          transactionRef: transactionRef.trim(),
          senderBankName: senderBankName.trim(),
          senderAccountName: senderAccountName.trim() || undefined,
          transferredAmountMinor: invoice.amountMinor,
          currency: invoice.currency,
          imageBase64: slipBase64 ?? undefined,
          contentType: slipContentType ?? undefined,
        })
      )
      if (!res.ok) {
        setFormError(res.message)
        return
      }
      toast.success({
        heading: "Subscription transfer proof submitted",
        description:
          "HangBong billing will review your transfer and activate your plan.",
      })
      await onSubmitted(res.data.invoice)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <DialogHeader divider>
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="font-mono tabular-nums">
              {invoice.invoiceNumber}
            </DialogTitle>
            <Badge
              title={statusMeta.label}
              type={statusMeta.type}
              size="small"
            />
          </div>
          <DialogCloseButton disabled={submitting} />
        </div>
        <DialogDescription>
          {invoice.planName} ({invoice.billingCycle}) ·{" "}
          {formatMinor(invoice.amountMinor, invoice.currency)} · Due{" "}
          {formatDateShort(invoice.dueAt)}
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="flex flex-col gap-4">
          {invoice.latestSubmission?.status === "rejected" &&
          invoice.latestSubmission.reviewNote ? (
            <div className="rounded-lg bg-red-muted-fill px-3.5 py-2.5 text-body-mini-regular text-red-emphasis">
              Previous submission rejected: {invoice.latestSubmission.reviewNote}
            </div>
          ) : null}

          {canSubmit && platformQrs.length > 1 ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-body-mini-medium text-text-secondary">
                HangBong bank QR
              </span>
              <Dropdown.Root>
                <Dropdown.Trigger
                  fullSizeAndButtonWithChevronToTheRight
                  aria-label={`${selectedQr ? `${selectedQr.bankName} · ${selectedQr.accountName} (${selectedQr.currency})` : "Select HangBong QR"} — HangBong bank QR`}
                >
                  {selectedQr
                    ? `${selectedQr.bankName} · ${selectedQr.accountName} (${selectedQr.currency})`
                    : "Select HangBong QR"}
                </Dropdown.Trigger>
                <Dropdown.Content align="start" fullWidth>
                  <Dropdown.RadioGroup
                    value={selectedQrId}
                    onValueChange={setSelectedQrId}
                  >
                    {platformQrs.map((qr) => (
                      <Dropdown.RadioItem
                        key={qr.id}
                        value={qr.id}
                        className="transition-none"
                      >
                        {qr.bankName} · {qr.accountName} ({qr.currency})
                      </Dropdown.RadioItem>
                    ))}
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>
            </div>
          ) : null}

          <div className="flex flex-col items-center gap-3 rounded-xl bg-bg-secondary p-4">
            {qrImageUrl ? (
              <div className="flex items-center justify-center rounded-xl bg-text-white p-3 text-text-black ring-1 ring-inset ring-border">
                <LightboxImage
                  src={qrImageUrl}
                  alt={`HangBong ${qrBankName ?? "bank"} QR`}
                  width={200}
                  height={200}
                  surface="light"
                  buttonClassName="size-48 rounded-md"
                  className="size-full object-contain"
                />
              </div>
            ) : (
              <div className="rounded-lg bg-bg-primary px-4 py-3 text-body-mini-regular text-text-secondary">
                HangBong bank QR is not configured yet. Contact support for bank
                transfer details.
              </div>
            )}
            <div className="flex flex-col items-center gap-0.5 text-center">
              <span className="text-title-mini-medium text-text-primary tabular-nums">
                {formatMinor(invoice.amountMinor, invoice.currency)}
              </span>
              {qrBankName || qrAccountName ? (
                <span className="text-body-small-medium text-text-primary">
                  {qrBankName}
                  {qrAccountName ? ` · ${qrAccountName}` : ""}
                  {qrAccountNumberMasked ? ` · ${qrAccountNumberMasked}` : ""}
                </span>
              ) : null}
              {qrInstructions ? (
                <span className="max-w-prose text-body-mini-regular text-text-secondary">
                  {qrInstructions}
                </span>
              ) : null}
            </div>
          </div>

          {canSubmit ? (
            <div className="flex flex-col gap-3">
              <span className="text-body-small-medium text-text-primary">
                Submit transfer evidence
              </span>
              <div className="grid items-start gap-3 sm:grid-cols-2">
                <Input
                  label="Transaction reference"
                  placeholder="ABA-20261206-88421"
                  value={transactionRef}
                  onChange={(event) => setTransactionRef(event.target.value)}
                  inputClassName="font-mono"
                  required
                  reserveFeedbackSpace
                />
                <Input
                  label="Sender bank"
                  placeholder="ABA Bank"
                  value={senderBankName}
                  onChange={(event) => setSenderBankName(event.target.value)}
                  required
                  reserveFeedbackSpace
                />
              </div>
              <Input
                label="Sender account name (optional)"
                placeholder="SOKHA COFFEE CO."
                value={senderAccountName}
                onChange={(event) => setSenderAccountName(event.target.value)}
                reserveFeedbackSpace
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(event) => void handleFileChange(event)}
                />
                <Button
                  type="button"
                  mode="secondary"
                  iconStart={<UploadIcon aria-hidden="true" />}
                  onClick={() => fileRef.current?.click()}
                >
                  {slipFileName ? "Replace screenshot" : "Upload transfer slip"}
                </Button>
                {slipFileName ? (
                  <span className="truncate text-body-mini-regular text-text-secondary">
                    {slipFileName}
                  </span>
                ) : null}
              </div>
              {formError ? (
                <p className="text-body-mini-regular text-red-emphasis">
                  {formError}
                </p>
              ) : null}
            </div>
          ) : invoice.latestSubmission ? (
            <div className="flex flex-col gap-2 rounded-xl bg-bg-secondary p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Submitted transfer
                </span>
                <span className="font-mono text-body-mini-regular text-text-secondary">
                  {invoice.latestSubmission.transactionRef}
                </span>
              </div>
              <span className="text-body-mini-regular text-text-secondary">
                {invoice.latestSubmission.senderBankName}
                {invoice.latestSubmission.senderAccountName
                  ? ` · ${invoice.latestSubmission.senderAccountName}`
                  : ""}{" "}
                ·{" "}
                {formatMinor(
                  invoice.latestSubmission.transferredAmountMinor,
                  invoice.latestSubmission.currency
                )}
              </span>
              {slipProxyUrl ? (
                <div className="h-44 overflow-hidden rounded-lg bg-bg-primary ring-1 ring-inset ring-border">
                  <LightboxImage
                    src={slipProxyUrl}
                    alt={`Transfer slip for ${invoice.invoiceNumber}`}
                    width={360}
                    height={176}
                    buttonClassName="size-full"
                    className="size-full object-contain"
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogBody>

        <DialogFooter divider>
          <Button
            type="button"
            mode="ghost"
            disabled={submitting}
            onClick={onClose}
          >
            Close
          </Button>
          {canSubmit ? (
            <Button
              type="submit"
              mode="primary"
              iconStart={<UploadIcon aria-hidden="true" />}
              loading={{ isLoading: submitting }}
              disabled={submitting}
            >
              Submit payment proof
            </Button>
          ) : null}
        </DialogFooter>
      </form>
    </>
  )
}
