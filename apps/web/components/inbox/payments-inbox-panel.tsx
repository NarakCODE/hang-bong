"use client"

import * as React from "react"
import {
  formatMinor,
  type Currency,
  type PaymentRequest,
  type PaymentRequestCurrencyTotals,
  type PaymentRequestStatus,
} from "@hangbong/contracts"
import {
  RiChat3Line,
  RiCheckLine,
  RiCloseLine,
  RiFileCopyLine,
  RiMoreLine,
  RiRefreshLine,
} from "@remixicon/react"

import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Tab, TabList, Tabs } from "@workspace/ui/components/base/tabs/tabs"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import {
  ActionMenu,
  ActionMenuItem,
} from "@workspace/ui/components/base/dropdown/action-menu"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Input } from "@workspace/ui/components/base/input/input"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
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
import { chipColor, type ChipTone } from "@/lib/chip-color"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

export type PaymentRequestStatusFilter = "all" | PaymentRequestStatus
export type PaymentRequestCurrencyFilter = "all" | Currency

const STATUS_BADGE: Record<
  PaymentRequestStatus,
  { label: string; labelKm: string; type: ChipTone }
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
  const [confirmTarget, setConfirmTarget] =
    React.useState<PaymentRequest | null>(null)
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
    toast.success("Payment status link copied")
  }

  const handleCheckBakong = async (req: PaymentRequest) => {
    if (!canCheckPayment || checkingId) return
    setCheckingId(req.id)
    try {
      const res = await runServerAction(() =>
        checkStorePaymentRequest(storeId, req.id, impersonationSessionId)
      )
      if (!res.ok) {
        toast.warning(res.message)
        return
      }
      onPaymentUpdated(res.data.paymentRequest)
      if (res.data.paymentRequest.status === "verified") {
        toast.success("Bakong payment verified")
      } else if (res.data.paymentRequest.status === "review_required") {
        toast.warning("Payment flagged for manual review")
      } else {
        toast.info("Payment is still pending")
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
      toast.success(
        res.data.alreadyVerified
          ? "Payment was already verified"
          : "Payment confirmed by staff"
      )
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
      toast.success(
        res.data.alreadyRejected
          ? "Payment was already rejected"
          : "Payment proof rejected"
      )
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
            className={cx(
              "text-title-3-medium text-text-primary",
              locale === "km" && "leading-relaxed"
            )}
          >
            {locale === "km" ? "ការទូទាត់ KHQR ក្នុងប្រអប់សារ" : "Inbox payments"}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              size="sm"
              renderValue={
                currencyFilter === "all"
                  ? locale === "km"
                    ? "គ្រប់រូបិយប័ណ្ណ"
                    : "All currencies"
                  : currencyFilter === "USD"
                    ? "USD"
                    : "KHR"
              }
              aria-label="Filter by currency"
              className="min-w-36 justify-between"
              selectedKey={currencyFilter}
              onSelectionChange={(key) => {
                const next = String(key)
                onCurrencyFilterChange(next as PaymentRequestCurrencyFilter)
              }}
            >
              <SelectItem
                id="all"
                textValue={locale === "km" ? "គ្រប់រូបិយប័ណ្ណ" : "All currencies"}
              >
                {locale === "km" ? "គ្រប់រូបិយប័ណ្ណ" : "All currencies"}
              </SelectItem>
              <SelectItem id="USD">USD</SelectItem>
              <SelectItem id="KHR">KHR</SelectItem>
            </Select>

            <LoadingButton
              variant="secondary"
              size="small"
              leadingIcon={RiRefreshLine}
              isLoading={refreshing}
              type="button"
              disabled={loading || refreshing}
              onClick={onRefresh}
            >
              {locale === "km" ? "ផ្ទុកឡើងវិញ" : "Refresh"}
            </LoadingButton>
          </div>
        </div>

        {/* Strict USD vs KHR totals strip — never combined or cross-converted */}
        <section
          aria-label="Payment totals by currency"
          className="grid divide-y divide-separator-border rounded-xl border border-border-button-default bg-background-full sm:grid-cols-2 sm:divide-x sm:divide-y-0"
        >
          <div className="flex flex-col gap-2 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={cx(
                  "text-body-2-medium text-text-secondary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {locale === "km" ? "ការទូទាត់ USD" : "USD payments"}
              </span>
              <span className="text-caption-1-regular text-text-tertiary tabular-nums">
                {separatedTotals.usd.count}{" "}
                {locale === "km" ? "សំណើ" : "requests"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-caption-1-regular text-text-tertiary">
                  {locale === "km" ? "បានផ្ទៀងផ្ទាត់" : "Verified"}
                </span>
                <span className="text-title-3-medium text-status-lime-text tabular-nums">
                  {separatedTotals.usd.verified}
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-caption-1-regular text-text-tertiary">
                  {locale === "km" ? "កំពុងរង់ចាំ" : "Pending"}
                </span>
                <span className="text-title-3-medium text-text-primary tabular-nums">
                  {separatedTotals.usd.pending}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={cx(
                  "text-body-2-medium text-text-secondary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {locale === "km" ? "ការទូទាត់ KHR" : "KHR payments"}
              </span>
              <span className="text-caption-1-regular text-text-tertiary tabular-nums">
                {separatedTotals.khr.count}{" "}
                {locale === "km" ? "សំណើ" : "requests"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-caption-1-regular text-text-tertiary">
                  {locale === "km" ? "បានផ្ទៀងផ្ទាត់" : "Verified"}
                </span>
                <span className="text-title-3-medium text-status-lime-text tabular-nums">
                  {separatedTotals.khr.verified}
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-caption-1-regular text-text-tertiary">
                  {locale === "km" ? "កំពុងរង់ចាំ" : "Pending"}
                </span>
                <span className="text-title-3-medium text-text-primary tabular-nums">
                  {separatedTotals.khr.pending}
                </span>
              </div>
            </div>
          </div>
        </section>

        <Tabs
          selectedKey={statusFilter}
          onSelectionChange={(next) =>
            onStatusFilterChange(next as PaymentRequestStatusFilter)
          }
        >
          <TabList aria-label="Payment request status filters">
            {FILTER_TABS.map((tab) => (
              <Tab key={tab.id} id={tab.id}>
                {locale === "km" ? tab.labelKm : tab.label}
              </Tab>
            ))}
          </TabList>
        </Tabs>

        {loading && requests.length === 0 ? (
          <div className="flex flex-col divide-y divide-separator-border rounded-xl border border-border-button-default bg-background-full p-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 py-3"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "40%" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "25%" }}
                  />
                </div>
                <Skeleton className="h-6 w-20 rounded-full" />
              </div>
            ))}
          </div>
        ) : error && requests.length === 0 ? (
          <div className="rounded-xl border border-border-button-default bg-background-full p-6">
            <EmptyState
              figure="no-results"
              size="section"
              title="Could not load payment requests"
              description={error}
              actions={
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiRefreshLine}
                  type="button"
                  onClick={onRefresh}
                >
                  Retry
                </Button>
              }
            />
          </div>
        ) : visibleRequests.length === 0 ? (
          <div className="rounded-xl border border-border-button-default bg-background-full p-6">
            <EmptyState
              figure="no-results"
              size="section"
              title="No matching payment requests"
              description="Send a KHQR payment request from any customer thread to track payment status here."
            />
          </div>
        ) : (
          <>
            {/* Mobile cards (< md) */}
            <div className="divide-y divide-separator-border overflow-hidden rounded-xl border border-border-button-default bg-background-full md:hidden">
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
                      <span className="min-w-0 truncate text-body-medium text-text-primary">
                        {req.title}
                      </span>
                      <span className="shrink-0 text-body-medium text-text-primary tabular-nums">
                        {formatMinor(req.amountMinor, req.currency)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Chip
                        variant="caption"
                        color={chipColor(statusMeta.type)}
                      >
                        {locale === "km"
                          ? statusMeta.labelKm
                          : statusMeta.label}
                      </Chip>
                      {sourceLabel ? (
                        <Chip
                          variant="caption"
                          color={isProvider ? "lime" : "blue"}
                        >
                          {locale === "km"
                            ? isProvider
                              ? "ផ្ទៀងផ្ទាត់ដោយ Bakong"
                              : "បញ្ជាក់ដោយបុគ្គលិក"
                            : sourceLabel}
                        </Chip>
                      ) : null}
                      <span className="text-caption-1-regular text-text-tertiary tabular-nums">
                        {req.verifiedAt
                          ? `${locale === "km" ? "ផ្ទៀងផ្ទាត់" : "Verified"} ${formatTimestamp(req.verifiedAt)}`
                          : `${locale === "km" ? "ផុតកំណត់" : "Expires"} ${formatTimestamp(req.expiresAt)}`}
                      </span>
                    </div>

                    {req.auditNote ? (
                      <p className="text-body-2-regular text-text-secondary">
                        {locale === "km" ? "កំណត់ត្រា៖" : "Audit note:"}{" "}
                        {req.auditNote}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {req.conversationId ? (
                        <Button
                          variant="secondary"
                          size="xs"
                          leadingIcon={RiChat3Line}
                          type="button"
                          onClick={() =>
                            onOpenConversation(req.conversationId!)
                          }
                        >
                          {locale === "km" ? "បើកជជែក" : "Open chat"}
                        </Button>
                      ) : null}
                      <Button
                        variant="secondary"
                        size="xs"
                        leadingIcon={RiFileCopyLine}
                        type="button"
                        onClick={() => handleCopyPayLink(req)}
                      >
                        {locale === "km" ? "ចម្លងតំណ" : "Copy link"}
                      </Button>
                      {canCheck ? (
                        <LoadingButton
                          variant="secondary"
                          size="xs"
                          leadingIcon={RiRefreshLine}
                          isLoading={checkingId === req.id}
                          type="button"
                          disabled={checkingId !== null}
                          onClick={() => void handleCheckBakong(req)}
                        >
                          {locale === "km" ? "ពិនិត្យ Bakong" : "Check Bakong"}
                        </LoadingButton>
                      ) : null}
                      {canConfirm ? (
                        <Button
                          variant="secondary"
                          size="xs"
                          leadingIcon={RiCheckLine}
                          type="button"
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
              className="hidden overflow-x-auto rounded-xl border border-border-button-default bg-background-full focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none md:block"
            >
              <Table
                aria-label="Payment requests table"
                className="w-full table-fixed"
              >
                <TableHeader>
                  <TableColumn isRowHeader className="w-[24%]">
                    Payment
                  </TableColumn>
                  <TableColumn className="w-[13%] text-end">
                    Amount
                  </TableColumn>
                  <TableColumn className="w-[14%]">Status</TableColumn>
                  <TableColumn className="w-[21%]">Verification</TableColumn>
                  <TableColumn className="w-[14%]">Time</TableColumn>
                  <TableColumn className="w-[14%] text-end">
                    Actions
                  </TableColumn>
                </TableHeader>
                <TableBody>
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
                      <TableRow
                        key={req.id}
                        id={req.id}
                        className="cursor-pointer hover:bg-background-secondary-default"
                      >
                        <TableCell>
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="truncate text-body-medium text-text-primary">
                              {req.title}
                            </span>
                            <span className="truncate font-mono text-caption-1-regular text-text-tertiary">
                              {req.orderId
                                ? `Order ${req.orderId.slice(0, 8)}`
                                : req.khqrTier === "tier2"
                                  ? "Dynamic KHQR"
                                  : "Static KHQR"}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-end">
                          <div className="flex flex-col items-end gap-0.5">
                            <span className="text-body-medium whitespace-nowrap text-text-primary tabular-nums">
                              {formatMinor(req.amountMinor, req.currency)}
                            </span>
                            <span className="text-caption-1-regular text-text-tertiary">
                              {req.currency}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Chip
                            variant="caption"
                            color={chipColor(statusMeta.type)}
                          >
                            {locale === "km"
                              ? statusMeta.labelKm
                              : statusMeta.label}
                          </Chip>
                        </TableCell>
                        <TableCell>
                          <div className="flex min-w-0 flex-col gap-1">
                            {sourceLabel ? (
                              <Chip
                                variant="caption"
                                color={isProvider ? "lime" : "blue"}
                              >
                                {locale === "km"
                                  ? isProvider
                                    ? "ផ្ទៀងផ្ទាត់ដោយ Bakong"
                                    : "បញ្ជាក់ដោយបុគ្គលិក"
                                  : sourceLabel}
                              </Chip>
                            ) : (
                              <span className="text-body-2-regular text-text-tertiary">
                                {locale === "km"
                                  ? "មិនទាន់ផ្ទៀងផ្ទាត់"
                                  : "Unverified"}
                              </span>
                            )}
                            {req.auditNote ? (
                              <span
                                title={req.auditNote}
                                className="truncate text-caption-1-regular text-text-secondary"
                              >
                                {req.auditNote}
                              </span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="tabular-nums">
                          <div className="flex flex-col gap-0.5">
                            <span className="truncate">
                              {req.verifiedAt
                                ? formatTimestamp(req.verifiedAt)
                                : formatTimestamp(req.expiresAt)}
                            </span>
                            <span className="text-caption-1-regular text-text-tertiary">
                              {req.verifiedAt ? "Verified" : "Expires"}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-end">
                          <div className="flex items-center justify-end gap-1">
                            {canCheck ? (
                              <LoadingButton
                                variant="secondary"
                                size="xs"
                                leadingIcon={RiRefreshLine}
                                isLoading={checkingId === req.id}
                                type="button"
                                disabled={checkingId !== null}
                                onClick={() => void handleCheckBakong(req)}
                              >
                                Check
                              </LoadingButton>
                            ) : null}

                            <ActionMenu
                              aria-label={`Actions for ${req.title}`}
                              trigger={
                                <IconButton
                                  icon={RiMoreLine}
                                  type="button"
                                  aria-label={`Actions for ${req.title}`}
                                />
                              }
                            >
                              {req.conversationId ? (
                                <ActionMenuItem
                                  onAction={() =>
                                    onOpenConversation(req.conversationId!)
                                  }
                                >
                                  Open conversation
                                </ActionMenuItem>
                              ) : null}
                              <ActionMenuItem
                                icon={RiFileCopyLine}
                                onAction={() => handleCopyPayLink(req)}
                              >
                                Copy pay link
                              </ActionMenuItem>
                              {canCheck ? (
                                <ActionMenuItem
                                  icon={RiRefreshLine}
                                  onAction={() => void handleCheckBakong(req)}
                                >
                                  Check Bakong
                                </ActionMenuItem>
                              ) : null}
                              {canConfirm ? (
                                <>
                                  <ActionMenuItem
                                    icon={RiCheckLine}
                                    onAction={() => openConfirmModal(req)}
                                  >
                                    Confirm paid
                                  </ActionMenuItem>
                                  <ActionMenuItem
                                    icon={RiCloseLine}
                                    onAction={() => openRejectModal(req)}
                                  >
                                    Reject payment
                                  </ActionMenuItem>
                                </>
                              ) : null}
                            </ActionMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>

            {hasMore ? (
              <div className="flex justify-center">
                <LoadingButton
                  variant="secondary"
                  size="small"
                  leadingIcon={RiRefreshLine}
                  isLoading={loadingMore}
                  type="button"
                  onClick={onLoadMore}
                >
                  Load more payments
                </LoadingButton>
              </div>
            ) : null}
          </>
        )}
      </div>

      <Modal
        isOpen={Boolean(confirmTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !confirming) {
            setConfirmTarget(null)
            setConfirmError(null)
          }
        }}
      >
        <ModalHeader
          title="Confirm payment received"
          description={
            confirmTarget
              ? `Mark "${confirmTarget.title}" (${formatMinor(
                  confirmTarget.amountMinor,
                  confirmTarget.currency
                )}) as staff confirmed.`
              : "Record an immutable audit note for manual verification."
          }
        />

        <form
          onSubmit={handleConfirmStaff}
          className="flex min-h-0 flex-1 flex-col gap-2"
        >
          <ModalBody className="flex flex-col gap-3">
            <Input
              label="Bank transaction reference (optional)"
              placeholder="ABA-20261206-99812"
              value={transactionRef}
              onChange={(value) => setTransactionRef(value)}
              inputClassName="font-mono"
            />
            <Textarea
              label="Audit note"
              placeholder="Verified ABA transfer slip #12345 matching exact total"
              value={auditNote}
              rows={3}
              isRequired
              hint={confirmError ?? "Saved permanently on this payment record."}
              onChange={(value) => setAuditNote(value)}
              isInvalid={Boolean(confirmError)}
              validationBehavior="aria"
            />
          </ModalBody>
          <ModalFooter>
            <Button
              variant="secondary"
              size="small"
              type="button"
              disabled={confirming}
              onClick={() => setConfirmTarget(null)}
            >
              Cancel
            </Button>
            <LoadingButton
              size="small"
              leadingIcon={RiCheckLine}
              isLoading={confirming}
              type="submit"
              disabled={confirming}
            >
              Confirm paid
            </LoadingButton>
          </ModalFooter>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(rejectTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !rejecting) {
            setRejectTarget(null)
            setRejectError(null)
          }
        }}
      >
        <ModalHeader
          title="Reject payment proof"
          description={
            rejectTarget
              ? `Reject "${rejectTarget.title}" (${formatMinor(
                  rejectTarget.amountMinor,
                  rejectTarget.currency
                )}). The customer will be notified to resubmit.`
              : "Explain why this payment proof was rejected."
          }
        />

        <form
          onSubmit={handleRejectStaff}
          className="flex min-h-0 flex-1 flex-col gap-2"
        >
          <ModalBody className="flex flex-col gap-3">
            <Textarea
              label="Rejection reason"
              placeholder="Transferred amount does not match order total or slip is unreadable"
              value={rejectReason}
              rows={3}
              isRequired
              hint={rejectError ?? undefined}
              onChange={(value) => setRejectReason(value)}
              isInvalid={Boolean(rejectError)}
              validationBehavior="aria"
            />
          </ModalBody>
          <ModalFooter>
            <Button
              variant="secondary"
              size="small"
              type="button"
              disabled={rejecting}
              onClick={() => setRejectTarget(null)}
            >
              Cancel
            </Button>
            <LoadingButton
              variant="danger"
              size="small"
              leadingIcon={RiCloseLine}
              isLoading={rejecting}
              type="submit"
              disabled={rejecting}
            >
              Reject payment
            </LoadingButton>
          </ModalFooter>
        </form>
      </Modal>
    </>
  )
}
