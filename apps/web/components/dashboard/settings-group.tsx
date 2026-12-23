import type * as React from "react"

import { cx } from "@workspace/ui/utils/cx"
import { containsKhmer } from "@/components/inbox/inbox-utils"

export const SETTINGS_CONTROL_CLASS = "w-full sm:w-72"
export const SETTINGS_DROPDOWN_CLASS = "w-full sm:w-72"

/**
 * A settings section laid out like BoardUI's settings: a small gray heading
 * above a borderless gray card. The start padding is on the card, so dividers
 * line up with the text. Rows bring their own end padding (`pe-2.5`). Disabled
 * fields get a darker fill, because their usual one matches the card.
 */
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
        "flex scroll-mt-28 flex-col gap-2 md:scroll-mt-6",
        className
      )}
    >
      {trimmedTitle || description || action ? (
        <div
          className={cx(
            "flex flex-col gap-2 px-3 sm:flex-row sm:justify-between sm:gap-6",
            description && trimmedTitle ? "sm:items-end" : "sm:items-center"
          )}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {trimmedTitle ? (
              <h2
                className={cx(
                  "text-body-2-medium wrap-anywhere text-text-secondary",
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
      <div className="divide-y divide-separator-border overflow-hidden rounded-2xl bg-background-secondary-default ps-3 [--color-input-disabled-background:color-mix(in_srgb,var(--color-background-tertiary-default)_60%,transparent)]">
        {children}
      </div>
      {footer ? (
        <p className="max-w-prose px-3 text-body-2-regular text-text-tertiary">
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
  isRecord = false,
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
  /** A saved item, such as a zone or webhook: its name is medium weight. */
  isRecord?: boolean
  className?: string
}) {
  const TitleTag = htmlFor ? "label" : "p"

  const labelBlock = (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <TitleTag
        {...(htmlFor ? { htmlFor } : {})}
        className={cx(
          "wrap-anywhere",
          isRecord ? "text-body-medium" : "text-body-regular",
          containsKhmer(title) && "leading-relaxed",
          destructive ? "text-text-error-primary" : "text-text-primary"
        )}
      >
        {title}
      </TitleTag>
      {description ? (
        <p
          className={cx(
            "max-w-prose text-body-2-regular text-text-secondary",
            typeof description === "string" &&
              containsKhmer(description) &&
              "leading-relaxed"
          )}
        >
          {description}
        </p>
      ) : null}
    </div>
  )

  return (
    <div
      className={cx(
        "flex flex-col gap-3 py-2.5 pe-2.5 sm:min-h-[52px] sm:flex-row sm:justify-between sm:gap-8",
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
