"use client"

import * as React from "react"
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
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { List, ListItem } from "@workspace/ui/components/ui/list"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
import { Spinner } from "@workspace/ui/components/ui/spinner"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { useAdmin } from "@/components/admin/admin-provider"
import { StoreLogo } from "@/components/brand/store-logo"
import {
  hasPlatformPermission,
  type KycSubmissionRecord,
} from "@/lib/admin-types"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, File01Icon } from "@hugeicons/core-free-icons";

type KycFilter = "pending" | "approved" | "rejected" | "all"

const KYC_BADGE: Record<
  KycSubmissionRecord["status"],
  { label: string; type: BadgeType }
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
          <h1 className="text-title-mini-medium text-text-primary">
            KYC verification queue
          </h1>
          <SegmentedToggleGroup.Root
            size="small"
            value={filter}
            onValueChange={(next) => setFilter(next as KycFilter)}
            aria-label="Filter KYC submissions"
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
        </div>

        {kycStatus.loading ? (
          <SkeletonGroup
            label="Loading KYC verification queue"
            className="grid items-start gap-6 lg:grid-cols-12"
          >
            <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary p-2 lg:col-span-5">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="flex flex-col gap-1.5 px-3 py-3">
                  <Skeleton width="150px" height="16px" />
                  <Skeleton width="200px" height="12px" />
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-5 rounded-xl border border-border-gray bg-bg-primary p-6 lg:col-span-7">
              <div className="flex items-center gap-3">
                <Skeleton width="44px" height="44px" className="rounded-full" />
                <div className="flex flex-col gap-1.5">
                  <Skeleton width="180px" height="18px" />
                  <Skeleton width="220px" height="14px" />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Skeleton width="100%" height="36px" />
                <Skeleton width="100%" height="36px" />
                <Skeleton width="100%" height="36px" />
                <Skeleton width="100%" height="36px" />
              </div>
            </div>
          </SkeletonGroup>
        ) : kycStatus.error && kycSubmissions.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-border bg-red-muted-fill px-4 py-3">
            <span className="text-body-small-regular text-red-emphasis">
              {kycStatus.error}
            </span>
            <Button
              type="button"
              mode="secondary"
              secondarySurface="page"
              size="small"
              iconStart="refresh"
              loading={{ isLoading: kycStatus.refreshing }}
              onClick={() => void kycStatus.retry()}
            >
              Retry
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            size="page"
            icon="clipboard-check"
            title={
              filter === "pending"
                ? "No pending KYC submissions"
                : "No submissions in this view"
            }
            description="Merchant documents for Dynamic Tier-2 Bakong KHQR will appear here."
          />
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-border-gray bg-bg-primary p-1.5 lg:col-span-5">
              <List.Root
                keyboardNavigation
                className="bg-transparent shadow-none"
              >
                <List.Body className="p-0">
                  <List.Items
                    key={filter}
                    className="divide-y divide-border-gray"
                  >
                    {filtered.map((item) => {
                      const isSelected = activeSubmission?.id === item.id
                      const badge = KYC_BADGE[item.status]
                      return (
                        <ListItem.Root
                          key={item.id}
                          className={cn(
                            "rounded-lg transition-none",
                            isSelected &&
                              "bg-blue-muted-fill has-[:enabled:hover]:bg-blue-muted-fill"
                          )}
                        >
                          <ListItem.PrimaryAction
                            onClick={() => setSelectedId(item.id)}
                            className="px-3 py-2.5"
                          >
                            <ListItem.Content
                              title={
                                <span
                                  className={
                                    isSelected
                                      ? "text-blue-emphasis"
                                      : "text-text-primary"
                                  }
                                >
                                  {item.storeName}
                                </span>
                              }
                              description={`${item.ownerName} · ${item.bankName}`}
                              status={
                                <Badge
                                  title={badge.label}
                                  type={badge.type}
                                  size="micro"
                                />
                              }
                              trailing={
                                <span className="inline-flex items-center gap-1.5 text-body-mini-regular text-text-tertiary">
                                  {isActionPending(`kyc:review:${item.id}`) ? (
                                    <Spinner
                                      aria-label={`Reviewing ${item.storeName}`}
                                      className="size-3 text-text-tertiary"
                                    />
                                  ) : null}
                                  <span>{item.submittedAt}</span>
                                </span>
                              }
                            />
                          </ListItem.PrimaryAction>
                        </ListItem.Root>
                      )
                    })}
                  </List.Items>
                </List.Body>
              </List.Root>
            </div>

            {activeSubmission ? (
              <section
                key={activeSubmission.id}
                aria-label="KYC submission details"
                className="flex min-w-0 flex-col gap-6 rounded-xl border border-border-gray bg-bg-primary p-5 starting:opacity-0 starting:blur-[2px] transition-[opacity,filter] duration-200 ease-out motion-reduce:transition-none md:p-6 lg:col-span-7"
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
                        <h2 className="wrap-anywhere text-body-regular-medium text-text-primary">
                          {activeSubmission.storeName}
                        </h2>
                        <Badge
                          title={KYC_BADGE[activeSubmission.status].label}
                          type={KYC_BADGE[activeSubmission.status].type}
                          size="small"
                        />
                      </div>
                      <span className="wrap-anywhere font-mono text-body-mini-regular text-text-secondary">
                        {activeSubmission.registrationNo} ·{" "}
                        {activeSubmission.ownerEmail}
                      </span>
                    </div>
                  </div>
                  <span className="text-body-mini-regular text-text-tertiary">
                    Submitted {activeSubmission.submittedAt}
                  </span>
                </div>

                <dl className="grid grid-cols-1 gap-4 text-body-small-regular sm:grid-cols-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Store owner
                    </dt>
                    <dd className="wrap-anywhere text-text-primary">
                      {activeSubmission.ownerName}
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Business type
                    </dt>
                    <dd className="wrap-anywhere text-text-primary">
                      {activeSubmission.businessType}
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Bakong account ID
                    </dt>
                    <dd className="wrap-anywhere font-mono text-text-primary">
                      {activeSubmission.bakongAccountId}
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Settlement bank
                    </dt>
                    <dd className="wrap-anywhere text-text-primary">
                      {activeSubmission.bankName}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-col gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    Submitted documents ({activeSubmission.documents.length})
                  </span>
                  <div className="flex flex-col divide-y divide-border-gray">
                    {activeSubmission.documents.map((doc) => (
                      <div
                        key={doc.filename}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <HugeiconsIcon icon={File01Icon} strokeWidth={2} aria-hidden="true" className="size-4 shrink-0 text-text-secondary" />
                          <div className="flex min-w-0 flex-col">
                            <span className="wrap-anywhere text-body-small-medium text-text-primary">
                              {doc.label}
                            </span>
                            <span className="wrap-anywhere font-mono text-body-mini-regular text-text-tertiary">
                              {doc.filename}
                            </span>
                          </div>
                        </div>
                        <span className="shrink-0 text-body-mini-regular text-text-tertiary">
                          {doc.uploadedAt}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {activeSubmission.reviewNote ? (
                  <div className="rounded-lg bg-red-muted-fill px-3.5 py-2.5 text-body-mini-regular text-red-emphasis">
                    Rejection note: {activeSubmission.reviewNote}
                  </div>
                ) : null}

                {activeSubmission.status === "pending" && canReview ? (
                  <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                    <Button
                      type="button"
                      mode="ghost"
                      size="regular"
                      disabled={activeReviewPending}
                      onClick={() => setRejectOpen(true)}
                      className="text-red-emphasis hover:bg-red-muted-fill"
                    >
                      Reject submission
                    </Button>
                    <Button
                      type="button"
                      mode="primary"
                      size="regular"
                      disabled={activeReviewPending && activeDecision !== "approved"}
                      loading={{
                        isLoading:
                          activeReviewPending && activeDecision === "approved",
                      }}
                      iconStart={<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />}
                      onClick={() => void handleApprove(activeSubmission.id)}
                    >
                      Approve KYC
                    </Button>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
        )}
      </div>

      <Dialog
        open={rejectOpen}
        onOpenChange={(open) => {
          if (!(activeReviewPending && activeDecision === "rejected")) {
            if (!open) setRejectError(null)
            setRejectOpen(open)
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
              <DialogTitle>Reject KYC for {activeSubmission?.storeName}</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Tell the merchant which document needs to be re-uploaded.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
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
                error={Boolean(rejectError)}
                errorMessage={rejectError ?? undefined}
                onChange={(event) => {
                  setRejectNote(event.target.value)
                  if (rejectError) setRejectError(null)
                }}
                required
              />
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              disabled={activeReviewPending && activeDecision === "rejected"}
              onClick={() => setRejectOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="reject-kyc-form"
              mode="destructive"
              iconStart="x"
              loading={{
                isLoading:
                  activeReviewPending && activeDecision === "rejected",
              }}
            >
              Reject KYC
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
