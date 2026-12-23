"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useLocale } from "next-intl"
import { RiNotification3Line, RiNotificationOffLine } from "@remixicon/react"
import type { NotificationItem } from "@hangbong/contracts"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import {
  Popover,
  PopoverTrigger,
} from "@workspace/ui/components/base/popover/popover"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { cx } from "@workspace/ui/utils/cx"
import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import { requestGuardedNavigation } from "@/lib/unsaved-navigation-guard"
import {
  NotificationRow,
  useMinuteNow,
  useOpenNotification,
} from "@/components/notifications/notification-row"
import {
  useNotifications,
  type NotificationsConnectionState,
} from "@/components/notifications/notifications-provider"

type NotificationFilter = "all" | "unread"

const CONNECTION_LABEL: Partial<Record<NotificationsConnectionState, string>> =
  {
    reconnecting: "Reconnecting",
    polling: "Polling",
  }

function TabLabel({
  label,
  count,
  khmerClass,
}: {
  label: string
  count: number
  khmerClass?: string
}) {
  return (
    <span className={cx("inline-flex items-center gap-1.5", khmerClass)}>
      {label}
      <span className="inline-flex min-w-5 items-center justify-center rounded-sm bg-badge-neutral-background px-1 py-px text-caption-1-medium text-text-secondary tabular-nums">
        {count}
      </span>
    </span>
  )
}

export function NotificationBell({
  viewAllHref,
}: {
  /** Links to the full page instead of loading more in the menu. */
  viewAllHref?: string
}) {
  const router = useRouter()
  const isKm = useLocale() === "km"
  const {
    items,
    unreadCount,
    hasMore,
    loading,
    loadingMore,
    error,
    refreshing,
    refresh,
    connectionState,
    markAllRead,
    loadMore,
  } = useNotifications()
  const nowMs = useMinuteNow()
  const openNotification = useOpenNotification()

  const [open, setOpen] = React.useState(false)
  const [filter, setFilter] = React.useState<NotificationFilter>("all")
  const [markingAll, setMarkingAll] = React.useState(false)

  const visibleItems = React.useMemo(
    () =>
      filter === "unread"
        ? items.filter((item) => item.readAt === null)
        : items,
    [filter, items]
  )

  const connectionLabel = CONNECTION_LABEL[connectionState]
  const khmerClass = isKm ? "leading-relaxed" : undefined

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return
    setMarkingAll(true)
    try {
      await markAllRead()
    } finally {
      setMarkingAll(false)
    }
  }

  const handleOpen = (item: NotificationItem) => {
    setOpen(false)
    openNotification(item)
  }

  const handleViewAll = (href: string) => {
    setOpen(false)
    requestGuardedNavigation(href, () => {
      notifyNavigationStart(href)
      router.push(href)
    })
  }

  return (
    <PopoverTrigger isOpen={open} onOpenChange={setOpen}>
      <IconButton
        aria-label={
          unreadCount > 0
            ? isKm
              ? `ការជូនដំណឹង (${unreadCount} មិនទាន់អាន)`
              : `Notifications (${unreadCount} unread)`
            : isKm
              ? "ការជូនដំណឹង"
              : "Notifications"
        }
      >
        <RiNotification3Line aria-hidden="true" />
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -end-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] leading-none font-semibold text-white tabular-nums ring-2 ring-background-full select-none"
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </IconButton>

      <Popover
        placement="bottom end"
        aria-label={isKm ? "ការជូនដំណឹង" : "Notifications"}
        className="w-107.5"
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="flex min-w-0 items-center gap-2">
                <h2
                  className={cx(
                    "text-title-3-medium text-text-primary",
                    khmerClass
                  )}
                >
                  {isKm ? "ការជូនដំណឹង" : "Notifications"}
                </h2>
                {connectionLabel ? (
                  <Chip variant="caption" color="yellow" className="py-0.5">
                    {connectionLabel}
                  </Chip>
                ) : null}
              </div>
              <p
                className={cx(
                  "text-body-regular text-text-secondary tabular-nums",
                  khmerClass
                )}
              >
                {unreadCount === 0
                  ? isKm
                    ? "គ្មានការជូនដំណឹងមិនទាន់អាន"
                    : "No unread notifications"
                  : isKm
                    ? `${unreadCount} មិនទាន់អាន`
                    : `${unreadCount} unread`}
              </p>
            </div>
            <LoadingButton
              type="button"
              variant="ghost"
              size="small"
              isLoading={markingAll}
              disabled={unreadCount === 0}
              onClick={() => void handleMarkAllRead()}
            >
              {isKm ? "អានទាំងអស់" : "Mark all read"}
            </LoadingButton>
          </div>

          <SegmentedControl
            aria-label={isKm ? "តម្រងការជូនដំណឹង" : "Filter notifications"}
            selectedKeys={[filter]}
            onSelectionChange={(keys) => {
              const [next] = keys
              if (next) setFilter(next as NotificationFilter)
            }}
            className="flex w-full"
          >
            <SegmentedControlItem id="all" className="flex-1">
              <TabLabel
                label={isKm ? "ទាំងអស់" : "All"}
                count={items.length}
                khmerClass={khmerClass}
              />
            </SegmentedControlItem>
            <SegmentedControlItem id="unread" className="flex-1">
              <TabLabel
                label={isKm ? "មិនទាន់អាន" : "Unread"}
                count={unreadCount}
                khmerClass={khmerClass}
              />
            </SegmentedControlItem>
          </SegmentedControl>
        </div>

        <div className="overflow-hidden rounded-2xl bg-background-secondary-default">
          <div className="max-h-[min(516px,60vh)] overflow-y-auto overscroll-contain bg-background-secondary-default p-2">
            {loading && items.length === 0 ? (
              <div
                role="status"
                aria-label="Loading notifications"
                className="flex flex-col gap-2"
              >
                {[0, 1, 2].map((index) => (
                  <div
                    key={index}
                    className="flex gap-3 rounded-notification-card bg-background-primary-default px-3 py-3"
                  >
                    <Skeleton shape="circle" className="size-10 shrink-0" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <Skeleton shape="text" className="h-4 w-2/3" />
                      <Skeleton shape="text" className="h-3.5 w-11/12" />
                    </div>
                  </div>
                ))}
              </div>
            ) : error && items.length === 0 ? (
              <div className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-2xl bg-background-primary-default px-6 text-center">
                <span className="flex size-11 items-center justify-center rounded-full bg-background-secondary-default text-foreground-icon-secondary">
                  <RiNotificationOffLine
                    className="size-5"
                    aria-hidden="true"
                  />
                </span>
                <p
                  className={cx(
                    "text-body-medium text-text-primary",
                    khmerClass
                  )}
                >
                  {isKm
                    ? "មិនអាចផ្ទុកការជូនដំណឹងបានទេ"
                    : "Could not load notifications"}
                </p>
                <LoadingButton
                  type="button"
                  variant="secondary"
                  size="small"
                  isLoading={refreshing}
                  onClick={() => void refresh()}
                >
                  {isKm ? "ព្យាយាមម្តងទៀត" : "Try again"}
                </LoadingButton>
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-2xl bg-background-primary-default px-6 text-center">
                <span className="flex size-11 items-center justify-center rounded-full bg-background-secondary-default text-foreground-icon-secondary">
                  <RiNotificationOffLine
                    className="size-5"
                    aria-hidden="true"
                  />
                </span>
                <p
                  className={cx(
                    "text-body-medium text-text-primary",
                    khmerClass
                  )}
                >
                  {filter === "unread"
                    ? isKm
                      ? "គ្មានការជូនដំណឹងមិនទាន់អានទេ"
                      : "No unread notifications"
                    : isKm
                      ? "អ្នកបានអានអស់ហើយ។"
                      : "You’re all caught up."}
                </p>
                <p
                  className={cx(
                    "max-w-64 text-body-regular text-text-secondary",
                    khmerClass
                  )}
                >
                  {filter === "unread"
                    ? isKm
                      ? "ការជូនដំណឹងថ្មីៗទាំងអស់ត្រូវបានអានរួចហើយ។"
                      : "All recent notifications have been read."
                    : isKm
                      ? "សកម្មភាពថ្មីនឹងបង្ហាញនៅទីនេះនៅពេលមាន។"
                      : "New activity will appear here when it arrives."}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {visibleItems.map((item) => (
                  <NotificationRow
                    key={item.id}
                    variant="card"
                    item={item}
                    nowMs={nowMs}
                    isKm={isKm}
                    onOpen={handleOpen}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {viewAllHref || hasMore ? (
          viewAllHref ? (
            <Button
              type="button"
              variant="secondary"
              size="small"
              className="w-full"
              onClick={() => handleViewAll(viewAllHref)}
            >
              {isKm ? "មើលទាំងអស់" : "View all notifications"}
            </Button>
          ) : (
            <LoadingButton
              type="button"
              variant="secondary"
              size="small"
              className="w-full"
              isLoading={loadingMore}
              onClick={() => void loadMore()}
            >
              {isKm ? "ផ្ទុកបន្ថែម" : "Load more"}
            </LoadingButton>
          )
        ) : null}
      </Popover>
    </PopoverTrigger>
  )
}
