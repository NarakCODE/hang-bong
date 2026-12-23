"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import type { BroadcastDto, BroadcastStatus } from "@hangbong/contracts"
import {
  RiDeleteBinLine,
  RiMegaphoneLine,
  RiPencilLine,
} from "@remixicon/react"

import {
  Drawer,
  DrawerBody,
  DrawerFooter,
  DrawerHeader,
} from "@workspace/ui/components/base/drawer/drawer"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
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
import { useBroadcastDetail, useBroadcasts, useDeleteBroadcast } from "@/hooks"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { chipColor } from "@/lib/chip-color"
import { ButtonNextLink } from "@/components/ui/links"
import {
  DataTableCard,
  DataTableList,
  DataTableMessage,
  DataTableSearch,
  DataTableSkeleton,
} from "@/components/ui/data-table"
import { ListPagination } from "@/components/ui/list-pagination"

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
      toast.error(isKm ? "មិនបានលុបសារជាក្រុម" : "Broadcast not deleted", {
        description: res.message,
      })
      return
    }
    toast.success(isKm ? "បានលុបសារជាក្រុម" : "Broadcast deleted")
    onDeleted(broadcast.id)
  }

  return (
    <>
      <Drawer
        size="lg"
        isOpen={open}
        onOpenChange={(nextOpen) => {
          if (!deleteBroadcast.pending) onOpenChange(nextOpen)
        }}
      >
        <DrawerHeader
          title={
            <span className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 wrap-anywhere">
                {broadcast?.title ?? (isKm ? "សារជាក្រុម" : "Broadcast")}
              </span>
              <Chip variant="caption" color={chipColor(statusMeta.type)}>
                {isKm ? statusMeta.labelKm : statusMeta.label}
              </Chip>
            </span>
          }
          description={
            <span className="tabular-nums">
              {broadcast
                ? broadcast.status === "scheduled" && broadcast.scheduledAt
                  ? isKm
                    ? `${AUDIENCE_LABELS[broadcast.audienceMode].titleKm} · កំណត់ផ្ញើ ${formatBroadcastDateTime(broadcast.scheduledAt, true)}`
                    : `${AUDIENCE_LABELS[broadcast.audienceMode].title} · Scheduled for ${formatBroadcastDateTime(broadcast.scheduledAt)}`
                  : isKm
                    ? `${AUDIENCE_LABELS[broadcast.audienceMode].titleKm} · បានបង្កើត ${formatBroadcastDateTime(broadcast.createdAt, true)}`
                    : `${AUDIENCE_LABELS[broadcast.audienceMode].title} · Created ${formatBroadcastDateTime(broadcast.createdAt)}`
                : ""}
            </span>
          }
          closeLabel={isKm ? "បិទ" : "Close"}
        />

        <DrawerBody className="flex flex-col gap-6">
          {broadcast ? (
            <>
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-3 divide-x divide-separator-border rounded-xl bg-background-secondary-default py-3.5">
                  <div className="flex min-w-0 flex-col gap-1 px-3">
                    <span className="text-caption-1-regular text-text-tertiary">
                      {isKm ? "អ្នកទទួល" : "Recipients"}
                    </span>
                    <span className="text-headline-medium text-text-primary tabular-nums">
                      {broadcast.totalRecipients}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 px-3">
                    <span className="text-caption-1-regular text-text-tertiary">
                      {isKm ? "បានផ្ញើ" : "Sent"}
                    </span>
                    <span className="text-headline-medium text-text-primary tabular-nums">
                      {broadcast.sentCount}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 px-3">
                    <span className="text-caption-1-regular text-text-tertiary">
                      {isKm ? "បរាជ័យ" : "Failed"}
                    </span>
                    <span className="text-headline-medium text-text-primary tabular-nums">
                      {broadcast.failedCount}
                    </span>
                  </div>
                </div>

                <div className="flex min-w-0 flex-col gap-2 rounded-xl bg-background-secondary-default p-4">
                  <span className="text-caption-1-medium text-text-tertiary">
                    {isKm ? "ខ្លឹមសារសារ" : "Message content"}
                  </span>
                  <p className="min-w-0 text-body-regular wrap-break-word whitespace-pre-wrap text-text-primary">
                    {broadcast.messageText}
                  </p>
                  {broadcast.ctaLabel && broadcast.ctaUrl ? (
                    <span className="min-w-0 text-body-2-medium break-all text-text-secondary">
                      {isKm ? "ប៊ូតុង៖" : "Button:"} {broadcast.ctaLabel} (
                      {broadcast.ctaUrl})
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-body-medium text-text-primary">
                    {isKm ? "អ្នកទទួល" : "Recipients"}
                  </h2>
                  <span className="shrink-0 text-body-2-regular text-text-tertiary tabular-nums">
                    {detailQuery.loading && recipients.length === 0
                      ? "…"
                      : recipients.length}
                  </span>
                </div>
                {detailQuery.loading && recipients.length === 0 ? (
                  <div className="flex flex-col gap-2">
                    <Skeleton style={{ height: "44px" }} />
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "75%" }}
                    />
                  </div>
                ) : recipients.length === 0 ? (
                  <p className="text-body-2-regular text-text-tertiary">
                    {isKm
                      ? "មិនទាន់មានកំណត់ត្រាអ្នកទទួលទេ។"
                      : "No recipients recorded."}
                  </p>
                ) : (
                  <div className="flex flex-col divide-y divide-separator-border rounded-xl border border-border-button-default">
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
                            <span className="truncate text-body-medium text-text-primary">
                              {fullName ||
                                handle ||
                                `ID ${recipient.externalUserId}`}
                            </span>
                            <span className="truncate font-mono text-caption-1-regular text-text-tertiary tabular-nums">
                              {recipient.errorMessage
                                ? recipient.errorMessage
                                : handle
                                  ? `${handle} · ID ${recipient.externalUserId}`
                                  : `ID ${recipient.externalUserId}`}
                            </span>
                          </div>
                          <Chip
                            variant="caption"
                            color={chipColor(badge.type)}
                            className="shrink-0"
                          >
                            {isKm ? badge.labelKm : badge.label}
                          </Chip>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-3">
              <Skeleton style={{ height: "64px" }} />
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "80%" }}
              />
            </div>
          )}
        </DrawerBody>
        {canModifyScheduled && broadcast ? (
          <DrawerFooter>
            <ButtonNextLink
              variant="secondary"
              size="small"
              leadingIcon={RiPencilLine}
              href={`/dashboard/broadcasts/${broadcast.id}/edit`}
              disabled={deleteBroadcast.pending}
            >
              {isKm ? "កែសម្រួល" : "Edit"}
            </ButtonNextLink>
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiDeleteBinLine}
              type="button"
              disabled={deleteBroadcast.pending}
              onClick={() => setDeleteConfirmOpen(true)}
            >
              {isKm ? "លុប" : "Delete"}
            </Button>
          </DrawerFooter>
        ) : null}
      </Drawer>

      <ConfirmModal
        variant="danger"
        isOpen={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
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
        confirmLabel={isKm ? "លុបសារជាក្រុម" : "Delete broadcast"}
        cancelLabel={isKm ? "បោះបង់" : "Cancel"}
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
  const canSend = !impersonation && hasStorePermission(role, "broadcasts:send")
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
    if (
      searchParams.get("create") === "1" &&
      canSend &&
      activeStore.botConnected
    ) {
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
          figure="no-files"
          size="page"
          title={
            isKm ? "ការផ្ញើសារជាក្រុមត្រូវបានដាក់កម្រិត" : "Broadcasts are restricted"
          }
          description={
            isKm
              ? "មានតែម្ចាស់ហាង និងអ្នកគ្រប់គ្រងប៉ុណ្ណោះដែលអាចមើល ឬផ្ញើសារជាក្រុមតាម Telegram បាន។"
              : "Only owners and managers can view or send Telegram broadcast campaigns."
          }
          actions={
            <ButtonNextLink size="small" href="/dashboard/customers">
              {isKm ? "ត្រឡប់ទៅអតិថិជន" : "Back to customers"}
            </ButtonNextLink>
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
              className={cx(
                "text-title-1-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "ផ្ញើសារជាក្រុម Telegram" : "Telegram broadcasts"}
            </h1>
            <p className="text-body-regular text-text-secondary">
              {isKm
                ? "ផ្ញើប្រូម៉ូសិន ការជូនដំណឹងស្តុកថ្មី ឬតាមដានអតិថិជនតាមក្រុមគោលដៅលើ Telegram។"
                : "Send promotional drops, restock alerts, or lead follow-ups to segmented Telegram customers."}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3 self-start sm:self-auto">
            {canSend && activeStore.botConnected ? (
              <ButtonNextLink
                size="small"
                leadingIcon={RiMegaphoneLine}
                href="/dashboard/broadcasts/new"
              >
                {isKm ? "បង្កើតសារថ្មី" : "New broadcast"}
              </ButtonNextLink>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <SegmentedControl
            className="max-w-full self-start overflow-x-auto"
            aria-label={isKm ? "តម្រងស្ថានភាពផ្ញើសារ" : "Broadcast status filters"}
            selectedKeys={[statusFilter]}
            onSelectionChange={(keys) => {
              const [next] = keys
              if (next != null) {
                setStatusFilter(next as StatusFilter)
                setPage(1)
              }
            }}
          >
            <SegmentedControlItem id="all">
              {isKm ? "ទាំងអស់" : "All"}
            </SegmentedControlItem>
            <SegmentedControlItem id="scheduled">
              {isKm ? "បានកំណត់ពេល" : "Scheduled"}
            </SegmentedControlItem>
            <SegmentedControlItem id="queued">
              {isKm ? "ក្នុងជួររង់ចាំ" : "Queued"}
            </SegmentedControlItem>
            <SegmentedControlItem id="sending">
              {isKm ? "កំពុងផ្ញើ" : "Sending"}
            </SegmentedControlItem>
            <SegmentedControlItem id="completed">
              {isKm ? "បានបញ្ចប់" : "Completed"}
            </SegmentedControlItem>
            <SegmentedControlItem id="failed">
              {isKm ? "បរាជ័យ" : "Failed"}
            </SegmentedControlItem>
          </SegmentedControl>
        </div>

        {broadcastsQuery.error && broadcasts.length > 0 ? (
          <DashboardInlineError
            message={broadcastsQuery.error.message}
            onRetry={() => void broadcastsQuery.refresh()}
            retrying={broadcastsQuery.refreshing}
          />
        ) : null}

        <DataTableCard
          label={isKm ? "លទ្ធផលសរុប" : "Total results"}
          count={
            isKm
              ? `${totalItems} សារ`
              : `${totalItems} ${totalItems === 1 ? "broadcast" : "broadcasts"}`
          }
          countLoading={broadcastsQuery.loading}
          isBusy={broadcastsQuery.isPlaceholderData}
          search={
            <DataTableSearch
              value={searchInput}
              placeholder={isKm ? "ស្វែងរកសារ" : "Search broadcasts"}
              aria-label={
                isKm
                  ? "ស្វែងរកឈ្មោះសារជាក្រុម ឬខ្លឹមសារសារ"
                  : "Search broadcast name or message"
              }
              clearLabel={isKm ? "សម្អាតការស្វែងរក" : "Clear broadcast search"}
              onChange={(value) => setSearchInput(value)}
            />
          }
          footer={
            totalItems > 20 ? (
              <ListPagination
                page={page}
                limit={20}
                totalItems={totalItems}
                onPageChange={setPage}
                isLoading={broadcastsQuery.isPlaceholderData}
                aria-label={isKm ? "ទំព័រសារជាក្រុម" : "Broadcasts pagination"}
              />
            ) : undefined
          }
        >
          {broadcastsQuery.loading ? (
            <DataTableSkeleton
              label={isKm ? "កំពុងផ្ទុកសារជាក្រុម" : "Loading broadcasts"}
              columns={5}
            />
          ) : broadcastsQuery.error && broadcasts.length === 0 ? (
            <DashboardQueryError
              title={
                isKm ? "មិនអាចផ្ទុកសារជាក្រុមបានទេ" : "Could not load broadcasts"
              }
              message={broadcastsQuery.error.message}
              onRetry={() => void broadcastsQuery.refresh()}
              retrying={broadcastsQuery.refreshing}
              framed={false}
            />
          ) : broadcasts.length === 0 ? (
            <DataTableMessage>
              {debouncedQuery || statusFilter !== "all" ? (
                <EmptyState
                  figure="no-results"
                  size="section"
                  title={
                    isKm
                      ? "រកមិនឃើញសារជាក្រុមដែលត្រូវគ្នាទេ"
                      : "No matching broadcasts"
                  }
                  description={
                    isKm
                      ? "សូមសម្អាតពាក្យស្វែងរក ឬប្តូរតម្រងស្ថានភាព។"
                      : "Try clearing your search or switching the status tab."
                  }
                  actions={
                    <Button
                      variant="secondary"
                      size="small"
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
                  figure="no-prompts"
                  size="section"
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
                  actions={
                    canManageBot ? (
                      <Button
                        size="small"
                        type="button"
                        onClick={() => setConnectBotOpen(true)}
                      >
                        {isKm ? "ភ្ជាប់បូត Telegram" : "Connect Telegram bot"}
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <EmptyState
                  figure="no-prompts"
                  size="section"
                  title={isKm ? "មិនទាន់មានសារជាក្រុមទេ" : "No broadcasts sent yet"}
                  description={
                    isKm
                      ? "ផ្ញើទៅកាន់អតិថិជនដែលបានចុច /start អតិថិជនទិញម្តងទៀត ឬតាមស្លាក CRM ជាក់លាក់។"
                      : "Reach customers who tapped /start, repeat buyers, or specific CRM label segments."
                  }
                  actions={
                    canSend ? (
                      <ButtonNextLink
                        size="small"
                        leadingIcon={RiMegaphoneLine}
                        href="/dashboard/broadcasts/new"
                      >
                        {isKm ? "បង្កើតសារជាក្រុមដំបូង" : "Create first broadcast"}
                      </ButtonNextLink>
                    ) : undefined
                  }
                />
              )}
            </DataTableMessage>
          ) : (
            <>
              <DataTableList className="md:hidden">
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
                      className="flex w-full flex-col gap-2 px-3 py-3.5 text-start transition-none hover:bg-background-secondary-default"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-body-medium text-text-primary">
                          {item.title}
                        </span>
                        <Chip
                          variant="caption"
                          color={chipColor(statusMeta.type)}
                          className="shrink-0"
                        >
                          {isKm ? statusMeta.labelKm : statusMeta.label}
                        </Chip>
                      </div>
                      <p className="line-clamp-2 text-body-2-regular text-text-secondary">
                        {item.messageText}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-caption-1-regular text-text-tertiary tabular-nums">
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
              </DataTableList>

              <div className="hidden md:block">
                <Table
                  aria-label={isKm ? "សារជាក្រុម" : "Broadcasts"}
                  className="table-fixed"
                >
                  <TableHeader>
                    <TableColumn isRowHeader className="w-[34%]">
                      {isKm ? "សារជាក្រុម" : "Broadcast"}
                    </TableColumn>
                    <TableColumn className="w-[22%]">
                      {isKm ? "អ្នកទទួល" : "Audience"}
                    </TableColumn>
                    <TableColumn className="w-[16%] text-end">
                      {isKm ? "ការដឹកជញ្ជូន" : "Delivery"}
                    </TableColumn>
                    <TableColumn className="w-[12%]">
                      {isKm ? "ស្ថានភាព" : "Status"}
                    </TableColumn>
                    <TableColumn className="w-[16%] text-end">
                      {isKm ? "កាលបរិច្ឆេទ" : "Time"}
                    </TableColumn>
                  </TableHeader>
                  <TableBody>
                    {broadcasts.map((item) => {
                      const statusMeta = STATUS_BADGE[item.status]
                      return (
                        <TableRow
                          key={item.id}
                          id={item.id}
                          onAction={() => {
                            setSelectedBroadcast(item)
                            setSelectedId(item.id)
                          }}
                          className="cursor-pointer hover:bg-background-secondary-default"
                        >
                          <TableCell>
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedBroadcast(item)
                                  setSelectedId(item.id)
                                }}
                                className="w-fit max-w-full cursor-pointer truncate rounded-sm text-start text-body-medium text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                              >
                                {item.title}
                              </button>
                              <span className="truncate text-body-2-regular text-text-tertiary">
                                {item.messageText}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <span className="block truncate">
                              {isKm
                                ? AUDIENCE_LABELS[item.audienceMode].titleKm
                                : AUDIENCE_LABELS[item.audienceMode].title}
                            </span>
                          </TableCell>
                          <TableCell className="text-end whitespace-nowrap tabular-nums">
                            {item.sentCount}/{item.totalRecipients}
                            {item.failedCount > 0 ? (
                              <span className="ms-1 text-caption-1-regular text-text-tertiary">
                                ({item.failedCount} {isKm ? "បរាជ័យ" : "failed"})
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Chip
                              variant="bold"
                              color={chipColor(statusMeta.type)}
                            >
                              {isKm ? statusMeta.labelKm : statusMeta.label}
                            </Chip>
                          </TableCell>
                          <TableCell className="text-end whitespace-nowrap tabular-nums">
                            {item.status === "scheduled" && item.scheduledAt
                              ? formatBroadcastDateTime(item.scheduledAt, isKm)
                              : formatBroadcastDateTime(item.createdAt, isKm)}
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
