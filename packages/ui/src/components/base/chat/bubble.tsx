"use client"

/**
 * HangBong additions: chat bubbles for the inbox, drawn with BoardUI tokens.
 * BoardUI's own chat is for AI agents and has no two-sided conversation.
 */
import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cx } from "@workspace/ui/utils/cx"

function BubbleGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="bubble-group"
      className={cx(
        "flex w-full min-w-0 flex-col gap-1 group-data-[align=end]/message:items-end",
        className
      )}
      {...props}
    />
  )
}

const bubbleVariants = cva(
  "group/bubble relative flex w-fit max-w-[85%] min-w-0 flex-col gap-1 group-data-[align=end]/message:self-end data-[align=end]:self-end data-[variant=ghost]:max-w-full sm:max-w-[76%]",
  {
    variants: {
      variant: {
        /** Sent by the shop — raised card matching BoardUI Chat Starter. */
        default:
          "*:data-[slot=bubble-content]:border-transparent *:data-[slot=bubble-content]:bg-background-primary-default *:data-[slot=bubble-content]:text-text-primary *:data-[slot=bubble-content]:shadow-card",
        secondary:
          "*:data-[slot=bubble-content]:border-transparent *:data-[slot=bubble-content]:bg-background-tertiary-default *:data-[slot=bubble-content]:text-text-primary",
        muted:
          "*:data-[slot=bubble-content]:border-transparent *:data-[slot=bubble-content]:bg-background-primary-default *:data-[slot=bubble-content]:text-text-primary *:data-[slot=bubble-content]:shadow-card",
        tinted:
          "*:data-[slot=bubble-content]:border-transparent *:data-[slot=bubble-content]:bg-background-primary-default *:data-[slot=bubble-content]:text-text-secondary *:data-[slot=bubble-content]:shadow-xs",
        outline:
          "*:data-[slot=bubble-content]:border-border-button-default/60 *:data-[slot=bubble-content]:bg-background-primary-default *:data-[slot=bubble-content]:text-text-primary *:data-[slot=bubble-content]:shadow-card",
        ghost:
          "border-none *:data-[slot=bubble-content]:rounded-none *:data-[slot=bubble-content]:border-0 *:data-[slot=bubble-content]:bg-transparent *:data-[slot=bubble-content]:p-0 *:data-[slot=bubble-content]:shadow-none *:data-[slot=bubble-content]:text-text-primary",
        destructive:
          "*:data-[slot=bubble-content]:border-transparent *:data-[slot=bubble-content]:bg-status-rose-background *:data-[slot=bubble-content]:text-text-primary",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export type BubblePosition = "single" | "first" | "middle" | "last"

function Bubble({
  variant = "default",
  align = "start",
  position = "single",
  className,
  ...props
}: React.ComponentProps<"div"> &
  VariantProps<typeof bubbleVariants> & {
    align?: "start" | "end"
    position?: BubblePosition
  }) {
  return (
    <div
      data-slot="bubble"
      data-variant={variant}
      data-align={align}
      data-position={position}
      className={cx(bubbleVariants({ variant }), className)}
      {...props}
    />
  )
}

const CONTENT = [
  "w-fit max-w-full min-w-0 overflow-hidden rounded-2xl border px-3.5 py-2.5 text-body-regular whitespace-pre-wrap wrap-break-word group-data-[align=end]/bubble:self-end",
  // Inbound clustering + tail anchor
  "group-data-[align=start]/bubble:group-data-[position=single]/bubble:rounded-bl-xs",
  "group-data-[align=start]/bubble:group-data-[position=first]/bubble:rounded-bl-md",
  "group-data-[align=start]/bubble:group-data-[position=middle]/bubble:rounded-l-md",
  "group-data-[align=start]/bubble:group-data-[position=last]/bubble:rounded-tl-md group-data-[align=start]/bubble:group-data-[position=last]/bubble:rounded-bl-xs",
  // Outbound clustering + tail anchor
  "group-data-[align=end]/bubble:group-data-[position=single]/bubble:rounded-br-xs",
  "group-data-[align=end]/bubble:group-data-[position=first]/bubble:rounded-br-md",
  "group-data-[align=end]/bubble:group-data-[position=middle]/bubble:rounded-r-md",
  "group-data-[align=end]/bubble:group-data-[position=last]/bubble:rounded-tr-md group-data-[align=end]/bubble:group-data-[position=last]/bubble:rounded-br-xs",
].join(" ")

/** Shared look of a bubble's surface, for a div, a button or a link. */
function bubbleContentClass(className?: string) {
  return cx(CONTENT, className)
}

function BubbleContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="bubble-content"
      className={bubbleContentClass(className)}
      {...props}
    />
  )
}

const bubbleReactionsVariants = cva(
  "absolute z-10 flex w-fit shrink-0 items-center justify-center gap-1 rounded-full bg-background-primary-default px-1.5 py-0.5 text-body-2-regular shadow-xs ring-2 ring-background-secondary-default has-[button]:p-0",
  {
    variants: {
      side: {
        top: "top-0 -translate-y-3/4",
        bottom: "bottom-0 translate-y-3/4",
      },
      align: {
        start: "left-3",
        end: "right-3",
      },
    },
    defaultVariants: {
      side: "bottom",
      align: "end",
    },
  }
)

function BubbleReactions({
  side = "bottom",
  align = "end",
  className,
  ...props
}: React.ComponentProps<"div"> & {
  align?: "start" | "end"
  side?: "top" | "bottom"
}) {
  return (
    <div
      data-slot="bubble-reactions"
      data-align={align}
      data-side={side}
      className={cx(bubbleReactionsVariants({ side, align }), className)}
      {...props}
    />
  )
}

/** A pressable reaction with its count, inside BubbleReactions. */
function ReactionButton({
  pressed,
  count,
  label,
  onClick,
  children,
}: {
  pressed: boolean
  count: number
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onClick}
      className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-1.5 text-body-2-regular text-text-secondary tabular-nums transition-[transform,background-color,color] duration-150 ease-[var(--ease-out)] outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-border-focus-ring aria-pressed:bg-button-ghost-background aria-pressed:text-button-ghost-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-primary-hover motion-reduce:transition-none"
    >
      {children}
      <span>{count}</span>
    </button>
  )
}

export interface QuickReplyBubbleOption {
  id: string
  label: string
}

/** Suggested replies, drawn as Chat Starter suggestion pills. */
function QuickReplyBubbleGroup({
  options,
  onSelect,
  className,
}: {
  options: readonly QuickReplyBubbleOption[]
  onSelect: (option: QuickReplyBubbleOption) => void
  className?: string
}) {
  if (options.length === 0) return null

  return (
    <div
      data-slot="quick-reply-group"
      className={cx("flex flex-wrap justify-end gap-2", className)}
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          onClick={() => onSelect(option)}
          className="cursor-pointer rounded-full bg-background-primary-default px-3.5 py-2 text-start text-body-regular leading-relaxed text-text-secondary shadow-xs ring-1 ring-inset ring-border-button-default/50 transition-[transform,background-color,color] duration-150 ease-[var(--ease-out)] outline-none active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-border-focus-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-primary-hover [@media(hover:hover)_and_(pointer:fine)]:hover:text-text-primary motion-reduce:transition-none"
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export {
  Bubble,
  BubbleContent,
  BubbleGroup,
  BubbleReactions,
  QuickReplyBubbleGroup,
  ReactionButton,
}
