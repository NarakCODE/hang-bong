import type { ReactNode, Ref } from "react"
import { RiMore2Fill } from "@remixicon/react"

import {
  LoadingButton,
  type LoadingButtonProps,
} from "@workspace/ui/components/base/buttons/loading-button"
import {
  SearchField,
  type SearchFieldProps,
} from "@workspace/ui/components/base/search-field/search-field"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { cx } from "@workspace/ui/utils/cx"

type DataTableCardProps = {
  /** The quiet line above the count, such as "Total results". */
  label?: ReactNode
  /** What the list holds now, such as "48 orders". */
  count?: ReactNode
  countLoading?: boolean
  /** Selects and buttons, before the search field. */
  filters?: ReactNode
  search?: ReactNode
  /** Pagination or "Load more". Leave it out when everything is on the page. */
  footer?: ReactNode
  /** The table, or what stands in for it: phone list, skeleton, empty state. */
  children: ReactNode
  isBusy?: boolean
  className?: string
}

/**
 * The card around every table, laid out like BoardUI's Data Table example:
 * count on the left, filters and search on the right, the table edge to edge,
 * then the footer. The toolbar stays while the list loads or comes up empty.
 */
export function DataTableCard({
  label,
  count,
  countLoading = false,
  filters,
  search,
  footer,
  children,
  isBusy = false,
  className,
}: DataTableCardProps) {
  const hasCount = Boolean(label || count || countLoading)
  const hasToolbar = Boolean(hasCount || filters || search)

  return (
    <div
      data-slot="data-table-card"
      data-plain={hasToolbar ? undefined : ""}
      aria-busy={isBusy || undefined}
      className={cx(
        "flex w-full min-w-0 flex-col overflow-clip rounded-2xl border border-border-table bg-background-full",
        hasToolbar && "pt-2",
        footer && "pb-3",
        className
      )}
    >
      {hasToolbar ? (
        <div className="flex w-full flex-col items-start gap-3 px-3 py-1 sm:flex-row sm:items-center sm:justify-between">
          {hasCount ? (
            <div className="flex shrink-0 flex-col justify-center">
              {label ? (
                <p className="text-body-medium text-text-tertiary">{label}</p>
              ) : null}
              {countLoading ? (
                <span className="flex h-5 items-center">
                  <Skeleton shape="text" className="h-3.5 w-24" />
                </span>
              ) : (
                <p className="text-body-medium text-text-primary tabular-nums">
                  {count}
                </p>
              )}
            </div>
          ) : null}
          {filters || search ? (
            <div
              className={cx(
                "flex w-full min-w-0 flex-col gap-2.5 sm:w-auto sm:flex-1 sm:flex-row sm:flex-wrap sm:items-center",
                hasCount ? "sm:justify-end" : "sm:justify-start"
              )}
            >
              {!hasCount && search ? (
                <div className="w-full sm:w-60">{search}</div>
              ) : null}
              {filters ? (
                // One row that scrolls on phones, like BoardUI's.
                <div
                  className={cx(
                    "-mx-3 flex items-center gap-2.5 overflow-x-auto px-3 [scrollbar-width:none] *:shrink-0 sm:contents",
                    hasCount && "max-sm:order-last"
                  )}
                >
                  {filters}
                </div>
              ) : null}
              {hasCount && search ? (
                <div className="w-full sm:w-60">{search}</div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <div
        className={cx("min-w-0", hasToolbar ? "mt-2" : "*:first:border-t-0")}
      >
        {children}
      </div>
      {footer ? (
        <div className="border-t border-separator-border px-3 pt-3">
          {footer}
        </div>
      ) : null}
    </div>
  )
}

/** The search pill of the toolbar, a shade lighter than BoardUI's own field. */
export function DataTableSearch(props: SearchFieldProps) {
  return (
    <SearchField {...props} fieldClassName="bg-background-secondary-default" />
  )
}

/** Actions for the ticked rows, between the toolbar and the table. */
export function DataTableSelectionBar({
  label,
  children,
}: {
  label: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-separator-border px-3 py-2">
      <span className="text-body-medium text-text-primary tabular-nums">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

/** The rows as a list, for screens too narrow for the table. */
export function DataTableList({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cx(
        "divide-y divide-separator-border border-t border-separator-border",
        className
      )}
    >
      {children}
    </div>
  )
}

/** Holds an empty state or an error in place of the rows. */
export function DataTableMessage({ children }: { children: ReactNode }) {
  return (
    <div className="border-t border-separator-border px-6 py-10">
      {children}
    </div>
  )
}

const SKELETON_WIDTHS = ["w-32", "w-24", "w-20", "w-28", "w-16", "w-24"]

/** Rows of the table's own height, so nothing moves when the data arrives. */
export function DataTableSkeleton({
  label,
  rows = 6,
  columns = 5,
}: {
  /** Read out while the list loads. */
  label: string
  rows?: number
  /** Columns on wide screens; phones show two. */
  columns?: number
}) {
  return (
    <div role="status" aria-busy="true" aria-label={label}>
      <div
        data-slot="data-table-skeleton-head"
        className="h-11.25 border-y border-separator-border bg-background-secondary-default"
      />
      <div className="divide-y divide-separator-border">
        {Array.from({ length: rows }).map((_, row) => (
          <div key={row} className="flex h-14.75 items-center gap-6 px-3">
            {Array.from({ length: columns }).map((_, column) => (
              <div
                key={column}
                className={cx(
                  "min-w-0 flex-1",
                  column === columns - 1 && "flex justify-end",
                  column > 0 && column < columns - 1 && "hidden md:block"
                )}
              >
                <Skeleton
                  shape="text"
                  className={cx(
                    "h-3.5 max-w-full",
                    SKELETON_WIDTHS[(row + column) % SKELETON_WIDTHS.length]
                  )}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/** The bordered three-dot button that opens a row's menu. */
export function RowMenuButton({
  ref,
  ...props
}: Omit<
  LoadingButtonProps,
  "children" | "iconOnly" | "leadingIcon" | "size" | "variant"
> & { "aria-label": string; ref?: Ref<HTMLButtonElement> }) {
  return (
    <LoadingButton
      {...props}
      ref={ref}
      type="button"
      variant="secondary"
      size="small"
      iconOnly
      leadingIcon={RiMore2Fill}
    />
  )
}
