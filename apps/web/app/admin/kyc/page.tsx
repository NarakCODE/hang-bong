"use client"

import * as React from "react"
import {
  RiCheckLine,
  RiCloseLine,
  RiFileTextLine,
  RiRefreshLine,
} from "@remixicon/react"

import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { Button } from "@workspace/ui/components/base/buttons/button"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { cx } from "@workspace/ui/utils/cx"
import { useAdmin } from "@/components/admin/admin-provider"
import { StoreLogo } from "@/components/brand/store-logo"
import {
  hasPlatformPermission,
  type KycSubmissionRecord,
} from "@/lib/admin-types"
import { chipColor, type ChipTone } from "@/lib/chip-color"

type KycFilter = "pending" | "approved" | "rejected" | "all"

const KYC_BADGE: Record<
  KycSubmissionRecord["status"],
  { label: string; type: ChipTone }
> = {
  pending: { label: "Pending", type: "amber" },
  approved: { label: "Approved", type: "green" },
  rejected: { label: "Rejected", type: "red" },
}

export default function AdminKycPage() {
  const {
    adminRole,
    stores,
    kycSubmissions,
    kycStatus,
    reviewKyc,
    isActionPending,
  } = useAdmin()
  const canReview = hasPlatformPermission(adminRole, "entitlements:write")

  const storeLogoById = React.useMemo(() => {
    const map = new Map<string, string | null>()
    for (const store of stores) {
      map.set(store.id, store.logoUrl ?? null)
    }
    return map
  }, [stores])

  const [filter, setFilter] = React.useState<KycFilter>("pending")
  const [selectedId, setSelectedId] = React.useState<string | null>(
    () => kycSubmissions.find((k) => k.status === "pending")?.id ?? null
  )
  const [rejectOpen, setRejectOpen] = React.useState(false)
  const [rejectNote, setRejectNote] = React.useState("")
  const [rejectError, setRejectError] = React.useState<string | null>(null)
  const rejectInputRef = React.useRef<HTMLTextAreaElement | null>(null)
  const [pendingDecisionById, setPendingDecisionById] = React.useState<
    Record<string, "approved" | "rejected">
  >({})

  const filtered = React.useMemo(
    () =>
      kycSubmissions.filter((item) =>
        filter === "all" ? true : item.status === filter
      ),
    [filter, kycSubmissions]
  )

  const activeSubmission =
    filtered.find((item) => item.id === selectedId) ?? filtered[0] ?? null

  const activeReviewPending = activeSubmission
    ? isActionPending(`kyc:review:${activeSubmission.id}`)
    : false
  const activeDecision = activeSubmission
    ? pendingDecisionById[activeSubmission.id]
    : undefined

  const handleApprove = async (submissionId: string) => {
    if (isActionPending(`kyc:review:${submissionId}`)) return
    setPendingDecisionById((prev) => ({ ...prev, [submissionId]: "approved" }))
    try {
      await reviewKyc(submissionId, "approved")
    } finally {
      setPendingDecisionById((prev) => {
        const next = { ...prev }
        delete next[submissionId]
        return next
      })
    }
  }

  const handleRejectSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!activeSubmission) return
    if (!rejectNote.trim()) {
      setRejectError("Enter a rejection reason for the merchant.")
      rejectInputRef.current?.focus()
      return
    }
    setRejectError(null)
    const submissionId = activeSubmission.id
    if (isActionPending(`kyc:review:${submissionId}`)) return
    setPendingDecisionById((prev) => ({ ...prev, [submissionId]: "rejected" }))
    try {
      const ok = await reviewKyc(submissionId, "rejected", rejectNote.trim())
      if (!ok) return
      setRejectNote("")
      setRejectOpen(false)
    } finally {
      setPendingDecisionById((prev) => {
        const next = { ...prev }
        delete next[submissionId]
        return next
      })
    }
  }

  return (
    <>
      <div className="flex flex-1 flex-col gap-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-title-1-medium text-text-primary">
            KYC verification queue
          </h1>
          <SegmentedControl
            aria-label="Filter KYC submissions"
            selectedKeys={[filter]}
            onSelectionChange={(keys) => {
              const [next] = keys
              if (next != null)
                ((next) => setFilter(next as KycFilter))(String(next))
            }}
          >
            <SegmentedControlItem id="pending">Pending</SegmentedControlItem>
            <SegmentedControlItem id="approved">Approved</SegmentedControlItem>
            <SegmentedControlItem id="rejected">Rejected</SegmentedControlItem>
            <SegmentedControlItem id="all">All</SegmentedControlItem>
          </SegmentedControl>
        </div>

        {kycStatus.loading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading KYC verification queue"
            className="grid items-start gap-6 lg:grid-cols-12"
          >
            <div className="divide-y divide-separator-border rounded-3xl border border-border-button-default bg-background-full p-2 lg:col-span-5">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="flex flex-col gap-1.5 px-3 py-3">
                  <Skeleton style={{ width: "150px", height: "16px" }} />
                  <Skeleton style={{ width: "200px", height: "12px" }} />
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-5 rounded-3xl border border-border-button-default bg-background-full p-6 lg:col-span-7">
              <div className="flex items-center gap-3">
                <Skeleton
                  className="rounded-full"
                  style={{ width: "44px", height: "44px" }}
                />
                <div className="flex flex-col gap-1.5">
                  <Skeleton style={{ width: "180px", height: "18px" }} />
                  <Skeleton style={{ width: "220px", height: "14px" }} />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Skeleton style={{ width: "100%", height: "36px" }} />
                <Skeleton style={{ width: "100%", height: "36px" }} />
                <Skeleton style={{ width: "100%", height: "36px" }} />
                <Skeleton style={{ width: "100%", height: "36px" }} />
              </div>
            </div>
          </div>
        ) : kycStatus.error && kycSubmissions.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-transparent bg-status-rose-background px-4 py-3">
            <span className="text-body-regular text-text-error-primary">
              {kycStatus.error}
            </span>
            <LoadingButton
              variant="secondary"
              size="small"
              leadingIcon={RiRefreshLine}
              isLoading={kycStatus.refreshing}
              type="button"
              onClick={() => void kycStatus.retry()}
            >
              Retry
            </LoadingButton>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            figure="no-files"
            size="page"
            title={
              filter === "pending"
                ? "No pending KYC submissions"
                : "No submissions in this view"
            }
            description="Merchant documents for Dynamic Tier-2 Bakong KHQR will appear here."
          />
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-12">
            <ul
              key={filter}
              className="flex flex-col gap-0.5 rounded-3xl border border-border-button-default bg-background-full p-2 lg:col-span-5"
            >
              {filtered.map((item) => {
                const isSelected = activeSubmission?.id === item.id
                const badge = KYC_BADGE[item.status]
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedId(item.id)}
                      className={cx(
                        "flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-inset",
                        isSelected
                          ? "bg-background-secondary-hover"
                          : "hover:bg-background-secondary-default"
                      )}
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-body-medium text-text-primary">
                          {item.storeName}
                        </span>
                        <span className="truncate text-body-2-regular text-text-tertiary">
                          {item.ownerName} · {item.bankName}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <Chip variant="caption" color={chipColor(badge.type)}>
                          {badge.label}
                        </Chip>
                        <span className="inline-flex items-center gap-1.5 text-body-2-regular text-text-tertiary">
                          {isActionPending(`kyc:review:${item.id}`) ? (
                            <Spinner
                              size="sm"
                              aria-label={`Reviewing ${item.storeName}`}
                            />
                          ) : null}
                          {item.submittedAt}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>

            {activeSubmission ? (
              <section
                key={activeSubmission.id}
                aria-label="KYC submission details"
                className="flex min-w-0 flex-col gap-6 rounded-3xl border border-border-button-default bg-background-full p-5 transition-[opacity,filter] duration-200 ease-out motion-reduce:transition-none md:p-6 lg:col-span-7 starting:opacity-0 starting:blur-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <StoreLogo
                      src={storeLogoById.get(activeSubmission.storeId)}
                      name={activeSubmission.storeName}
                      size="lg"
                    />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-headline-medium wrap-anywhere text-text-primary">
                          {activeSubmission.storeName}
                        </h2>
                        <Chip
                          variant="caption"
                          color={chipColor(
                            KYC_BADGE[activeSubmission.status].type
                          )}
                        >
                          {KYC_BADGE[activeSubmission.status].label}
                        </Chip>
                      </div>
                      <span className="font-mono text-body-2-regular wrap-anywhere text-text-secondary">
                        {activeSubmission.registrationNo} ·{" "}
                        {activeSubmission.ownerEmail}
                      </span>
                    </div>
                  </div>
                  <span className="text-body-2-regular text-text-tertiary">
                    Submitted {activeSubmission.submittedAt}
                  </span>
                </div>

                <dl className="grid grid-cols-1 gap-4 text-body-regular sm:grid-cols-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-2-regular text-text-tertiary">
                      Store owner
                    </dt>
                    <dd className="wrap-anywhere text-text-primary">
                      {activeSubmission.ownerName}
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-2-regular text-text-tertiary">
                      Business type
                    </dt>
                    <dd className="wrap-anywhere text-text-primary">
                      {activeSubmission.businessType}
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-2-regular text-text-tertiary">
                      Bakong account ID
                    </dt>
                    <dd className="font-mono wrap-anywhere text-text-primary">
                      {activeSubmission.bakongAccountId}
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-2-regular text-text-tertiary">
                      Settlement bank
                    </dt>
                    <dd className="wrap-anywhere text-text-primary">
                      {activeSubmission.bankName}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-col gap-2">
                  <span className="text-body-medium text-text-primary">
                    Submitted documents ({activeSubmission.documents.length})
                  </span>
                  <div className="flex flex-col divide-y divide-separator-border">
                    {activeSubmission.documents.map((doc) => (
                      <div
                        key={doc.filename}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <RiFileTextLine
                            aria-hidden="true"
                            className="size-4 shrink-0 text-text-secondary"
                          />
                          <div className="flex min-w-0 flex-col">
                            <span className="text-body-medium wrap-anywhere text-text-primary">
                              {doc.label}
                            </span>
                            <span className="font-mono text-body-2-regular wrap-anywhere text-text-tertiary">
                              {doc.filename}
                            </span>
                          </div>
                        </div>
                        <span className="shrink-0 text-body-2-regular text-text-tertiary">
                          {doc.uploadedAt}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {activeSubmission.reviewNote ? (
                  <div className="rounded-lg bg-status-rose-background px-3.5 py-2.5 text-body-2-regular text-text-error-primary">
                    Rejection note: {activeSubmission.reviewNote}
                  </div>
                ) : null}

                {activeSubmission.status === "pending" && canReview ? (
                  <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                    <Button
                      variant="secondary"
                      size="small"
                      type="button"
                      disabled={activeReviewPending}
                      onClick={() => setRejectOpen(true)}
                      className="text-text-error-primary hover:bg-status-rose-background"
                    >
                      Reject submission
                    </Button>
                    <LoadingButton
                      size="small"
                      leadingIcon={RiCheckLine}
                      isLoading={
                        activeReviewPending && activeDecision === "approved"
                      }
                      type="button"
                      disabled={
                        activeReviewPending && activeDecision !== "approved"
                      }
                      onClick={() => void handleApprove(activeSubmission.id)}
                    >
                      Approve KYC
                    </LoadingButton>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
        )}
      </div>

      <Modal
        isOpen={rejectOpen}
        onOpenChange={(open) => {
          if (!(activeReviewPending && activeDecision === "rejected")) {
            if (!open) setRejectError(null)
            setRejectOpen(open)
          }
        }}
      >
        <ModalHeader
          title={<>Reject KYC for {activeSubmission?.storeName}</>}
          description="Tell the merchant which document needs to be re-uploaded."
        />
        <ModalBody>
          <form
            id="reject-kyc-form"
            noValidate
            onSubmit={(event) => void handleRejectSubmit(event)}
            className="flex flex-col gap-3"
          >
            <Textarea
              ref={rejectInputRef}
              label="Rejection reason"
              placeholder="For example: Patent tax certificate is expired or Bakong ID does not match legal name."
              value={rejectNote}
              hint={rejectError ?? undefined}
              isRequired
              onChange={(value) => {
                setRejectNote(value)
                if (rejectError) setRejectError(null)
              }}
              isInvalid={Boolean(rejectError)}
              validationBehavior="aria"
            />
          </form>
        </ModalBody>
        <ModalFooter>
          <Button
            variant="secondary"
            size="small"
            type="button"
            disabled={activeReviewPending && activeDecision === "rejected"}
            onClick={() => setRejectOpen(false)}
          >
            Cancel
          </Button>
          <LoadingButton
            variant="danger"
            size="small"
            leadingIcon={RiCloseLine}
            isLoading={activeReviewPending && activeDecision === "rejected"}
            type="submit"
            form="reject-kyc-form"
          >
            Reject KYC
          </LoadingButton>
        </ModalFooter>
      </Modal>
    </>
  )
}
