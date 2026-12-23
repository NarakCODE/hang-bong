"use client"

import * as React from "react"
import {
  formatMinor,
  type Currency,
  type PlatformQrAccountDto,
  type PlatformRevenueResponse,
  type SubscriptionPlanDto,
  type SubscriptionPaymentSubmissionDto,
  type SubscriptionSubmissionStatus,
} from "@hangbong/contracts"
import {
  RiAddLine,
  RiCheckLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiDownloadLine,
  RiMoreLine,
  RiPencilLine,
  RiQrCodeLine,
  RiRefreshLine,
  RiStarLine,
  RiUpload2Line,
} from "@remixicon/react"

import {
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "@workspace/ui/components/base/tabs/tabs"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Kbd } from "@workspace/ui/components/base/kbd/kbd"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Input } from "@workspace/ui/components/base/input/input"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import {
  Button,
  ButtonLink,
} from "@workspace/ui/components/base/buttons/button"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSeparator,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { NumberInput } from "@workspace/ui/components/base/input/number-input"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import { useAdmin } from "@/components/admin/admin-provider"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  runServerAction,
  useAdminBillingSubmissions,
  useAdminPlatformQrs,
  useAdminPlatformRevenue,
  useAdminSubscriptionPlans,
} from "@/hooks"
import {
  createAdminPlatformQrAccount,
  deleteAdminPlatformQrAccount,
  patchAdminPlatformQrAccount,
  patchAdminSubscriptionPlan,
  reviewAdminBillingSubmission,
  uploadAdminPlatformQrAccountImage,
} from "@/lib/api/billing"
import { hasPlatformPermission } from "@/lib/admin-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { useAppQueryClient } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { chipColor, type ChipTone } from "@/lib/chip-color"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

type BillingTab = "queue" | "qrs" | "revenue"
type QueueStatusFilter = "pending" | "approved" | "rejected" | "all"

const REJECTION_REASON_PRESETS = [
  "Blurry slip",
  "Amount mismatch",
  "Duplicate reference",
  "Wrong receiving account",
] as const

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT"
}

const SUBMISSION_STATUS_META: Record<
  SubscriptionSubmissionStatus,
  { label: string; type: ChipTone }
> = {
  pending: { label: "Pending review", type: "amber" },
  approved: { label: "Approved", type: "green" },
  rejected: { label: "Rejected", type: "red" },
}

const ACCEPTED_QR_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/heic",
  "image/heif",
])

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return iso
  return new Date(parsed).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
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

export default function AdminBillingPage() {
  const { principalId, adminRole } = useAdmin()
  const queryClient = useAppQueryClient()
  const canVerifyBilling = hasPlatformPermission(adminRole, "billing:verify")
  const canWritePlatformQr = hasPlatformPermission(
    adminRole,
    "platform_qr:write"
  )

  const [activeTab, setActiveTab] = React.useState<BillingTab>("queue")
  const [queueFilter, setQueueFilter] =
    React.useState<QueueStatusFilter>("pending")
  const [selectedSubmissionId, setSelectedSubmissionId] = React.useState<
    string | null
  >(null)

  const [revFrom, setRevFrom] = React.useState("")
  const [revTo, setRevTo] = React.useState("")

  const submissionsQuery = useAdminBillingSubmissions({
    principalId,
    status: queueFilter === "all" ? undefined : queueFilter,
    limit: 50,
  })
  const qrsQuery = useAdminPlatformQrs({
    enabled: activeTab === "qrs",
    principalId,
  })
  const plansQuery = useAdminSubscriptionPlans({
    principalId,
    enabled: activeTab === "revenue",
  })
  const revenueQuery = useAdminPlatformRevenue({
    principalId,
    enabled: activeTab === "revenue",
    from: revFrom || undefined,
    to: revTo || undefined,
  })

  const submissions = submissionsQuery.items
  const selectedSubmission = React.useMemo(() => {
    if (submissions.length === 0) return null
    return (
      submissions.find((s) => s.id === selectedSubmissionId) ??
      submissions[0] ??
      null
    )
  }, [selectedSubmissionId, submissions])

  const invalidateAdminBilling = React.useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.adminRoot() })
  }, [queryClient])

  return (
    <Tabs
      selectedKey={activeTab}
      className="flex flex-1 flex-col gap-6"
      onSelectionChange={(next) => setActiveTab(next as BillingTab)}
    >
      <div className="flex flex-col gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h1 className="text-title-1-medium text-text-primary">
            Platform subscription billing
          </h1>
          {!canVerifyBilling ? (
            <Chip variant="caption" color="soft">
              Read-only
            </Chip>
          ) : null}
        </div>
        <TabList aria-label="Platform billing sections">
          <Tab id="queue">Verification queue</Tab>
          <Tab id="qrs">HangBong QR accounts</Tab>
          <Tab id="revenue">Revenue & plans</Tab>
        </TabList>
      </div>

      <TabPanel id="queue">
        <VerificationQueueTab
          submissions={submissions}
          selected={selectedSubmission}
          onSelect={(id) => setSelectedSubmissionId(id)}
          filter={queueFilter}
          onFilterChange={setQueueFilter}
          loading={submissionsQuery.loading}
          switching={submissionsQuery.isPlaceholderData}
          refreshing={submissionsQuery.refreshing}
          hasMore={submissionsQuery.hasMore}
          loadingMore={submissionsQuery.loadingMore}
          onRefresh={() => void submissionsQuery.refresh()}
          onLoadMore={() => void submissionsQuery.loadMore()}
          canVerify={canVerifyBilling}
          onReviewed={invalidateAdminBilling}
        />
      </TabPanel>

      <TabPanel id="qrs">
        <PlatformQrsTab
          accounts={qrsQuery.data ?? []}
          loading={qrsQuery.loading}
          canWrite={canWritePlatformQr}
          onChanged={invalidateAdminBilling}
        />
      </TabPanel>

      <TabPanel id="revenue">
        <RevenueAndPlansTab
          revenue={revenueQuery.data ?? null}
          revenueLoading={revenueQuery.loading}
          revenueSwitching={revenueQuery.isPlaceholderData}
          plans={plansQuery.data ?? []}
          plansLoading={plansQuery.loading}
          from={revFrom}
          to={revTo}
          onFromChange={setRevFrom}
          onToChange={setRevTo}
          canWritePlans={canWritePlatformQr}
          onChanged={invalidateAdminBilling}
        />
      </TabPanel>
    </Tabs>
  )
}

function VerificationQueueTab({
  submissions,
  selected,
  onSelect,
  filter,
  onFilterChange,
  loading,
  switching,
  refreshing,
  hasMore,
  loadingMore,
  onRefresh,
  onLoadMore,
  canVerify,
  onReviewed,
}: {
  submissions: readonly SubscriptionPaymentSubmissionDto[]
  selected: SubscriptionPaymentSubmissionDto | null
  onSelect: (id: string) => void
  filter: QueueStatusFilter
  onFilterChange: (next: QueueStatusFilter) => void
  loading: boolean
  switching: boolean
  refreshing: boolean
  hasMore: boolean
  loadingMore: boolean
  onRefresh: () => void
  onLoadMore: () => void
  canVerify: boolean
  onReviewed: () => Promise<void>
}) {
  const [formState, setFormState] = React.useState<{
    submissionId: string | null
    bankStatementRef: string
    reviewNote: string
    reviewError: string | null
  }>({
    submissionId: selected?.id ?? null,
    bankStatementRef: "",
    reviewNote: "",
    reviewError: null,
  })
  const isCurrentSubmission = formState.submissionId === (selected?.id ?? null)
  const bankStatementRef = isCurrentSubmission ? formState.bankStatementRef : ""
  const reviewNote = isCurrentSubmission ? formState.reviewNote : ""
  const reviewError = isCurrentSubmission ? formState.reviewError : null
  const [submitting, setSubmitting] = React.useState<
    "approved" | "rejected" | null
  >(null)
  const approveButtonRef = React.useRef<HTMLButtonElement | null>(null)
  const reviewNoteRef = React.useRef<HTMLTextAreaElement | null>(null)

  React.useEffect(() => {
    if (submissions.length === 0) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isEditableElement(event.target)
      ) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === "j" || key === "k") {
        event.preventDefault()
        const currentIndex = submissions.findIndex(
          (item) => item.id === selected?.id
        )
        const baseIndex = currentIndex >= 0 ? currentIndex : 0
        const nextIndex =
          key === "j"
            ? Math.min(submissions.length - 1, baseIndex + 1)
            : Math.max(0, baseIndex - 1)
        const target = submissions[nextIndex]
        if (target && target.id !== selected?.id) {
          onSelect(target.id)
        }
        return
      }
      if (key === "a" && selected?.status === "pending" && canVerify) {
        event.preventDefault()
        approveButtonRef.current?.focus()
        return
      }
      if (key === "r" && selected?.status === "pending" && canVerify) {
        event.preventDefault()
        reviewNoteRef.current?.focus()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [canVerify, onSelect, selected?.id, selected?.status, submissions])

  const setBankStatementRef = (value: string) =>
    setFormState((prev) => ({
      submissionId: selected?.id ?? null,
      bankStatementRef: value,
      reviewNote:
        prev.submissionId === (selected?.id ?? null) ? prev.reviewNote : "",
      reviewError:
        prev.submissionId === (selected?.id ?? null) ? prev.reviewError : null,
    }))

  const setReviewNote = (value: string) =>
    setFormState((prev) => ({
      submissionId: selected?.id ?? null,
      bankStatementRef:
        prev.submissionId === (selected?.id ?? null)
          ? prev.bankStatementRef
          : "",
      reviewNote: value,
      reviewError:
        prev.submissionId === (selected?.id ?? null) ? prev.reviewError : null,
    }))

  const setReviewError = (value: string | null) =>
    setFormState((prev) => ({
      submissionId: selected?.id ?? null,
      bankStatementRef:
        prev.submissionId === (selected?.id ?? null)
          ? prev.bankStatementRef
          : "",
      reviewNote:
        prev.submissionId === (selected?.id ?? null) ? prev.reviewNote : "",
      reviewError: value,
    }))

  const handleReview = async (decision: "approved" | "rejected") => {
    if (!selected || !canVerify || submitting) return
    if (decision === "rejected" && reviewNote.trim().length < 3) {
      setReviewError("Enter a rejection reason (at least 3 characters).")
      return
    }
    setReviewError(null)
    setSubmitting(decision)
    try {
      const res = await runServerAction(() =>
        reviewAdminBillingSubmission(selected.id, {
          decision,
          bankStatementRef:
            decision === "approved"
              ? bankStatementRef.trim() || undefined
              : undefined,
          reviewNote: reviewNote.trim() || undefined,
        })
      )
      if (!res.ok) {
        setReviewError(res.message)
        return
      }
      toast.success(
        decision === "approved"
          ? "Subscription payment approved and plan activated"
          : "Subscription payment rejected"
      )
      await onReviewed()
    } finally {
      setSubmitting(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          aria-label="Filter submissions by status"
          selectedKeys={[filter]}
          onSelectionChange={(keys) => {
            const [next] = keys
            if (next != null)
              ((next) => onFilterChange(next as QueueStatusFilter))(
                String(next)
              )
          }}
        >
          <SegmentedControlItem id="pending">Pending</SegmentedControlItem>
          <SegmentedControlItem id="approved">Approved</SegmentedControlItem>
          <SegmentedControlItem id="rejected">Rejected</SegmentedControlItem>
          <SegmentedControlItem id="all">All</SegmentedControlItem>
        </SegmentedControl>

        <div className="flex items-center gap-3">
          {submissions.length > 0 ? (
            <div className="hidden items-center gap-2 text-caption-1-regular text-text-tertiary lg:flex">
              <span className="inline-flex items-center gap-1">
                <Kbd>J</Kbd>
                <Kbd>K</Kbd>
                <span>Select</span>
              </span>
              {canVerify ? (
                <>
                  <span className="inline-flex items-center gap-1">
                    <Kbd>A</Kbd>
                    <span>Approve</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Kbd>R</Kbd>
                    <span>Reject</span>
                  </span>
                </>
              ) : null}
            </div>
          ) : null}
          <LoadingButton
            variant="secondary"
            size="small"
            leadingIcon={RiRefreshLine}
            isLoading={refreshing}
            type="button"
            onClick={onRefresh}
          >
            Refresh
          </LoadingButton>
        </div>
      </div>

      {loading ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading subscription submissions"
          className="grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]"
        >
          <div className="divide-y divide-separator-border rounded-3xl border border-border-button-default bg-background-full">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="flex flex-col gap-1.5 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "136px" }}
                  />
                  <Skeleton
                    className="shrink-0 rounded-full"
                    style={{ width: "76px", height: "18px" }}
                  />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "112px" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5 w-auto"
                    style={{ width: "56px" }}
                  />
                </div>
                <Skeleton
                  shape="text"
                  className="h-3.5"
                  style={{ width: "160px" }}
                />
              </div>
            ))}
          </div>
          <div className="flex min-w-0 flex-col gap-5 rounded-3xl border border-border-button-default bg-background-full p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Skeleton
                  shape="text"
                  className="h-3.5"
                  style={{ width: "180px" }}
                />
                <Skeleton
                  shape="text"
                  className="h-3.5"
                  style={{ width: "220px" }}
                />
              </div>
              <Skeleton
                shape="text"
                className="h-3.5 w-auto shrink-0"
                style={{ width: "76px" }}
              />
            </div>
            <Skeleton className="rounded-lg" style={{ height: "160px" }} />
            <div className="flex flex-wrap justify-end gap-2">
              <Skeleton
                className="rounded-md"
                style={{ width: "84px", height: "32px" }}
              />
              <Skeleton
                className="rounded-md"
                style={{ width: "104px", height: "32px" }}
              />
            </div>
          </div>
        </div>
      ) : submissions.length === 0 ? (
        <div className="rounded-3xl border border-border-button-default bg-background-full p-6">
          <EmptyState
            figure="no-usage"
            size="page"
            title="No subscription submissions"
            description="Merchant subscription bank transfers awaiting review appear here."
          />
        </div>
      ) : (
        <div
          aria-busy={switching}
          className={cx(
            "grid items-start gap-4 transition-opacity duration-150 ease-out motion-reduce:transition-none lg:grid-cols-[22rem_minmax(0,1fr)]",
            switching && "opacity-60"
          )}
        >
          <div className="flex min-w-0 flex-col gap-3">
            <div className="divide-y divide-separator-border rounded-3xl border border-border-button-default bg-background-full">
              {submissions.map((item) => {
                const isSelected = selected?.id === item.id
                const meta = SUBMISSION_STATUS_META[item.status]
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item.id)}
                    className={cx(
                      "flex w-full cursor-pointer flex-col gap-1.5 px-4 py-3 text-start transition-none focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none focus-visible:ring-inset",
                      isSelected
                        ? "bg-background-tertiary-default"
                        : "hover:bg-background-secondary-default"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-body-medium text-text-primary">
                        {item.storeName ?? item.storeId.slice(0, 8)}
                      </span>
                      <Chip variant="caption" color={chipColor(meta.type)}>
                        {meta.label}
                      </Chip>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-mono text-caption-1-regular text-text-secondary">
                        {item.invoiceNumber ?? item.transactionRef}
                      </span>
                      <span className="shrink-0 text-body-medium text-text-primary tabular-nums">
                        {formatMinor(
                          item.transferredAmountMinor,
                          item.currency
                        )}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-caption-1-regular text-text-tertiary">
                      <span className="truncate">
                        {item.planCode ?? "plan"} · {item.billingCycle ?? ""}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatDateTime(item.createdAt)}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>

            {hasMore ? (
              <LoadingButton
                variant="secondary"
                size="small"
                leadingIcon={RiRefreshLine}
                isLoading={loadingMore}
                type="button"
                onClick={onLoadMore}
              >
                Load more
              </LoadingButton>
            ) : null}
          </div>

          {selected ? (
            <div className="flex min-w-0 flex-col gap-5 rounded-3xl border border-border-button-default bg-background-full p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-headline-medium wrap-anywhere text-text-primary">
                      {selected.storeName ?? selected.storeId}
                    </h2>
                    <Chip
                      variant="caption"
                      color={chipColor(
                        SUBMISSION_STATUS_META[selected.status].type
                      )}
                    >
                      {SUBMISSION_STATUS_META[selected.status].label}
                    </Chip>
                    {selected.duplicateSlipCount > 0 ? (
                      <Chip
                        variant="caption"
                        color="yellow"
                      >{`Duplicate slip (${selected.duplicateSlipCount})`}</Chip>
                    ) : null}
                  </div>
                  <span className="text-body-2-regular wrap-anywhere text-text-secondary">
                    {selected.ownerEmail ?? selected.storeSlug ?? ""} · Invoice{" "}
                    <span className="font-mono">{selected.invoiceNumber}</span>
                  </span>
                </div>

                <div className="flex shrink-0 flex-col items-start gap-0.5 sm:items-end">
                  <span className="text-title-3-medium text-text-primary tabular-nums">
                    {formatMinor(
                      selected.transferredAmountMinor,
                      selected.currency
                    )}
                  </span>
                  {selected.invoiceAmountMinor !== undefined &&
                  selected.invoiceCurrency ? (
                    <Chip
                      variant="caption"
                      color={
                        selected.transferredAmountMinor ===
                          selected.invoiceAmountMinor &&
                        selected.currency === selected.invoiceCurrency
                          ? "lime"
                          : "rose"
                      }
                    >
                      {selected.transferredAmountMinor ===
                        selected.invoiceAmountMinor &&
                      selected.currency === selected.invoiceCurrency
                        ? "Exact invoice match"
                        : `Expected ${formatMinor(selected.invoiceAmountMinor, selected.invoiceCurrency)}`}
                    </Chip>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-3 rounded-xl bg-background-secondary-default p-3.5 text-body-2-regular sm:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-text-tertiary">Transaction ref</span>
                  <span className="font-mono wrap-anywhere text-text-primary">
                    {selected.transactionRef}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-text-tertiary">Sender bank</span>
                  <span className="wrap-anywhere text-text-primary">
                    {selected.senderBankName}
                    {selected.senderAccountName
                      ? ` · ${selected.senderAccountName}`
                      : ""}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-text-tertiary">Plan & cycle</span>
                  <span className="wrap-anywhere text-text-primary">
                    {selected.planCode ?? "—"} · {selected.billingCycle ?? "—"}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-text-tertiary">Submitted</span>
                  <span className="text-text-primary tabular-nums">
                    {formatDateTime(selected.createdAt)}
                  </span>
                </div>
              </div>

              {selected.hasSlipImage ? (
                <div className="flex flex-col gap-1.5">
                  <span className="text-body-2-medium text-text-secondary">
                    Private transfer slip
                  </span>
                  <div className="h-72 overflow-hidden rounded-lg bg-background-secondary-default ring-1 ring-border-button-default ring-inset">
                    <LightboxImage
                      src={`/api/admin/billing/submissions/${encodeURIComponent(selected.id)}/slip`}
                      alt={`Transfer slip for ${selected.invoiceNumber ?? selected.id}`}
                      width={520}
                      height={288}
                      buttonClassName="size-full"
                      className="size-full object-contain"
                    />
                  </div>
                </div>
              ) : (
                <div className="rounded-lg bg-background-secondary-default px-3.5 py-2.5 text-body-2-regular text-text-secondary">
                  No transfer screenshot attached — verify transaction reference
                  against HangBong bank statement.
                </div>
              )}

              {selected.status === "pending" && canVerify ? (
                <div className="flex flex-col gap-3 pt-1">
                  <Input
                    label="Bank statement reference (optional on approve)"
                    placeholder="Match ref from HangBong bank statement"
                    value={bankStatementRef}
                    onChange={(value) => setBankStatementRef(value)}
                    inputClassName="font-mono"
                  />
                  <Textarea
                    ref={reviewNoteRef}
                    label="Review note (required to reject)"
                    placeholder="Verified incoming ABA credit or explain rejection reason"
                    rows={2}
                    value={reviewNote}
                    onChange={(value) => setReviewNote(value)}
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {REJECTION_REASON_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setReviewNote(preset)
                          reviewNoteRef.current?.focus()
                        }}
                        className="cursor-pointer rounded-full focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                      >
                        <Chip variant="caption" color="soft">
                          {preset}
                        </Chip>
                      </button>
                    ))}
                  </div>
                  {reviewError ? (
                    <p className="text-body-2-regular text-text-error-primary">
                      {reviewError}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                    <LoadingButton
                      variant="danger"
                      size="small"
                      leadingIcon={RiCloseLine}
                      isLoading={submitting === "rejected"}
                      type="button"
                      disabled={Boolean(submitting)}
                      onClick={() => void handleReview("rejected")}
                    >
                      Reject submission
                    </LoadingButton>
                    <LoadingButton
                      size="small"
                      leadingIcon={RiCheckLine}
                      isLoading={submitting === "approved"}
                      ref={approveButtonRef}
                      type="button"
                      disabled={Boolean(submitting)}
                      onClick={() => void handleReview("approved")}
                    >
                      Approve & activate plan
                    </LoadingButton>
                  </div>
                </div>
              ) : selected.status !== "pending" ? (
                <div className="rounded-lg bg-background-secondary-default px-3.5 py-2.5 text-body-2-regular text-text-secondary">
                  Reviewed{" "}
                  {selected.reviewedAt
                    ? formatDateTime(selected.reviewedAt)
                    : ""}
                  {selected.bankStatementRef
                    ? ` · Statement ref ${selected.bankStatementRef}`
                    : ""}
                  {selected.reviewNote ? ` · ${selected.reviewNote}` : ""}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}

function PlatformQrsTab({
  accounts,
  loading,
  canWrite,
  onChanged,
}: {
  accounts: readonly PlatformQrAccountDto[]
  loading: boolean
  canWrite: boolean
  onChanged: () => Promise<void>
}) {
  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [editing, setEditing] = React.useState<PlatformQrAccountDto | null>(
    null
  )
  const [archiveTarget, setArchiveTarget] =
    React.useState<PlatformQrAccountDto | null>(null)
  const [archiving, setArchiving] = React.useState(false)
  const [busyId, setBusyId] = React.useState<string | null>(null)

  const handleSetDefault = async (account: PlatformQrAccountDto) => {
    if (!canWrite || busyId) return
    setBusyId(account.id)
    try {
      const res = await runServerAction(() =>
        patchAdminPlatformQrAccount(account.id, {
          isDefault: true,
          active: true,
        })
      )
      if (!res.ok) {
        toast.error(res.message)
        return
      }
      await onChanged()
      toast.success(`${account.bankName} (${account.currency}) set as default`)
    } finally {
      setBusyId(null)
    }
  }

  const handleToggleActive = async (
    account: PlatformQrAccountDto,
    active: boolean
  ) => {
    if (!canWrite || busyId) return
    setBusyId(account.id)
    try {
      const res = await runServerAction(() =>
        patchAdminPlatformQrAccount(account.id, { active })
      )
      if (!res.ok) {
        toast.error(res.message)
        return
      }
      await onChanged()
      toast.success(active ? "HangBong QR enabled" : "HangBong QR paused")
    } finally {
      setBusyId(null)
    }
  }

  const handleArchive = async () => {
    if (!archiveTarget || archiving) return
    setArchiving(true)
    try {
      const res = await runServerAction(() =>
        deleteAdminPlatformQrAccount(archiveTarget.id)
      )
      if (!res.ok) {
        toast.error(res.message)
        return
      }
      await onChanged()
      toast.success(`${archiveTarget.bankName} QR archived`)
      setArchiveTarget(null)
    } finally {
      setArchiving(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-body-regular text-text-secondary">
          HangBong bank QR codes shown exclusively on merchant subscription
          invoices.
        </span>
        {canWrite ? (
          <Button
            size="small"
            leadingIcon={RiAddLine}
            type="button"
            onClick={() => {
              setEditing(null)
              setDialogOpen(true)
            }}
          >
            Add HangBong QR
          </Button>
        ) : null}
      </div>

      {loading ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading platform QR accounts"
          className="divide-y divide-separator-border rounded-3xl border border-border-button-default bg-background-full"
        >
          {Array.from({ length: 2 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-3 p-4">
              <Skeleton
                className="rounded-lg"
                style={{ width: "64px", height: "64px" }}
              />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton style={{ width: "180px", height: "16px" }} />
                <Skeleton style={{ width: "240px", height: "14px" }} />
              </div>
            </div>
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <div className="rounded-3xl border border-border-button-default bg-background-full p-6">
          <EmptyState
            figure="drop-files"
            size="page"
            title="No HangBong QR accounts configured"
            description="Add a HangBong bank QR so merchants can pay subscription invoices via bank transfer."
          />
        </div>
      ) : (
        <div className="divide-y divide-separator-border rounded-3xl border border-border-button-default bg-background-full">
          {accounts.map((account) => {
            const safeUrl = toSafeMediaUrl(account.qrImageUrl)
            const isBusy = busyId === account.id
            return (
              <div
                key={account.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1.5 ring-1 ring-border-button-default ring-inset">
                    {safeUrl ? (
                      <LightboxImage
                        src={safeUrl}
                        alt={`HangBong ${account.bankName} QR`}
                        width={64}
                        height={64}
                        surface="light"
                        buttonClassName="size-full"
                        className="size-full object-contain"
                      />
                    ) : (
                      <RiQrCodeLine
                        aria-hidden="true"
                        className="size-6 text-black"
                      />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-body-medium text-text-primary">
                        {account.bankName}
                      </span>
                      <Chip variant="caption" color="soft">
                        {account.currency}
                      </Chip>
                      {account.isDefault ? (
                        <Chip variant="caption" color="blue">
                          Default
                        </Chip>
                      ) : null}
                      {!account.active ? (
                        <Chip variant="caption" color="yellow">
                          Paused
                        </Chip>
                      ) : null}
                    </div>
                    <span className="truncate text-body-2-regular text-text-secondary">
                      {account.accountName}
                      {account.accountNumberMasked
                        ? ` · ${account.accountNumberMasked}`
                        : ""}
                    </span>
                    {account.instructions ? (
                      <span className="line-clamp-1 text-caption-1-regular text-text-tertiary">
                        {account.instructions}
                      </span>
                    ) : null}
                  </div>
                </div>

                {canWrite ? (
                  <div className="flex items-center gap-3 sm:shrink-0">
                    <Switch
                      aria-label={`Toggle ${account.bankName} ${account.currency}`}
                      isSelected={account.active}
                      onChange={(checked) =>
                        void handleToggleActive(account, checked)
                      }
                      isDisabled={Boolean(busyId)}
                    />
                    <ActionMenu
                      aria-label={`Actions for ${account.bankName} ${account.currency} QR`}
                      trigger={
                        <IconButton
                          icon={RiMoreLine}
                          isLoading={isBusy}
                          type="button"
                          disabled={Boolean(busyId)}
                          aria-label={`Actions for ${account.bankName} ${account.currency} QR`}
                        />
                      }
                    >
                      {!account.isDefault ? (
                        <ActionMenuItem
                          icon={RiStarLine}
                          onAction={() => void handleSetDefault(account)}
                        >
                          Set as default
                        </ActionMenuItem>
                      ) : null}
                      <ActionMenuItem
                        icon={RiPencilLine}
                        onAction={() => {
                          setEditing(account)
                          setDialogOpen(true)
                        }}
                      >
                        Edit
                      </ActionMenuItem>
                      <ActionMenuSeparator />
                      <ActionMenuItem
                        icon={RiDeleteBinLine}
                        variant="danger"
                        onAction={() => setArchiveTarget(account)}
                      >
                        Archive
                      </ActionMenuItem>
                    </ActionMenu>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      )}

      <PlatformQrEditorDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        account={editing}
        onSaved={async () => {
          await onChanged()
          setDialogOpen(false)
        }}
      />

      <ConfirmModal
        variant="danger"
        isOpen={Boolean(archiveTarget)}
        onOpenChange={(open) => {
          if (!open && !archiving) setArchiveTarget(null)
        }}
        title="Archive HangBong QR account"
        description={
          archiveTarget
            ? `Archive ${archiveTarget.bankName} (${archiveTarget.accountName})? Existing invoices keep their snapshot.`
            : ""
        }
        confirmLabel="Archive QR"
        isLoading={archiving}
        onConfirm={handleArchive}
      />
    </div>
  )
}

function PlatformQrEditorDialog({
  open,
  onOpenChange,
  account,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  account: PlatformQrAccountDto | null
  onSaved: () => Promise<void>
}) {
  const [saving, setSaving] = React.useState(false)
  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next && saving) return
        onOpenChange(next)
      }}
    >
      {open ? (
        <PlatformQrEditorForm
          key={account?.id ?? "new"}
          account={account}
          saving={saving}
          setSaving={setSaving}
          onClose={() => onOpenChange(false)}
          onSaved={onSaved}
        />
      ) : null}
    </Modal>
  )
}

function PlatformQrEditorForm({
  account,
  saving,
  setSaving,
  onClose,
  onSaved,
}: {
  account: PlatformQrAccountDto | null
  saving: boolean
  setSaving: React.Dispatch<React.SetStateAction<boolean>>
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [bankName, setBankName] = React.useState(account?.bankName ?? "")
  const [accountName, setAccountName] = React.useState(
    account?.accountName ?? "HangBong Co., Ltd."
  )
  const [accountNumberMasked, setAccountNumberMasked] = React.useState(
    account?.accountNumberMasked ?? ""
  )
  const [currency, setCurrency] = React.useState<Currency>(
    account?.currency ?? "USD"
  )
  const [qrImageUrl, setQrImageUrl] = React.useState(account?.qrImageUrl ?? "")
  const [instructions, setInstructions] = React.useState(
    account?.instructions ??
      "Include your HB-INV invoice number in the transfer remark."
  )
  const [isDefault, setIsDefault] = React.useState(account?.isDefault ?? false)
  const [uploading, setUploading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const fileRef = React.useRef<HTMLInputElement | null>(null)

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    if (!ACCEPTED_QR_TYPES.has(file.type)) {
      setError("Upload a PNG, JPEG, or WebP image.")
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("QR image must be 5 MB or smaller.")
      return
    }
    setError(null)
    setUploading(true)
    try {
      const base64 = await readFileBase64(file)
      const res = await runServerAction(() =>
        uploadAdminPlatformQrAccountImage({
          imageBase64: base64,
          contentType: file.type as
            | "image/png"
            | "image/jpeg"
            | "image/webp"
            | "image/gif"
            | "image/avif"
            | "image/heic"
            | "image/heif",
        })
      )
      if (!res.ok) {
        setError(res.message)
        return
      }
      setQrImageUrl(res.data.url)
      toast.success("HangBong QR image uploaded")
    } catch {
      setError(
        "Could not read the image file. Choose another PNG, JPEG, or WebP image (up to 5 MB) and try again."
      )
    } finally {
      setUploading(false)
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving || uploading) return
    if (!bankName.trim() || !accountName.trim() || !qrImageUrl.trim()) {
      setError("Provide bank name, account name, and QR image.")
      return
    }
    setError(null)
    setSaving(true)
    try {
      const payload = {
        bankName: bankName.trim(),
        accountName: accountName.trim(),
        accountNumberMasked: accountNumberMasked.trim() || null,
        currency,
        qrImageUrl: qrImageUrl.trim(),
        instructions: instructions.trim(),
        isDefault,
      }
      const res = await runServerAction(() =>
        account
          ? patchAdminPlatformQrAccount(account.id, payload)
          : createAdminPlatformQrAccount(payload)
      )
      if (!res.ok) {
        setError(res.message)
        return
      }
      toast.success(account ? "HangBong QR updated" : "HangBong QR created")
      await onSaved()
    } finally {
      setSaving(false)
    }
  }

  const safePreview = toSafeMediaUrl(qrImageUrl)

  return (
    <>
      <ModalHeader
        title={account ? "Edit HangBong QR account" : "Add HangBong QR account"}
        description="Used strictly for HangBong platform subscription billing — never for merchant store orders."
      />

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <ModalBody className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-2 ring-1 ring-border-button-default ring-inset">
              {safePreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={safePreview}
                  alt="HangBong QR preview"
                  className="block size-full object-contain"
                />
              ) : (
                <RiQrCodeLine
                  aria-hidden="true"
                  className="size-8 text-black"
                />
              )}
            </div>
            <div className="flex flex-col gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(event) => void handleFileChange(event)}
              />
              <LoadingButton
                variant="secondary"
                size="small"
                leadingIcon={RiUpload2Line}
                isLoading={uploading}
                type="button"
                disabled={saving || uploading}
                onClick={() => fileRef.current?.click()}
              >
                {qrImageUrl ? "Replace QR image" : "Upload QR image"}
              </LoadingButton>
              <span className="text-caption-1-regular text-text-tertiary">
                PNG, JPEG, or WebP up to 5 MB.
              </span>
            </div>
          </div>

          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Input
              label="Bank name"
              placeholder="ABA Bank"
              value={bankName}
              isRequired
              onChange={(value) => setBankName(value)}
            />
            <Input
              label="Account name"
              placeholder="HANGBONG CO., LTD."
              value={accountName}
              isRequired
              onChange={(value) => setAccountName(value)}
            />
          </div>

          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Input
              label="Masked account number (optional)"
              placeholder="*** 001 234"
              value={accountNumberMasked}
              onChange={(value) => setAccountNumberMasked(value)}
            />
            <div className="flex flex-col gap-1.5">
              <span className="text-body-2-medium text-text-secondary">
                Currency
              </span>
              <Select
                aria-label={`${
                  currency === "KHR" ? "KHR (៛)" : "USD ($)"
                } — platform QR currency`}
                selectedKey={currency}
                onSelectionChange={(key) => {
                  const next = String(key)
                  setCurrency(next as Currency)
                }}
              >
                <SelectItem id="USD">USD ($)</SelectItem>
                <SelectItem id="KHR">KHR (៛)</SelectItem>
              </Select>
            </div>
          </div>

          <Textarea
            label="Instructions"
            rows={2}
            value={instructions}
            onChange={(value) => setInstructions(value)}
          />

          <div className="flex items-center justify-between gap-3 rounded-lg bg-background-secondary-default px-3 py-2.5">
            <span className="text-body-medium text-text-primary">
              Default for {currency} invoices
            </span>
            <Switch
              aria-label={`Default HangBong QR for ${currency}`}
              isSelected={isDefault}
              onChange={setIsDefault}
            />
          </div>

          {error ? (
            <p className="text-body-2-regular text-text-error-primary">
              {error}
            </p>
          ) : null}
        </ModalBody>

        <ModalFooter>
          <Button
            variant="secondary"
            size="small"
            type="button"
            disabled={saving || uploading}
            onClick={onClose}
          >
            Cancel
          </Button>
          <LoadingButton
            size="small"
            leadingIcon={RiQrCodeLine}
            isLoading={saving}
            type="submit"
            disabled={saving || uploading}
          >
            {account ? "Save changes" : "Save HangBong QR"}
          </LoadingButton>
        </ModalFooter>
      </form>
    </>
  )
}

function RevenueAndPlansTab({
  revenue,
  revenueLoading,
  revenueSwitching,
  plans,
  plansLoading,
  from,
  to,
  onFromChange,
  onToChange,
  canWritePlans,
  onChanged,
}: {
  revenue: PlatformRevenueResponse | null
  revenueLoading: boolean
  revenueSwitching: boolean
  plans: readonly SubscriptionPlanDto[]
  plansLoading: boolean
  from: string
  to: string
  onFromChange: (value: string) => void
  onToChange: (value: string) => void
  canWritePlans: boolean
  onChanged: () => Promise<void>
}) {
  const [editingPlan, setEditingPlan] =
    React.useState<SubscriptionPlanDto | null>(null)
  const exportHref = React.useMemo(() => {
    const params = new URLSearchParams()
    if (from) params.set("from", from)
    if (to) params.set("to", to)
    const qs = params.toString()
    return `/api/admin/billing/export${qs ? `?${qs}` : ""}`
  }, [from, to])

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <Input
            type="date"
            label="From"
            value={from}
            className="w-40"
            onChange={(value) => onFromChange(value)}
          />
          <Input
            type="date"
            label="To"
            value={to}
            className="w-40"
            onChange={(value) => onToChange(value)}
          />
        </div>
        <ButtonLink
          variant="secondary"
          size="small"
          leadingIcon={RiDownloadLine}
          href={exportHref}
          download
        >
          Export CSV
        </ButtonLink>
      </div>

      {revenueLoading ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading platform revenue"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col gap-1 rounded-3xl border border-border-button-default bg-background-full p-5"
            >
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "128px" }}
              />
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "96px" }}
              />
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "112px" }}
              />
            </div>
          ))}
        </div>
      ) : revenue ? (
        <div
          aria-busy={revenueSwitching}
          className={cx(
            "grid gap-4 transition-opacity duration-150 ease-out motion-reduce:transition-none sm:grid-cols-2 lg:grid-cols-4",
            revenueSwitching && "opacity-60"
          )}
        >
          <div className="flex flex-col gap-1 rounded-3xl border border-border-button-default bg-background-full p-5">
            <span className="text-body-2-medium text-text-secondary">
              Subscription revenue (USD)
            </span>
            <span className="text-title-1-medium text-text-primary tabular-nums">
              {formatMinor(revenue.totalsByCurrency.USD.collectedMinor, "USD")}
            </span>
            <span className="text-caption-1-regular text-text-tertiary tabular-nums">
              {revenue.totalsByCurrency.USD.invoiceCount} paid invoices
            </span>
          </div>

          <div className="flex flex-col gap-1 rounded-3xl border border-border-button-default bg-background-full p-5">
            <span className="text-body-2-medium text-text-secondary">
              Subscription revenue (KHR)
            </span>
            <span className="text-title-1-medium text-text-primary tabular-nums">
              {formatMinor(revenue.totalsByCurrency.KHR.collectedMinor, "KHR")}
            </span>
            <span className="text-caption-1-regular text-text-tertiary tabular-nums">
              {revenue.totalsByCurrency.KHR.invoiceCount} paid invoices
            </span>
          </div>

          <div className="flex flex-col gap-1 rounded-3xl border border-border-button-default bg-background-full p-5">
            <span className="text-body-2-medium text-text-secondary">
              Estimated MRR (USD)
            </span>
            <span className="text-title-1-medium text-text-primary tabular-nums">
              {formatMinor(revenue.mrrEstimatedUsdMinor, "USD")}
            </span>
            <span className="text-caption-1-regular text-text-tertiary tabular-nums">
              Starter {revenue.activeSubscriptionsByPlan.starter} · Growth{" "}
              {revenue.activeSubscriptionsByPlan.growth} · Pro{" "}
              {revenue.activeSubscriptionsByPlan.pro}
            </span>
          </div>

          <div className="flex flex-col gap-1 rounded-3xl border border-border-button-default bg-background-full p-5">
            <span className="text-body-2-medium text-text-secondary">
              Attention required
            </span>
            <span className="text-title-1-medium text-text-primary tabular-nums">
              {revenue.pendingSubmissionsCount}
            </span>
            <span className="text-caption-1-regular text-text-tertiary tabular-nums">
              Pending review · {revenue.expiringSoonCount} expiring in 7d
            </span>
          </div>
        </div>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-headline-medium text-text-primary">
          Subscription plans & limits
        </h2>
        {plansLoading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading subscription plans"
            className="divide-y divide-separator-border overflow-hidden rounded-3xl border border-border-button-default bg-background-full"
          >
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="flex flex-col gap-1">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "112px" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "72px" }}
                  />
                </div>
                <div className="flex items-center gap-4">
                  <Skeleton
                    shape="text"
                    className="h-3.5 w-auto"
                    style={{ width: "64px" }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5 w-auto"
                    style={{ width: "64px" }}
                  />
                  <Skeleton
                    className="rounded-md"
                    style={{ width: "52px", height: "24px" }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="flex flex-col divide-y divide-separator-border overflow-hidden rounded-3xl border border-border-button-default bg-background-full sm:hidden">
              {plans.map((plan) => (
                <div
                  key={plan.code}
                  className="flex flex-col gap-2.5 px-4 py-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col">
                      <span className="text-body-medium wrap-anywhere text-text-primary">
                        {plan.name}
                      </span>
                      <span className="font-mono text-caption-1-regular wrap-anywhere text-text-tertiary">
                        {plan.code}
                      </span>
                    </div>
                    {canWritePlans ? (
                      <Button
                        variant="secondary"
                        size="xs"
                        leadingIcon={RiPencilLine}
                        type="button"
                        onClick={() => setEditingPlan(plan)}
                      >
                        Edit
                      </Button>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-2-regular text-text-secondary tabular-nums">
                    <span>
                      Monthly:{" "}
                      <span className="text-body-2-medium text-text-primary">
                        {formatMinor(plan.monthlyPriceUsdMinor, "USD")}
                      </span>
                    </span>
                    <span>
                      Yearly:{" "}
                      <span className="text-body-2-medium text-text-primary">
                        {formatMinor(plan.yearlyPriceUsdMinor, "USD")}
                      </span>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-body-2-regular text-text-secondary tabular-nums">
                    <span>
                      {plan.maxProducts} prod · {plan.maxStaff} staff ·{" "}
                      {plan.maxStores} stores
                    </span>
                    <span>
                      {plan.khqrTier}
                      {plan.walletEnabled ? " · wallet" : ""}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-label="Subscription plans table"
              className="hidden overflow-x-auto rounded-3xl border border-border-button-default bg-background-full focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none sm:block"
            >
              <Table
                aria-label="Subscription plans table"
                className="w-full min-w-160 table-fixed"
              >
                <TableHeader>
                  <TableColumn isRowHeader className="w-36">
                    Plan
                  </TableColumn>
                  <TableColumn className="w-28 text-end">Monthly</TableColumn>
                  <TableColumn className="w-28 text-end">Yearly</TableColumn>
                  <TableColumn className="w-36">Quotas</TableColumn>
                  <TableColumn className="w-32">Capabilities</TableColumn>
                  <TableColumn className="w-24 text-end">Edit</TableColumn>
                </TableHeader>
                <TableBody>
                  {plans.map((plan) => (
                    <TableRow
                      key={plan.code}
                      id={plan.code}
                      className="cursor-pointer hover:bg-background-secondary-default"
                    >
                      <TableCell>
                        <div className="flex min-w-0 flex-col">
                          <span className="block truncate text-body-medium text-text-primary">
                            {plan.name}
                          </span>
                          <span className="block truncate font-mono text-caption-1-regular text-text-tertiary">
                            {plan.code}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-end tabular-nums">
                        {formatMinor(plan.monthlyPriceUsdMinor, "USD")}
                      </TableCell>
                      <TableCell className="text-end tabular-nums">
                        {formatMinor(plan.yearlyPriceUsdMinor, "USD")}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        <span className="block whitespace-normal">
                          {plan.maxProducts} prod · {plan.maxStaff} staff ·{" "}
                          {plan.maxStores} stores
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="block truncate">
                          {plan.khqrTier}
                          {plan.walletEnabled ? " · wallet" : ""}
                        </span>
                      </TableCell>
                      <TableCell className="text-end">
                        {canWritePlans ? (
                          <Button
                            variant="secondary"
                            size="xs"
                            leadingIcon={RiPencilLine}
                            type="button"
                            onClick={() => setEditingPlan(plan)}
                          >
                            Edit
                          </Button>
                        ) : (
                          <span className="text-caption-1-regular text-text-tertiary">
                            —
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </section>

      <PlanEditorDialog
        plan={editingPlan}
        onClose={() => setEditingPlan(null)}
        onSaved={async () => {
          setEditingPlan(null)
          await onChanged()
        }}
      />
    </div>
  )
}

function PlanEditorDialog({
  plan,
  onClose,
  onSaved,
}: {
  plan: SubscriptionPlanDto | null
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [saving, setSaving] = React.useState(false)
  return (
    <Modal
      isOpen={Boolean(plan)}
      onOpenChange={(next) => {
        if (!next && !saving) onClose()
      }}
    >
      {plan ? (
        <PlanEditorForm
          key={plan.code}
          plan={plan}
          saving={saving}
          setSaving={setSaving}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </Modal>
  )
}

function PlanEditorForm({
  plan,
  saving,
  setSaving,
  onClose,
  onSaved,
}: {
  plan: SubscriptionPlanDto
  saving: boolean
  setSaving: React.Dispatch<React.SetStateAction<boolean>>
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [name, setName] = React.useState(plan.name)
  const [monthlyUsd, setMonthlyUsd] = React.useState(
    (plan.monthlyPriceUsdMinor / 100).toFixed(2)
  )
  const [yearlyUsd, setYearlyUsd] = React.useState(
    (plan.yearlyPriceUsdMinor / 100).toFixed(2)
  )
  const [maxProducts, setMaxProducts] = React.useState(String(plan.maxProducts))
  const [maxStaff, setMaxStaff] = React.useState(String(plan.maxStaff))
  const [khqrTier, setKhqrTier] = React.useState<"tier1" | "tier2">(
    plan.khqrTier
  )
  const [walletEnabled, setWalletEnabled] = React.useState(plan.walletEnabled)
  const [error, setError] = React.useState<string | null>(null)

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving) return
    const mMinor = Math.round(Number.parseFloat(monthlyUsd) * 100)
    const yMinor = Math.round(Number.parseFloat(yearlyUsd) * 100)
    const prodLimit = Number.parseInt(maxProducts, 10)
    const staffLimit = Number.parseInt(maxStaff, 10)
    if (
      !Number.isFinite(mMinor) ||
      mMinor < 0 ||
      !Number.isFinite(yMinor) ||
      yMinor < 0 ||
      !Number.isFinite(prodLimit) ||
      prodLimit < 1 ||
      !Number.isFinite(staffLimit) ||
      staffLimit < 1
    ) {
      setError("Enter valid non-negative prices and positive quota limits.")
      return
    }
    setError(null)
    setSaving(true)
    try {
      const res = await runServerAction(() =>
        patchAdminSubscriptionPlan(plan.code, {
          name: name.trim() || plan.name,
          monthlyPriceUsdMinor: mMinor,
          yearlyPriceUsdMinor: yMinor,
          maxProducts: prodLimit,
          maxStaff: staffLimit,
          khqrTier,
          walletEnabled,
        })
      )
      if (!res.ok) {
        setError(res.message)
        return
      }
      toast.success(`${plan.name} plan updated`)
      await onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <ModalHeader
        title={<>Edit {plan.name} plan</>}
        description="Changes apply to newly created invoices and plan activations."
      />

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <ModalBody className="flex flex-col gap-3">
          <Input
            label="Plan display name"
            value={name}
            isRequired
            onChange={(value) => setName(value)}
          />
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <NumberInput
              label="Monthly price (USD)"
              min="0"
              step="0.01"
              value={monthlyUsd}
              onChange={(value) => setMonthlyUsd(value)}
              inputClassName="font-mono tabular-nums"
            />
            <NumberInput
              label="Yearly price (USD)"
              min="0"
              step="0.01"
              value={yearlyUsd}
              onChange={(value) => setYearlyUsd(value)}
              inputClassName="font-mono tabular-nums"
            />
          </div>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <NumberInput
              label="Max products"
              min="1"
              value={maxProducts}
              onChange={(value) => setMaxProducts(value)}
              inputClassName="font-mono tabular-nums"
            />
            <NumberInput
              label="Max staff"
              min="1"
              value={maxStaff}
              onChange={(value) => setMaxStaff(value)}
              inputClassName="font-mono tabular-nums"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-body-2-medium text-text-secondary">
              KHQR tier
            </span>
            <Select
              aria-label={`${
                khqrTier === "tier2"
                  ? "Tier 2 (Automated Bakong)"
                  : "Tier 1 (Standard / Manual QR)"
              } — KHQR tier`}
              selectedKey={khqrTier}
              onSelectionChange={(key) => {
                const next = String(key)
                setKhqrTier(next as "tier1" | "tier2")
              }}
            >
              <SelectItem id="tier1">Tier 1 (Standard / Manual QR)</SelectItem>
              <SelectItem id="tier2">Tier 2 (Automated Bakong)</SelectItem>
            </Select>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg bg-background-secondary-default px-3 py-2.5">
            <span className="text-body-medium text-text-primary">
              Customer wallet enabled
            </span>
            <Switch
              aria-label="Customer wallet enabled"
              isSelected={walletEnabled}
              onChange={setWalletEnabled}
            />
          </div>
          {error ? (
            <p className="text-body-2-regular text-text-error-primary">
              {error}
            </p>
          ) : null}
        </ModalBody>

        <ModalFooter>
          <Button
            variant="secondary"
            size="small"
            type="button"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </Button>
          <LoadingButton
            size="small"
            leadingIcon={RiCheckLine}
            isLoading={saving}
            type="submit"
            disabled={saving}
          >
            Save plan
          </LoadingButton>
        </ModalFooter>
      </form>
    </>
  )
}
