import type * as React from "react"

import { cn } from "@/lib/utils"

/** Flat settings list. Rows supply their own padding; hairlines run the full width. */
export function SettingsGroup({
  title,
  footer,
  children,
  className,
}: {
  title?: string
  footer?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn("flex flex-col", className)}>
      {title ? (
        <h2 className="pt-6 pb-1 text-body-regular-medium text-text-primary">
          {title}
        </h2>
      ) : null}
      <div className="divide-y divide-border-gray">{children}</div>
      {footer ? (
        <p className="max-w-prose pt-2 text-body-mini-regular text-text-tertiary">
          {footer}
        </p>
      ) : null}
    </section>
  )
}

/** One settings row: title and supporting line on the left, control on the right. */
export function SettingsRow({
  title,
  htmlFor,
  description,
  action,
  destructive = false,
  align = "center",
}: {
  title: string
  htmlFor?: string
  description?: React.ReactNode
  action?: React.ReactNode
  destructive?: boolean
  /** Tall controls (a checkbox stack) sit at the top of the row. */
  align?: "center" | "start"
}) {
  const TitleTag = htmlFor ? "label" : "p"

  return (
    <div
      className={cn(
        "flex flex-col gap-3 py-4 sm:flex-row sm:justify-between sm:gap-8",
        align === "start" ? "sm:items-start" : "sm:items-center"
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <TitleTag
          {...(htmlFor ? { htmlFor } : {})}
          className={cn(
            "truncate text-body-small-medium",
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
      {action ? (
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:max-w-sm sm:justify-end">
          {action}
        </div>
      ) : null}
    </div>
  )
}
