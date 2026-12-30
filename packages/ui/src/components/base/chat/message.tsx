/** HangBong addition: one turn of an inbox conversation, with its avatar and notes. */
import * as React from "react"
import { cx } from "@workspace/ui/utils/cx"

function MessageGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-group"
      className={cx("flex min-w-0 flex-col gap-1.5", className)}
      {...props}
    />
  )
}

function Message({
  className,
  align = "start",
  ...props
}: React.ComponentProps<"div"> & { align?: "start" | "end" }) {
  return (
    <div
      data-slot="message"
      data-align={align}
      className={cx(
        "group/message relative flex w-full min-w-0 gap-2 text-body-regular data-[align=end]:flex-row-reverse",
        className
      )}
      {...props}
    />
  )
}

function MessageAvatar({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-avatar"
      className={cx(
        "flex w-fit min-w-7 shrink-0 items-center justify-center self-end overflow-hidden rounded-full bg-background-tertiary-default text-text-secondary group-has-data-[slot=message-footer]/message:-translate-y-5 group-has-data-[variant=ghost]/message:mt-0.5 group-has-data-[variant=ghost]/message:translate-y-0 group-has-data-[variant=ghost]/message:self-start",
        className
      )}
      {...props}
    />
  )
}

function MessageContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-content"
      className={cx(
        "flex w-full min-w-0 flex-1 flex-col gap-1.5 wrap-break-word group-data-[align=end]/message:*:data-slot:self-end",
        className
      )}
      {...props}
    />
  )
}

function MessageHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-header"
      className={cx(
        "flex max-w-full min-w-0 items-center gap-1.5 px-1 text-caption-1-medium text-text-secondary group-has-data-[variant=ghost]/message:px-0 group-data-[align=end]/message:justify-end",
        className
      )}
      {...props}
    />
  )
}

function MessageFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-footer"
      className={cx(
        "flex max-w-full min-w-0 flex-wrap items-center gap-1.5 px-1 text-caption-1-regular text-text-tertiary tabular-nums group-has-data-[variant=ghost]/message:px-0 group-data-[align=end]/message:justify-end",
        className
      )}
      {...props}
    />
  )
}

export {
  MessageGroup,
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageHeader,
}
