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
        /** Sent by the shop. */
        default:
          "*:data-[slot=bubble-content]:bg-button-primary *:data-[slot=bubble-content]:border-transparent *:data-[slot=bubble-content]:text-white",
        secondary:
          "*:data-[slot=bubble-content]:border-border-button-default *:data-[slot=bubble-content]:bg-background-secondary-default *:data-[slot=bubble-content]:text-text-primary",
        muted:
          "*:data-[slot=bubble-content]:border-border-button-default *:data-[slot=bubble-content]:bg-background-full *:data-[slot=bubble-content]:text-text-primary",
        tinted:
          "*:data-[slot=bubble-content]:border-transparent *:data-[slot=bubble-content]:bg-button-ghost-background *:data-[slot=bubble-content]:text-text-primary",
        outline:
          "*:data-[slot=bubble-content]:border-border-button-default *:data-[slot=bubble-content]:bg-background-full *:data-[slot=bubble-content]:text-text-primary",
        ghost:
          "border-none *:data-[slot=bubble-content]:rounded-none *:data-[slot=bubble-content]:border-0 *:data-[slot=bubble-content]:bg-transparent *:data-[slot=bubble-content]:p-0",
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
  "w-fit max-w-full min-w-0 overflow-hidden rounded-2xl border px-3.5 py-2 text-body-regular whitespace-pre-wrap wrap-break-word group-data-[align=end]/bubble:self-end",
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
  "absolute z-10 flex w-fit shrink-0 items-center justify-center gap-1 rounded-full bg-background-secondary-default px-1.5 py-0.5 text-body-2-regular ring-2 ring-background-full has-[button]:p-0",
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
      className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-1.5 text-body-2-regular text-text-secondary tabular-nums outline-none hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring aria-pressed:bg-button-ghost-background aria-pressed:text-button-ghost-foreground"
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

/** Suggested replies, drawn as bubbles the shop can press. */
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
    <BubbleGroup className={cx("items-end", className)}>
      {options.map((option) => (
        <Bubble key={option.id} variant="tinted" align="end">
          <button
            type="button"
            data-slot="bubble-content"
            onClick={() => onSelect(option)}
            className={bubbleContentClass(
              "cursor-pointer text-start leading-relaxed outline-none hover:bg-button-ghost-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring"
            )}
          >
            {option.label}
          </button>
        </Bubble>
      ))}
    </BubbleGroup>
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
