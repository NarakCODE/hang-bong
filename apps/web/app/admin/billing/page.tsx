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
  EllipsisIcon,
  QrCodeIcon,
  UploadIcon
} from "lucide-react"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Card } from "@workspace/ui/components/ui/card"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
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
import { Kbd } from "@workspace/ui/components/ui/kbd"
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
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
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, DownloadIcon, EditIcon, Add01Icon, RepeatIcon, Cancel01Icon } from "@hugeicons/core-free-icons";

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
  { label: string; type: BadgeType }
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
  const { adminRole } = useAdmin()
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
    status: queueFilter === "all" ? undefined : queueFilter,
    limit: 50,
  })
  const qrsQuery = useAdminPlatformQrs({ enabled: activeTab === "qrs" })
  const plansQuery = useAdminSubscriptionPlans({
    enabled: activeTab === "revenue",
  })
  const revenueQuery = useAdminPlatformRevenue({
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
    <Tabs.Root
      value={activeTab}
      onValueChange={(next) => setActiveTab(next as BillingTab)}
      className="flex flex-1 flex-col gap-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h1 className="text-title-mini-medium text-text-primary">
            Platform subscription billing
          </h1>
          {!canVerifyBilling ? (
            <Badge title="Read-only" type="gray" size="small" />
          ) : null}
        </div>
        <Tabs.List
          aria-label="Platform billing sections"
          className="border-b border-fill-quaternary"
        >
          <Tabs.Trigger value="queue" className="h-9">
            Verification queue
          </Tabs.Trigger>
          <Tabs.Trigger value="qrs" className="h-9">
            HangBong QR accounts
          </Tabs.Trigger>
          <Tabs.Trigger value="revenue" className="h-9">
            Revenue & plans
          </Tabs.Trigger>
        </Tabs.List>
      </div>

      <Tabs.Content value="queue" className="mt-0">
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
      </Tabs.Content>

      <Tabs.Content value="qrs" className="mt-0">
        <PlatformQrsTab
          accounts={qrsQuery.data ?? []}
          loading={qrsQuery.loading}
          canWrite={canWritePlatformQr}
          onChanged={invalidateAdminBilling}
        />
      </Tabs.Content>

      <Tabs.Content value="revenue" className="mt-0">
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
      </Tabs.Content>
    </Tabs.Root>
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
      toast.success({
        heading:
          decision === "approved"
            ? "Subscription payment approved and plan activated"
            : "Subscription payment rejected",
      })
      await onReviewed()
    } finally {
      setSubmitting(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedToggleGroup.Root
          value={filter}
          onValueChange={(next) => onFilterChange(next as QueueStatusFilter)}
          aria-label="Filter submissions by status"
        >
          <SegmentedToggleGroup.Item value="pending">
            Pending
          </SegmentedToggleGroup.Item>
          <SegmentedToggleGroup.Item value="approved">
            Approved
          </SegmentedToggleGroup.Item>
          <SegmentedToggleGroup.Item value="rejected">
            Rejected
          </SegmentedToggleGroup.Item>
          <SegmentedToggleGroup.Item value="all">
            All
          </SegmentedToggleGroup.Item>
        </SegmentedToggleGroup.Root>

        <div className="flex items-center gap-3">
          {submissions.length > 0 ? (
            <div className="hidden items-center gap-2 text-body-micro-regular text-text-tertiary lg:flex">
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
          <Button
            type="button"
            mode="ghost"
            size="small"
            iconStart={<HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />}
            loading={{ isLoading: refreshing }}
            onClick={onRefresh}
          >
            Refresh
          </Button>
        </div>
      </div>

      {loading ? (
        <SkeletonGroup
          label="Loading subscription submissions"
          className="grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]"
        >
          <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="flex flex-col gap-1.5 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <SkeletonText variant="text-body-small-medium" width="136px" />
                  <Skeleton width="76px" height="18px" className="shrink-0 rounded-full" />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <SkeletonText variant="text-body-micro-regular" width="112px" />
                  <SkeletonText variant="text-body-small-medium" width="56px" className="w-auto" />
                </div>
                <SkeletonText variant="text-body-micro-regular" width="160px" />
              </div>
            ))}
          </div>
          <Card
            padding="md"
            className="flex min-w-0 flex-col gap-5 border border-border-gray bg-bg-primary shadow-none"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <SkeletonText variant="text-body-regular-medium" width="180px" />
                <SkeletonText variant="text-body-mini-regular" width="220px" />
              </div>
              <SkeletonText variant="text-title-mini-medium" width="76px" className="w-auto shrink-0" />
            </div>
            <Skeleton height="160px" className="rounded-lg" />
            <div className="flex flex-wrap justify-end gap-2">
              <Skeleton width="84px" height="32px" className="rounded-md" />
              <Skeleton width="104px" height="32px" className="rounded-md" />
            </div>
          </Card>
        </SkeletonGroup>
      ) : submissions.length === 0 ? (
        <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
          <EmptyState
            size="page"
            icon="receipt"
            title="No subscription submissions"
            description="Merchant subscription bank transfers awaiting review appear here."
          />
        </div>
      ) : (
        <div
          aria-busy={switching}
          className={cn(
            "grid items-start gap-4 transition-opacity duration-150 ease-out motion-reduce:transition-none lg:grid-cols-[22rem_minmax(0,1fr)]",
            switching && "opacity-60"
          )}
        >
          <div className="flex min-w-0 flex-col gap-3">
            <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary">
              {submissions.map((item) => {
                const isSelected = selected?.id === item.id
                const meta = SUBMISSION_STATUS_META[item.status]
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item.id)}
                    className={cn(
                      "flex w-full cursor-pointer flex-col gap-1.5 px-4 py-3 text-start transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      isSelected
                        ? "bg-brand-tint-hover"
                        : "hover:bg-brand-tint-subtle"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-body-small-medium text-text-primary">
                        {item.storeName ?? item.storeId.slice(0, 8)}
                      </span>
                      <Badge
                        title={meta.label}
                        type={meta.type}
                        size="micro"
                      />
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-mono text-body-micro-regular text-text-secondary">
                        {item.invoiceNumber ?? item.transactionRef}
                      </span>
                      <span className="shrink-0 text-body-small-medium text-text-primary tabular-nums">
                        {formatMinor(item.transferredAmountMinor, item.currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-body-micro-regular text-text-tertiary">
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
              <Button
                type="button"
                mode="secondary"
                size="small"
                iconStart={<HugeiconsIcon icon={RepeatIcon} strokeWidth={2} aria-hidden="true" />}
                loading={{ isLoading: loadingMore }}
                onClick={onLoadMore}
              >
                Load more
              </Button>
            ) : null}
          </div>

          {selected ? (
            <Card
              padding="md"
              className="flex min-w-0 flex-col gap-5 border border-border-gray bg-bg-primary shadow-none"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="wrap-anywhere text-body-regular-medium text-text-primary">
                      {selected.storeName ?? selected.storeId}
                    </h2>
                    <Badge
                      title={SUBMISSION_STATUS_META[selected.status].label}
                      type={SUBMISSION_STATUS_META[selected.status].type}
                      size="small"
                    />
                    {selected.duplicateSlipCount > 0 ? (
                      <Badge
                        title={`Duplicate slip (${selected.duplicateSlipCount})`}
                        type="amber"
                        size="small"
                      />
                    ) : null}
                  </div>
                  <span className="wrap-anywhere text-body-mini-regular text-text-secondary">
                    {selected.ownerEmail ?? selected.storeSlug ?? ""} · Invoice{" "}
                    <span className="font-mono">{selected.invoiceNumber}</span>
                  </span>
                </div>

                <div className="flex shrink-0 flex-col items-start gap-0.5 sm:items-end">
                  <span className="text-title-mini-medium text-text-primary tabular-nums">
                    {formatMinor(
                      selected.transferredAmountMinor,
                      selected.currency
                    )}
                  </span>
                  {selected.invoiceAmountMinor !== undefined &&
                  selected.invoiceCurrency ? (
                    <Badge
                      title={
                        selected.transferredAmountMinor ===
                          selected.invoiceAmountMinor &&
                        selected.currency === selected.invoiceCurrency
                          ? "Exact invoice match"
                          : `Expected ${formatMinor(selected.invoiceAmountMinor, selected.invoiceCurrency)}`
                      }
                      type={
                        selected.transferredAmountMinor ===
                          selected.invoiceAmountMinor &&
                        selected.currency === selected.invoiceCurrency
                          ? "green"
                          : "red"
                      }
                      size="micro"
                    />
                  ) : null}
                </div>
              </div>

              <div className="grid gap-3 rounded-xl bg-bg-secondary p-3.5 text-body-mini-regular sm:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-text-tertiary">Transaction ref</span>
                  <span className="wrap-anywhere font-mono text-text-primary">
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
                  <span className="text-body-mini-medium text-text-secondary">
                    Private transfer slip
                  </span>
                  <div className="h-72 overflow-hidden rounded-lg bg-bg-secondary ring-1 ring-inset ring-border">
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
                <div className="rounded-lg bg-bg-secondary px-3.5 py-2.5 text-body-mini-regular text-text-secondary">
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
                    onChange={(event) =>
                      setBankStatementRef(event.target.value)
                    }
                    inputClassName="font-mono"
                    reserveFeedbackSpace
                  />
                  <Textarea
                    ref={reviewNoteRef}
                    label="Review note (required to reject)"
                    placeholder="Verified incoming ABA credit or explain rejection reason"
                    rows={2}
                    value={reviewNote}
                    onChange={(event) => setReviewNote(event.target.value)}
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
                        className="cursor-pointer rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <Tag
                          className={cn(
                            "text-body-micro-medium transition-colors duration-150 ease-out motion-reduce:transition-none",
                            reviewNote.trim() === preset
                              ? "border border-transparent bg-fill-primary text-text-inverse"
                              : "border border-border-gray bg-control-bg text-text-secondary hover:bg-control-hover hover:text-text-primary"
                          )}
                        >
                          {preset}
                        </Tag>
                      </button>
                    ))}
                  </div>
                  {reviewError ? (
                    <p className="text-body-mini-regular text-red-emphasis">
                      {reviewError}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                    <Button
                      type="button"
                      mode="destructive"
                      size="small"
                      iconStart={<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />}
                      loading={{ isLoading: submitting === "rejected" }}
                      disabled={Boolean(submitting)}
                      onClick={() => void handleReview("rejected")}
                    >
                      Reject submission
                    </Button>
                    <Button
                      ref={approveButtonRef}
                      type="button"
                      mode="primary"
                      size="small"
                      iconStart={<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />}
                      loading={{ isLoading: submitting === "approved" }}
                      disabled={Boolean(submitting)}
                      onClick={() => void handleReview("approved")}
                    >
                      Approve & activate plan
                    </Button>
                  </div>
                </div>
              ) : selected.status !== "pending" ? (
                <div className="rounded-lg bg-bg-secondary px-3.5 py-2.5 text-body-mini-regular text-text-secondary">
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
            </Card>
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
  const [editing, setEditing] = React.useState<PlatformQrAccountDto | null>(null)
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
        toast.error({ heading: res.message })
        return
      }
      await onChanged()
      toast.success({
        heading: `${account.bankName} (${account.currency}) set as default`,
      })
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
        toast.error({ heading: res.message })
        return
      }
      await onChanged()
      toast.success({
        heading: active ? "HangBong QR enabled" : "HangBong QR paused",
      })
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
        toast.error({ heading: res.message })
        return
      }
      await onChanged()
      toast.success({ heading: `${archiveTarget.bankName} QR archived` })
      setArchiveTarget(null)
    } finally {
      setArchiving(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-body-small-regular text-text-secondary">
          HangBong bank QR codes shown exclusively on merchant subscription
          invoices.
        </span>
        {canWrite ? (
          <Button
            type="button"
            mode="primary"
            size="small"
            iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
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
        <SkeletonGroup
          label="Loading platform QR accounts"
          className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary"
        >
          {Array.from({ length: 2 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-3 p-4">
              <Skeleton width="64px" height="64px" className="rounded-lg" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton width="180px" height="16px" />
                <Skeleton width="240px" height="14px" />
              </div>
            </div>
          ))}
        </SkeletonGroup>
      ) : accounts.length === 0 ? (
        <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
          <EmptyState
            size="page"
            icon="qr-code"
            title="No HangBong QR accounts configured"
            description="Add a HangBong bank QR so merchants can pay subscription invoices via bank transfer."
          />
        </div>
      ) : (
        <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary">
          {accounts.map((account) => {
            const safeUrl = toSafeMediaUrl(account.qrImageUrl)
            const isBusy = busyId === account.id
            return (
              <div
                key={account.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-text-white p-1.5 ring-1 ring-inset ring-border">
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
                      <QrCodeIcon
                        aria-hidden="true"
                        className="size-6 text-text-black"
                      />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-body-small-medium text-text-primary">
                        {account.bankName}
                      </span>
                      <Badge
                        title={account.currency}
                        type="gray"
                        size="micro"
                      />
                      {account.isDefault ? (
                        <Badge title="Default" type="blue" size="micro" />
                      ) : null}
                      {!account.active ? (
                        <Badge title="Paused" type="amber" size="micro" />
                      ) : null}
                    </div>
                    <span className="truncate text-body-mini-regular text-text-secondary">
                      {account.accountName}
                      {account.accountNumberMasked
                        ? ` · ${account.accountNumberMasked}`
                        : ""}
                    </span>
                    {account.instructions ? (
                      <span className="line-clamp-1 text-body-micro-regular text-text-tertiary">
                        {account.instructions}
                      </span>
                    ) : null}
                  </div>
                </div>

                {canWrite ? (
                  <div className="flex items-center gap-3 sm:shrink-0">
                    <Switch
                      checked={account.active}
                      disabled={Boolean(busyId)}
                      aria-label={`Toggle ${account.bankName} ${account.currency}`}
                      onCheckedChange={(checked) =>
                        void handleToggleActive(account, checked)
                      }
                    />
                    <Dropdown.Root>
                      <Dropdown.Trigger asChild>
                        <Button
                          type="button"
                          mode="ghost"
                          size="icon-sm"
                          loading={{ isLoading: isBusy }}
                          disabled={Boolean(busyId)}
                          aria-label={`Actions for ${account.bankName} ${account.currency} QR`}
                        >
                          <EllipsisIcon aria-hidden="true" className="size-4" />
                        </Button>
                      </Dropdown.Trigger>
                      <Dropdown.Content align="end">
                        {!account.isDefault ? (
                          <Dropdown.Item
                            start="star"
                            onSelect={() => void handleSetDefault(account)}
                          >
                            Set as default
                          </Dropdown.Item>
                        ) : null}
                        <Dropdown.Item
                          start="edit"
                          onSelect={() => {
                            setEditing(account)
                            setDialogOpen(true)
                          }}
                        >
                          Edit
                        </Dropdown.Item>
                        <Dropdown.Separator />
                        <Dropdown.Item
                          destructive
                          start="trash"
                          onSelect={() => setArchiveTarget(account)}
                        >
                          Archive
                        </Dropdown.Item>
                      </Dropdown.Content>
                    </Dropdown.Root>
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

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(open) => {
          if (!open && !archiving) setArchiveTarget(null)
        }}
        variant="destructive"
        title="Archive HangBong QR account"
        description={
          archiveTarget
            ? `Archive ${archiveTarget.bankName} (${archiveTarget.accountName})? Existing invoices keep their snapshot.`
            : ""
        }
        confirmText="Archive QR"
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
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && saving) return
        onOpenChange(next)
      }}
    >
      <DialogContent
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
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
      </DialogContent>
    </Dialog>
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
      toast.success({ heading: "HangBong QR image uploaded" })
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
      toast.success({
        heading: account ? "HangBong QR updated" : "HangBong QR created",
      })
      await onSaved()
    } finally {
      setSaving(false)
    }
  }

  const safePreview = toSafeMediaUrl(qrImageUrl)

  return (
    <>
      <DialogHeader divider>
        <div className="flex items-start justify-between gap-3">
          <DialogTitle>
            {account ? "Edit HangBong QR account" : "Add HangBong QR account"}
          </DialogTitle>
          <DialogCloseButton disabled={saving || uploading} />
        </div>
        <DialogDescription>
          Used strictly for HangBong platform subscription billing — never for
          merchant store orders.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-text-white p-2 ring-1 ring-inset ring-border">
              {safePreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={safePreview}
                  alt="HangBong QR preview"
                  className="block size-full object-contain"
                />
              ) : (
                <QrCodeIcon
                  aria-hidden="true"
                  className="size-8 text-text-black"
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
              <Button
                type="button"
                mode="secondary"
                iconStart={<UploadIcon aria-hidden="true" />}
                loading={{ isLoading: uploading }}
                disabled={saving || uploading}
                onClick={() => fileRef.current?.click()}
              >
                {qrImageUrl ? "Replace QR image" : "Upload QR image"}
              </Button>
              <span className="text-body-micro-regular text-text-tertiary">
                PNG, JPEG, or WebP up to 5 MB.
              </span>
            </div>
          </div>

          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Input
              label="Bank name"
              placeholder="ABA Bank"
              value={bankName}
              onChange={(event) => setBankName(event.target.value)}
              required
              reserveFeedbackSpace
            />
            <Input
              label="Account name"
              placeholder="HANGBONG CO., LTD."
              value={accountName}
              onChange={(event) => setAccountName(event.target.value)}
              required
              reserveFeedbackSpace
            />
          </div>

          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Input
              label="Masked account number (optional)"
              placeholder="*** 001 234"
              value={accountNumberMasked}
              onChange={(event) => setAccountNumberMasked(event.target.value)}
              reserveFeedbackSpace
            />
            <div className="flex flex-col gap-1.5">
              <span className="text-body-mini-medium text-text-secondary">
                Currency
              </span>
              <Dropdown.Root>
                <Dropdown.Trigger
                  fullSizeAndButtonWithChevronToTheRight
                  aria-label={`${
                    currency === "KHR" ? "KHR (៛)" : "USD ($)"
                  } — platform QR currency`}
                >
                  {currency === "KHR" ? "KHR (៛)" : "USD ($)"}
                </Dropdown.Trigger>
                <Dropdown.Content align="start" fullWidth>
                  <Dropdown.RadioGroup
                    value={currency}
                    onValueChange={(next) => setCurrency(next as Currency)}
                  >
                    <Dropdown.RadioItem value="USD" className="transition-none">
                      USD ($)
                    </Dropdown.RadioItem>
                    <Dropdown.RadioItem value="KHR" className="transition-none">
                      KHR (៛)
                    </Dropdown.RadioItem>
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>
            </div>
          </div>

          <Textarea
            label="Instructions"
            rows={2}
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
          />

          <div className="flex items-center justify-between gap-3 rounded-lg bg-bg-secondary px-3 py-2.5">
            <span className="text-body-small-medium text-text-primary">
              Default for {currency} invoices
            </span>
            <Switch
              checked={isDefault}
              aria-label={`Default HangBong QR for ${currency}`}
              onCheckedChange={setIsDefault}
            />
          </div>

          {error ? (
            <p className="text-body-mini-regular text-red-emphasis">{error}</p>
          ) : null}
        </DialogBody>

        <DialogFooter divider>
          <Button
            type="button"
            mode="ghost"
            disabled={saving || uploading}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            mode="primary"
            iconStart={<QrCodeIcon aria-hidden="true" />}
            loading={{ isLoading: saving }}
            disabled={saving || uploading}
          >
            {account ? "Save changes" : "Save HangBong QR"}
          </Button>
        </DialogFooter>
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
            onChange={(event) => onFromChange(event.target.value)}
            className="w-40"
          />
          <Input
            type="date"
            label="To"
            value={to}
            onChange={(event) => onToChange(event.target.value)}
            className="w-40"
          />
        </div>
        <Button
          mode="secondary"
          iconStart={<HugeiconsIcon icon={DownloadIcon} strokeWidth={2} aria-hidden="true" />}
          asChild
        >
          <a href={exportHref} download>
            Export CSV
          </a>
        </Button>
      </div>

      {revenueLoading ? (
        <SkeletonGroup
          label="Loading platform revenue"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {Array.from({ length: 4 }).map((_, idx) => (
            <Card
              key={idx}
              padding="md"
              className="flex flex-col gap-1 border border-border-gray bg-bg-primary shadow-none"
            >
              <SkeletonText variant="text-body-mini-medium" width="128px" />
              <SkeletonText variant="text-title-small-medium" width="96px" />
              <SkeletonText variant="text-body-micro-regular" width="112px" />
            </Card>
          ))}
        </SkeletonGroup>
      ) : revenue ? (
        <div
          aria-busy={revenueSwitching}
          className={cn(
            "grid gap-4 transition-opacity duration-150 ease-out motion-reduce:transition-none sm:grid-cols-2 lg:grid-cols-4",
            revenueSwitching && "opacity-60"
          )}
        >
          <Card
            padding="md"
            className="flex flex-col gap-1 border border-border-gray bg-bg-primary shadow-none"
          >
            <span className="text-body-mini-medium text-text-secondary">
              Subscription revenue (USD)
            </span>
            <span className="text-title-small-medium text-text-primary tabular-nums">
              {formatMinor(revenue.totalsByCurrency.USD.collectedMinor, "USD")}
            </span>
            <span className="text-body-micro-regular text-text-tertiary tabular-nums">
              {revenue.totalsByCurrency.USD.invoiceCount} paid invoices
            </span>
          </Card>

          <Card
            padding="md"
            className="flex flex-col gap-1 border border-border-gray bg-bg-primary shadow-none"
          >
            <span className="text-body-mini-medium text-text-secondary">
              Subscription revenue (KHR)
            </span>
            <span className="text-title-small-medium text-text-primary tabular-nums">
              {formatMinor(revenue.totalsByCurrency.KHR.collectedMinor, "KHR")}
            </span>
            <span className="text-body-micro-regular text-text-tertiary tabular-nums">
              {revenue.totalsByCurrency.KHR.invoiceCount} paid invoices
            </span>
          </Card>

          <Card
            padding="md"
            className="flex flex-col gap-1 border border-border-gray bg-bg-primary shadow-none"
          >
            <span className="text-body-mini-medium text-text-secondary">
              Estimated MRR (USD)
            </span>
            <span className="text-title-small-medium text-text-primary tabular-nums">
              {formatMinor(revenue.mrrEstimatedUsdMinor, "USD")}
            </span>
            <span className="text-body-micro-regular text-text-tertiary tabular-nums">
              Starter {revenue.activeSubscriptionsByPlan.starter} · Growth{" "}
              {revenue.activeSubscriptionsByPlan.growth} · Pro{" "}
              {revenue.activeSubscriptionsByPlan.pro}
            </span>
          </Card>

          <Card
            padding="md"
            className="flex flex-col gap-1 border border-border-gray bg-bg-primary shadow-none"
          >
            <span className="text-body-mini-medium text-text-secondary">
              Attention required
            </span>
            <span className="text-title-small-medium text-text-primary tabular-nums">
              {revenue.pendingSubmissionsCount}
            </span>
            <span className="text-body-micro-regular text-text-tertiary tabular-nums">
              Pending review · {revenue.expiringSoonCount} expiring in 7d
            </span>
          </Card>
        </div>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-body-regular-medium text-text-primary">
          Subscription plans & limits
        </h2>
        {plansLoading ? (
          <SkeletonGroup
            label="Loading subscription plans"
            className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary"
          >
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="flex flex-col gap-1">
                  <SkeletonText variant="text-body-small-medium" width="112px" />
                  <SkeletonText variant="text-body-micro-regular" width="72px" />
                </div>
                <div className="flex items-center gap-4">
                  <SkeletonText variant="text-body-small-regular" width="64px" className="w-auto" />
                  <SkeletonText variant="text-body-small-regular" width="64px" className="w-auto" />
                  <Skeleton width="52px" height="24px" className="rounded-md" />
                </div>
              </div>
            ))}
          </SkeletonGroup>
        ) : (
          <>
            <div className="flex flex-col divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden">
              {plans.map((plan) => (
                <div key={plan.code} className="flex flex-col gap-2.5 px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-col">
                      <span className="wrap-anywhere text-body-small-medium text-text-primary">
                        {plan.name}
                      </span>
                      <span className="wrap-anywhere font-mono text-body-micro-regular text-text-tertiary">
                        {plan.code}
                      </span>
                    </div>
                    {canWritePlans ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="micro"
                        iconStart={<HugeiconsIcon icon={EditIcon} strokeWidth={2} aria-hidden="true" />}
                        onClick={() => setEditingPlan(plan)}
                      >
                        Edit
                      </Button>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-mini-regular text-text-secondary tabular-nums">
                    <span>
                      Monthly:{" "}
                      <span className="text-body-mini-medium text-text-primary">
                        {formatMinor(plan.monthlyPriceUsdMinor, "USD")}
                      </span>
                    </span>
                    <span>
                      Yearly:{" "}
                      <span className="text-body-mini-medium text-text-primary">
                        {formatMinor(plan.yearlyPriceUsdMinor, "USD")}
                      </span>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-body-mini-regular text-text-secondary tabular-nums">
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
              className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:block"
            >
              <table className="w-full min-w-160 table-fixed border-collapse text-start">
                <colgroup>
                  <col className="w-36" />
                  <col className="w-28" />
                  <col className="w-28" />
                  <col className="w-36" />
                  <col className="w-32" />
                  <col className="w-24" />
                </colgroup>
                <thead>
                  <tr className="border-b border-border-gray text-body-mini-medium text-text-secondary">
                    <th className="px-4 py-2.5 font-medium">Plan</th>
                    <th className="px-4 py-2.5 text-end font-medium">Monthly</th>
                    <th className="px-4 py-2.5 text-end font-medium">Yearly</th>
                    <th className="px-4 py-2.5 font-medium">Quotas</th>
                    <th className="px-4 py-2.5 font-medium">Capabilities</th>
                    <th className="px-4 py-2.5 text-end font-medium">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-gray">
                  {plans.map((plan) => (
                    <tr
                      key={plan.code}
                      className="transition-none hover:bg-brand-tint-subtle"
                    >
                      <td className="px-4 py-3">
                        <div className="flex min-w-0 flex-col">
                          <span className="block truncate text-body-small-medium text-text-primary">
                            {plan.name}
                          </span>
                          <span className="block truncate font-mono text-body-micro-regular text-text-tertiary">
                            {plan.code}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-end text-body-small-medium text-text-primary tabular-nums">
                        {formatMinor(plan.monthlyPriceUsdMinor, "USD")}
                      </td>
                      <td className="px-4 py-3 text-end text-body-small-medium text-text-primary tabular-nums">
                        {formatMinor(plan.yearlyPriceUsdMinor, "USD")}
                      </td>
                      <td className="px-4 py-3 text-body-mini-regular text-text-secondary tabular-nums">
                        <span className="block truncate">
                          {plan.maxProducts} prod · {plan.maxStaff} staff ·{" "}
                          {plan.maxStores} stores
                        </span>
                      </td>
                      <td className="px-4 py-3 text-body-mini-regular text-text-secondary">
                        <span className="block truncate">
                          {plan.khqrTier}
                          {plan.walletEnabled ? " · wallet" : ""}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-end">
                        {canWritePlans ? (
                          <Button
                            type="button"
                            mode="ghost"
                            size="micro"
                            iconStart={<HugeiconsIcon icon={EditIcon} strokeWidth={2} aria-hidden="true" />}
                            onClick={() => setEditingPlan(plan)}
                          >
                            Edit
                          </Button>
                        ) : (
                          <span className="text-body-micro-regular text-text-tertiary">
                            —
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
    <Dialog
      open={Boolean(plan)}
      onOpenChange={(next) => {
        if (!next && !saving) onClose()
      }}
    >
      <DialogContent
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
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
      </DialogContent>
    </Dialog>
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
      toast.success({ heading: `${plan.name} plan updated` })
      await onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <DialogHeader divider>
        <div className="flex items-start justify-between gap-3">
          <DialogTitle>Edit {plan.name} plan</DialogTitle>
          <DialogCloseButton disabled={saving} />
        </div>
        <DialogDescription>
          Changes apply to newly created invoices and plan activations.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="flex flex-col gap-3">
          <Input
            label="Plan display name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            reserveFeedbackSpace
          />
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Input
              label="Monthly price (USD)"
              type="number"
              min="0"
              step="0.01"
              value={monthlyUsd}
              onChange={(event) => setMonthlyUsd(event.target.value)}
              inputClassName="font-mono tabular-nums"
              reserveFeedbackSpace
            />
            <Input
              label="Yearly price (USD)"
              type="number"
              min="0"
              step="0.01"
              value={yearlyUsd}
              onChange={(event) => setYearlyUsd(event.target.value)}
              inputClassName="font-mono tabular-nums"
              reserveFeedbackSpace
            />
          </div>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Input
              label="Max products"
              type="number"
              min="1"
              value={maxProducts}
              onChange={(event) => setMaxProducts(event.target.value)}
              inputClassName="font-mono tabular-nums"
              reserveFeedbackSpace
            />
            <Input
              label="Max staff"
              type="number"
              min="1"
              value={maxStaff}
              onChange={(event) => setMaxStaff(event.target.value)}
              inputClassName="font-mono tabular-nums"
              reserveFeedbackSpace
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-body-mini-medium text-text-secondary">
              KHQR tier
            </span>
            <Dropdown.Root>
              <Dropdown.Trigger
                fullSizeAndButtonWithChevronToTheRight
                aria-label={`${
                  khqrTier === "tier2"
                    ? "Tier 2 (Automated Bakong)"
                    : "Tier 1 (Standard / Manual QR)"
                } — KHQR tier`}
              >
                {khqrTier === "tier2"
                  ? "Tier 2 (Automated Bakong)"
                  : "Tier 1 (Standard / Manual QR)"}
              </Dropdown.Trigger>
              <Dropdown.Content align="start" fullWidth>
                <Dropdown.RadioGroup
                  value={khqrTier}
                  onValueChange={(next) =>
                    setKhqrTier(next as "tier1" | "tier2")
                  }
                >
                  <Dropdown.RadioItem value="tier1" className="transition-none">
                    Tier 1 (Standard / Manual QR)
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="tier2" className="transition-none">
                    Tier 2 (Automated Bakong)
                  </Dropdown.RadioItem>
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg bg-bg-secondary px-3 py-2.5">
            <span className="text-body-small-medium text-text-primary">
              Customer wallet enabled
            </span>
            <Switch
              checked={walletEnabled}
              aria-label="Customer wallet enabled"
              onCheckedChange={setWalletEnabled}
            />
          </div>
          {error ? (
            <p className="text-body-mini-regular text-red-emphasis">{error}</p>
          ) : null}
        </DialogBody>

        <DialogFooter divider>
          <Button
            type="button"
            mode="ghost"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            mode="primary"
            iconStart={<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />}
            loading={{ isLoading: saving }}
            disabled={saving}
          >
            Save plan
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
