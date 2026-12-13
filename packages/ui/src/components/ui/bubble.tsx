import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import { cn } from "@workspace/ui/lib/utils"

function BubbleGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="bubble-group"
      className={cn(
        "flex w-full min-w-0 flex-col gap-1 group-data-[align=end]/message:items-end",
        className
      )}
      {...props}
    />
  )
}

const bubbleVariants = cva(
  "group/bubble relative flex w-fit max-w-[85%] min-w-0 flex-col gap-1 sm:max-w-[76%] group-data-[align=end]/message:self-end data-[align=end]:self-end data-[variant=ghost]:max-w-full",
  {
    variants: {
      variant: {
        default:
          "*:data-[slot=bubble-content]:border-transparent *:data-[slot=bubble-content]:bg-fill-primary *:data-[slot=bubble-content]:text-primary-foreground",
        secondary:
          "*:data-[slot=bubble-content]:border-border-gray *:data-[slot=bubble-content]:bg-bg-secondary *:data-[slot=bubble-content]:text-text-primary",
        muted:
          "*:data-[slot=bubble-content]:border-border-gray *:data-[slot=bubble-content]:bg-bg-primary *:data-[slot=bubble-content]:text-text-primary",
        tinted:
          "*:data-[slot=bubble-content]:border-blue-border *:data-[slot=bubble-content]:bg-blue-muted-fill *:data-[slot=bubble-content]:text-text-primary",
        outline:
          "*:data-[slot=bubble-content]:border-border-gray *:data-[slot=bubble-content]:bg-bg-primary *:data-[slot=bubble-content]:text-text-primary",
        ghost:
          "border-none *:data-[slot=bubble-content]:rounded-none *:data-[slot=bubble-content]:border-0 *:data-[slot=bubble-content]:bg-transparent *:data-[slot=bubble-content]:p-0",
        destructive:
          "*:data-[slot=bubble-content]:border-red-border *:data-[slot=bubble-content]:bg-red-muted-fill *:data-[slot=bubble-content]:text-text-primary",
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
      className={cn(bubbleVariants({ variant }), className)}
      {...props}
    />
  )
}

function BubbleContent({
  asChild = false,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  asChild?: boolean
}) {
  const Comp = asChild ? Slot.Root : "div"

  return (
    <Comp
      data-slot="bubble-content"
      className={cn(
        "w-fit max-w-full min-w-0 overflow-hidden rounded-2xl border px-3.5 py-2 text-body-small-regular whitespace-pre-wrap wrap-break-word group-data-[align=end]/bubble:self-end",
        asChild &&
          "[&:is(button,a)]:cursor-pointer [&:is(button,a)]:text-left [&:is(button,a)]:transition-colors [&:is(button,a)]:duration-150 [&:is(button,a)]:ease-out [&:is(button,a)]:hover:border-blue-emphasis [&:is(button,a)]:focus-visible:outline-none [&:is(button,a)]:focus-visible:ring-2 [&:is(button,a)]:focus-visible:ring-ring motion-reduce:[&:is(button,a)]:transition-none",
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
        className
      )}
      {...props}
    />
  )
}

function BubbleFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="bubble-footer"
      className={cn(
        "flex items-center gap-1.5 px-1 text-body-micro-regular text-text-tertiary tabular-nums group-data-[align=end]/bubble:justify-end",
        className
      )}
      {...props}
    />
  )
}

const bubbleReactionsVariants = cva(
  "absolute z-10 flex w-fit shrink-0 items-center justify-center gap-1 rounded-full bg-bg-secondary px-1.5 py-0.5 text-body-mini-regular ring-2 ring-bg-primary has-[button]:p-0",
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
      className={cn(bubbleReactionsVariants({ side, align }), className)}
      {...props}
    />
  )
}

export {
  BubbleGroup,
  Bubble,
  BubbleContent,
  BubbleFooter,
  BubbleReactions,
}
