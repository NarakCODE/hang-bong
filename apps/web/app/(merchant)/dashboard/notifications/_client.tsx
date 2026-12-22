"use client"

import * as React from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { SettingsIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { NotificationItem } from "@hangbong/contracts"

import { Button } from "@workspace/ui/components/ui/button"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import { Tooltip } from "@workspace/ui/components/ui/tooltip"
import { useAccess } from "@/components/auth/access-provider"
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  NotificationRow,
  useMinuteNow,
  useOpenNotification,
} from "@/components/notifications/notification-row"
import { useNotifications } from "@/components/notifications/notifications-provider"
import { useNotificationsFeed } from "@/hooks"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  groupNotificationsByPeriod,
  selectUnreadView,
  type NotificationPeriod,
} from "@/lib/notifications"
import { rememberSettingsReturnHref } from "@/lib/settings-navigation"
import { cn } from "@/lib/utils"

type NotificationFilter = "all" | "unread"

const PERIOD_LABELS: Record<NotificationPeriod, { en: string; km: string }> = {
  today: { en: "Today", km: "ថ្ងៃនេះ" },
  yesterday: { en: "Yesterday", km: "ម្សិលមិញ" },
  week: { en: "Last 7 days", km: "៧ ថ្ងៃចុងក្រោយ" },
  earlier: { en: "Earlier", km: "មុននេះ" },
}

const readIds = (items: readonly NotificationItem[]) =>
  new Set(items.filter((item) => item.readAt !== null).map((item) => item.id))

function NotificationListSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="flex flex-col gap-2">
      <SkeletonText variant="text-body-mini-medium" width="48px" />
      <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary">
        {["44%", "58%", "38%", "52%", "46%", "34%"].map((width) => (
          <div key={width} className="flex items-start gap-3 px-4 py-3">
            <Skeleton width="16px" height="16px" className="shrink-0" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <SkeletonText variant="text-body-small-medium" width={width} />
              <SkeletonText variant="text-body-mini-regular" width="70%" />
            </div>
          </div>
        ))}
      </div>
    </SkeletonGroup>
  )
}

export default function NotificationsPageClient() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const access = useAccess()
  const impersonation = useImpersonationSession()
  const { locale } = useHangBong()
  const isKm = locale === "km"
  const nowMs = useMinuteNow()
  const openNotification = useOpenNotification()
  const recent = useNotifications()

  const filter: NotificationFilter =
    searchParams.get("filter") === "unread" ? "unread" : "all"
  const showUnread = filter === "unread"

  // Asks the server, so unread items older than the loaded ones show up too.
  const unread = useNotificationsFeed({
    principalId: access?.user.id ?? "",
    impersonationSessionId: impersonation?.id ?? null,
    unreadOnly: true,
    enabled: showUnread,
  })
  const [hiddenIds, setHiddenIds] = React.useState<ReadonlySet<string>>(() =>
    readIds(unread.state.items)
  )
  const [markingAll, setMarkingAll] = React.useState(false)

  const items = React.useMemo(
    () =>
      showUnread
        ? selectUnreadView(unread.state.items, recent.items, hiddenIds)
        : recent.items,
    [hiddenIds, recent.items, showUnread, unread.state.items]
  )
  const feed = showUnread
    ? { ...unread, hasMore: unread.state.hasMore }
    : recent

  const storeNames = new Map(
    (access?.memberships ?? []).map((store) => [store.id, store.name])
  )

  const setFilter = (next: NotificationFilter) => {
    if (next === "unread") setHiddenIds(readIds(unread.state.items))
    const params = new URLSearchParams(searchParams.toString())
    if (next === "unread") params.set("filter", next)
    else params.delete("filter")
    const query = params.toString()
    window.history.replaceState(
      null,
      "",
      query ? `${pathname}?${query}` : pathname
    )
  }

  const showMarkReadError = () =>
    toast.error({
      heading: isKm ? "មិនអាចសម្គាល់ថាបានអានទេ" : "Could not mark as read",
      description: isKm ? "សូមព្យាយាមម្តងទៀត។" : "Please try again.",
    })

  const handleMarkRead = async (item: NotificationItem) => {
    if (!(await recent.markRead(item.id))) showMarkReadError()
  }

  const handleMarkAllRead = async () => {
    setMarkingAll(true)
    const done = await recent.markAllRead()
    setMarkingAll(false)
    if (!done) {
      showMarkReadError()
      return
    }
    // Clearing everything should empty the Unread tab right away.
    setHiddenIds((prev) => new Set([...prev, ...items.map((item) => item.id)]))
  }

  const loadingLabel = isKm ? "កំពុងផ្ទុកការជូនដំណឹង" : "Loading notifications"

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-4 md:p-6">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h1
          className={cn(
            "min-w-0 text-title-mini-medium text-text-primary",
            isKm && "leading-relaxed"
          )}
        >
          {isKm ? "ការជូនដំណឹង" : "Notifications"}
        </h1>
        <div className="flex shrink-0 items-center gap-2">
          {recent.unreadCount > 0 ? (
            <Button
              type="button"
              mode="secondary"
              iconStart="check"
              loading={{ isLoading: markingAll }}
              onClick={() => void handleMarkAllRead()}
            >
              {isKm ? "អានទាំងអស់" : "Mark all read"}
            </Button>
          ) : null}
          <Tooltip content={isKm ? "ការកំណត់ការជូនដំណឹង" : "Notification settings"}>
            <Button
              mode="ghost"
              size="icon-sm"
              href="/settings/notifications"
              aria-label={isKm ? "ការកំណត់ការជូនដំណឹង" : "Notification settings"}
              onClick={() => rememberSettingsReturnHref(pathname)}
            >
              <HugeiconsIcon
                icon={SettingsIcon}
                strokeWidth={2}
                aria-hidden="true"
              />
            </Button>
          </Tooltip>
        </div>
      </div>

      <SegmentedToggleGroup.Root
        size="regular"
        value={filter}
        onValueChange={(next) => setFilter(next as NotificationFilter)}
        aria-label={isKm ? "តម្រងការជូនដំណឹង" : "Filter notifications"}
        className="w-full border-b border-border-gray pb-2"
      >
        <SegmentedToggleGroup.Item value="all">
          {isKm ? "ទាំងអស់" : "All"}
        </SegmentedToggleGroup.Item>
        <SegmentedToggleGroup.Item value="unread" className="gap-1.5">
          <span>{isKm ? "មិនទាន់អាន" : "Unread"}</span>
          <span className="min-w-4 text-center text-body-mini-regular text-text-tertiary tabular-nums">
            {recent.unreadCount}
          </span>
        </SegmentedToggleGroup.Item>
      </SegmentedToggleGroup.Root>

      {feed.error && items.length === 0 ? (
        <DashboardQueryError
          title={
            isKm ? "មិនអាចផ្ទុកការជូនដំណឹងបានទេ" : "Could not load notifications"
          }
          message={feed.error}
          onRetry={() => void feed.refresh()}
          retrying={feed.refreshing}
        />
      ) : nowMs === null || (feed.loading && items.length === 0) ? (
        <NotificationListSkeleton label={loadingLabel} />
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
          <EmptyState
            size="section"
            icon="bell"
            title={
              showUnread
                ? isKm
                  ? "អ្នកបានអានទាំងអស់ហើយ"
                  : "You’re all caught up"
                : isKm
                  ? "មិនទាន់មានការជូនដំណឹងទេ"
                  : "No notifications yet"
            }
            description={
              showUnread
                ? undefined
                : isKm
                  ? "ការបញ្ជាទិញថ្មី ការទូទាត់ ស្តុកទាប និងព័ត៌មានគណនីនឹងបង្ហាញនៅទីនេះ។"
                  : "New orders, payments, low stock, and account updates appear here."
            }
          />
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {groupNotificationsByPeriod(items, nowMs).map(
            ({ period, items: groupItems }) => (
              <section
                key={period}
                aria-labelledby={`notifications-${period}`}
                className="flex flex-col gap-2"
              >
                <h2
                  id={`notifications-${period}`}
                  className={cn(
                    "text-body-mini-medium text-text-secondary",
                    isKm && "leading-relaxed"
                  )}
                >
                  {isKm ? PERIOD_LABELS[period].km : PERIOD_LABELS[period].en}
                </h2>
                <ul className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary">
                  {groupItems.map((item) => (
                    <li key={item.id}>
                      <NotificationRow
                        item={item}
                        nowMs={nowMs}
                        isKm={isKm}
                        storeName={
                          storeNames.size > 1 && item.storeId
                            ? storeNames.get(item.storeId)
                            : undefined
                        }
                        onOpen={openNotification}
                        onMarkRead={(target) => void handleMarkRead(target)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            )
          )}
          {feed.hasMore ? (
            <div className="flex flex-col items-center gap-2">
              {feed.loadMoreFailed ? (
                <p
                  role="alert"
                  className="text-body-small-regular text-text-secondary"
                >
                  {isKm
                    ? "មិនអាចផ្ទុកការជូនដំណឹងចាស់ៗបានទេ"
                    : "Could not load older notifications"}
                </p>
              ) : null}
              <Button
                type="button"
                mode="secondary"
                loading={{ isLoading: feed.loadingMore }}
                onClick={() => void feed.loadMore()}
              >
                {feed.loadMoreFailed
                  ? isKm
                    ? "ព្យាយាមម្តងទៀត"
                    : "Try again"
                  : isKm
                    ? "បង្ហាញចាស់ៗ"
                    : "Show older"}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
