import type * as React from "react"

import { cx } from "@workspace/ui/utils/cx"
import { containsKhmer } from "@/components/inbox/inbox-utils"

export const SETTINGS_CONTROL_CLASS = "w-full sm:w-72"
export const SETTINGS_DROPDOWN_CLASS = "w-full sm:w-72"

/** Single-column settings group with header above a flat divided container. */
export function SettingsGroup({
  id,
  title,
  description,
  action,
  footer,
  children,
  className,
}: {
  id?: string
  title?: string
  description?: React.ReactNode
  action?: React.ReactNode
  footer?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  const trimmedTitle = title?.trim() ?? ""

  return (
    <section
      id={id}
      className={cx(
        "flex scroll-mt-28 flex-col gap-2.5 md:scroll-mt-6",
        className
      )}
    >
      {trimmedTitle || description || action ? (
        <div
          className={cx(
            "flex flex-col gap-2 px-4 sm:flex-row sm:justify-between sm:gap-6",
            description && trimmedTitle ? "sm:items-end" : "sm:items-center"
          )}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {trimmedTitle ? (
              <h2
                className={cx(
                  "text-body-medium wrap-anywhere text-text-primary",
                  containsKhmer(trimmedTitle) && "leading-relaxed"
                )}
              >
                {trimmedTitle}
              </h2>
            ) : null}
            {description ? (
              <p className="max-w-prose text-body-2-regular text-text-secondary">
                {description}
              </p>
            ) : null}
          </div>
          {action ? (
            <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">
              {action}
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="divide-y divide-separator-border overflow-hidden rounded-3xl border border-border-button-default bg-background-full">
        {children}
      </div>
      {footer ? (
        <p className="max-w-prose px-4 text-body-2-regular text-text-tertiary">
          {footer}
        </p>
      ) : null}
    </section>
  )
}

/** Two-column settings row: label and description on the left, control on the right. */
export function SettingsRow({
  title,
  htmlFor,
  start,
  description,
  action,
  destructive = false,
  align = "center",
  className,
}: {
  title: string
  htmlFor?: string
  start?: React.ReactNode
  description?: React.ReactNode
  action?: React.ReactNode
  destructive?: boolean
  /** Tall controls (a checkbox stack or textarea) sit at the top of the row. */
  align?: "center" | "start"
  className?: string
}) {
  const TitleTag = htmlFor ? "label" : "p"

  const labelBlock = (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <TitleTag
        {...(htmlFor ? { htmlFor } : {})}
        className={cx(
          "text-body-medium wrap-anywhere",
          destructive ? "text-text-error-primary" : "text-text-primary"
        )}
      >
        {title}
      </TitleTag>
      {description ? (
        <p className="max-w-prose text-body-2-regular text-text-secondary">
          {description}
        </p>
      ) : null}
    </div>
  )

  return (
    <div
      className={cx(
        "flex flex-col gap-3 px-4 py-3 sm:min-h-[52px] sm:flex-row sm:justify-between sm:gap-8",
        align === "start" ? "sm:items-start" : "sm:items-center",
        className
      )}
    >
      {start ? (
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="shrink-0">{start}</div>
          {labelBlock}
        </div>
      ) : (
        labelBlock
      )}
      {action ? (
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 sm:justify-end">
          {action}
        </div>
      ) : null}
    </div>
  )
}
