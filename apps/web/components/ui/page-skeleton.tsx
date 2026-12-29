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
    <div className="divide-y divide-separator-border overflow-hidden rounded-2xl surface-card">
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
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex h-5 items-center">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: primaryWidth }}
                  />
                </span>
                <span className="flex h-4.5 items-center">
                  <Skeleton
                    shape="text"
                    className="h-3"
                    style={{ width: secondaryWidth }}
                  />
                </span>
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
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex h-8.5 items-center">
          <Skeleton shape="text" className="h-5" style={{ width: "200px" }} />
        </span>
        {showSubtitle ? (
          <span className="flex h-5 items-center">
            <Skeleton
              shape="text"
              className="h-3.5"
              style={{ width: "280px" }}
            />
          </span>
        ) : null}
      </div>
      {showHeaderAction ? (
        <Skeleton
          className="shrink-0 rounded-md"
          style={{ width: "120px", height: "36px" }}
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
      className={cx("flex flex-col gap-6", className)}
    >
      {Array.from({ length: 2 }).map((_, groupIndex) => (
        <div key={groupIndex} className="flex flex-col gap-2">
          <span className="ms-3 flex h-4.5 items-center">
            <Skeleton
              shape="text"
              className="h-3"
              style={{ width: groupIndex === 0 ? "128px" : "152px" }}
            />
          </span>
          <div className="divide-y divide-separator-border overflow-hidden rounded-2xl surface-card ps-3">
            {Array.from({ length: 3 }).map((__, rowIndex) => (
              <div
                key={rowIndex}
                className="flex flex-col gap-3 py-2.5 pe-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-8"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex h-5 items-center">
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
                  </span>
                  <span className="flex h-4.5 items-center">
                    <Skeleton
                      shape="text"
                      className="h-3"
                      style={{
                        width:
                          ROW_SECONDARY_WIDTHS[
                            (groupIndex * 3 + rowIndex) %
                              ROW_SECONDARY_WIDTHS.length
                          ],
                      }}
                    />
                  </span>
                </div>
                <Skeleton
                  className="w-full shrink-0 rounded-md sm:w-72"
                  style={{ height: "36px" }}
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
                className="flex flex-col gap-2 rounded-2xl surface-card p-4"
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

          <div className="overflow-hidden rounded-2xl surface-card">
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
              <div className="divide-y divide-separator-border overflow-hidden rounded-2xl surface-card lg:col-span-5">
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
              <div className="flex flex-col gap-5 rounded-2xl surface-card p-5 lg:col-span-7">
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
                    className="flex flex-col gap-4 rounded-2xl surface-card p-5"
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
                <div className="flex flex-col gap-4 rounded-2xl surface-card p-5">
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
                style={{ width: "280px", height: "36px" }}
              />
              <Skeleton
                className="max-w-full rounded-md"
                style={{ width: "200px", height: "36px" }}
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
        className={cx("flex min-h-svh flex-col bg-background-full", className)}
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
      className="flex w-full flex-1 flex-col"
    >
      {content}
    </div>
  )
}

export function InboxRouteSkeleton({
  label = "Loading inbox",
}: {
  label?: string
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="flex h-[calc(100svh-7.25rem)] min-h-0 w-full flex-col overflow-hidden md:h-[calc(100svh-3.25rem)]"
    >
      <div className="flex min-h-11 shrink-0 items-center justify-between gap-2 border-b border-separator-border bg-background-full px-3 sm:px-4">
        <div className="flex items-center gap-4">
          <Skeleton shape="text" className="h-4 w-24" />
          <Skeleton shape="text" className="h-4 w-20" />
        </div>
        <Skeleton className="size-8 rounded-md sm:w-24" />
      </div>
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex w-full shrink-0 flex-col border-e border-separator-border md:w-80 lg:w-88">
          <div className="flex items-center gap-2 border-b border-separator-border p-3">
            <Skeleton className="h-8 flex-1 rounded-md" />
            <Skeleton className="size-8 shrink-0 rounded-md" />
          </div>
          <div className="divide-y divide-separator-border">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 px-3 py-3">
                <Skeleton shape="circle" className="size-9 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex h-5 items-center">
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{
                        width:
                          ROW_PRIMARY_WIDTHS[index % ROW_PRIMARY_WIDTHS.length],
                      }}
                    />
                  </span>
                  <span className="flex h-4.5 items-center">
                    <Skeleton
                      shape="text"
                      className="h-3"
                      style={{
                        width:
                          ROW_SECONDARY_WIDTHS[
                            index % ROW_SECONDARY_WIDTHS.length
                          ],
                      }}
                    />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden min-w-0 flex-1 flex-col bg-background-full md:flex">
          <div className="flex h-14 shrink-0 items-center gap-3 border-b border-separator-border px-4">
            <Skeleton shape="circle" className="size-8 shrink-0" />
            <span className="flex h-5 items-center">
              <Skeleton shape="text" className="h-3.5 w-36" />
            </span>
          </div>
          <div className="flex flex-1 flex-col gap-3 p-4">
            <Skeleton className="h-12 w-64 rounded-2xl" />
            <Skeleton className="ms-auto h-12 w-56 rounded-2xl" />
            <Skeleton className="h-16 w-72 rounded-2xl" />
          </div>
          <div className="border-t border-separator-border p-3">
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  )
}

export function CanvasStudioSkeleton({
  variant = "builder",
  label = "Loading studio",
}: {
  variant?: "builder" | "printing"
  label?: string
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={cx(
        "flex w-full min-w-0 overflow-hidden bg-background-secondary-default",
        variant === "builder"
          ? "h-[calc(100svh-3.25rem-4rem)] min-h-80 shrink-0 md:h-[calc(100svh-3.25rem)]"
          : "size-full min-h-[calc(100svh-3.25rem)]"
      )}
    >
      <div className="relative flex min-w-0 flex-1 flex-col justify-between p-4">
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-9 w-44 rounded-xl" />
          <Skeleton className="h-9 w-28 rounded-xl" />
        </div>
        <div className="mx-auto grid w-full max-w-2xl grid-cols-1 gap-6 sm:grid-cols-2">
          <Skeleton className="h-52 rounded-2xl" />
          <Skeleton className="hidden h-52 rounded-2xl sm:block" />
        </div>
        <div className="mx-auto flex items-center gap-2">
          <Skeleton className="h-9 w-40 rounded-xl" />
        </div>
      </div>
      <div className="hidden w-80 shrink-0 flex-col gap-4 border-s border-separator-border bg-background-full p-4 lg:flex">
        <span className="flex h-6 items-center">
          <Skeleton shape="text" className="h-4 w-32" />
        </span>
        <Skeleton className="h-9 w-full rounded-md" />
        <Skeleton className="h-9 w-full rounded-md" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    </div>
  )
}

export function AutoRepliesRouteSkeleton({
  label = "Loading auto-replies",
}: {
  label?: string
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="mx-auto flex w-full max-w-204 flex-1 flex-col gap-5 p-4 md:p-6"
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="flex h-8.5 items-center">
          <Skeleton shape="text" className="h-5 w-44" />
        </span>
        <span className="flex h-5 items-center">
          <Skeleton shape="text" className="h-3.5 w-72 max-w-full" />
        </span>
      </div>
      <div className="flex items-center gap-4 border-b border-separator-border pb-2.5">
        <Skeleton shape="text" className="h-4 w-20" />
        <Skeleton shape="text" className="h-4 w-20" />
        <Skeleton shape="text" className="h-4 w-12" />
        <Skeleton shape="text" className="h-4 w-20" />
      </div>
      <SettingsPageSkeleton label={label} />
    </div>
  )
}
