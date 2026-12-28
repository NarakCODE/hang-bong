"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  RiAddLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
  RiFacebookCircleLine,
  RiInstagramLine,
  RiTelegram2Line,
  RiTiktokLine,
  type RemixiconComponentType,
} from "@remixicon/react"
import type { PlannedPostNetwork, PlannedPostStatus } from "@hangbong/contracts"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { cx } from "@workspace/ui/utils/cx"
import { CalendarPostModal } from "@/components/dashboard/calendar-post-modal"
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  ResourceIndexHeader,
  ResourceIndexPage,
} from "@/components/dashboard/resource-index-layout"
import { PickerThumb } from "@/components/inbox/order-product-picker"
import { SearchSelect } from "@/components/ui/search-select"
import { useContentCalendar } from "@/hooks"
import { chipColor } from "@/lib/chip-color"
import {
  addDays,
  calendarDays,
  dayKey,
  formatCalendarDate,
  formatPostTime,
  groupByDay,
  mergeCalendar,
  NETWORK_LABELS,
  parseDayKey,
  POST_STATUS,
  shiftAnchor,
  type CalendarItem,
  type CalendarView,
} from "@/lib/content-calendar"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { toSafeMediaUrl } from "@/lib/media-url"
import { productPickerInfo, type ProductPickerInfo } from "@/lib/product-post"

const MONTH_CELL_POSTS = 3

const NETWORK_ICONS: Record<PlannedPostNetwork, RemixiconComponentType> = {
  telegram: RiTelegram2Line,
  facebook: RiFacebookCircleLine,
  instagram: RiInstagramLine,
  tiktok: RiTiktokLine,
}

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
            aria-label={isKm ? `រៀបចំការផុស ${label}` : `Plan a post, ${label}`}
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

/** Phones: one list, with only the days that have posts. */
function Agenda({
  days,
  itemsByDay,
  todayKey,
  isKm,
  onOpen,
}: {
  days: readonly Date[]
  itemsByDay: ReadonlyMap<string, CalendarItem[]>
  todayKey: string
  isKm: boolean
  onOpen: (item: CalendarItem) => void
}) {
  return (
    <div className="flex flex-col gap-5">
      {days.map((day) => {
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
              {items.map((item) => {
                const Icon = NETWORK_ICONS[item.network]
                const status = POST_STATUS[item.status]
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onClick={() => onOpen(item)}
                      className="flex w-full min-w-0 cursor-pointer items-center gap-3 px-3 py-3 text-start outline-none hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-inset"
                    >
                      <Icon
                        className="size-5 shrink-0 text-foreground-icon-secondary"
                        aria-hidden
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-body-medium leading-relaxed text-text-primary">
                          {(isKm && item.productNameKm) || item.productName}
                        </span>
                        <span className="text-body-2-regular text-text-secondary tabular-nums">
                          {formatPostTime(item.at)} ·{" "}
                          {NETWORK_LABELS[item.network]}
                        </span>
                      </span>
                      <Chip
                        variant="caption"
                        color={chipColor(status.tone)}
                        className={cx("shrink-0", isKm && "leading-relaxed")}
                      >
                        {isKm ? status.km : status.en}
                      </Chip>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function ProductOption({
  name,
  imageUrl,
  info,
  isKm,
}: {
  name: string
  imageUrl?: string | null
  info: ProductPickerInfo
  isKm: boolean
}) {
  const stock =
    info.state === "draft"
      ? isKm
        ? "សេចក្តីព្រាង"
        : "Draft"
      : info.state === "sold_out"
        ? isKm
          ? "អស់ស្តុក"
          : "Sold out"
        : isKm
          ? `នៅសល់ ${info.available}`
          : `${info.available} left`
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5">
      <PickerThumb src={toSafeMediaUrl(imageUrl)} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          title={name}
          className="truncate text-body-medium leading-relaxed text-text-primary"
        >
          {name}
        </span>
        <span
          className={cx(
            "truncate text-body-2-regular tabular-nums",
            info.state === "sold_out"
              ? "text-text-error-primary"
              : "text-text-secondary",
            isKm && "leading-relaxed"
          )}
        >
          {stock}
        </span>
      </span>
      <span className="shrink-0 text-body-regular text-text-primary tabular-nums">
        {info.price}
      </span>
    </span>
  )
}

/** Starts a post: the caption and the time are chosen on the next page. */
function PickProductModal({
  day,
  isKm,
  onClose,
}: {
  day: Date | null
  isKm: boolean
  onClose: () => void
}) {
  const router = useRouter()
  const { activeStore, products } = useHangBong()
  const [productId, setProductId] = React.useState<string | null>(null)
  const options = React.useMemo(
    () =>
      products.map((product) => {
        const label = (isKm && product.nameKm) || product.name
        return {
          id: product.id,
          label,
          keywords: [product.name, product.nameKm],
          content: (
            <ProductOption
              name={label}
              imageUrl={product.imageUrl}
              info={productPickerInfo(product, activeStore.currency)}
              isKm={isKm}
            />
          ),
        }
      }),
    [products, activeStore.currency, isKm]
  )
  return (
    <Modal isOpen size="sm" onOpenChange={(open) => !open && onClose()}>
      <ModalHeader
        title={isKm ? "រៀបចំការផុស" : "Plan a post"}
        description={day ? formatCalendarDate(day, "long", isKm) : undefined}
      />
      <ModalBody>
        <SearchSelect
          label={isKm ? "ផលិតផល" : "Product"}
          placeholder={isKm ? "ស្វែងរកផលិតផល" : "Search products"}
          options={options}
          value={productId}
          onChange={setProductId}
        />
      </ModalBody>
      <ModalFooter>
        <Button variant="secondary" onClick={onClose}>
          {isKm ? "បោះបង់" : "Cancel"}
        </Button>
        <Button
          disabled={!productId}
          onClick={() =>
            router.push(
              `/dashboard/products/${productId}/post?date=${dayKey(day ?? new Date())}`
            )
          }
        >
          {isKm ? "សរសេរការផុស" : "Write the post"}
        </Button>
      </ModalFooter>
    </Modal>
  )
}

const noSubscription = () => () => {}

/** Days depend on this device's time zone, which the server doesn't know. */
export default function ContentCalendarPageClient() {
  const isInBrowser = React.useSyncExternalStore(
    noSubscription,
    () => true,
    () => false
  )
  return isInBrowser ? (
    <ContentCalendar />
  ) : (
    <ResourceIndexPage>
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-96 w-full rounded-2xl" />
    </ResourceIndexPage>
  )
}

function ContentCalendar() {
  const searchParams = useSearchParams()
  const { activeStore, locale } = useHangBong()
  const impersonation = useImpersonationSession()
  const isKm = locale === "km"

  const [view, setView] = React.useState<CalendarView>("month")
  const [anchor, setAnchor] = React.useState(
    () => parseDayKey(searchParams.get("date")) ?? new Date()
  )
  const [openKey, setOpenKey] = React.useState(searchParams.get("post"))
  const [planning, setPlanning] = React.useState<{ day: Date | null } | null>(
    null
  )

  const days = React.useMemo(() => calendarDays(anchor, view), [anchor, view])
  const range = React.useMemo(
    () => ({
      from: days[0]!.toISOString(),
      to: addDays(days.at(-1)!, 1).toISOString(),
    }),
    [days]
  )
  const calendar = useContentCalendar(activeStore.id, range, {
    impersonationSessionId: impersonation?.id,
  })
  const items = React.useMemo(
    () => (calendar.data ? mergeCalendar(calendar.data) : []),
    [calendar.data]
  )
  const itemsByDay = React.useMemo(() => groupByDay(items), [items])
  const openItem = items.find((item) => item.key === openKey) ?? null

  const todayKey = dayKey(new Date())
  const title =
    view === "month"
      ? formatCalendarDate(anchor, "month", isKm)
      : `${formatCalendarDate(days[0]!, "short", isKm)} – ${formatCalendarDate(days[6]!, "short", isKm)}, ${days[6]!.getFullYear()}`

  return (
    <ResourceIndexPage>
      <ResourceIndexHeader
        khmer={isKm}
        title={isKm ? "ប្រតិទិនផុស" : "Content calendar"}
        actions={
          <Button
            leadingIcon={RiAddLine}
            onClick={() => setPlanning({ day: null })}
          >
            {isKm ? "រៀបចំការផុស" : "Plan a post"}
          </Button>
        }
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
                    onPlan={() => setPlanning({ day })}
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
            ) : items.length > 0 ? (
              <Agenda
                days={days}
                itemsByDay={itemsByDay}
                todayKey={todayKey}
                isKm={isKm}
                onOpen={(item) => setOpenKey(item.key)}
              />
            ) : (
              <div className="rounded-2xl surface-card p-6">
                <EmptyState
                  figure="no-results"
                  size="section"
                  title={isKm ? "មិនទាន់មានការផុសទេ" : "No posts yet"}
                  description={
                    isKm
                      ? "រៀបចំការផុសមួយ ដើម្បីឃើញវានៅទីនេះ។"
                      : "Plan a post to see it here."
                  }
                />
              </div>
            )}
          </div>
        </>
      )}

      {openItem ? (
        <CalendarPostModal
          key={openItem.key}
          item={openItem}
          isKm={isKm}
          impersonationSessionId={impersonation?.id}
          onClose={() => setOpenKey(null)}
        />
      ) : null}
      {planning ? (
        <PickProductModal
          day={planning.day}
          isKm={isKm}
          onClose={() => setPlanning(null)}
        />
      ) : null}
    </ResourceIndexPage>
  )
}
