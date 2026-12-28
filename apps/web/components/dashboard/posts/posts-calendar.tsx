"use client"

import * as React from "react"
import {
  RiAddLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
} from "@remixicon/react"
import type { PlannedPostStatus } from "@hangbong/contracts"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { cx } from "@workspace/ui/utils/cx"
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { NeedsYou } from "@/components/dashboard/posts/needs-you"
import {
  NETWORK_ICONS,
  PostStatusChip,
  PostSummary,
} from "@/components/dashboard/posts/post-parts"
import { PostModal } from "@/components/dashboard/posts/post-modal"
import { useContentCalendar } from "@/hooks"
import {
  addDays,
  calendarDays,
  dayKey,
  formatCalendarDate,
  formatPostTime,
  groupByDay,
  mergeCalendar,
  NETWORK_LABELS,
  POST_STATUS,
  shiftAnchor,
  type CalendarItem,
  type CalendarView,
} from "@/lib/content-calendar"

const MONTH_CELL_POSTS = 3

const CELL_COLORS: Record<PlannedPostStatus, string> = {
  scheduled: "bg-status-blue-background text-status-blue-text",
  publishing: "bg-status-blue-background text-status-blue-text",
  published: "bg-status-lime-background text-status-lime-text",
  reminded: "bg-status-yellow-background text-status-yellow-text",
  stopped: "bg-status-rose-background text-status-rose-text",
}

function describeItem(item: CalendarItem, isKm: boolean): string {
  const name = (isKm && item.productNameKm) || item.productName
  const status = POST_STATUS[item.status][isKm ? "km" : "en"]
  return `${formatPostTime(item.at)} ${name}, ${NETWORK_LABELS[item.network]}, ${status}`
}

function CellPost({
  item,
  isKm,
  onOpen,
}: {
  item: CalendarItem
  isKm: boolean
  onOpen: () => void
}) {
  const Icon = NETWORK_ICONS[item.network]
  return (
    <button
      type="button"
      aria-label={describeItem(item, isKm)}
      onClick={onOpen}
      className={cx(
        "flex w-full min-w-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-start text-caption-1-medium outline-none hover:opacity-85 focus-visible:ring-2 focus-visible:ring-border-focus-ring",
        CELL_COLORS[item.status]
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="shrink-0 tabular-nums">{formatPostTime(item.at)}</span>
      <span className={cx("truncate", isKm && "leading-relaxed")}>
        {(isKm && item.productNameKm) || item.productName}
      </span>
    </button>
  )
}

function DayCell({
  day,
  items,
  view,
  isOutside,
  isToday,
  canPlan,
  isKm,
  onOpen,
  onPlan,
  onShowAll,
}: {
  day: Date
  items: readonly CalendarItem[]
  view: CalendarView
  /** Belongs to the month before or after. */
  isOutside: boolean
  isToday: boolean
  canPlan: boolean
  isKm: boolean
  onOpen: (item: CalendarItem) => void
  onPlan: () => void
  onShowAll: () => void
}) {
  const label = formatCalendarDate(day, "long", isKm)
  // Never hide a single post behind "1 more": it takes the same space.
  const shown =
    view === "week" || items.length <= MONTH_CELL_POSTS + 1
      ? items
      : items.slice(0, MONTH_CELL_POSTS)
  return (
    <li
      aria-label={label}
      className={cx(
        "group/day flex min-w-0 flex-col gap-1 border-e border-b border-separator-border p-1.5 nth-[7n]:border-e-0",
        view === "week" ? "min-h-96" : "min-h-32"
      )}
    >
      <div className="flex h-7 items-center justify-between">
        <span
          aria-current={isToday ? "date" : undefined}
          className={cx(
            "flex size-7 items-center justify-center rounded-full text-body-2-medium tabular-nums",
            isToday
              ? "bg-accent-600 text-text-white"
              : isOutside
                ? "text-text-tertiary"
                : "text-text-primary"
          )}
        >
          {day.getDate()}
        </span>
        {canPlan ? (
          <IconButton
            size="xs"
            icon={RiAddLine}
            aria-label={isKm ? `ការផុសថ្មី ${label}` : `New post, ${label}`}
            className="opacity-0 group-hover/day:opacity-100 focus-visible:opacity-100"
            onClick={onPlan}
          />
        ) : null}
      </div>
      {shown.map((item) => (
        <CellPost
          key={item.key}
          item={item}
          isKm={isKm}
          onOpen={() => onOpen(item)}
        />
      ))}
      {shown.length < items.length ? (
        <button
          type="button"
          onClick={onShowAll}
          className="cursor-pointer rounded-md px-1.5 py-0.5 text-start text-caption-1-medium text-text-secondary outline-none hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring"
        >
          {isKm
            ? `${items.length - shown.length} ទៀត`
            : `${items.length - shown.length} more`}
        </button>
      ) : null}
    </li>
  )
}

/** Phones: one list, with only the days that have posts, from today on. */
function Agenda({
  days,
  itemsByDay,
  todayKey,
  isKm,
  photoOf,
  onOpen,
}: {
  days: readonly Date[]
  itemsByDay: ReadonlyMap<string, CalendarItem[]>
  todayKey: string
  isKm: boolean
  photoOf: (productId: string | null) => string | null
  onOpen: (item: CalendarItem) => void
}) {
  const [showsEarlier, setShowsEarlier] = React.useState(false)
  const showsToday = days.some((day) => dayKey(day) === todayKey)
  const isEarlier = (day: Date) => showsToday && dayKey(day) < todayKey
  const earlier = days
    .filter(isEarlier)
    .reduce((sum, day) => sum + (itemsByDay.get(dayKey(day))?.length ?? 0), 0)
  const shown = days.filter((day) => showsEarlier || !isEarlier(day))
  const isEmpty = !shown.some((day) => itemsByDay.has(dayKey(day)))
  return (
    <div className="flex flex-col gap-5">
      {earlier > 0 && !showsEarlier ? (
        <Button
          variant="secondary"
          size="small"
          className="self-start"
          onClick={() => setShowsEarlier(true)}
        >
          {isKm
            ? `បង្ហាញការផុសមុនៗ ${earlier}`
            : `Show ${earlier} earlier ${earlier === 1 ? "post" : "posts"}`}
        </Button>
      ) : null}
      {isEmpty ? (
        <div className="rounded-2xl surface-card p-6">
          <EmptyState
            figure="no-results"
            size="section"
            title={
              earlier > 0
                ? isKm
                  ? "មិនមានការផុសនៅខាងមុខទេ"
                  : "Nothing planned from today"
                : isKm
                  ? "មិនទាន់មានការផុសទេ"
                  : "No posts yet"
            }
            description={
              isKm
                ? "ចុច «ការផុសថ្មី» ដើម្បីសរសេរមួយ។"
                : "Press New post to write one."
            }
          />
        </div>
      ) : null}
      {shown.map((day) => {
        const key = dayKey(day)
        const items = itemsByDay.get(key)
        if (!items) return null
        return (
          <section key={key} className="flex flex-col gap-2">
            <h2
              className={cx(
                "text-body-2-medium text-text-secondary",
                isKm && "leading-relaxed"
              )}
            >
              {key === todayKey ? (isKm ? "ថ្ងៃនេះ · " : "Today · ") : ""}
              {formatCalendarDate(day, "long", isKm)}
            </h2>
            <ul className="flex flex-col divide-y divide-separator-border overflow-hidden rounded-2xl surface-card">
              {items.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => onOpen(item)}
                    className="flex w-full min-w-0 cursor-pointer items-center gap-3 px-3 py-3 text-start outline-none hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-inset"
                  >
                    <PostSummary
                      photo={photoOf(item.productId)}
                      title={(isKm && item.productNameKm) || item.productName}
                      detail={`${formatPostTime(item.at)} · ${NETWORK_LABELS[item.network]}`}
                    />
                    <PostStatusChip status={item.status} isKm={isKm} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

/** The month or week, under the posts that wait for the seller. */
export function PostsCalendar({
  storeId,
  initialDay,
  initialPostId,
  isKm,
  photoOf,
  impersonationSessionId,
  onPlan,
}: {
  storeId: string
  initialDay: Date | null
  /** A post to open right away, from a notification's link. */
  initialPostId: string | null
  isKm: boolean
  photoOf: (productId: string | null) => string | null
  impersonationSessionId?: string
  onPlan: (day: Date) => void
}) {
  const [view, setView] = React.useState<CalendarView>("month")
  const [anchor, setAnchor] = React.useState(() => initialDay ?? new Date())
  const [openKey, setOpenKey] = React.useState(initialPostId)

  const days = React.useMemo(() => calendarDays(anchor, view), [anchor, view])
  const range = React.useMemo(
    () => ({
      from: days[0]!.toISOString(),
      to: addDays(days.at(-1)!, 1).toISOString(),
    }),
    [days]
  )
  const calendar = useContentCalendar(storeId, range, {
    impersonationSessionId,
  })
  const items = React.useMemo(
    () => (calendar.data ? mergeCalendar(calendar.data) : []),
    [calendar.data]
  )
  const itemsByDay = React.useMemo(() => groupByDay(items), [items])
  const needsYou = React.useMemo(
    () =>
      mergeCalendar({
        planned: calendar.data?.needsYou ?? [],
        channelPosts: [],
      }),
    [calendar.data]
  )
  const openItem =
    [...items, ...needsYou].find((item) => item.key === openKey) ?? null

  const todayKey = dayKey(new Date())
  const title =
    view === "month"
      ? formatCalendarDate(anchor, "month", isKm)
      : `${formatCalendarDate(days[0]!, "short", isKm)} – ${formatCalendarDate(days[6]!, "short", isKm)}, ${days[6]!.getFullYear()}`

  return (
    <div className="flex flex-col gap-4">
      <NeedsYou
        items={needsYou}
        isKm={isKm}
        photoOf={photoOf}
        impersonationSessionId={impersonationSessionId}
        onOpen={(item) => setOpenKey(item.key)}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <IconButton
            icon={RiArrowLeftSLine}
            aria-label={isKm ? "មុន" : "Previous"}
            onClick={() => setAnchor(shiftAnchor(anchor, view, -1))}
          />
          <IconButton
            icon={RiArrowRightSLine}
            aria-label={isKm ? "បន្ទាប់" : "Next"}
            onClick={() => setAnchor(shiftAnchor(anchor, view, 1))}
          />
          <p
            aria-live="polite"
            className={cx(
              "ms-1 text-headline-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {title}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="small"
            onClick={() => setAnchor(new Date())}
          >
            {isKm ? "ថ្ងៃនេះ" : "Today"}
          </Button>
          <SegmentedControl
            aria-label={isKm ? "ទិដ្ឋភាព" : "View"}
            selectedKeys={[view]}
            onSelectionChange={(keys) =>
              setView(keys.has("week") ? "week" : "month")
            }
          >
            <SegmentedControlItem id="month">
              {isKm ? "ខែ" : "Month"}
            </SegmentedControlItem>
            <SegmentedControlItem id="week">
              {isKm ? "សប្តាហ៍" : "Week"}
            </SegmentedControlItem>
          </SegmentedControl>
        </div>
      </div>

      {calendar.error && !calendar.data ? (
        <DashboardQueryError
          title={isKm ? "មិនអាចផ្ទុកប្រតិទិនបានទេ" : "Could not load the calendar"}
          message={calendar.error.message}
          onRetry={() => void calendar.refresh()}
          retrying={calendar.refreshing}
        />
      ) : (
        <>
          <div
            aria-busy={!calendar.data}
            className="hidden overflow-hidden rounded-2xl surface-card md:block"
          >
            <div
              aria-hidden
              className="grid grid-cols-7 border-b border-separator-border"
            >
              {days.slice(0, 7).map((day) => (
                <span
                  key={dayKey(day)}
                  className={cx(
                    "px-3 py-2 text-caption-1-medium text-text-secondary",
                    isKm && "leading-relaxed"
                  )}
                >
                  {formatCalendarDate(day, "weekday", isKm)}
                </span>
              ))}
            </div>
            <ol className="-mb-px grid grid-cols-7">
              {days.map((day) => {
                const key = dayKey(day)
                return (
                  <DayCell
                    key={key}
                    day={day}
                    items={itemsByDay.get(key) ?? []}
                    view={view}
                    isOutside={
                      view === "month" && day.getMonth() !== anchor.getMonth()
                    }
                    isToday={key === todayKey}
                    canPlan={key >= todayKey}
                    isKm={isKm}
                    onOpen={(item) => setOpenKey(item.key)}
                    onPlan={() => onPlan(day)}
                    onShowAll={() => {
                      setAnchor(day)
                      setView("week")
                    }}
                  />
                )
              })}
            </ol>
          </div>
          <div className="md:hidden">
            {!calendar.data ? (
              <div className="flex flex-col gap-3" aria-busy>
                {[0, 1, 2].map((row) => (
                  <Skeleton key={row} className="h-16 w-full rounded-2xl" />
                ))}
              </div>
            ) : (
              <Agenda
                key={days[0]!.getTime()}
                days={days}
                itemsByDay={itemsByDay}
                todayKey={todayKey}
                isKm={isKm}
                photoOf={photoOf}
                onOpen={(item) => setOpenKey(item.key)}
              />
            )}
          </div>
        </>
      )}

      {openItem ? (
        <PostModal
          key={openItem.key}
          item={openItem}
          isKm={isKm}
          impersonationSessionId={impersonationSessionId}
          onClose={() => setOpenKey(null)}
        />
      ) : null}
    </div>
  )
}
