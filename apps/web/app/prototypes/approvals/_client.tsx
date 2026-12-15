"use client"

import * as React from "react"
import type { UserApprovalStatus } from "@hangbong/contracts"
import { MailIcon } from "lucide-react"
import { HugeiconsIcon } from "@hugeicons/react"
import { RepeatIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { List, ListItem } from "@workspace/ui/components/ui/list"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { Tooltip } from "@workspace/ui/components/ui/tooltip"

import { ModeToggle } from "@/components/mode-toggle"
import { resolveClientAppOrigin } from "@/lib/app-url"
import { cn } from "@/lib/utils"

type ApprovalFilter = UserApprovalStatus | "all"

type PrototypeMerchant = {
  id: string
  displayName: string
  businessName: string
  email: string
  telegramHandle: string
  supportHandle: string
  signupCountryCode: string
  approvalStatus: UserApprovalStatus
  storeCount: number
  createdAt: string
  reviewedAt: string | null
  reviewedByEmail: string | null
  reviewNote: string | null
}

type SentEmailPreview = {
  recipient: string
  subject: string
  sentAt: string
  merchant: PrototypeMerchant
  reviewUrl: string
}

const SUPER_ADMIN_EMAIL = "channarakluy@gmail.com"
const COOLDOWN_MS = 30_000

const INITIAL_MERCHANTS: PrototypeMerchant[] = [
  {
    id: "7f42a9d1-8c34-4b2e-9a11-3d5f8e2c1041",
    displayName: "Sokha Meas",
    businessName: "Sokha Specialty Coffee",
    email: "sokha.meas@phnomcoffee.kh",
    telegramHandle: "@sokha_coffee",
    supportHandle: "@sokhasupport",
    signupCountryCode: "KH",
    approvalStatus: "pending",
    storeCount: 1,
    createdAt: "2026-12-12T08:15:00.000Z",
    reviewedAt: null,
    reviewedByEmail: null,
    reviewNote: null,
  },
  {
    id: "2c91b4e7-5a08-4f63-b7c2-91e4a0d38b52",
    displayName: "Dara Vong",
    businessName: "Kampuchea Tech Accessories",
    email: "dara@kampucheatech.com",
    telegramHandle: "@daravong_store",
    supportHandle: "@ktech_help",
    signupCountryCode: "KH",
    approvalStatus: "pending",
    storeCount: 0,
    createdAt: "2026-12-11T16:40:00.000Z",
    reviewedAt: null,
    reviewedByEmail: null,
    reviewNote: null,
  },
  {
    id: "9e14c2a0-3b71-48d5-81f0-4a2b7c6e5913",
    displayName: "Bopha Chann",
    businessName: "Bopha Skincare Studio",
    email: "bopha.chann@gmail.com",
    telegramHandle: "@bophaskincare",
    supportHandle: "@bopha_care",
    signupCountryCode: "KH",
    approvalStatus: "approved",
    storeCount: 2,
    createdAt: "2026-12-09T09:20:00.000Z",
    reviewedAt: "2026-12-09T11:05:00.000Z",
    reviewedByEmail: SUPER_ADMIN_EMAIL,
    reviewNote: "Verified KHQR business registration.",
  },
  {
    id: "4d68e3b9-1f25-4c87-a3e9-7c1d2b4f8064",
    displayName: "Rithy Phan",
    businessName: "Quick Digital Keys KH",
    email: "rithy.phan@example.com",
    telegramHandle: "@rithy_keys",
    supportHandle: "",
    signupCountryCode: "TH",
    approvalStatus: "rejected",
    storeCount: 0,
    createdAt: "2026-12-07T14:10:00.000Z",
    reviewedAt: "2026-12-08T04:30:00.000Z",
    reviewedByEmail: SUPER_ADMIN_EMAIL,
    reviewNote: "Missing store verification details.",
  },
]

const APPROVAL_BADGE: Record<
  UserApprovalStatus,
  { label: string; type: BadgeType }
> = {
  pending: { label: "Pending", type: "amber" },
  approved: { label: "Approved", type: "green" },
  rejected: { label: "Rejected", type: "red" },
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

function initialsFor(merchant: PrototypeMerchant): string {
  const source = merchant.displayName.trim() || merchant.email.trim() || "M"
  return source.slice(0, 2).toUpperCase()
}

export default function ApprovalsPrototypeClient() {
  const [merchants, setMerchants] =
    React.useState<PrototypeMerchant[]>(INITIAL_MERCHANTS)
  const [filter, setFilter] = React.useState<ApprovalFilter>("pending")
  const [searchInput, setSearchInput] = React.useState("")
  const [selectedId, setSelectedId] = React.useState<string | null>(
    INITIAL_MERCHANTS[0]?.id ?? null
  )
  const [noteState, setNoteState] = React.useState<{
    userId: string | null
    note: string
    error: string | null
  }>({ userId: null, note: "", error: null })
  const [emailingById, setEmailingById] = React.useState<
    Record<string, boolean>
  >({})
  const [simulateError, setSimulateError] = React.useState(false)
  const [lastEmailPreview, setLastEmailPreview] =
    React.useState<SentEmailPreview | null>(null)
  const cooldownRef = React.useRef<Record<string, number>>({})

  const filteredMerchants = React.useMemo(() => {
    const q = searchInput.trim().toLowerCase()
    return merchants.filter((item) => {
      if (filter !== "all" && item.approvalStatus !== filter) return false
      if (!q) return true
      return (
        item.displayName.toLowerCase().includes(q) ||
        item.businessName.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q)
      )
    })
  }, [filter, merchants, searchInput])

  const activeUser =
    filteredMerchants.find((u) => u.id === selectedId) ??
    filteredMerchants[0] ??
    null
  const activeUserId = activeUser?.id ?? null
  const activeEmailPending = activeUser
    ? Boolean(emailingById[activeUser.id])
    : false

  const reviewNote =
    noteState.userId === activeUserId ? noteState.note : ""
  const noteError =
    noteState.userId === activeUserId ? noteState.error : null

  const setReviewNote = (value: string) => {
    setNoteState({ userId: activeUserId, note: value, error: null })
  }

  const handleEmailSuperAdmin = React.useCallback(async (merchant: PrototypeMerchant) => {
    if (emailingById[merchant.id]) return

    const lastSentAt = cooldownRef.current[merchant.id] ?? 0
    if (!simulateError && Date.now() - lastSentAt < COOLDOWN_MS) {
      toast.error({
        heading: "Could not send email",
        description:
          "A review email was just sent for this merchant. Please wait a moment before sending again.",
      })
      return
    }

    setEmailingById((prev) => ({ ...prev, [merchant.id]: true }))
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 450))
      if (simulateError) {
        toast.error({
          heading: "Could not send email",
          description: "Simulated backend delivery failure (502).",
        })
        return
      }
      cooldownRef.current[merchant.id] = Date.now()
      const statusLabel = APPROVAL_BADGE[merchant.approvalStatus].label
      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : resolveClientAppOrigin()
      const reviewUrl = `${origin}/admin/approvals?q=${encodeURIComponent(merchant.email)}`
      setLastEmailPreview({
        recipient: SUPER_ADMIN_EMAIL,
        subject: `[HangBong] Merchant review (${statusLabel}): ${merchant.businessName}`,
        sentAt: new Date().toISOString(),
        merchant,
        reviewUrl,
      })
      toast.success({
        heading: "Email sent to Super Admin",
        description: `Review summary delivered to ${SUPER_ADMIN_EMAIL}.`,
      })
    } finally {
      setEmailingById((prev) => {
        const next = { ...prev }
        delete next[merchant.id]
        return next
      })
    }
  }, [emailingById, simulateError])

  const handleDecision = (
    target: PrototypeMerchant,
    decision: UserApprovalStatus
  ) => {
    const trimmed = reviewNote.trim()
    if ((decision === "rejected" || decision === "pending") && !trimmed) {
      setNoteState({
        userId: target.id,
        note: reviewNote,
        error:
          decision === "rejected"
            ? "Add a short reason before rejecting this account."
            : "Add a short reason before marking this account pending.",
      })
      return
    }
    setMerchants((prev) =>
      prev.map((row) =>
        row.id === target.id
          ? {
              ...row,
              approvalStatus: decision,
              reviewedAt: new Date().toISOString(),
              reviewedByEmail: SUPER_ADMIN_EMAIL,
              reviewNote: trimmed || null,
            }
          : row
      )
    )
    setNoteState({ userId: target.id, note: "", error: null })
    toast.success({
      heading:
        decision === "approved"
          ? `Authorized ${target.displayName}`
          : decision === "rejected"
            ? `Rejected ${target.displayName}`
            : `Marked ${target.displayName} pending`,
    })
  }

  const handleResetDemo = () => {
    cooldownRef.current = {}
    setMerchants(INITIAL_MERCHANTS)
    setFilter("pending")
    setSearchInput("")
    setSelectedId(INITIAL_MERCHANTS[0]?.id ?? null)
    setLastEmailPreview(null)
    toast({ heading: "Demo queue reset" })
  }

  return (
    <div className="min-h-svh bg-bg-base text-text-primary">
      <header className="sticky top-0 z-20 border-b border-border-gray bg-bg-primary/95 backdrop-blur-xs">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Badge title="Dev prototype" type="blue" size="micro" />
            <span className="truncate text-body-small-medium text-text-primary">
              Pending merchant approvals preview
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-body-mini-medium text-text-secondary">
              <Switch
                checked={simulateError}
                onCheckedChange={setSimulateError}
                aria-label="Simulate email error"
              />
              <span>Simulate error</span>
            </label>
            <Button
              type="button"
              mode="secondary"
              size="small"
              onClick={handleResetDemo}
            >
              Reset demo
            </Button>
            <ModeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 md:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-title-mini-medium text-text-primary">
            Merchant approvals
          </h1>
          <Button
            type="button"
            mode="ghost"
            size="small"
            iconStart={
              <HugeiconsIcon
                icon={RepeatIcon}
                strokeWidth={2}
                aria-hidden="true"
              />
            }
            onClick={handleResetDemo}
          >
            Refresh
          </Button>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full sm:max-w-sm">
            <SearchField
              value={searchInput}
              onValueChange={setSearchInput}
              placeholder="Search name or email"
              aria-label="Search merchant accounts"
            />
          </div>
          <SegmentedToggleGroup.Root
            size="small"
            value={filter}
            onValueChange={(next) => setFilter(next as ApprovalFilter)}
            aria-label="Filter merchants by approval status"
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
            <SegmentedToggleGroup.Item value="all">All</SegmentedToggleGroup.Item>
          </SegmentedToggleGroup.Root>
        </div>

        {filteredMerchants.length === 0 ? (
          <EmptyState
            size="page"
            icon="user-plus"
            title={
              filter === "pending"
                ? "No pending registrations"
                : "No accounts match this filter"
            }
            description="First-time merchants awaiting super admin authorization appear here before creating stores."
          />
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-12">
            <div className="flex flex-col gap-3 lg:col-span-5">
              <div className="rounded-xl border border-border-gray bg-bg-primary p-1.5">
                <List.Root
                  keyboardNavigation
                  className="bg-transparent shadow-none"
                >
                  <List.Body className="p-0">
                    <List.Items
                      key={filter}
                      className="divide-y divide-border-gray"
                    >
                      {filteredMerchants.map((user) => {
                        const isSelected = activeUser?.id === user.id
                        const badge = APPROVAL_BADGE[user.approvalStatus]
                        const rowEmailPending = Boolean(emailingById[user.id])
                        return (
                          <ListItem.Root
                            key={user.id}
                            className={cn(
                              "rounded-lg transition-none",
                              isSelected &&
                                "bg-blue-muted-fill has-[:enabled:hover]:bg-blue-muted-fill"
                            )}
                          >
                            <ListItem.PrimaryAction
                              onClick={() => setSelectedId(user.id)}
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
                                    {user.displayName}
                                  </span>
                                }
                                description={user.email}
                                status={
                                  <Badge
                                    title={badge.label}
                                    type={badge.type}
                                    size="micro"
                                  />
                                }
                                trailing={
                                  <span className="inline-flex items-center gap-1.5 text-body-mini-regular text-text-tertiary tabular-nums">
                                    <span>{formatDate(user.createdAt)}</span>
                                  </span>
                                }
                              />
                            </ListItem.PrimaryAction>
                            <ListItem.Actions align="center">
                              <Tooltip content="Email Super Admin">
                                <Button
                                  type="button"
                                  mode="ghost"
                                  size="icon-sm"
                                  disabled={rowEmailPending}
                                  loading={{ isLoading: rowEmailPending }}
                                  aria-label={`Email Super Admin about ${user.displayName}`}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    void handleEmailSuperAdmin(user)
                                  }}
                                >
                                  <MailIcon
                                    aria-hidden="true"
                                    strokeWidth={1.75}
                                    className="size-3.5 shrink-0"
                                  />
                                </Button>
                              </Tooltip>
                            </ListItem.Actions>
                          </ListItem.Root>
                        )
                      })}
                    </List.Items>
                  </List.Body>
                </List.Root>
              </div>
            </div>

            {activeUser ? (
              <section
                key={activeUser.id}
                aria-label="Merchant account details"
                className="flex min-w-0 flex-col gap-6 rounded-xl border border-border-gray bg-bg-primary p-5 md:p-6 lg:col-span-7"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div
                      aria-hidden="true"
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-bg-secondary text-body-small-medium text-text-secondary"
                    >
                      {initialsFor(activeUser)}
                    </div>
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="wrap-anywhere text-body-regular-medium text-text-primary">
                          {activeUser.displayName}
                        </h2>
                        <Badge
                          title={APPROVAL_BADGE[activeUser.approvalStatus].label}
                          type={APPROVAL_BADGE[activeUser.approvalStatus].type}
                          size="small"
                        />
                      </div>
                      <span className="wrap-anywhere text-body-mini-regular text-text-secondary">
                        {activeUser.email}
                      </span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    disabled={activeEmailPending}
                    loading={{ isLoading: activeEmailPending }}
                    iconStart={
                      <MailIcon
                        aria-hidden="true"
                        strokeWidth={1.75}
                        className="size-3.5 shrink-0"
                      />
                    }
                    onClick={() => void handleEmailSuperAdmin(activeUser)}
                  >
                    Email Super Admin
                  </Button>
                </div>

                <dl className="grid grid-cols-1 gap-x-4 gap-y-3 text-body-small-regular sm:grid-cols-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Registered
                    </dt>
                    <dd className="text-text-primary tabular-nums">
                      {formatDate(activeUser.createdAt)}
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Owned stores
                    </dt>
                    <dd className="text-text-primary tabular-nums">
                      {activeUser.storeCount} ({activeUser.businessName})
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Signup country
                    </dt>
                    <dd className="font-mono text-text-primary">
                      {activeUser.signupCountryCode}
                    </dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-body-mini-regular text-text-tertiary">
                      Last reviewed
                    </dt>
                    <dd className="wrap-anywhere text-text-primary tabular-nums">
                      {activeUser.reviewedAt
                        ? `${formatDate(activeUser.reviewedAt)} · ${activeUser.reviewedByEmail}`
                        : "Awaiting first review"}
                    </dd>
                  </div>
                </dl>

                {activeUser.reviewNote ? (
                  <div
                    className={cn(
                      "rounded-lg px-3.5 py-2.5 text-body-mini-regular",
                      activeUser.approvalStatus === "rejected"
                        ? "bg-red-muted-fill text-red-emphasis"
                        : activeUser.approvalStatus === "pending"
                          ? "bg-amber-muted-fill text-amber-emphasis"
                          : "bg-bg-secondary text-text-secondary"
                    )}
                  >
                    Note: {activeUser.reviewNote}
                  </div>
                ) : null}

                <div className="flex flex-col gap-4 pt-1">
                  <Textarea
                    label="Review note"
                    placeholder="Optional note when authorizing; required when rejecting or marking pending"
                    rows={2}
                    value={reviewNote}
                    onChange={(event) => setReviewNote(event.target.value)}
                    error={Boolean(noteError)}
                    errorMessage={noteError ?? undefined}
                  />

                  <div className="flex flex-wrap items-center justify-end gap-3">
                    {activeUser.approvalStatus !== "rejected" ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="regular"
                        className="text-red-emphasis hover:bg-red-muted-fill"
                        onClick={() => handleDecision(activeUser, "rejected")}
                      >
                        Reject
                      </Button>
                    ) : null}
                    {activeUser.approvalStatus !== "pending" ? (
                      <Button
                        type="button"
                        mode="secondary"
                        size="regular"
                        onClick={() => handleDecision(activeUser, "pending")}
                      >
                        Mark pending
                      </Button>
                    ) : null}
                    {activeUser.approvalStatus !== "approved" ? (
                      <Button
                        type="button"
                        mode="primary"
                        size="regular"
                        iconStart={
                          <HugeiconsIcon
                            icon={Tick02Icon}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        }
                        onClick={() => handleDecision(activeUser, "approved")}
                      >
                        Authorize merchant
                      </Button>
                    ) : null}
                  </div>
                </div>
              </section>
            ) : null}
          </div>
        )}

        {lastEmailPreview ? (
          <section
            aria-label="Last sent email preview"
            className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-col gap-0.5">
                <h2 className="text-body-regular-medium text-text-primary">
                  Simulated Super Admin email payload
                </h2>
                <span className="truncate text-body-mini-regular text-text-secondary">
                  To: {lastEmailPreview.recipient} · Subject:{" "}
                  {lastEmailPreview.subject}
                </span>
              </div>
              <Button
                type="button"
                mode="ghost"
                size="small"
                onClick={() => setLastEmailPreview(null)}
              >
                Dismiss
              </Button>
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 text-body-small-regular sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-body-mini-regular text-text-tertiary">
                  Business name
                </dt>
                <dd className="text-text-primary">
                  {lastEmailPreview.merchant.businessName}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-body-mini-regular text-text-tertiary">
                  Merchant ID
                </dt>
                <dd className="wrap-anywhere font-mono text-body-mini-regular text-text-primary">
                  {lastEmailPreview.merchant.id}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-body-mini-regular text-text-tertiary">
                  Contact information
                </dt>
                <dd className="wrap-anywhere text-text-primary">
                  {lastEmailPreview.merchant.email} ·{" "}
                  {lastEmailPreview.merchant.telegramHandle} ·{" "}
                  {lastEmailPreview.merchant.signupCountryCode}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-body-mini-regular text-text-tertiary">
                  Submission date &amp; status
                </dt>
                <dd className="text-text-primary tabular-nums">
                  {formatDate(lastEmailPreview.merchant.createdAt)} ·{" "}
                  {APPROVAL_BADGE[lastEmailPreview.merchant.approvalStatus].label}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5 sm:col-span-2">
                <dt className="text-body-mini-regular text-text-tertiary">
                  Direct review link
                </dt>
                <dd className="wrap-anywhere font-mono text-body-mini-regular text-blue-emphasis">
                  {lastEmailPreview.reviewUrl}
                </dd>
              </div>
            </dl>
          </section>
        ) : null}
      </main>
    </div>
  )
}
