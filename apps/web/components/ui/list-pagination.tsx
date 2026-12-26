"use client"

import type { ReactNode } from "react"
import { RiArrowLeftLine, RiArrowRightLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { Pagination } from "@workspace/ui/components/base/pagination/pagination"
import { cx } from "@workspace/ui/utils/cx"

type ListPaginationProps = {
  page: number
  onPageChange: (page: number) => void
  isLoading?: boolean
  /** Shown before the count, such as a page size select. */
  leftContent?: ReactNode
  "aria-label": string
  className?: string
} & (
  | { limit: number; totalItems: number; hasNextPage?: never }
  /** For lists that only know whether another page exists. */
  | { hasNextPage: boolean; limit?: never; totalItems?: never }
)

const COUNT_FORMAT = new Intl.NumberFormat("en-US")
const PLURAL_EN = new Intl.PluralRules("en-US")

/** The footer of a paged list: page size, item range and BoardUI Pagination. */
export function ListPagination({
  page,
  onPageChange,
  isLoading = false,
  leftContent,
  limit,
  totalItems,
  hasNextPage,
  className,
  "aria-label": ariaLabel,
}: ListPaginationProps) {
  const isCounted = totalItems !== undefined
  const totalPages = isCounted ? Math.max(1, Math.ceil(totalItems / limit)) : 1
  const goTo = (next: number) => {
    if (!isLoading) onPageChange(next)
  }

  return (
    <div
      aria-busy={isLoading || undefined}
      className={cx(
        "flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-3",
        className
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        {leftContent}
        <p className="text-body-2-regular text-text-secondary tabular-nums">
          {isCounted
            ? totalItems > 0
              ? `Showing ${COUNT_FORMAT.format((page - 1) * limit + 1)} – ${COUNT_FORMAT.format(Math.min(page * limit, totalItems))} of ${COUNT_FORMAT.format(totalItems)} ${PLURAL_EN.select(totalItems) === "one" ? "item" : "items"}`
              : null
            : `Page ${COUNT_FORMAT.format(page)}`}
        </p>
      </div>
      {isCounted ? (
        <Pagination
          page={page}
          totalPages={totalPages}
          onChange={goTo}
          aria-label={ariaLabel}
          className="w-full sm:w-110"
        />
      ) : (
        <nav aria-label={ariaLabel} className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiArrowLeftLine}
            disabled={page <= 1 || isLoading}
            onClick={() => goTo(page - 1)}
          >
            Previous
          </Button>
          <Button
            variant="secondary"
            size="small"
            trailingIcon={RiArrowRightLine}
            disabled={!hasNextPage || isLoading}
            onClick={() => goTo(page + 1)}
          >
            Next
          </Button>
        </nav>
      )}
    </div>
  )
}
