"use client"

/** HangBong addition: a message list that stays at the newest message and keeps its place when older ones load. */
import * as React from "react"
import {
  MessageScroller as MessageScrollerPrimitive,
  useMessageScroller,
  useMessageScrollerScrollable,
  useMessageScrollerVisibility,
} from "@shadcn/react/message-scroller"
import { RiArrowDownLine } from "@remixicon/react"
import { cx } from "@workspace/ui/utils/cx"

function MessageScrollerProvider(
  props: React.ComponentProps<typeof MessageScrollerPrimitive.Provider>
) {
  return <MessageScrollerPrimitive.Provider {...props} />
}

function MessageScroller({
  className,
  ...props
}: React.ComponentProps<typeof MessageScrollerPrimitive.Root>) {
  return (
    <MessageScrollerPrimitive.Root
      data-slot="message-scroller"
      className={cx(
        "group/message-scroller relative flex size-full min-h-0 flex-col overflow-hidden",
        className
      )}
      {...props}
    />
  )
}

function MessageScrollerViewport({
  className,
  preserveScrollOnPrepend = true,
  ...props
}: React.ComponentProps<typeof MessageScrollerPrimitive.Viewport>) {
  return (
    <MessageScrollerPrimitive.Viewport
      data-slot="message-scroller-viewport"
      preserveScrollOnPrepend={preserveScrollOnPrepend}
      className={cx(
        "scrollbar-custom size-full min-h-0 min-w-0 overflow-y-auto overscroll-contain data-pending-scroll:invisible",
        className
      )}
      {...props}
    />
  )
}

function MessageScrollerContent({
  className,
  ...props
}: React.ComponentProps<typeof MessageScrollerPrimitive.Content>) {
  return (
    <MessageScrollerPrimitive.Content
      data-slot="message-scroller-content"
      className={cx("flex h-max min-h-full flex-col gap-3.5", className)}
      {...props}
    />
  )
}

function MessageScrollerItem({
  className,
  scrollAnchor = false,
  ...props
}: React.ComponentProps<typeof MessageScrollerPrimitive.Item>) {
  return (
    <MessageScrollerPrimitive.Item
      data-slot="message-scroller-item"
      scrollAnchor={scrollAnchor}
      className={cx("min-w-0 shrink-0", className)}
      {...props}
    />
  )
}

function MessageScrollerButton({
  direction = "end",
  position = "center",
  className,
  children,
  ...props
}: React.ComponentProps<typeof MessageScrollerPrimitive.Button> & {
  position?: "center" | "end"
}) {
  return (
    <MessageScrollerPrimitive.Button
      data-slot="message-scroller-button"
      data-direction={direction}
      data-position={position}
      direction={direction}
      className={cx(
        "absolute z-20 flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-full border border-border-button-default bg-background-primary-default text-text-primary shadow-dropdown transition-[transform,opacity,background-color] duration-200 ease-[var(--ease-out)] outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-border-focus-ring data-[active=false]:pointer-events-none data-[active=false]:scale-95 data-[active=false]:opacity-0 data-[active=false]:duration-150 data-[active=true]:translate-y-0 data-[active=true]:scale-100 data-[active=true]:opacity-100 data-[direction=end]:bottom-3 data-[direction=end]:data-[active=false]:translate-y-3 data-[direction=start]:top-3 data-[direction=start]:data-[active=false]:-translate-y-3 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-secondary-hover motion-reduce:transition-none data-[direction=start]:[&_svg]:rotate-180",
        position === "end" ? "right-4 sm:right-6" : "left-1/2 -translate-x-1/2",
        className
      )}
      {...props}
    >
      {children ?? (
        <>
          <RiArrowDownLine aria-hidden="true" className="size-4" />
          <span className="sr-only">
            {direction === "end" ? "Scroll to end" : "Scroll to start"}
          </span>
        </>
      )}
    </MessageScrollerPrimitive.Button>
  )
}

export {
  MessageScrollerProvider,
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerButton,
  useMessageScroller,
  useMessageScrollerScrollable,
  useMessageScrollerVisibility,
}
