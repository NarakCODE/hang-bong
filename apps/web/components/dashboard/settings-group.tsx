import type * as React from "react"

import { containsKhmer } from "@/components/inbox/inbox-utils"
import { cn } from "@/lib/utils"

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
    <section id={id} className={cn("flex scroll-mt-28 flex-col gap-2.5 md:scroll-mt-6", className)}>
      {trimmedTitle || description || action ? (
        <div
          className={cn(
            "flex flex-col gap-2 sm:flex-row sm:justify-between sm:gap-6",
            description && trimmedTitle ? "sm:items-end" : "sm:items-center"
          )}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {trimmedTitle ? (
              <h2
                className={cn(
                  "wrap-anywhere text-body-regular-medium text-text-primary",
                  containsKhmer(trimmedTitle) && "leading-relaxed"
                )}
              >
                {trimmedTitle}
              </h2>
            ) : null}
            {description ? (
              <p className="max-w-prose text-body-mini-regular text-text-secondary">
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
      <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary">
        {children}
      </div>
      {footer ? (
        <p className="max-w-prose text-body-mini-regular text-text-tertiary">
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
        className={cn(
          "wrap-anywhere text-body-small-medium",
          destructive ? "text-red-emphasis" : "text-text-primary"
        )}
      >
        {title}
      </TitleTag>
      {description ? (
        <p className="max-w-prose text-body-mini-regular text-text-secondary">
          {description}
        </p>
      ) : null}
    </div>
  )

  return (
    <div
      className={cn(
        "flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:justify-between sm:gap-8 sm:px-5 sm:py-4",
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
