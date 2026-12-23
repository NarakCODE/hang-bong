"use client"

/** HangBong addition: panels the user can drag to resize. */
import * as ResizablePrimitive from "react-resizable-panels"

import { cx } from "@workspace/ui/utils/cx"

function ResizablePanelGroup({
  className,
  ...props
}: ResizablePrimitive.GroupProps) {
  return (
    <ResizablePrimitive.Group
      data-slot="resizable-panel-group"
      className={cx(
        "flex size-full aria-[orientation=vertical]:flex-col",
        className
      )}
      {...props}
    />
  )
}

function ResizablePanel({ ...props }: ResizablePrimitive.PanelProps) {
  return <ResizablePrimitive.Panel data-slot="resizable-panel" {...props} />
}

function ResizableHandle({
  withHandle,
  className,
  ...props
}: ResizablePrimitive.SeparatorProps & {
  withHandle?: boolean
}) {
  return (
    <ResizablePrimitive.Separator
      data-slot="resizable-handle"
      className={cx(
        "group/handle relative flex w-px items-center justify-center bg-separator-border transition-colors duration-150 after:absolute after:inset-y-0 after:left-1/2 after:w-2 after:-translate-x-1/2 hover:bg-accent-300 focus-visible:ring-1 focus-visible:ring-border-focus-ring focus-visible:outline-hidden aria-[orientation=horizontal]:h-px aria-[orientation=horizontal]:w-full aria-[orientation=horizontal]:after:left-0 aria-[orientation=horizontal]:after:h-2 aria-[orientation=horizontal]:after:w-full aria-[orientation=horizontal]:after:translate-x-0 aria-[orientation=horizontal]:after:-translate-y-1/2 data-[separator=active]:bg-accent-500 data-[separator=hover]:bg-accent-300 motion-reduce:transition-none [&[aria-orientation=horizontal]>div]:rotate-90",
        className
      )}
      {...props}
    >
      {withHandle && (
        <div className="z-10 flex h-6 w-1 shrink-0 rounded-full bg-separator-border-strong transition-colors duration-150 group-data-[separator=active]/handle:bg-accent-500 group-data-[separator=hover]/handle:bg-accent-500 motion-reduce:transition-none" />
      )}
    </ResizablePrimitive.Separator>
  )
}

export type {
  GroupImperativeHandle as ResizableGroupHandle,
  Layout as ResizableLayout,
} from "react-resizable-panels"

export { ResizableHandle, ResizablePanel, ResizablePanelGroup }
