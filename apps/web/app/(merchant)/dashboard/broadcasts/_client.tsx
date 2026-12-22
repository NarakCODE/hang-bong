"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import type { BroadcastDto, BroadcastStatus } from "@hangbong/contracts"
import { MegaphoneIcon, PencilIcon, Trash2Icon } from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Pagination } from "@workspace/ui/components/ui/pagination"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/ui/sheet"
import { Skeleton, SkeletonText } from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  AUDIENCE_LABELS,
  RECIPIENT_BADGE,
  STATUS_BADGE,
  formatBroadcastDateTime,
  formatCustomerCount,
} from "@/components/dashboard/broadcast-shared"
import { ConnectTelegramBotDialog } from "@/components/dashboard/connect-telegram-bot-dialog"
import {
  DashboardInlineError,
  DashboardListSkeleton,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { formatTelegramHandle } from "@/components/inbox/inbox-utils"
import {
  useBroadcastDetail,
  useBroadcasts,
  useDeleteBroadcast,
} from "@/hooks"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { cn } from "@/lib/utils"

type StatusFilter = "all" | BroadcastStatus

function BroadcastDetailSheet({
  storeId,
  broadcastId,
  initialBroadcast,
  open,
  onOpenChange,
  canSend,
  onDeleted,
  impersonationSessionId,
  isKm = false,
}: {
  storeId: string
  broadcastId: string | undefined
  initialBroadcast: BroadcastDto | null
  open: boolean
  onOpenChange: (open: boolean) => void
  canSend: boolean
  onDeleted: (broadcastId: string) => void
  impersonationSessionId?: string
  isKm?: boolean
}) {
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false)
  const deleteBroadcast = useDeleteBroadcast(storeId)
  const detailQuery = useBroadcastDetail(
    storeId,
    open ? broadcastId : undefined,
    {
      enabled: open && Boolean(storeId && broadcastId),
      impersonationSessionId,
    }
  )

  const broadcast = detailQuery.data ?? initialBroadcast
  const recipients = detailQuery.data?.recipients ?? []
  const statusMeta = broadcast
    ? STATUS_BADGE[broadcast.status]
    : STATUS_BADGE.queued
  const canModifyScheduled = Boolean(
    canSend && broadcast?.status === "scheduled"
  )

  React.useEffect(() => {
    if (!open) setDeleteConfirmOpen(false)
  }, [open])

  const handleConfirmDelete = async () => {
    if (!broadcast || deleteBroadcast.pending) return
    const res = await deleteBroadcast.mutate({
      broadcastId: broadcast.id,
      impersonationSessionId,
    })
    setDeleteConfirmOpen(false)
    if (!res.ok) {
      toast.error({
        heading: isKm ? "មិនបានលុបសារជាក្រុម" : "Broadcast not deleted",
        description: res.message,
      })
      return
    }
    toast.success({
      heading: isKm ? "បានលុបសារជាក្រុម" : "Broadcast deleted",
    })
    onDeleted(broadcast.id)
  }

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(nextOpen) => {
          if (!deleteBroadcast.pending) onOpenChange(nextOpen)
        }}
      >
        <SheetContent className="w-full gap-0 border-border-gray bg-bg-primary p-0 text-text-primary shadow-high sm:max-w-lg">
          <SheetHeader className="border-b border-border-gray px-5 py-4 pe-12">
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle>
                {broadcast?.title ?? (isKm ? "សារជាក្រុម" : "Broadcast")}
              </SheetTitle>
              <Badge
                title={isKm ? statusMeta.labelKm : statusMeta.label}
                type={statusMeta.type}
                size="micro"
              />
            </div>
            <SheetDescription className="tabular-nums">
              {broadcast
                ? broadcast.status === "scheduled" && broadcast.scheduledAt
                  ? isKm
                    ? `${AUDIENCE_LABELS[broadcast.audienceMode].titleKm} · កំណត់ផ្ញើ ${formatBroadcastDateTime(broadcast.scheduledAt, true)}`
                    : `${AUDIENCE_LABELS[broadcast.audienceMode].title} · Scheduled for ${formatBroadcastDateTime(broadcast.scheduledAt)}`
                  : isKm
                    ? `${AUDIENCE_LABELS[broadcast.audienceMode].titleKm} · បានបង្កើត ${formatBroadcastDateTime(broadcast.createdAt, true)}`
                    : `${AUDIENCE_LABELS[broadcast.audienceMode].title} · Created ${formatBroadcastDateTime(broadcast.createdAt)}`
                : ""}
            </SheetDescription>
            {canModifyScheduled && broadcast ? (
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  href={`/dashboard/broadcasts/${broadcast.id}/edit`}
                  iconStart={
                    <PencilIcon aria-hidden="true" className="size-4 shrink-0" />
                  }
                  disabled={deleteBroadcast.pending}
                >
                  {isKm ? "កែសម្រួល" : "Edit"}
                </Button>
                <Button
                  type="button"
                  mode="ghost"
                  size="small"
                  iconStart={
                    <Trash2Icon aria-hidden="true" className="size-4 shrink-0" />
                  }
                  disabled={deleteBroadcast.pending}
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  {isKm ? "លុប" : "Delete"}
                </Button>
              </div>
            ) : null}
          </SheetHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-5 py-5">
            {broadcast ? (
              <>
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-3 divide-x divide-border-gray rounded-xl bg-bg-secondary py-3.5">
                    <div className="flex min-w-0 flex-col gap-1 px-3">
                      <span className="text-body-micro-regular text-text-tertiary">
                        {isKm ? "អ្នកទទួល" : "Recipients"}
                      </span>
                      <span className="text-body-regular-medium text-text-primary tabular-nums">
                        {broadcast.totalRecipients}
                      </span>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1 px-3">
                      <span className="text-body-micro-regular text-text-tertiary">
                        {isKm ? "បានផ្ញើ" : "Sent"}
                      </span>
                      <span className="text-body-regular-medium text-text-primary tabular-nums">
                        {broadcast.sentCount}
                      </span>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1 px-3">
                      <span className="text-body-micro-regular text-text-tertiary">
                        {isKm ? "បរាជ័យ" : "Failed"}
                      </span>
                      <span className="text-body-regular-medium text-text-primary tabular-nums">
                        {broadcast.failedCount}
                      </span>
                    </div>
                  </div>

                  <div className="flex min-w-0 flex-col gap-2 rounded-xl bg-bg-secondary p-4">
                    <span className="text-body-micro-medium text-text-tertiary">
                      {isKm ? "ខ្លឹមសារសារ" : "Message content"}
                    </span>
                    <p className="min-w-0 wrap-break-word whitespace-pre-wrap text-body-small-regular text-text-primary">
                      {broadcast.messageText}
                    </p>
                    {broadcast.ctaLabel && broadcast.ctaUrl ? (
                      <span className="min-w-0 break-all text-body-mini-medium text-text-secondary">
                        {isKm ? "ប៊ូតុង៖" : "Button:"} {broadcast.ctaLabel} (
                        {broadcast.ctaUrl})
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col gap-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-body-small-medium text-text-primary">
                      {isKm ? "អ្នកទទួល" : "Recipients"}
                    </h2>
                    <span className="shrink-0 text-body-mini-regular text-text-tertiary tabular-nums">
                      {detailQuery.loading && recipients.length === 0
                        ? "…"
                        : recipients.length}
                    </span>
                  </div>
                  {detailQuery.loading && recipients.length === 0 ? (
                    <div className="flex flex-col gap-2">
                      <Skeleton height="44px" />
                      <SkeletonText variant="text-body-small-regular" width="75%" />
                    </div>
                  ) : recipients.length === 0 ? (
                    <p className="text-body-mini-regular text-text-tertiary">
                      {isKm
                        ? "មិនទាន់មានកំណត់ត្រាអ្នកទទួលទេ។"
                        : "No recipients recorded."}
                    </p>
                  ) : (
                    <div className="flex flex-col divide-y divide-border-gray rounded-xl border border-border-gray">
                      {recipients.map((recipient) => {
                        const badge = RECIPIENT_BADGE[recipient.status] ?? {
                          label: recipient.status,
                          labelKm: recipient.status,
                          type: "gray" as const,
                        }
                        const fullName = [recipient.firstName, recipient.lastName]
                          .filter(Boolean)
                          .join(" ")
                        const handle = formatTelegramHandle(recipient.username)
                        return (
                          <div
                            key={recipient.id}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                          >
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                              <span className="truncate text-body-small-medium text-text-primary">
                                {fullName || handle || `ID ${recipient.externalUserId}`}
                              </span>
                              <span className="truncate font-mono text-body-micro-regular text-text-tertiary tabular-nums">
                                {recipient.errorMessage
                                  ? recipient.errorMessage
                                  : handle
                                    ? `${handle} · ID ${recipient.externalUserId}`
                                    : `ID ${recipient.externalUserId}`}
                              </span>
                            </div>
                            <Badge
                              title={isKm ? badge.labelKm : badge.label}
                              type={badge.type}
                              size="micro"
                              className="shrink-0"
                            />
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-col gap-3">
                <Skeleton height="64px" />
                <SkeletonText variant="text-body-small-regular" width="80%" />
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        variant="destructive"
        overlayZIndex="drawer"
        title={
          broadcast
            ? isKm
              ? `លុប «${broadcast.title}»?`
              : `Delete '${broadcast.title}'?`
            : isKm
              ? "លុបសារជាក្រុមនេះ?"
              : "Delete this broadcast?"
        }
        description={
          broadcast
            ? isKm
              ? `គ្មានអ្នកទទួលណាម្នាក់ក្នុងចំណោម ${formatCustomerCount(broadcast.totalRecipients, true)} បានទទួលសារនេះទេ។ សកម្មភាពនេះមិនអាចដកវិញបានទេ។`
              : `None of the ${formatCustomerCount(broadcast.totalRecipients)} have received it yet. You cannot undo this.`
            : ""
        }
        confirmText={isKm ? "លុបសារជាក្រុម" : "Delete broadcast"}
        cancelText={isKm ? "បោះបង់" : "Cancel"}
        isLoading={deleteBroadcast.pending}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  )
}

function BroadcastsWorkspaceInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const impersonation = useImpersonationSession()
  const { activeStore, role, locale } = useHangBong()
  const isKm = locale === "km"

  const canView =
    Boolean(impersonation) || hasStorePermission(role, "broadcasts:view")
  const canSend =
    !impersonation && hasStorePermission(role, "broadcasts:send")
  const canManageBot =
    !impersonation && hasStorePermission(role, "settings:bot")

  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all")
  const [connectBotOpen, setConnectBotOpen] = React.useState(false)
  const [searchInput, setSearchInput] = React.useState("")
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  const [page, setPage] = React.useState(1)
  const [selectedBroadcast, setSelectedBroadcast] =
    React.useState<BroadcastDto | null>(null)
  const [selectedId, setSelectedId] = React.useState<string | null>(null)

  // Redirect legacy ?create=1 links to the dedicated form route.
  React.useEffect(() => {
    if (searchParams.get("create") === "1" && canSend && activeStore.botConnected) {
      router.replace("/dashboard/broadcasts/new")
    }
  }, [activeStore.botConnected, canSend, router, searchParams])

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim()
      setDebouncedQuery((prev) => {
        if (prev !== next) setPage(1)
        return next
      })
    }, 220)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const broadcastsQuery = useBroadcasts(
    activeStore.id,
    {
      page,
      limit: 20,
      q: debouncedQuery,
      status: statusFilter === "all" ? undefined : statusFilter,
    },
    {
      enabled: Boolean(activeStore.id) && canView,
      impersonationSessionId: impersonation?.id,
    }
  )

  const broadcasts = broadcastsQuery.data?.data ?? []
  const meta = broadcastsQuery.data?.meta
  const totalItems = meta?.total ?? broadcasts.length

  if (!canView) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon="lock"
          title={
            isKm
              ? "ការផ្ញើសារជាក្រុមត្រូវបានដាក់កម្រិត"
              : "Broadcasts are restricted"
          }
          description={
            isKm
              ? "មានតែម្ចាស់ហាង និងអ្នកគ្រប់គ្រងប៉ុណ្ណោះដែលអាចមើល ឬផ្ញើសារជាក្រុមតាម Telegram បាន។"
              : "Only owners and managers can view or send Telegram broadcast campaigns."
          }
          action={
            <Button mode="primary" href="/dashboard/customers">
              {isKm ? "ត្រឡប់ទៅអតិថិជន" : "Back to customers"}
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h1
              className={cn(
                "text-title-mini-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "ផ្ញើសារជាក្រុម Telegram" : "Telegram broadcasts"}
            </h1>
            <p className="text-body-small-regular text-text-secondary">
              {isKm
                ? "ផ្ញើប្រូម៉ូសិន ការជូនដំណឹងស្តុកថ្មី ឬតាមដានអតិថិជនតាមក្រុមគោលដៅលើ Telegram។"
                : "Send promotional drops, restock alerts, or lead follow-ups to segmented Telegram customers."}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3 self-start sm:self-auto">
            {canSend && activeStore.botConnected ? (
              <Button
                mode="primary"
                href="/dashboard/broadcasts/new"
                iconStart={
                  <MegaphoneIcon aria-hidden="true" className="size-4 shrink-0" />
                }
              >
                {isKm ? "បង្កើតសារថ្មី" : "New broadcast"}
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="w-full sm:max-w-sm">
            <SearchField
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={
                isKm
                  ? "ស្វែងរកឈ្មោះសារជាក្រុម ឬខ្លឹមសារសារ"
                  : "Search broadcast name or message"
              }
              clearLabel={isKm ? "សម្អាតការស្វែងរក" : "Clear broadcast search"}
            />
          </div>

          <SegmentedToggleGroup.Root
            size="regular"
            value={statusFilter}
            onValueChange={(next) => {
              setStatusFilter(next as StatusFilter)
              setPage(1)
            }}
            aria-label={isKm ? "តម្រងស្ថានភាពផ្ញើសារ" : "Broadcast status filters"}
            className="w-full overflow-x-auto overflow-y-hidden border-b border-border-gray pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <SegmentedToggleGroup.Item value="all" className="shrink-0">
              {isKm ? "ទាំងអស់" : "All"}
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="scheduled" className="shrink-0">
              {isKm ? "បានកំណត់ពេល" : "Scheduled"}
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="queued" className="shrink-0">
              {isKm ? "ក្នុងជួររង់ចាំ" : "Queued"}
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="sending" className="shrink-0">
              {isKm ? "កំពុងផ្ញើ" : "Sending"}
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="completed" className="shrink-0">
              {isKm ? "បានបញ្ចប់" : "Completed"}
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="failed" className="shrink-0">
              {isKm ? "បរាជ័យ" : "Failed"}
            </SegmentedToggleGroup.Item>
          </SegmentedToggleGroup.Root>
        </div>

        {broadcastsQuery.error && broadcasts.length > 0 ? (
          <DashboardInlineError
            message={broadcastsQuery.error.message}
            onRetry={() => void broadcastsQuery.refresh()}
            retrying={broadcastsQuery.refreshing}
          />
        ) : null}

        {broadcastsQuery.loading ? (
          <DashboardListSkeleton
            label={isKm ? "កំពុងផ្ទុកសារជាក្រុម" : "Loading broadcasts"}
            rows={5}
          />
        ) : broadcastsQuery.error && broadcasts.length === 0 ? (
          <DashboardQueryError
            title={
              isKm ? "មិនអាចផ្ទុកសារជាក្រុមបានទេ" : "Could not load broadcasts"
            }
            message={broadcastsQuery.error.message}
            onRetry={() => void broadcastsQuery.refresh()}
            retrying={broadcastsQuery.refreshing}
          />
        ) : broadcasts.length === 0 ? (
          <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
            {debouncedQuery || statusFilter !== "all" ? (
              <EmptyState
                size="section"
                icon="search"
                title={
                  isKm ? "រកមិនឃើញសារជាក្រុមដែលត្រូវគ្នាទេ" : "No matching broadcasts"
                }
                description={
                  isKm
                    ? "សូមសម្អាតពាក្យស្វែងរក ឬប្តូរតម្រងស្ថានភាព។"
                    : "Try clearing your search or switching the status tab."
                }
                action={
                  <Button
                    mode="secondary"
                    onClick={() => {
                      setSearchInput("")
                      setDebouncedQuery("")
                      setStatusFilter("all")
                      setPage(1)
                    }}
                  >
                    {isKm ? "កំណត់តម្រងឡើងវិញ" : "Reset filters"}
                  </Button>
                }
              />
            ) : !activeStore.botConnected ? (
              <EmptyState
                size="section"
                icon="share"
                title={
                  isKm
                    ? "សូមភ្ជាប់បូត Telegram ជាមុនសិន"
                    : "Connect your Telegram bot first"
                }
                description={
                  canManageBot
                    ? isKm
                      ? "បន្ទាប់ពីភ្ជាប់បូត Telegram ហើយអតិថិជនចុច /start អ្នកអាចផ្ញើសារតាមក្រុមគោលដៅនៅទីនេះបាន។"
                      : "Once your Telegram bot is connected and customers tap /start, you can send targeted broadcasts here."
                    : isKm
                      ? "សុំឱ្យម្ចាស់ហាងភ្ជាប់បូត Telegram ជាមុនសិន។ បន្ទាប់ពីអតិថិជនចុច /start អ្នកអាចផ្ញើសារតាមក្រុមគោលដៅនៅទីនេះបាន។"
                      : "Ask a store owner to connect your Telegram bot first. Once connected and customers tap /start, you can send targeted broadcasts here."
                }
                action={
                  canManageBot ? (
                    <Button
                      type="button"
                      mode="primary"
                      onClick={() => setConnectBotOpen(true)}
                    >
                      {isKm ? "ភ្ជាប់បូត Telegram" : "Connect Telegram bot"}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <EmptyState
                size="section"
                icon="share"
                title={isKm ? "មិនទាន់មានសារជាក្រុមទេ" : "No broadcasts sent yet"}
                description={
                  isKm
                    ? "ផ្ញើទៅកាន់អតិថិជនដែលបានចុច /start អតិថិជនទិញម្តងទៀត ឬតាមស្លាក CRM ជាក់លាក់។"
                    : "Reach customers who tapped /start, repeat buyers, or specific CRM label segments."
                }
                action={
                  canSend ? (
                    <Button
                      mode="primary"
                      href="/dashboard/broadcasts/new"
                      iconStart={
                        <MegaphoneIcon
                          aria-hidden="true"
                          className="size-4 shrink-0"
                        />
                      }
                    >
                      {isKm ? "បង្កើតសារជាក្រុមដំបូង" : "Create first broadcast"}
                    </Button>
                  ) : undefined
                }
              />
            )}
          </div>
        ) : (
          <>
            <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary md:hidden">
              {broadcasts.map((item) => {
                const statusMeta = STATUS_BADGE[item.status]
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedBroadcast(item)
                      setSelectedId(item.id)
                    }}
                    className="flex w-full flex-col gap-2 p-3.5 text-start transition-none hover:bg-brand-tint-subtle"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-body-small-medium text-text-primary">
                        {item.title}
                      </span>
                      <Badge
                        title={isKm ? statusMeta.labelKm : statusMeta.label}
                        type={statusMeta.type}
                        size="micro"
                        className="shrink-0"
                      />
                    </div>
                    <p className="line-clamp-2 text-body-mini-regular text-text-secondary">
                      {item.messageText}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-body-micro-regular text-text-tertiary tabular-nums">
                      <span>
                        {isKm
                          ? AUDIENCE_LABELS[item.audienceMode].titleKm
                          : AUDIENCE_LABELS[item.audienceMode].title}
                      </span>
                      <span>
                        {item.status === "scheduled" && item.scheduledAt
                          ? `${isKm ? "កំណត់ផ្ញើ" : "Scheduled"} ${formatBroadcastDateTime(item.scheduledAt, isKm)}`
                          : `${item.sentCount}/${item.totalRecipients} ${isKm ? "បានផ្ញើ" : "sent"}${item.failedCount > 0 ? ` · ${item.failedCount} ${isKm ? "បរាជ័យ" : "failed"}` : ""}`}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary md:block">
              <table className="w-full table-fixed border-collapse text-start">
                <colgroup>
                  <col className="w-[34%]" />
                  <col className="w-[22%]" />
                  <col className="w-[16%]" />
                  <col className="w-[12%]" />
                  <col className="w-[16%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                    <th className="px-4 py-2.5 font-medium">
                      {isKm ? "សារជាក្រុម" : "Broadcast"}
                    </th>
                    <th className="px-4 py-2.5 font-medium">
                      {isKm ? "អ្នកទទួល" : "Audience"}
                    </th>
                    <th className="px-4 py-2.5 text-end font-medium">
                      {isKm ? "ការដឹកជញ្ជូន" : "Delivery"}
                    </th>
                    <th className="px-4 py-2.5 font-medium">
                      {isKm ? "ស្ថានភាព" : "Status"}
                    </th>
                    <th className="px-4 py-2.5 text-end font-medium">
                      {isKm ? "កាលបរិច្ឆេទ" : "Time"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-gray">
                  {broadcasts.map((item) => {
                    const statusMeta = STATUS_BADGE[item.status]
                    return (
                      <tr
                        key={item.id}
                        className="relative transition-none hover:bg-brand-tint-subtle"
                      >
                        <td className="px-4 py-3">
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBroadcast(item)
                                setSelectedId(item.id)
                              }}
                              className="w-fit max-w-full cursor-pointer truncate rounded-sm text-start text-body-small-medium text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring after:absolute after:inset-0"
                            >
                              {item.title}
                            </button>
                            <span className="truncate text-body-mini-regular text-text-tertiary">
                              {item.messageText}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="block truncate text-body-small-regular text-text-secondary">
                            {isKm
                              ? AUDIENCE_LABELS[item.audienceMode].titleKm
                              : AUDIENCE_LABELS[item.audienceMode].title}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-end text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                          {item.sentCount}/{item.totalRecipients}
                          {item.failedCount > 0 ? (
                            <span className="ms-1 text-body-micro-regular text-text-tertiary">
                              ({item.failedCount} {isKm ? "បរាជ័យ" : "failed"})
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge
                            title={isKm ? statusMeta.labelKm : statusMeta.label}
                            type={statusMeta.type}
                            size="small"
                          />
                        </td>
                        <td className="px-4 py-3 text-end text-body-mini-regular whitespace-nowrap text-text-tertiary tabular-nums">
                          {item.status === "scheduled" && item.scheduledAt
                            ? formatBroadcastDateTime(item.scheduledAt, isKm)
                            : formatBroadcastDateTime(item.createdAt, isKm)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <Pagination
              page={page}
              limit={20}
              offset={(page - 1) * 20}
              totalItems={totalItems}
              onPageChange={setPage}
              isLoading={broadcastsQuery.isPlaceholderData}
              showPageIndicatorBetweenArrows
              aria-label={isKm ? "ទំព័រសារជាក្រុម" : "Broadcasts pagination"}
            />
          </>
        )}
      </div>

      <BroadcastDetailSheet
        storeId={activeStore.id}
        broadcastId={selectedId ?? undefined}
        initialBroadcast={selectedBroadcast}
        open={Boolean(selectedId)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setSelectedId(null)
            setSelectedBroadcast(null)
          }
        }}
        canSend={canSend}
        onDeleted={(deletedId) => {
          if (selectedId === deletedId) {
            setSelectedId(null)
            setSelectedBroadcast(null)
          }
        }}
        impersonationSessionId={impersonation?.id}
        isKm={isKm}
      />

      <ConnectTelegramBotDialog
        open={connectBotOpen}
        onOpenChange={setConnectBotOpen}
        isKm={isKm}
      />
    </>
  )
}

export default function BroadcastsPageClient() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
          <DashboardListSkeleton label="Loading broadcasts" rows={5} />
        </div>
      }
    >
      <BroadcastsWorkspaceInner />
    </React.Suspense>
  )
}
