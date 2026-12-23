import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { cx } from "@workspace/ui/utils/cx"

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
    <div className="divide-y divide-separator-border overflow-hidden rounded-xl border border-border-button-default bg-background-full">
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
                  className={cx(
                    "shrink-0",
                    rowMedia === "circle" ? "rounded-full" : "rounded-md"
                  )}
                  style={{ width: "36px", height: "36px" }}
                />
              ) : null}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Skeleton
                  shape="text"
                  className="h-3.5"
                  style={{ width: primaryWidth }}
                />
                <Skeleton
                  shape="text"
                  className="h-3.5"
                  style={{ width: secondaryWidth }}
                />
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <Skeleton
                className="rounded-full"
                style={{ width: "68px", height: "22px" }}
              />
              <Skeleton style={{ width: "52px", height: "20px" }} />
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
        <Skeleton shape="text" className="h-3.5" style={{ width: "200px" }} />
        {showSubtitle ? (
          <Skeleton shape="text" className="h-3.5" style={{ width: "280px" }} />
        ) : null}
      </div>
      {showHeaderAction ? (
        <Skeleton
          className="shrink-0 rounded-md"
          style={{ width: "120px", height: "32px" }}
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
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={cx("page-skeleton-reveal flex flex-col gap-8", className)}
    >
      {Array.from({ length: 2 }).map((_, groupIndex) => (
        <div key={groupIndex} className="flex flex-col gap-2.5">
          <Skeleton
            shape="text"
            className="h-3.5"
            style={{ width: groupIndex === 0 ? "128px" : "152px" }}
          />
          <div className="divide-y divide-separator-border overflow-hidden rounded-xl border border-border-button-default bg-background-full">
            {Array.from({ length: 3 }).map((__, rowIndex) => (
              <div
                key={rowIndex}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-5 sm:py-4"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{
                      width:
                        ROW_PRIMARY_WIDTHS[
                          (groupIndex * 3 + rowIndex) %
                            ROW_PRIMARY_WIDTHS.length
                        ],
                    }}
                  />
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{
                      width:
                        ROW_SECONDARY_WIDTHS[
                          (groupIndex * 3 + rowIndex) %
                            ROW_SECONDARY_WIDTHS.length
                        ],
                    }}
                  />
                </div>
                <Skeleton
                  className="w-full shrink-0 rounded-md sm:w-72"
                  style={{ height: "32px" }}
                />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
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
      className={cx(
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
                className="flex flex-col gap-2 rounded-xl border border-border-button-default bg-background-full p-4"
              >
                <Skeleton
                  shape="text"
                  className="h-3.5"
                  style={{ width: "96px" }}
                />
                <Skeleton
                  shape="text"
                  className="h-3.5"
                  style={{ width: "112px" }}
                />
                <Skeleton
                  shape="text"
                  className="h-3.5"
                  style={{ width: "136px" }}
                />
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-border-button-default bg-background-full">
            <div className="border-b border-border-button-default px-4 py-3">
              <Skeleton
                shape="text"
                className="h-3.5"
                style={{ width: "160px" }}
              />
            </div>
            <div className="divide-y divide-separator-border">
              {Array.from({ length: rows }).map((_, rowIndex) => (
                <div
                  key={rowIndex}
                  className="flex items-center justify-between gap-4 px-4 py-3"
                >
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{
                      width:
                        ROW_PRIMARY_WIDTHS[
                          rowIndex % ROW_PRIMARY_WIDTHS.length
                        ],
                    }}
                  />
                  <Skeleton
                    className="shrink-0"
                    style={{ width: "88px", height: "22px" }}
                  />
                </div>
              ))}
            </div>
          </div>
        </>
      ) : variant === "split" ? (
        <div className="grid items-start gap-6 lg:grid-cols-12">
          {splitRatio === "5-7" ? (
            <>
              <div className="divide-y divide-separator-border overflow-hidden rounded-xl border border-border-button-default bg-background-full lg:col-span-5">
                {Array.from({ length: rows }).map((_, index) => (
                  <div key={index} className="flex flex-col gap-1 px-4 py-3">
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{
                        width:
                          ROW_PRIMARY_WIDTHS[index % ROW_PRIMARY_WIDTHS.length],
                      }}
                    />
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{
                        width:
                          ROW_SECONDARY_WIDTHS[
                            index % ROW_SECONDARY_WIDTHS.length
                          ],
                      }}
                    />
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-5 rounded-xl border border-border-button-default bg-background-full p-5 lg:col-span-7">
                <div className="flex items-center gap-3">
                  <Skeleton
                    className="shrink-0 rounded-full"
                    style={{ width: "44px", height: "44px" }}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "40%" }}
                    />
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "55%" }}
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Skeleton className="rounded-md" style={{ height: "32px" }} />
                  <Skeleton className="rounded-md" style={{ height: "32px" }} />
                  <Skeleton className="rounded-md" style={{ height: "32px" }} />
                  <Skeleton className="rounded-md" style={{ height: "32px" }} />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col gap-6 lg:col-span-7">
                {Array.from({ length: 2 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex flex-col gap-4 rounded-xl border border-border-button-default bg-background-full p-5"
                  >
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "36%" }}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Skeleton
                        className="rounded-md"
                        style={{ height: "32px" }}
                      />
                      <Skeleton
                        className="rounded-md"
                        style={{ height: "32px" }}
                      />
                    </div>
                    <Skeleton
                      className="rounded-md"
                      style={{ height: "32px" }}
                    />
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-3 lg:col-span-5">
                <div className="flex flex-col gap-4 rounded-xl border border-border-button-default bg-background-full p-5">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "45%" }}
                  />
                  <Skeleton
                    className="rounded-lg"
                    style={{ height: "240px" }}
                  />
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
                className="max-w-full rounded-md"
                style={{ width: "280px", height: "32px" }}
              />
              <Skeleton
                className="max-w-full rounded-md"
                style={{ width: "200px", height: "32px" }}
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
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        className={cx(
          "page-skeleton-reveal flex min-h-svh flex-col bg-background-full",
          className
        )}
      >
        <header className="border-b border-border-button-default bg-background-secondary-default">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 md:px-6">
            <div className="flex items-center gap-3">
              <Skeleton style={{ width: "120px", height: "24px" }} />
              <div className="hidden items-center gap-2 md:flex">
                <Skeleton
                  className="rounded-md"
                  style={{ width: "76px", height: "28px" }}
                />
                <Skeleton
                  className="rounded-md"
                  style={{ width: "76px", height: "28px" }}
                />
                <Skeleton
                  className="rounded-md"
                  style={{ width: "88px", height: "28px" }}
                />
                <Skeleton
                  className="rounded-md"
                  style={{ width: "88px", height: "28px" }}
                />
              </div>
            </div>
            <Skeleton
              className="rounded-md"
              style={{ width: "84px", height: "28px" }}
            />
          </div>
        </header>
        <main className="flex flex-1 flex-col">{content}</main>
      </div>
    )
  }

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="page-skeleton-reveal flex w-full flex-1 flex-col"
    >
      {content}
    </div>
  )
}
