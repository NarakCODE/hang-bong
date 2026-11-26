"use client"

import * as React from "react"
import { CheckIcon, FileCheck2Icon, FileTextIcon } from "lucide-react"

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
import {
  SegmentedToggleGroup,
  SegmentedToggleGroupItem,
} from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { useAdmin } from "@/components/admin/admin-provider"
import { StoreLogo } from "@/components/brand/store-logo"
import {
  hasPlatformPermission,
  type KycSubmissionRecord,
} from "@/lib/admin-types"
import { cn } from "@/lib/utils"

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
  const { adminRole, stores, kycSubmissions, reviewKyc } = useAdmin()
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

  const filtered = React.useMemo(
    () =>
      kycSubmissions.filter((item) =>
        filter === "all" ? true : item.status === filter
      ),
    [filter, kycSubmissions]
  )

  const activeSubmission =
    filtered.find((item) => item.id === selectedId) ?? filtered[0] ?? null

  const handleRejectSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!activeSubmission || !rejectNote.trim()) return
    reviewKyc(activeSubmission.id, "rejected", rejectNote.trim())
    setRejectNote("")
    setRejectOpen(false)
  }

  return (
    <>
      <div className="flex flex-1 flex-col gap-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-title-mini-medium text-text-primary">
            KYC verification queue
          </h1>
          <SegmentedToggleGroup
            value={filter}
            onValueChange={(next) => setFilter(next as KycFilter)}
            aria-label="Filter KYC submissions"
          >
            <SegmentedToggleGroupItem value="pending">
              Pending
            </SegmentedToggleGroupItem>
            <SegmentedToggleGroupItem value="approved">
              Approved
            </SegmentedToggleGroupItem>
            <SegmentedToggleGroupItem value="rejected">
              Rejected
            </SegmentedToggleGroupItem>
            <SegmentedToggleGroupItem value="all">All</SegmentedToggleGroupItem>
          </SegmentedToggleGroup>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            size="page"
            icon={<FileCheck2Icon aria-hidden="true" />}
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
                  <List.Items className="divide-y divide-border-gray">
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
                                <span className="text-body-mini-regular text-text-tertiary">
                                  {item.submittedAt}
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
                className="flex flex-col gap-5 rounded-xl border border-border-gray bg-bg-primary p-5 starting:opacity-0 starting:blur-[2px] transition-[opacity,filter] duration-200 ease-out motion-reduce:transition-none md:p-6 lg:col-span-7"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <StoreLogo
                      src={storeLogoById.get(activeSubmission.storeId)}
                      name={activeSubmission.storeName}
                      size="lg"
                    />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <h2 className="truncate text-body-regular-medium text-text-primary">
                          {activeSubmission.storeName}
                        </h2>
                        <Badge
                          title={KYC_BADGE[activeSubmission.status].label}
                          type={KYC_BADGE[activeSubmission.status].type}
                          size="small"
                        />
                      </div>
                      <span className="truncate font-mono text-body-mini-regular text-text-secondary">
                        {activeSubmission.registrationNo} ·{" "}
                        {activeSubmission.ownerEmail}
                      </span>
                    </div>
                  </div>
                  <span className="text-body-mini-regular text-text-tertiary">
                    Submitted {activeSubmission.submittedAt}
                  </span>
                </div>

                <Separator />

                <dl className="grid gap-4 text-body-small-regular sm:grid-cols-2">
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Store owner
                    </dt>
                    <dd className="text-text-primary">
                      {activeSubmission.ownerName}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Business type
                    </dt>
                    <dd className="text-text-primary">
                      {activeSubmission.businessType}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Bakong account ID
                    </dt>
                    <dd className="font-mono text-text-primary">
                      {activeSubmission.bakongAccountId}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Settlement bank
                    </dt>
                    <dd className="text-text-primary">
                      {activeSubmission.bankName}
                    </dd>
                  </div>
                </dl>

                <Separator />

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
                          <FileTextIcon
                            aria-hidden="true"
                            className="size-4 shrink-0 text-text-secondary"
                          />
                          <div className="flex min-w-0 flex-col">
                            <span className="truncate text-body-small-medium text-text-primary">
                              {doc.label}
                            </span>
                            <span className="truncate font-mono text-body-mini-regular text-text-tertiary">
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
                  <>
                    <Separator />
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <Button
                        type="button"
                        mode="ghost"
                        size="regular"
                        onClick={() => setRejectOpen(true)}
                        className="text-red-emphasis hover:bg-red-muted-fill"
                      >
                        Reject submission
                      </Button>
                      <Button
                        type="button"
                        mode="primary"
                        size="regular"
                        iconStart={<CheckIcon aria-hidden="true" />}
                        onClick={() =>
                          reviewKyc(activeSubmission.id, "approved")
                        }
                      >
                        Approve KYC
                      </Button>
                    </div>
                  </>
                ) : null}
              </section>
            ) : null}
          </div>
        )}
      </div>

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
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
              onSubmit={handleRejectSubmit}
              className="flex flex-col gap-3"
            >
              <Textarea
                label="Rejection reason"
                placeholder="For example: Patent tax certificate is expired or Bakong ID does not match legal name."
                value={rejectNote}
                onChange={(event) => setRejectNote(event.target.value)}
                required
              />
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setRejectOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="reject-kyc-form"
              mode="destructive"
              disabled={!rejectNote.trim()}
            >
              Reject KYC
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
