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
  RiFileTextLine,
  RiMessage3Line,
  RiQrCodeLine,
  RiRefreshLine,
  RiUpload2Line,
} from "@remixicon/react"

import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  Modal,
  ModalHeader,
  ModalBody,
  ModalFooter,
} from "@workspace/ui/components/base/modal/modal"
import { Input } from "@workspace/ui/components/base/input/input"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { cx } from "@workspace/ui/utils/cx"
import { ProgressBar } from "@workspace/ui/components/base/progress/progress"
import { toast } from "@/lib/toast"
import { PlanUpgradeRequestDialog } from "@/components/billing/plan-upgrade-request-dialog"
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
import { chipColor, type ChipTone } from "@/lib/chip-color"
import {
  DataTableCard,
  DataTableList,
  DataTableMessage,
} from "@/components/ui/data-table"

const INVOICE_STATUS_META: Record<
  SubscriptionInvoiceStatus,
  { label: string; type: ChipTone }
> = {
  open: { label: "Awaiting payment", type: "amber" },
  awaiting_verification: { label: "Under review", type: "blue" },
  paid: { label: "Paid", type: "green" },
  rejected: { label: "Rejected", type: "red" },
  void: { label: "Void", type: "gray" },
  expired: { label: "Expired", type: "gray" },
}

const SUB_STATUS_META: Record<string, { label: string; type: ChipTone }> = {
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

export function BillingWorkspace() {
  const { activeStore, ownerProfile, role } = useHangBong()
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

  const [requestPlan, setRequestPlan] =
    React.useState<PaidSubscriptionPlanCode | null>(null)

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
    // With no HangBong QR to pay to, the shop asks the super admin instead.
    if (overview && overview.platformQrAccounts.length === 0) {
      setRequestPlan(planCode)
      return
    }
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
        if (res.code === "PAYMENT_NOT_CONFIGURED") {
          setRequestPlan(planCode)
          void invalidateBilling()
          return
        }
        toast.error(res.message)
        return
      }
      await invalidateBilling()
      setActiveInvoice(res.data)
      toast.success(`Invoice ${res.data.invoiceNumber} created`)
    } finally {
      setCreatingPlan(null)
    }
  }

  if (billingQuery.loading) {
    return (
      <div className="flex flex-1 flex-col gap-6">
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading billing overview"
          className="flex flex-col gap-4"
        >
          <Skeleton style={{ width: "220px", height: "28px" }} />
          <div className="grid gap-4 md:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <Skeleton
                key={idx}
                className="rounded-xl"
                style={{ width: "100%", height: "140px" }}
              />
            ))}
          </div>
          <Skeleton
            className="rounded-xl"
            style={{ width: "100%", height: "240px" }}
          />
        </div>
      </div>
    )
  }

  if (billingQuery.error || !overview) {
    return (
      <div className="flex flex-1 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-transparent bg-status-rose-background px-4 py-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-body-medium text-text-error-primary">
              Could not load subscription billing
            </span>
            <span className="text-body-2-regular text-text-error-primary">
              {billingQuery.error?.message ??
                "Billing details are temporarily unavailable."}
            </span>
          </div>
          <LoadingButton
            variant="secondary"
            size="small"
            leadingIcon={RiRefreshLine}
            isLoading={billingQuery.refreshing}
            type="button"
            onClick={() => void billingQuery.refresh()}
          >
            Retry
          </LoadingButton>
        </div>
      </div>
    )
  }

  const sub = overview.subscription
  const subBadge = SUB_STATUS_META[sub.status] ?? {
    label: sub.status,
    type: "gray" as ChipTone,
  }
  const usdRate = overview.usdToKhrRate
  const paidPlans = overview.plans
    .filter((plan) => plan.active && plan.code !== "free")
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const currentSort = currentPlan?.sortOrder ?? 0
  const suggestedPlan = (
    paidPlans.find((plan) => plan.sortOrder > currentSort) ?? paidPlans.at(-1)
  )?.code as PaidSubscriptionPlanCode | undefined
  const pendingRequest = overview.pendingUpgradeRequest
  const pendingRequestPlanName = pendingRequest
    ? (overview.plans.find((plan) => plan.code === pendingRequest.planCode)
        ?.name ?? pendingRequest.planCode)
    : null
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
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <Chip variant="caption" color={chipColor(subBadge.type)}>
            {subBadge.label}
          </Chip>
          {sub.isExpiringSoon && sub.daysRemaining !== null ? (
            <Chip
              variant="caption"
              color="yellow"
            >{`Expires in ${sub.daysRemaining}d`}</Chip>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManageBilling && suggestedPlan ? (
            <Button
              variant="secondary"
              leadingIcon={RiMessage3Line}
              type="button"
              onClick={() =>
                setRequestPlan(pendingRequest?.planCode ?? suggestedPlan)
              }
            >
              Contact HangBong
            </Button>
          ) : null}
          <Select
            aria-label={`${billingCycle === "yearly" ? yearlyLabel : "Monthly"} — Billing cycle`}
            className="min-w-36 justify-between"
            selectedKey={billingCycle}
            onSelectionChange={(key) => {
              const next = String(key)
              setBillingCycle(next as SubscriptionBillingCycle)
            }}
          >
            <SelectItem id="monthly">Monthly</SelectItem>
            <SelectItem id="yearly" textValue={yearlyLabel}>
              {yearlyLabel}
            </SelectItem>
          </Select>

          <Select
            aria-label={`${payCurrency === "KHR" ? "KHR (៛)" : "USD ($)"} — Payment currency`}
            className="min-w-28 justify-between"
            selectedKey={payCurrency}
            onSelectionChange={(key) => {
              const next = String(key)
              setPayCurrency(next as Currency)
            }}
          >
            <SelectItem id="USD">USD ($)</SelectItem>
            <SelectItem id="KHR">KHR (៛)</SelectItem>
          </Select>
        </div>
      </div>

      {pendingRequest ? (
        <div
          role="status"
          className="flex flex-col gap-0.5 rounded-xl border border-transparent bg-status-blue-background px-4 py-3"
        >
          <span className="text-body-medium text-status-blue-text">
            {`You asked HangBong for the ${pendingRequestPlanName} plan (${pendingRequest.billingCycle})`}
          </span>
          <span className="text-body-2-regular break-words text-status-blue-text">
            Sent {formatDateShort(pendingRequest.createdAt)}. We will contact
            you at {pendingRequest.contact}.
          </span>
        </div>
      ) : null}

      {openInvoice ? (
        <div className="flex flex-col gap-3 rounded-xl border border-transparent bg-status-yellow-background px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-0.5">
            <span className="text-body-medium text-status-yellow-text">
              {openInvoice.status === "awaiting_verification"
                ? `Invoice ${openInvoice.invoiceNumber} is under review`
                : openInvoice.status === "rejected"
                  ? `Invoice ${openInvoice.invoiceNumber} proof was rejected`
                  : `Invoice ${openInvoice.invoiceNumber} awaiting transfer`}
            </span>
            <span className="text-body-2-regular text-status-yellow-text tabular-nums">
              {openInvoice.planName} ({openInvoice.billingCycle}) ·{" "}
              {formatMinor(openInvoice.amountMinor, openInvoice.currency)} · Due{" "}
              {formatDateShort(openInvoice.dueAt)}
            </span>
          </div>
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiQrCodeLine}
            type="button"
            onClick={() => setActiveInvoice(openInvoice)}
          >
            {openInvoice.status === "awaiting_verification"
              ? "View submission"
              : "Pay & submit proof"}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col justify-between gap-4 rounded-2xl surface-card p-5">
          <div className="flex flex-col gap-1">
            <span className="text-body-2-medium text-text-secondary">
              Current plan
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-title-1-medium text-text-primary">
                {currentPlan?.name ?? sub.planCode}
              </span>
              <span className="text-body-2-regular text-text-tertiary">
                {sub.billingCycle}
              </span>
            </div>
            <span className="text-body-2-regular text-text-secondary tabular-nums">
              {sub.currentPeriodEnd
                ? `Renews / expires ${formatDateShort(sub.currentPeriodEnd)}${sub.daysRemaining !== null ? ` (${sub.daysRemaining}d left)` : ""}`
                : sub.planCode === "free"
                  ? "No expiration on Free plan"
                  : "Active plan — no expiration"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-caption-1-regular text-text-tertiary">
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
        </div>

        <div className="flex flex-col gap-3 rounded-2xl surface-card p-5 lg:col-span-2">
          <span className="text-body-2-medium text-text-secondary">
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
                    <span className="text-body-2-regular text-text-secondary">
                      {item.label}
                    </span>
                    <span className="text-body-2-medium text-text-primary tabular-nums">
                      {item.used} / {item.limit}
                    </span>
                  </div>
                  <ProgressBar aria-label={item.label} value={pct} />
                </div>
              )
            })}
          </div>
        </div>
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
          <h2 className="text-headline-medium text-text-primary">
            Billing invoices & payment history
          </h2>
          <LoadingButton
            variant="secondary"
            size="small"
            leadingIcon={RiRefreshLine}
            isLoading={billingQuery.refreshing}
            type="button"
            onClick={() => void billingQuery.refresh()}
          >
            Refresh
          </LoadingButton>
        </div>

        <DataTableCard>
          {overview.invoices.length === 0 ? (
            <DataTableMessage>
              <EmptyState
                figure="no-usage"
                size="inline"
                title="No subscription invoices yet"
                description={
                  overview.platformQrAccounts.length > 0
                    ? "Select a paid plan above to generate a HangBong QR invoice and submit your bank transfer proof."
                    : "Choose a paid plan above and HangBong will contact you to set it up."
                }
              />
            </DataTableMessage>
          ) : (
            <>
              <DataTableList className="sm:hidden">
                {overview.invoices.map((inv) => {
                  const statusMeta = INVOICE_STATUS_META[inv.status]
                  const canPay =
                    canManageBilling &&
                    (inv.status === "open" || inv.status === "rejected")
                  return (
                    <div
                      key={inv.id}
                      className="flex flex-col gap-2.5 px-3 py-3.5"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate text-body-medium text-text-primary tabular-nums">
                          {inv.invoiceNumber}
                        </span>
                        <span className="shrink-0 text-body-medium text-text-primary tabular-nums">
                          {formatMinor(inv.amountMinor, inv.currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-body-regular text-text-secondary">
                          {inv.planName} · {inv.billingCycle}
                        </span>
                        <Chip
                          variant="caption"
                          color={chipColor(statusMeta.type)}
                        >
                          {statusMeta.label}
                        </Chip>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-caption-1-regular text-text-tertiary tabular-nums">
                          {formatDateShort(inv.periodStart)} –{" "}
                          {formatDateShort(inv.periodEnd)}
                        </span>
                        <Button
                          variant="secondary"
                          size="xs"
                          leadingIcon={canPay ? RiQrCodeLine : RiFileTextLine}
                          type="button"
                          onClick={() => setActiveInvoice(inv)}
                        >
                          {canPay ? "Pay invoice" : "Details"}
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </DataTableList>

              <div className="hidden sm:block">
                <Table
                  aria-label="Billing invoices"
                  className="w-full min-w-232 table-fixed"
                >
                  <TableHeader>
                    <TableColumn isRowHeader className="w-[16%]">
                      Invoice
                    </TableColumn>
                    <TableColumn className="w-[15%]">Plan</TableColumn>
                    <TableColumn className="w-[12%] text-end">
                      Amount
                    </TableColumn>
                    <TableColumn className="w-[17%]">Status</TableColumn>
                    <TableColumn className="w-[25%]">Period</TableColumn>
                    <TableColumn className="w-[15%] text-end">
                      Action
                    </TableColumn>
                  </TableHeader>
                  <TableBody>
                    {overview.invoices.map((inv) => {
                      const statusMeta = INVOICE_STATUS_META[inv.status]
                      const canPay =
                        canManageBilling &&
                        (inv.status === "open" || inv.status === "rejected")
                      return (
                        <TableRow key={inv.id} id={inv.id}>
                          <TableCell>
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="block truncate text-body-medium text-text-primary tabular-nums">
                                {inv.invoiceNumber}
                              </span>
                              <span className="block truncate text-caption-1-regular text-text-tertiary">
                                {formatDateShort(inv.createdAt)}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <span className="block truncate">
                              {inv.planName} · {inv.billingCycle}
                            </span>
                          </TableCell>
                          <TableCell className="text-end">
                            <Chip
                              variant="subtle"
                              color="gray"
                              className="tabular-nums"
                            >
                              {formatMinor(inv.amountMinor, inv.currency)}
                            </Chip>
                          </TableCell>
                          <TableCell>
                            <Chip
                              variant="bold"
                              color={chipColor(statusMeta.type)}
                            >
                              {statusMeta.label}
                            </Chip>
                          </TableCell>
                          <TableCell className="tabular-nums">
                            <span className="block truncate">
                              {formatDateShort(inv.periodStart)} –{" "}
                              {formatDateShort(inv.periodEnd)}
                            </span>
                          </TableCell>
                          <TableCell className="text-end">
                            <Button
                              variant="secondary"
                              size="small"
                              leadingIcon={
                                canPay ? RiQrCodeLine : RiFileTextLine
                              }
                              type="button"
                              onClick={() => setActiveInvoice(inv)}
                            >
                              {canPay ? "Pay invoice" : "Details"}
                            </Button>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </DataTableCard>
      </section>

      <PlanUpgradeRequestDialog
        planCode={requestPlan}
        plans={paidPlans}
        billingCycle={billingCycle}
        defaultContact={
          pendingRequest?.contact ??
          (/[@\d]/.test(ownerProfile.contact) ? ownerProfile.contact : "")
        }
        storeId={activeStore.id}
        onClose={() => setRequestPlan(null)}
        onSent={invalidateBilling}
      />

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
    <Modal
      isOpen={Boolean(invoice)}
      onOpenChange={(next) => {
        if (!next && !submitting) onClose()
      }}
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
    </Modal>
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

  const selectedQr = platformQrs.find((qr) => qr.id === selectedQrId) ?? null
  const qrBankName = selectedQr?.bankName ?? invoice.qrBankName
  const qrAccountName = selectedQr?.accountName ?? invoice.qrAccountName
  const qrAccountNumberMasked =
    selectedQr?.accountNumberMasked ?? invoice.qrAccountNumberMasked
  const qrInstructions = selectedQr?.instructions ?? invoice.qrInstructions
  const qrImageUrl = toSafeMediaUrl(
    selectedQr?.qrImageUrl ?? invoice.qrImageUrl
  )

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
      setSlipContentType(file.type as NonNullable<typeof slipContentType>)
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
      toast.success("Subscription transfer proof submitted", {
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
      <ModalHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums">{invoice.invoiceNumber}</span>
            <Chip variant="caption" color={chipColor(statusMeta.type)}>
              {statusMeta.label}
            </Chip>
          </span>
        }
        description={
          <>
            {invoice.planName} ({invoice.billingCycle}) ·{" "}
            {formatMinor(invoice.amountMinor, invoice.currency)} · Due{" "}
            {formatDateShort(invoice.dueAt)}
          </>
        }
      />

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <ModalBody className="flex flex-col gap-4">
          {invoice.latestSubmission?.status === "rejected" &&
          invoice.latestSubmission.reviewNote ? (
            <div className="rounded-lg bg-status-rose-background px-3.5 py-2.5 text-body-2-regular text-text-error-primary">
              Previous submission rejected:{" "}
              {invoice.latestSubmission.reviewNote}
            </div>
          ) : null}

          {canSubmit && platformQrs.length > 1 ? (
            <Select
              label="HangBong bank QR"
              triggerClassName="w-full"
              popoverClassName="w-(--trigger-width)"
              selectedKey={selectedQrId}
              onSelectionChange={(key) => setSelectedQrId(String(key))}
            >
              {platformQrs.map((qr) => (
                <SelectItem
                  id={qr.id}
                  key={qr.id}
                  textValue={`${qr.bankName} · ${qr.accountName} (${qr.currency})`}
                >
                  {qr.bankName} · {qr.accountName} ({qr.currency})
                </SelectItem>
              ))}
            </Select>
          ) : null}

          <div className="flex flex-col items-center gap-3 rounded-xl bg-background-secondary-default p-4">
            {qrImageUrl ? (
              <div className="flex items-center justify-center rounded-xl bg-white p-3 text-black ring-1 ring-border-button-default ring-inset">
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
              <div className="rounded-lg bg-background-full px-4 py-3 text-body-2-regular text-text-secondary">
                HangBong bank QR is not configured yet. Contact support for bank
                transfer details.
              </div>
            )}
            <div className="flex flex-col items-center gap-0.5 text-center">
              <span className="text-title-3-medium text-text-primary tabular-nums">
                {formatMinor(invoice.amountMinor, invoice.currency)}
              </span>
              {qrBankName || qrAccountName ? (
                <span className="text-body-medium text-text-primary">
                  {qrBankName}
                  {qrAccountName ? ` · ${qrAccountName}` : ""}
                  {qrAccountNumberMasked ? ` · ${qrAccountNumberMasked}` : ""}
                </span>
              ) : null}
              {qrInstructions ? (
                <span className="max-w-prose text-body-2-regular text-text-secondary">
                  {qrInstructions}
                </span>
              ) : null}
            </div>
          </div>

          {canSubmit ? (
            <div className="flex flex-col gap-3">
              <span className="text-body-medium text-text-primary">
                Submit transfer evidence
              </span>
              <div className="grid items-start gap-x-3 gap-y-4 sm:grid-cols-2">
                <Input
                  label="Transaction reference"
                  placeholder="ABA-20261206-88421"
                  value={transactionRef}
                  isRequired
                  onChange={(value) => setTransactionRef(value)}
                  inputClassName="font-mono"
                />
                <Input
                  label="Sender bank"
                  placeholder="ABA Bank"
                  value={senderBankName}
                  isRequired
                  onChange={(value) => setSenderBankName(value)}
                />
              </div>
              <Input
                label="Sender account name"
                hint="Optional"
                placeholder="SOKHA COFFEE CO."
                value={senderAccountName}
                onChange={(value) => setSenderAccountName(value)}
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
                  variant="secondary"
                  size="small"
                  leadingIcon={RiUpload2Line}
                  type="button"
                  onClick={() => fileRef.current?.click()}
                >
                  {slipFileName ? "Replace screenshot" : "Upload transfer slip"}
                </Button>
                {slipFileName ? (
                  <span className="truncate text-body-2-regular text-text-secondary">
                    {slipFileName}
                  </span>
                ) : null}
              </div>
              {formError ? (
                <p className="text-body-2-regular text-text-error-primary">
                  {formError}
                </p>
              ) : null}
            </div>
          ) : invoice.latestSubmission ? (
            <div className="flex flex-col gap-2 rounded-xl bg-background-secondary-default p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-medium text-text-primary">
                  Submitted transfer
                </span>
                <span className="font-mono text-body-2-regular text-text-secondary">
                  {invoice.latestSubmission.transactionRef}
                </span>
              </div>
              <span className="text-body-2-regular text-text-secondary">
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
                <div className="h-44 overflow-hidden rounded-lg bg-background-full ring-1 ring-border-button-default ring-inset">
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
        </ModalBody>

        <ModalFooter>
          <Button
            variant="secondary"
            type="button"
            disabled={submitting}
            onClick={onClose}
          >
            Close
          </Button>
          {canSubmit ? (
            <LoadingButton
              isLoading={submitting}
              type="submit"
              disabled={submitting}
            >
              Submit payment proof
            </LoadingButton>
          ) : null}
        </ModalFooter>
      </form>
    </>
  )
}
