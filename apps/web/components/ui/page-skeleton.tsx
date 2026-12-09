import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { cn } from "@/lib/utils"

export type PageSkeletonVariant = "overview" | "list" | "split" | "settings"

export interface PageSkeletonProps {
  /** Layout shape matching the target route to prevent layout shift. */
  variant?: PageSkeletonVariant
  /** Screen-reader announcement for assistive technology. */
  label?: string
  /** Wrap content in the standard `max-w-6xl` padded page container. Set `false` for nested admin sub-routes that already sit inside a padded `<main>`. */
  contained?: boolean
  /** Render the search/filter toolbar row in `list` variant. */
  showToolbar?: boolean
  /** Render a secondary subtitle line under the page title. */
  showSubtitle?: boolean
  /** Render a trailing primary action button placeholder in the page header. */
  showHeaderAction?: boolean
  /** Number of placeholder rows in `list` or `overview` table cards. */
  rows?: number
  /** Leading media placeholder shape on `list` rows. */
  rowMedia?: "none" | "square" | "circle"
  /** Column split ratio for `split` variant (`5-7` for master-detail queues, `7-5` for form + preview). */
  splitRatio?: "5-7" | "7-5"
  /** Include the top admin console navigation bar placeholder (used by `/admin/loading.tsx`). */
  withAdminHeader?: boolean
  /** Optional class override for the outer container. */
  className?: string
}

const ROW_PRIMARY_WIDTHS = ["42%", "56%", "38%", "48%", "44%", "52%"] as const
const ROW_SECONDARY_WIDTHS = ["28%", "34%", "24%", "32%", "26%", "30%"] as const

function SkeletonListCard({
  rows,
  rowMedia,
}: {
  rows: number
  rowMedia: "none" | "square" | "circle"
}) {
  return (
    <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary">
      {Array.from({ length: rows }).map((_, index) => {
        const primaryWidth =
          ROW_PRIMARY_WIDTHS[index % ROW_PRIMARY_WIDTHS.length]
        const secondaryWidth =
          ROW_SECONDARY_WIDTHS[index % ROW_SECONDARY_WIDTHS.length]
        return (
          <div
            key={index}
            className="flex items-center justify-between gap-3 px-4 py-3"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {rowMedia !== "none" ? (
                <Skeleton
                  width="36px"
                  height="36px"
                  className={cn(
                    "shrink-0",
                    rowMedia === "circle" ? "rounded-full" : "rounded-md"
                  )}
                />
              ) : null}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <SkeletonText
                  variant="text-body-small-medium"
                  width={primaryWidth}
                />
                <SkeletonText
                  variant="text-body-mini-regular"
                  width={secondaryWidth}
                />
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <Skeleton width="68px" height="22px" className="rounded-full" />
              <Skeleton width="52px" height="20px" />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function PageHeaderSkeleton({
  showSubtitle,
  showHeaderAction,
}: {
  showSubtitle: boolean
  showHeaderAction: boolean
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <SkeletonText variant="text-title-small-medium" width="200px" />
        {showSubtitle ? (
          <SkeletonText variant="text-body-small-regular" width="280px" />
        ) : null}
      </div>
      {showHeaderAction ? (
        <Skeleton
          width="120px"
          height="32px"
          className="shrink-0 rounded-md"
        />
      ) : null}
    </div>
  )
}

function SettingsPageSkeleton({
  label,
  className,
}: {
  label: string
  className?: string
}) {
  return (
    <SkeletonGroup
      label={label}
      className={cn(
        "page-skeleton-reveal flex min-h-svh w-full bg-bg-base",
        className
      )}
    >
      <div className="hidden w-60 shrink-0 flex-col gap-4 border-e border-border-gray bg-bg-sidebar px-3 py-4 md:flex lg:w-64">
        <div className="flex flex-col gap-3 px-2.5">
          <Skeleton width="108px" height="32px" className="rounded-md" />
          <Skeleton width="88px" height="20px" />
          <Skeleton height="28px" className="w-full rounded-sm" />
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex h-6 items-center px-2.5">
            <Skeleton width="72px" height="14px" />
          </div>
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} height="36px" className="w-full rounded-md" />
          ))}
          <div className="mt-4 flex h-6 items-center px-2.5">
            <Skeleton width="48px" height="14px" />
          </div>
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} height="36px" className="w-full rounded-md" />
          ))}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-col gap-2.5 border-b border-border-gray bg-bg-primary px-4 py-3 md:hidden">
          <div className="flex items-center justify-between gap-2">
            <Skeleton width="108px" height="32px" className="rounded-md" />
            <div className="flex items-center gap-2">
              <Skeleton width="32px" height="32px" className="rounded-md" />
              <Skeleton width="32px" height="32px" className="rounded-md" />
            </div>
          </div>
          <div className="-mx-4 flex items-center gap-1 overflow-hidden px-4 pb-0.5">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton
                key={index}
                width="84px"
                height="32px"
                className="shrink-0 rounded-md"
              />
            ))}
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 sm:px-8 md:pt-8 md:pb-10">
          <div className="flex items-baseline justify-between gap-4">
            <SkeletonText variant="text-title-small-medium" width="160px" />
            <Skeleton
              width="96px"
              height="16px"
              className="hidden shrink-0 md:block"
            />
          </div>
          <div className="flex flex-col gap-8">
            {Array.from({ length: 2 }).map((_, groupIndex) => (
              <div key={groupIndex} className="flex flex-col gap-2.5">
                <SkeletonText
                  variant="text-body-regular-medium"
                  width={groupIndex === 0 ? "128px" : "152px"}
                />
                <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary">
                  {Array.from({ length: 3 }).map((__, rowIndex) => (
                    <div
                      key={rowIndex}
                      className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-5 sm:py-4"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <SkeletonText
                          variant="text-body-small-medium"
                          width={
                            ROW_PRIMARY_WIDTHS[
                              (groupIndex * 3 + rowIndex) %
                                ROW_PRIMARY_WIDTHS.length
                            ]
                          }
                        />
                        <SkeletonText
                          variant="text-body-mini-regular"
                          width={
                            ROW_SECONDARY_WIDTHS[
                              (groupIndex * 3 + rowIndex) %
                                ROW_SECONDARY_WIDTHS.length
                            ]
                          }
                        />
                      </div>
                      <Skeleton
                        height="32px"
                        className="w-full shrink-0 rounded-md sm:w-72"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonGroup>
  )
}

/** Shared zero-CLS page loading skeleton matching HangBong's route layouts and 32px control scale. */
export function PageSkeleton({
  variant = "list",
  label = "Loading page",
  contained = true,
  showToolbar = true,
  showSubtitle = false,
  showHeaderAction = true,
  rows = 6,
  rowMedia = "square",
  splitRatio = "7-5",
  withAdminHeader = false,
  className,
}: PageSkeletonProps) {
  if (variant === "settings") {
    return <SettingsPageSkeleton label={label} className={className} />
  }

  const content = (
    <div
      className={cn(
        "flex w-full flex-1 flex-col gap-6",
        contained && "mx-auto max-w-6xl p-4 md:p-6",
        !withAdminHeader && className
      )}
    >
      <PageHeaderSkeleton
        showSubtitle={showSubtitle}
        showHeaderAction={showHeaderAction}
      />

      {variant === "overview" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="flex flex-col gap-2 rounded-xl border border-border-gray bg-bg-primary p-4"
              >
                <SkeletonText variant="text-body-mini-medium" width="96px" />
                <SkeletonText variant="text-title-small-medium" width="112px" />
                <SkeletonText variant="text-body-mini-regular" width="136px" />
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-border-gray bg-bg-primary">
            <div className="border-b border-border-gray px-4 py-3">
              <SkeletonText variant="text-body-regular-medium" width="160px" />
            </div>
            <div className="divide-y divide-border-gray">
              {Array.from({ length: rows }).map((_, rowIndex) => (
                <div
                  key={rowIndex}
                  className="flex items-center justify-between gap-4 px-4 py-3"
                >
                  <SkeletonText
                    variant="text-body-small-medium"
                    width={
                      ROW_PRIMARY_WIDTHS[rowIndex % ROW_PRIMARY_WIDTHS.length]
                    }
                  />
                  <Skeleton width="88px" height="22px" className="shrink-0" />
                </div>
              ))}
            </div>
          </div>
        </>
      ) : variant === "split" ? (
        <div className="grid items-start gap-6 lg:grid-cols-12">
          {splitRatio === "5-7" ? (
            <>
              <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary lg:col-span-5">
                {Array.from({ length: rows }).map((_, index) => (
                  <div
                    key={index}
                    className="flex flex-col gap-1 px-4 py-3"
                  >
                    <SkeletonText
                      variant="text-body-small-medium"
                      width={ROW_PRIMARY_WIDTHS[index % ROW_PRIMARY_WIDTHS.length]}
                    />
                    <SkeletonText
                      variant="text-body-mini-regular"
                      width={
                        ROW_SECONDARY_WIDTHS[index % ROW_SECONDARY_WIDTHS.length]
                      }
                    />
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-5 rounded-xl border border-border-gray bg-bg-primary p-5 lg:col-span-7">
                <div className="flex items-center gap-3">
                  <Skeleton
                    width="44px"
                    height="44px"
                    className="shrink-0 rounded-full"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <SkeletonText
                      variant="text-body-regular-medium"
                      width="40%"
                    />
                    <SkeletonText
                      variant="text-body-mini-regular"
                      width="55%"
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Skeleton height="32px" className="rounded-md" />
                  <Skeleton height="32px" className="rounded-md" />
                  <Skeleton height="32px" className="rounded-md" />
                  <Skeleton height="32px" className="rounded-md" />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col gap-6 lg:col-span-7">
                {Array.from({ length: 2 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5"
                  >
                    <SkeletonText
                      variant="text-body-regular-medium"
                      width="36%"
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Skeleton height="32px" className="rounded-md" />
                      <Skeleton height="32px" className="rounded-md" />
                    </div>
                    <Skeleton height="32px" className="rounded-md" />
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-3 lg:col-span-5">
                <div className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
                  <SkeletonText
                    variant="text-body-small-medium"
                    width="45%"
                  />
                  <Skeleton height="240px" className="rounded-lg" />
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          {showToolbar ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <Skeleton
                width="280px"
                height="32px"
                className="max-w-full rounded-md"
              />
              <Skeleton
                width="200px"
                height="32px"
                className="max-w-full rounded-md"
              />
            </div>
          ) : null}
          <SkeletonListCard rows={rows} rowMedia={rowMedia} />
        </>
      )}
    </div>
  )

  if (withAdminHeader) {
    return (
      <SkeletonGroup
        label={label}
        className={cn(
          "page-skeleton-reveal flex min-h-svh flex-col bg-bg-base",
          className
        )}
      >
        <header className="border-b border-border-gray bg-bg-secondary">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 md:px-6">
            <div className="flex items-center gap-3">
              <Skeleton width="120px" height="24px" />
              <div className="hidden items-center gap-2 md:flex">
                <Skeleton width="76px" height="28px" className="rounded-md" />
                <Skeleton width="76px" height="28px" className="rounded-md" />
                <Skeleton width="88px" height="28px" className="rounded-md" />
                <Skeleton width="88px" height="28px" className="rounded-md" />
              </div>
            </div>
            <Skeleton width="84px" height="28px" className="rounded-md" />
          </div>
        </header>
        <main className="flex flex-1 flex-col">{content}</main>
      </SkeletonGroup>
    )
  }

  return (
    <SkeletonGroup
      label={label}
      className="page-skeleton-reveal flex w-full flex-1 flex-col"
    >
      {content}
    </SkeletonGroup>
  )
}
