"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useLocale } from "next-intl"
import { Notification03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { NotificationItem } from "@hangbong/contracts"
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
  NotificationRow,
  useMinuteNow,
  useOpenNotification,
} from "@/components/notifications/notification-row"
import {
  useNotifications,
  type NotificationsConnectionState,
} from "@/components/notifications/notifications-provider"
import { cn } from "@/lib/utils"

type NotificationFilter = "all" | "unread"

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
    <DropdownMenu open={open} onOpenChange={setOpen}>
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
              className="pointer-events-none absolute -end-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-fill-red px-1 text-body-micro-medium leading-none text-text-white tabular-nums ring-2 ring-bg-primary select-none"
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
        className="w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border-gray bg-bg-primary p-0 shadow-high data-[state=closed]:duration-150 data-[state=open]:duration-200 sm:w-96"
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
                  <div
                    key={index}
                    className="flex items-start gap-2.5 px-3.5 py-2.5"
                  >
                    <Skeleton
                      width="16px"
                      height="16px"
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton width="65%" height="18px" />
                      <Skeleton width="90%" height="16px" />
                    </div>
                  </div>
                ))}
              </SkeletonGroup>
            ) : error && items.length === 0 ? (
              <EmptyState
                size="inline"
                icon="triangle-warning"
                title={
                  isKm
                    ? "មិនអាចផ្ទុកការជូនដំណឹងបានទេ"
                    : "Could not load notifications"
                }
                action={
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    loading={{ isLoading: refreshing }}
                    onClick={() => void refresh()}
                  >
                    {isKm ? "ព្យាយាមម្តងទៀត" : "Try again"}
                  </Button>
                }
                className="px-4 py-8"
              />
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
              visibleItems.map((item) => (
                <NotificationRow
                  key={item.id}
                  item={item}
                  nowMs={nowMs}
                  isKm={isKm}
                  onOpen={handleOpen}
                  className="px-3.5 py-2.5"
                />
              ))
            )}
          </div>
        </ScrollArea>

        {viewAllHref ? (
          <>
            <Separator />
            <div className="p-2">
              <Button
                type="button"
                mode="ghost"
                size="small"
                onClick={() => handleViewAll(viewAllHref)}
                className="w-full justify-center text-text-secondary"
              >
                {isKm ? "មើលទាំងអស់" : "View all notifications"}
              </Button>
            </div>
          </>
        ) : hasMore ? (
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
