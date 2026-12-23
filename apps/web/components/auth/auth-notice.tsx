import type { ReactNode } from "react"
import { RiCheckLine, RiErrorWarningLine } from "@remixicon/react"

import { cx } from "@workspace/ui/utils/cx"

const TONE = {
  neutral: "bg-background-secondary-default text-text-secondary",
  success: "bg-notification-success-background text-status-lime-text",
  error: "bg-notification-error-background text-status-rose-text",
}

/** Inline message above or below an auth form. */
export function AuthNotice({
  tone = "neutral",
  className,
  children,
}: {
  tone?: keyof typeof TONE
  className?: string
  children: ReactNode
}) {
  const Icon =
    tone === "success"
      ? RiCheckLine
      : tone === "error"
        ? RiErrorWarningLine
        : null
  return (
    <div
      role={
        tone === "error" ? "alert" : tone === "success" ? "status" : undefined
      }
      className={cx(
        "flex items-start gap-2 rounded-2lg px-3 py-2 text-body-regular",
        TONE[tone],
        className
      )}
    >
      {Icon ? <Icon className="mt-px size-4.5 shrink-0" aria-hidden /> : null}
      <div className="min-w-0 wrap-anywhere">{children}</div>
    </div>
  )
}
