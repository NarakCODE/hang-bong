"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useLocale } from "next-intl"
import {
  AlertCircleIcon,
  CheckIcon,
  InfoIcon,
  TriangleAlertIcon,
} from "lucide-react"

import type {
  NotificationItem,
  NotificationSeverity,
} from "@hangbong/contracts"
import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { ScrollArea } from "@workspace/ui/components/ui/scroll-area"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import { requestGuardedNavigation } from "@/lib/unsaved-navigation-guard"
import {
  useNotifications,
  type NotificationsConnectionState,
} from "@/components/notifications/notifications-provider"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Notification03Icon } from "@hugeicons/core-free-icons";

type NotificationFilter = "all" | "unread"

const SEVERITY_META: Record<
  NotificationSeverity,
  {
    icon: typeof InfoIcon
    iconClass: string
    badgeType: BadgeType
    label: string
  }
> = {
  info: {
    icon: InfoIcon,
    iconClass: "text-blue-emphasis",
    badgeType: "blue",
    label: "Info",
  },
  success: {
    icon: CheckIcon,
    iconClass: "text-green-emphasis",
    badgeType: "green",
    label: "Success",
  },
  warning: {
    icon: TriangleAlertIcon,
    iconClass: "text-amber-emphasis",
    badgeType: "amber",
    label: "Warning",
  },
  critical: {
    icon: AlertCircleIcon,
    iconClass: "text-red-emphasis",
    badgeType: "red",
    label: "Critical",
  },
}

function isSafeInternalHref(href: string | null): href is string {
  return Boolean(href && href.startsWith("/") && !href.startsWith("//"))
}

function formatRelativeTimestamp(iso: string, nowMs: number | null): string {
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return ""
  if (nowMs === null) return ""
  const diffSeconds = Math.max(0, Math.floor((nowMs - ts) / 1000))
  if (diffSeconds < 60) return "Just now"
  const diffMinutes = Math.floor(diffSeconds / 60)
  if (diffMinutes < 60) return `${diffMinutes}m ago`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 7) return `${diffDays}d ago`
  return new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  })
}

function connectionPillProps(
  connectionState: NotificationsConnectionState
): { title: string; type: BadgeType } | null {
  if (connectionState === "reconnecting") {
    return { title: "Reconnecting", type: "amber" }
  }
  if (connectionState === "polling") {
    return { title: "Polling", type: "amber" }
  }
  return null
}

export function NotificationBell() {
  const router = useRouter()
  const isKm = useLocale() === "km"
  const {
    items,
    unreadCount,
    hasMore,
    loading,
    loadingMore,
    connectionState,
    markRead,
    markAllRead,
    loadMore,
  } = useNotifications()

  const [open, setOpen] = React.useState(false)
  const [openedAtMs, setOpenedAtMs] = React.useState<number | null>(null)
  const [filter, setFilter] = React.useState<NotificationFilter>("all")
  const [markingAll, setMarkingAll] = React.useState(false)

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (nextOpen) {
      setOpenedAtMs(Date.now())
    }
  }

  const visibleItems = React.useMemo(
    () =>
      filter === "unread" ? items.filter((item) => item.readAt === null) : items,
    [filter, items]
  )

  const statusPill = connectionPillProps(connectionState)

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return
    setMarkingAll(true)
    try {
      await markAllRead()
    } finally {
      setMarkingAll(false)
    }
  }

  const handleItemClick = (item: NotificationItem) => {
    if (item.readAt === null) {
      void markRead(item.id)
    }
    setOpen(false)
    if (isSafeInternalHref(item.href)) {
      const targetHref = item.href
      requestGuardedNavigation(targetHref, () => {
        notifyNavigationStart(targetHref)
        router.push(targetHref)
      })
    }
  }

  return (
    <DropdownMenu open={open} onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          mode="ghost"
          size="icon-sm"
          aria-label={
            unreadCount > 0
              ? isKm
                ? `ការជូនដំណឹង (${unreadCount} មិនទាន់អាន)`
                : `Notifications (${unreadCount} unread)`
              : isKm
                ? "ការជូនដំណឹង"
                : "Notifications"
          }
          className="relative"
        >
          <HugeiconsIcon
            icon={Notification03Icon}
            strokeWidth={1.75}
            aria-hidden="true"
            className="size-4 shrink-0"
          />
          {unreadCount > 0 ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-0.5 -end-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-fill-red px-1 text-body-micro-medium leading-none text-text-white ring-2 ring-bg-primary tabular-nums select-none"
            >
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={8}
        restoreTriggerFocus
        className="w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border-gray bg-bg-primary p-0 shadow-high data-[state=open]:duration-200 data-[state=closed]:duration-150 sm:w-96"
      >
        <div className="flex min-h-8 items-center justify-between gap-2 px-3.5 pt-3 pb-2">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="text-body-regular-medium text-text-primary">
              {isKm ? "ការជូនដំណឹង" : "Notifications"}
            </h2>
            {statusPill ? (
              <Badge
                title={statusPill.title}
                type={statusPill.type}
                size="micro"
              />
            ) : null}
          </div>

          {unreadCount > 0 ? (
            <Button
              mode="ghost"
              size="small"
              iconStart="check"
              loading={{ isLoading: markingAll }}
              onClick={() => void handleMarkAllRead()}
              className="text-text-secondary"
            >
              {isKm ? "អានទាំងអស់" : "Mark all read"}
            </Button>
          ) : null}
        </div>

        <div className="px-3.5 pb-2.5">
          <SegmentedToggleGroup.Root
            aria-label={isKm ? "តម្រងការជូនដំណឹង" : "Filter notifications"}
            value={filter}
            onValueChange={(value) => setFilter(value as NotificationFilter)}
          >
            <SegmentedToggleGroup.Item value="all">
              {isKm ? "ទាំងអស់" : "All"}
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="unread" className="gap-1.5">
              <span>{isKm ? "មិនទាន់អាន" : "Unread"}</span>
              <span
                aria-hidden={unreadCount === 0 ? true : undefined}
                className={cn(
                  "min-w-5 text-center text-body-mini-medium text-text-secondary tabular-nums",
                  unreadCount === 0 && "invisible"
                )}
              >
                {unreadCount}
              </span>
            </SegmentedToggleGroup.Item>
          </SegmentedToggleGroup.Root>
        </div>

        <Separator />

        <ScrollArea viewportClassName="max-h-96 overscroll-contain">
          <div className="divide-y divide-border-gray">
          {loading && items.length === 0 ? (
            <SkeletonGroup
              label="Loading notifications"
              className="divide-y divide-border-gray"
            >
              {[0, 1, 2].map((index) => (
                <div key={index} className="flex items-start gap-2.5 px-3.5 py-2.5">
                  <Skeleton width="16px" height="16px" className="mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton width="65%" height="18px" />
                    <Skeleton width="90%" height="16px" />
                  </div>
                </div>
              ))}
            </SkeletonGroup>
          ) : visibleItems.length === 0 ? (
            <EmptyState
              size="inline"
              icon="bell"
              title={
                filter === "unread"
                  ? isKm
                    ? "គ្មានការជូនដំណឹងមិនទាន់អានទេ"
                    : "No unread notifications"
                  : isKm
                    ? "មិនទាន់មានការជូនដំណឹងទេ"
                    : "No notifications yet"
              }
              description={
                filter === "unread"
                  ? isKm
                    ? "ការជូនដំណឹងថ្មីៗទាំងអស់ត្រូវបានអានរួចហើយ។"
                    : "All recent notifications have been read."
                  : isKm
                    ? "ការជូនដំណឹងអំពីការបញ្ជាទិញ ស្តុកទំនិញ និងគណនីនឹងបង្ហាញនៅទីនេះ។"
                    : "Order, stock, and account alerts appear here."
              }
              className="px-4 py-8"
            />
          ) : (
            visibleItems.map((item) => {
              const severity = SEVERITY_META[item.severity]
              const SeverityIcon = severity.icon
              const isUnread = item.readAt === null
              const timeLabel = formatRelativeTimestamp(
                item.createdAt,
                openedAtMs
              )

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleItemClick(item)}
                  className={cn(
                    "flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-none hover:bg-control-hover focus-visible:bg-control-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none",
                    isUnread && "bg-bg-secondary"
                  )}
                >
                  <SeverityIcon
                    aria-hidden="true"
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      severity.iconClass
                    )}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-body-small-medium text-text-primary">
                        {item.title}
                      </span>
                      {timeLabel ? (
                        <span className="shrink-0 text-body-mini-regular text-text-tertiary tabular-nums">
                          {timeLabel}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-body-mini-regular text-text-secondary">
                      {item.body}
                    </p>
                    {item.severity === "warning" ||
                    item.severity === "critical" ? (
                      <Badge
                        title={severity.label}
                        type={severity.badgeType}
                        size="micro"
                        className="mt-1.5"
                      />
                    ) : null}
                  </div>

                  {isUnread ? (
                    <span className="mt-1.5 inline-flex shrink-0 items-center">
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full bg-blue-emphasis"
                      />
                      <span className="sr-only">
                        {isKm ? "មិនទាន់អាន" : "Unread"}
                      </span>
                    </span>
                  ) : null}
                </button>
              )
            })
          )}
          </div>
        </ScrollArea>

        {hasMore ? (
          <>
            <Separator />
            <div className="p-2">
              <Button
                mode="ghost"
                size="small"
                iconStart="refresh"
                loading={{ isLoading: loadingMore }}
                onClick={() => void loadMore()}
                className="w-full justify-center text-text-secondary"
              >
                {isKm ? "ផ្ទុកបន្ថែម" : "Load more"}
              </Button>
            </div>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
