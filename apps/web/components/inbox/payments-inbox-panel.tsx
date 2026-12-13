"use client"

import * as React from "react"
import {
  formatMinor,
  type Currency,
  type PaymentRequest,
  type PaymentRequestCurrencyTotals,
  type PaymentRequestStatus,
} from "@hangbong/contracts"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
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
import { Skeleton, SkeletonText } from "@workspace/ui/components/ui/skeleton"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  buildPublicPayUrl,
  formatSeparateCurrencyTotals,
  formatVerificationSourceLabel,
  isPaymentVerificationSourceProvider,
} from "@/lib/chat-commerce-state"
import { runServerAction } from "@/hooks"
import {
  checkStorePaymentRequest,
  confirmPaymentRequestStaff,
  rejectPaymentRequestStaff,
} from "@/lib/api/chat-commerce"
import type { Locale } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, Copy01Icon, Message01Icon, RepeatIcon, Cancel01Icon } from "@hugeicons/core-free-icons";

export type PaymentRequestStatusFilter = "all" | PaymentRequestStatus
export type PaymentRequestCurrencyFilter = "all" | Currency

const STATUS_BADGE: Record<
  PaymentRequestStatus,
  { label: string; labelKm: string; type: BadgeType }
> = {
  pending: { label: "Pending", labelKm: "រង់ចាំ", type: "amber" },
  verified: { label: "Verified", labelKm: "បានផ្ទៀងផ្ទាត់", type: "green" },
  rejected: { label: "Rejected", labelKm: "បានបដិសេធ", type: "red" },
  expired: { label: "Expired", labelKm: "ផុតកំណត់", type: "gray" },
  review_required: {
    label: "Review required",
    labelKm: "ត្រូវពិនិត្យ",
    type: "red",
  },
  cancelled: { label: "Cancelled", labelKm: "បានបោះបង់", type: "gray" },
}

const FILTER_TABS: readonly {
  id: PaymentRequestStatusFilter
  label: string
  labelKm: string
}[] = [
  { id: "all", label: "All", labelKm: "ទាំងអស់" },
  { id: "pending", label: "Pending", labelKm: "រង់ចាំ" },
  { id: "verified", label: "Verified", labelKm: "បានផ្ទៀងផ្ទាត់" },
  { id: "rejected", label: "Rejected", labelKm: "បានបដិសេធ" },
  { id: "expired", label: "Expired", labelKm: "ផុតកំណត់" },
  { id: "review_required", label: "Review required", labelKm: "ត្រូវពិនិត្យ" },
]

function formatTimestamp(iso: string | null): string {
  if (!iso) return "—"
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

interface PaymentsInboxPanelProps {
  storeId: string
  requests: readonly PaymentRequest[]
  totalsByCurrency: PaymentRequestCurrencyTotals
  loading: boolean
  refreshing: boolean
  error: string | null
  hasMore: boolean
  loadingMore: boolean
  statusFilter: PaymentRequestStatusFilter
  currencyFilter: PaymentRequestCurrencyFilter
  canVerifyPayment: boolean
  canCheckPayment: boolean
  locale: Locale
  impersonationSessionId?: string
  onStatusFilterChange: (next: PaymentRequestStatusFilter) => void
  onCurrencyFilterChange: (next: PaymentRequestCurrencyFilter) => void
  onRefresh: () => void
  onLoadMore: () => void
  onOpenConversation: (conversationId: string) => void
  onPaymentUpdated: (updated: PaymentRequest) => void
}

export function PaymentsInboxPanel({
  storeId,
  requests,
  totalsByCurrency,
  loading,
  refreshing,
  error,
  hasMore,
  loadingMore,
  statusFilter,
  currencyFilter,
  canVerifyPayment,
  canCheckPayment,
  locale,
  impersonationSessionId,
  onStatusFilterChange,
  onCurrencyFilterChange,
  onRefresh,
  onLoadMore,
  onOpenConversation,
  onPaymentUpdated,
}: PaymentsInboxPanelProps) {
  const [checkingId, setCheckingId] = React.useState<string | null>(null)
  const [confirmTarget, setConfirmTarget] = React.useState<PaymentRequest | null>(
    null
  )
  const [auditNote, setAuditNote] = React.useState("")
  const [transactionRef, setTransactionRef] = React.useState("")
  const [confirmError, setConfirmError] = React.useState<string | null>(null)
  const [confirming, setConfirming] = React.useState(false)
  const confirmingRef = React.useRef(false)
  const [rejectTarget, setRejectTarget] = React.useState<PaymentRequest | null>(
    null
  )
  const [rejectReason, setRejectReason] = React.useState("")
  const [rejectError, setRejectError] = React.useState<string | null>(null)
  const [rejecting, setRejecting] = React.useState(false)
  const rejectingRef = React.useRef(false)

  const separatedTotals = React.useMemo(
    () => formatSeparateCurrencyTotals(totalsByCurrency),
    [totalsByCurrency]
  )

  const visibleRequests = React.useMemo(() => {
    return requests.filter((req) => {
      if (statusFilter !== "all" && req.status !== statusFilter) return false
      if (currencyFilter !== "all" && req.currency !== currencyFilter) {
        return false
      }
      return true
    })
  }, [currencyFilter, requests, statusFilter])

  const handleCopyPayLink = (req: PaymentRequest) => {
    const origin = typeof window !== "undefined" ? window.location.origin : ""
    const url = buildPublicPayUrl(origin, req.publicToken)
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url)
    }
    toast.success({ heading: "Payment status link copied" })
  }

  const handleCheckBakong = async (req: PaymentRequest) => {
    if (!canCheckPayment || checkingId) return
    setCheckingId(req.id)
    try {
      const res = await runServerAction(() =>
        checkStorePaymentRequest(storeId, req.id, impersonationSessionId)
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      onPaymentUpdated(res.data.paymentRequest)
      if (res.data.paymentRequest.status === "verified") {
        toast.success({ heading: "Bakong payment verified" })
      } else if (res.data.paymentRequest.status === "review_required") {
        toast.warning({
          heading: "Payment flagged for manual review",
        })
      } else {
        toast.info({ heading: "Payment is still pending" })
      }
    } finally {
      setCheckingId(null)
    }
  }

  const openConfirmModal = (req: PaymentRequest) => {
    setConfirmTarget(req)
    setAuditNote("")
    setTransactionRef("")
    setConfirmError(null)
  }

  const openRejectModal = (req: PaymentRequest) => {
    setRejectTarget(req)
    setRejectReason("")
    setRejectError(null)
  }

  const handleConfirmStaff = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!confirmTarget || confirmingRef.current) return
    const trimmed = auditNote.trim()
    if (trimmed.length < 3) {
      setConfirmError("Enter an audit note (at least 3 characters).")
      return
    }
    setConfirmError(null)
    confirmingRef.current = true
    setConfirming(true)
    try {
      const res = await runServerAction(() =>
        confirmPaymentRequestStaff(
          storeId,
          confirmTarget.id,
          {
            auditNote: trimmed,
            transactionRef: transactionRef.trim() || undefined,
          },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        setConfirmError(res.message)
        return
      }
      onPaymentUpdated(res.data.paymentRequest)
      toast.success({
        heading: res.data.alreadyVerified
          ? "Payment was already verified"
          : "Payment confirmed by staff",
      })
      setConfirmTarget(null)
      setAuditNote("")
      setTransactionRef("")
    } finally {
      confirmingRef.current = false
      setConfirming(false)
    }
  }

  const handleRejectStaff = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!rejectTarget || rejectingRef.current) return
    const trimmed = rejectReason.trim()
    if (trimmed.length < 3) {
      setRejectError("Enter a rejection reason (at least 3 characters).")
      return
    }
    setRejectError(null)
    rejectingRef.current = true
    setRejecting(true)
    try {
      const res = await runServerAction(() =>
        rejectPaymentRequestStaff(
          storeId,
          rejectTarget.id,
          { reason: trimmed },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        setRejectError(res.message)
        return
      }
      onPaymentUpdated(res.data.paymentRequest)
      toast.success({
        heading: res.data.alreadyRejected
          ? "Payment was already rejected"
          : "Payment proof rejected",
      })
      setRejectTarget(null)
      setRejectReason("")
    } finally {
      rejectingRef.current = false
      setRejecting(false)
    }
  }

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2
            className={cn(
              "text-title-mini-medium text-text-primary",
              locale === "km" && "leading-relaxed"
            )}
          >
            {locale === "km" ? "ការទូទាត់ KHQR ក្នុងប្រអប់សារ" : "Inbox payments"}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                aria-label="Filter by currency"
                className="min-w-36 justify-between"
              >
                {currencyFilter === "all"
                  ? locale === "km"
                    ? "គ្រប់រូបិយប័ណ្ណ"
                    : "All currencies"
                  : currencyFilter === "USD"
                    ? "USD"
                    : "KHR"}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={160}>
                <Dropdown.RadioGroup
                  value={currencyFilter}
                  onValueChange={(next) =>
                    onCurrencyFilterChange(next as PaymentRequestCurrencyFilter)
                  }
                >
                  <Dropdown.RadioItem value="all" className="transition-none">
                    {locale === "km" ? "គ្រប់រូបិយប័ណ្ណ" : "All currencies"}
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="USD" className="transition-none">
                    USD
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="KHR" className="transition-none">
                    KHR
                  </Dropdown.RadioItem>
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>

            <Button
              type="button"
              mode="secondary"
              iconStart="refresh"
              loading={{ isLoading: refreshing }}
              disabled={loading || refreshing}
              onClick={onRefresh}
            >
              {locale === "km" ? "ផ្ទុកឡើងវិញ" : "Refresh"}
            </Button>
          </div>
        </div>

        {/* Strict USD vs KHR totals strip — never combined or cross-converted */}
        <section
          aria-label="Payment totals by currency"
          className="grid divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary sm:grid-cols-2 sm:divide-x sm:divide-y-0"
        >
          <div className="flex flex-col gap-2 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={cn(
                  "text-body-mini-medium text-text-secondary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {locale === "km" ? "ការទូទាត់ USD" : "USD payments"}
              </span>
              <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                {separatedTotals.usd.count}{" "}
                {locale === "km" ? "សំណើ" : "requests"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-body-micro-regular text-text-tertiary">
                  {locale === "km" ? "បានផ្ទៀងផ្ទាត់" : "Verified"}
                </span>
                <span className="text-title-mini-medium text-green-emphasis tabular-nums">
                  {separatedTotals.usd.verified}
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-body-micro-regular text-text-tertiary">
                  {locale === "km" ? "កំពុងរង់ចាំ" : "Pending"}
                </span>
                <span className="text-title-mini-medium text-text-primary tabular-nums">
                  {separatedTotals.usd.pending}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={cn(
                  "text-body-mini-medium text-text-secondary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {locale === "km" ? "ការទូទាត់ KHR" : "KHR payments"}
              </span>
              <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                {separatedTotals.khr.count}{" "}
                {locale === "km" ? "សំណើ" : "requests"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-body-micro-regular text-text-tertiary">
                  {locale === "km" ? "បានផ្ទៀងផ្ទាត់" : "Verified"}
                </span>
                <span className="text-title-mini-medium text-green-emphasis tabular-nums">
                  {separatedTotals.khr.verified}
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-body-micro-regular text-text-tertiary">
                  {locale === "km" ? "កំពុងរង់ចាំ" : "Pending"}
                </span>
                <span className="text-title-mini-medium text-text-primary tabular-nums">
                  {separatedTotals.khr.pending}
                </span>
              </div>
            </div>
          </div>
        </section>

        <Tabs.Root
          value={statusFilter}
          onValueChange={(next) =>
            onStatusFilterChange(next as PaymentRequestStatusFilter)
          }
        >
          <Tabs.List
            aria-label="Payment request status filters"
            className="w-full flex-wrap gap-x-3 gap-y-0 border-b border-border-gray sm:gap-x-4"
          >
            {FILTER_TABS.map((tab) => (
              <Tabs.Trigger
                key={tab.id}
                value={tab.id}
                className={cn(
                  "h-10 shrink-0 text-body-mini-medium sm:text-body-small-medium",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {locale === "km" ? tab.labelKm : tab.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </Tabs.Root>

        {loading && requests.length === 0 ? (
          <div className="flex flex-col divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary p-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 py-3">
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <SkeletonText variant="text-body-small-medium" width="40%" />
                  <SkeletonText variant="text-body-mini-regular" width="25%" />
                </div>
                <Skeleton className="h-6 w-20 rounded-full" />
              </div>
            ))}
          </div>
        ) : error && requests.length === 0 ? (
          <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
            <EmptyState
              size="section"
              icon="warning"
              title="Could not load payment requests"
              description={error}
              action={
                <Button
                  type="button"
                  mode="secondary"
                  iconStart="refresh"
                  onClick={onRefresh}
                >
                  Retry
                </Button>
              }
            />
          </div>
        ) : visibleRequests.length === 0 ? (
          <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
            <EmptyState
              size="section"
              icon="wallet-content"
              title="No matching payment requests"
              description="Send a KHQR payment request from any customer thread to track payment status here."
            />
          </div>
        ) : (
          <>
            {/* Mobile cards (< md) */}
            <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary md:hidden">
              {visibleRequests.map((req) => {
                const statusMeta = STATUS_BADGE[req.status]
                const sourceLabel = formatVerificationSourceLabel(
                  req.verificationSource
                )
                const isProvider = isPaymentVerificationSourceProvider(
                  req.verificationSource
                )
                const canCheck =
                  canCheckPayment &&
                  req.khqrTier === "tier2" &&
                  (req.status === "pending" || req.status === "review_required")
                const canConfirm =
                  canVerifyPayment &&
                  (req.status === "pending" || req.status === "review_required")

                return (
                  <div key={req.id} className="flex flex-col gap-2.5 p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-body-small-medium text-text-primary">
                        {req.title}
                      </span>
                      <span className="shrink-0 text-body-small-medium text-text-primary tabular-nums">
                        {formatMinor(req.amountMinor, req.currency)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        title={locale === "km" ? statusMeta.labelKm : statusMeta.label}
                        type={statusMeta.type}
                        size="small"
                      />
                      {sourceLabel ? (
                        <Badge
                          title={
                            locale === "km"
                              ? isProvider
                                ? "ផ្ទៀងផ្ទាត់ដោយ Bakong"
                                : "បញ្ជាក់ដោយបុគ្គលិក"
                              : sourceLabel
                          }
                          type={isProvider ? "green" : "blue"}
                          size="small"
                        />
                      ) : null}
                      <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                        {req.verifiedAt
                          ? `${locale === "km" ? "ផ្ទៀងផ្ទាត់" : "Verified"} ${formatTimestamp(req.verifiedAt)}`
                          : `${locale === "km" ? "ផុតកំណត់" : "Expires"} ${formatTimestamp(req.expiresAt)}`}
                      </span>
                    </div>

                    {req.auditNote ? (
                      <p className="text-body-mini-regular text-text-secondary">
                        {locale === "km" ? "កំណត់ត្រា៖" : "Audit note:"}{" "}
                        {req.auditNote}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {req.conversationId ? (
                        <Button
                          type="button"
                          mode="secondary"
                          size="micro"
                          iconStart={<HugeiconsIcon icon={Message01Icon} strokeWidth={2} aria-hidden="true" />}
                          onClick={() => onOpenConversation(req.conversationId!)}
                        >
                          {locale === "km" ? "បើកជជែក" : "Open chat"}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        mode="ghost"
                        size="micro"
                        iconStart={<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />}
                        onClick={() => handleCopyPayLink(req)}
                      >
                        {locale === "km" ? "ចម្លងតំណ" : "Copy link"}
                      </Button>
                      {canCheck ? (
                        <Button
                          type="button"
                          mode="secondary"
                          size="micro"
                          iconStart={<HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />}
                          loading={{ isLoading: checkingId === req.id }}
                          disabled={checkingId !== null}
                          onClick={() => void handleCheckBakong(req)}
                        >
                          {locale === "km" ? "ពិនិត្យ Bakong" : "Check Bakong"}
                        </Button>
                      ) : null}
                      {canConfirm ? (
                        <Button
                          type="button"
                          mode="secondary"
                          size="micro"
                          iconStart={<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />}
                          onClick={() => openConfirmModal(req)}
                        >
                          {locale === "km" ? "បញ្ជាក់បានបង់" : "Confirm paid"}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Desktop table (>= md) */}
            <div
              tabIndex={0}
              role="region"
              aria-label="Payment requests table"
              className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:block"
            >
              <table className="w-full table-fixed border-collapse text-left">
                <thead>
                  <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                    <th className="w-[24%] px-4 py-2.5 font-medium">Payment</th>
                    <th className="w-[13%] px-4 py-2.5 text-right font-medium">
                      Amount
                    </th>
                    <th className="w-[14%] px-4 py-2.5 font-medium">Status</th>
                    <th className="w-[21%] px-4 py-2.5 font-medium">
                      Verification
                    </th>
                    <th className="w-[14%] px-4 py-2.5 font-medium">Time</th>
                    <th className="w-[14%] px-4 py-2.5 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-gray">
                  {visibleRequests.map((req) => {
                    const statusMeta = STATUS_BADGE[req.status]
                    const sourceLabel = formatVerificationSourceLabel(
                      req.verificationSource
                    )
                    const isProvider = isPaymentVerificationSourceProvider(
                      req.verificationSource
                    )
                    const canCheck =
                      canCheckPayment &&
                      req.khqrTier === "tier2" &&
                      (req.status === "pending" ||
                        req.status === "review_required")
                    const canConfirm =
                      canVerifyPayment &&
                      (req.status === "pending" ||
                        req.status === "review_required")

                    return (
                      <tr
                        key={req.id}
                        className="align-top transition-none hover:bg-brand-tint-subtle"
                      >
                        <td className="px-4 py-3">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate text-body-small-medium text-text-primary">
                              {req.title}
                            </span>
                            <span className="truncate font-mono text-body-micro-regular text-text-tertiary">
                              {req.orderId
                                ? `Order ${req.orderId.slice(0, 8)}`
                                : req.khqrTier === "tier2"
                                  ? "Dynamic KHQR"
                                  : "Static KHQR"}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex flex-col items-end gap-0.5">
                            <span className="text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                              {formatMinor(req.amountMinor, req.currency)}
                            </span>
                            <span className="text-body-micro-regular text-text-tertiary">
                              {req.currency}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            title={locale === "km" ? statusMeta.labelKm : statusMeta.label}
                            type={statusMeta.type}
                            size="small"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex min-w-0 flex-col gap-1">
                            {sourceLabel ? (
                              <Badge
                                title={
                                  locale === "km"
                                    ? isProvider
                                      ? "ផ្ទៀងផ្ទាត់ដោយ Bakong"
                                      : "បញ្ជាក់ដោយបុគ្គលិក"
                                    : sourceLabel
                                }
                                type={isProvider ? "green" : "blue"}
                                size="small"
                              />
                            ) : (
                              <span className="text-body-mini-regular text-text-tertiary">
                                {locale === "km" ? "មិនទាន់ផ្ទៀងផ្ទាត់" : "Unverified"}
                              </span>
                            )}
                            {req.auditNote ? (
                              <span
                                title={req.auditNote}
                                className="truncate text-body-micro-regular text-text-secondary"
                              >
                                {req.auditNote}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-body-mini-regular text-text-secondary tabular-nums">
                          <div className="flex flex-col gap-0.5">
                            <span className="truncate">
                              {req.verifiedAt
                                ? formatTimestamp(req.verifiedAt)
                                : formatTimestamp(req.expiresAt)}
                            </span>
                            <span className="text-body-micro-regular text-text-tertiary">
                              {req.verifiedAt ? "Verified" : "Expires"}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {canCheck ? (
                              <Button
                                type="button"
                                mode="secondary"
                                size="micro"
                                iconStart={<HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />}
                                loading={{ isLoading: checkingId === req.id }}
                                disabled={checkingId !== null}
                                onClick={() => void handleCheckBakong(req)}
                              >
                                Check
                              </Button>
                            ) : null}

                            <Dropdown.Root>
                              <Dropdown.Trigger asChild>
                                <Button
                                  type="button"
                                  mode="ghost"
                                  size="icon-sm"
                                  aria-label={`Actions for ${req.title}`}
                                  iconStart="ellipsis"
                                />
                              </Dropdown.Trigger>
                              <Dropdown.Content align="end" size={192}>
                                {req.conversationId ? (
                                  <Dropdown.Item
                                    onSelect={() =>
                                      onOpenConversation(req.conversationId!)
                                    }
                                    className="transition-none"
                                  >
                                    Open conversation
                                  </Dropdown.Item>
                                ) : null}
                                <Dropdown.Item
                                  start="copy"
                                  onSelect={() => handleCopyPayLink(req)}
                                  className="transition-none"
                                >
                                  Copy pay link
                                </Dropdown.Item>
                                {canCheck ? (
                                  <Dropdown.Item
                                    start="refresh"
                                    onSelect={() => void handleCheckBakong(req)}
                                    className="transition-none"
                                  >
                                    Check Bakong
                                  </Dropdown.Item>
                                ) : null}
                                {canConfirm ? (
                                  <>
                                    <Dropdown.Item
                                      start="check"
                                      onSelect={() => openConfirmModal(req)}
                                      className="transition-none"
                                    >
                                      Confirm paid
                                    </Dropdown.Item>
                                    <Dropdown.Item
                                      start="x"
                                      onSelect={() => openRejectModal(req)}
                                      className="text-red-emphasis transition-none"
                                    >
                                      Reject payment
                                    </Dropdown.Item>
                                  </>
                                ) : null}
                              </Dropdown.Content>
                            </Dropdown.Root>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {hasMore ? (
              <div className="flex justify-center">
                <Button
                  type="button"
                  mode="secondary"
                  iconStart="refresh"
                  loading={{ isLoading: loadingMore }}
                  onClick={onLoadMore}
                >
                  Load more payments
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>

      <Dialog
        open={Boolean(confirmTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !confirming) {
            setConfirmTarget(null)
            setConfirmError(null)
          }
        }}
      >
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Confirm payment received</DialogTitle>
              <DialogCloseButton disabled={confirming} />
            </div>
            <DialogDescription>
              {confirmTarget
                ? `Mark "${confirmTarget.title}" (${formatMinor(
                    confirmTarget.amountMinor,
                    confirmTarget.currency
                  )}) as staff confirmed.`
                : "Record an immutable audit note for manual verification."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmStaff}>
            <DialogBody className="flex flex-col gap-3">
              <Input
                label="Bank transaction reference (optional)"
                placeholder="ABA-20261206-99812"
                value={transactionRef}
                onChange={(event) => setTransactionRef(event.target.value)}
                inputClassName="font-mono"
                reserveFeedbackSpace
              />
              <Textarea
                label="Audit note"
                placeholder="Verified ABA transfer slip #12345 matching exact total"
                value={auditNote}
                onChange={(event) => setAuditNote(event.target.value)}
                rows={3}
                required
                error={Boolean(confirmError)}
                errorMessage={confirmError ?? undefined}
                hint="Saved permanently on this payment record."
              />
            </DialogBody>
            <DialogFooter divider>
              <Button
                type="button"
                mode="ghost"
                disabled={confirming}
                onClick={() => setConfirmTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                mode="primary"
                iconStart={<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />}
                loading={{ isLoading: confirming }}
                disabled={confirming}
              >
                Confirm paid
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !rejecting) {
            setRejectTarget(null)
            setRejectError(null)
          }
        }}
      >
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Reject payment proof</DialogTitle>
              <DialogCloseButton disabled={rejecting} />
            </div>
            <DialogDescription>
              {rejectTarget
                ? `Reject "${rejectTarget.title}" (${formatMinor(
                    rejectTarget.amountMinor,
                    rejectTarget.currency
                  )}). The customer will be notified to resubmit.`
                : "Explain why this payment proof was rejected."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRejectStaff}>
            <DialogBody className="flex flex-col gap-3">
              <Textarea
                label="Rejection reason"
                placeholder="Transferred amount does not match order total or slip is unreadable"
                value={rejectReason}
                onChange={(event) => setRejectReason(event.target.value)}
                rows={3}
                required
                error={Boolean(rejectError)}
                errorMessage={rejectError ?? undefined}
              />
            </DialogBody>
            <DialogFooter divider>
              <Button
                type="button"
                mode="ghost"
                disabled={rejecting}
                onClick={() => setRejectTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                mode="destructive"
                iconStart={<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />}
                loading={{ isLoading: rejecting }}
                disabled={rejecting}
              >
                Reject payment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
