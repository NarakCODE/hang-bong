"use client"

import * as React from "react"
import { Dialog as SheetPrimitive } from "radix-ui"
import { Drawer as DrawerPrimitive } from "vaul"

import { Button } from "@workspace/ui/components/ui/button"
import { useIsMobile } from "@workspace/ui/hooks/use-mobile"
import { cn } from "@workspace/ui/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";

const SheetModeContext = React.createContext<{ isBottomDrawer: boolean }>({
  isBottomDrawer: false,
})

function Sheet({
  mobileBottomSheet = true,
  open,
  defaultOpen,
  onOpenChange,
  modal = true,
  children,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Root> & {
  /** Renders as a swipeable Vaul bottom drawer on mobile viewports (< 768px). Defaults to `true`. */
  mobileBottomSheet?: boolean
}) {
  const isMobile = useIsMobile()
  const isBottomDrawer = mobileBottomSheet && isMobile

  const contextValue = React.useMemo(
    () => ({ isBottomDrawer }),
    [isBottomDrawer]
  )

  if (isBottomDrawer) {
    return (
      <SheetModeContext.Provider value={contextValue}>
        <DrawerPrimitive.Root
          data-slot="sheet"
          direction="bottom"
          open={open}
          defaultOpen={defaultOpen}
          onOpenChange={onOpenChange}
          modal={modal}
          shouldScaleBackground={false}
          repositionInputs={false}
        >
          {children}
        </DrawerPrimitive.Root>
      </SheetModeContext.Provider>
    )
  }

  return (
    <SheetModeContext.Provider value={contextValue}>
      <SheetPrimitive.Root
        data-slot="sheet"
        open={open}
        defaultOpen={defaultOpen}
        onOpenChange={onOpenChange}
        modal={modal}
        {...props}
      >
        {children}
      </SheetPrimitive.Root>
    </SheetModeContext.Provider>
  )
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  const { isBottomDrawer } = React.useContext(SheetModeContext)
  if (isBottomDrawer) {
    return <DrawerPrimitive.Trigger data-slot="sheet-trigger" {...props} />
  }
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  const { isBottomDrawer } = React.useContext(SheetModeContext)
  if (isBottomDrawer) {
    return <DrawerPrimitive.Close data-slot="sheet-close" {...props} />
  }
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  const { isBottomDrawer } = React.useContext(SheetModeContext)
  if (isBottomDrawer) {
    return <DrawerPrimitive.Portal data-slot="sheet-portal" {...props} />
  }
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  const { isBottomDrawer } = React.useContext(SheetModeContext)
  if (isBottomDrawer) {
    return (
      <DrawerPrimitive.Overlay
        data-slot="sheet-overlay"
        className={cn(
          "fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]",
          className
        )}
        {...props}
      />
    )
  }
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/20 duration-150 ease-out supports-backdrop-filter:backdrop-blur-[2px] data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 motion-reduce:duration-100",
        className
      )}
      {...props}
    />
  )
}

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "top" | "right" | "bottom" | "left"
  showCloseButton?: boolean
}) {
  const { isBottomDrawer } = React.useContext(SheetModeContext)

  if (isBottomDrawer) {
    return (
      <SheetPortal>
        <SheetOverlay />
        <DrawerPrimitive.Content
          data-slot="sheet-content"
          data-side="bottom"
          className={cn(
            "fixed z-50 flex flex-col gap-4 bg-bg-primary bg-clip-padding text-sm text-text-primary shadow-high outline-none",
            className,
            "inset-x-0 top-auto right-0 bottom-0 left-0 h-auto max-h-[92dvh] w-full max-w-none overflow-hidden rounded-t-2xl rounded-b-none border-x-0 border-t border-b-0 border-border-gray pb-[env(safe-area-inset-bottom)]"
          )}
          {...props}
        >
          <div
            data-slot="sheet-handle"
            className="flex shrink-0 touch-none cursor-grab items-center justify-center pt-2.5 pb-1 active:cursor-grabbing"
          >
            <div className="h-1.5 w-10 rounded-full bg-fill-tertiary" />
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
            {children}
          </div>
          {showCloseButton && (
            <DrawerPrimitive.Close data-slot="sheet-close" asChild>
              <Button
                variant="ghost"
                data-vaul-no-drag
                className="absolute top-3.5 right-3 before:absolute before:-inset-2 before:content-['']"
                size="icon-sm"
              >
                <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                <span className="sr-only">Close</span>
              </Button>
            </DrawerPrimitive.Close>
          )}
        </DrawerPrimitive.Content>
      </SheetPortal>
    )
  }

  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        data-side={side}
        className={cn(
          "fixed z-50 flex flex-col gap-4 bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg transition duration-200 ease-out data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm data-open:animate-in data-open:duration-200 data-open:fade-in-0 data-[side=bottom]:data-open:slide-in-from-bottom-10 data-[side=left]:data-open:slide-in-from-left-10 data-[side=right]:data-open:slide-in-from-right-10 data-[side=top]:data-open:slide-in-from-top-10 data-closed:animate-out data-closed:duration-150 data-closed:fade-out-0 data-[side=bottom]:data-closed:slide-out-to-bottom-10 data-[side=left]:data-closed:slide-out-to-left-10 data-[side=right]:data-closed:slide-out-to-right-10 data-[side=top]:data-closed:slide-out-to-top-10 motion-reduce:data-open:[--tw-enter-translate-x:0px] motion-reduce:data-open:[--tw-enter-translate-y:0px] motion-reduce:data-closed:[--tw-exit-translate-x:0px] motion-reduce:data-closed:[--tw-exit-translate-y:0px] motion-reduce:transition-none",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close data-slot="sheet-close" asChild>
            <Button
              variant="ghost"
              className="absolute top-3 right-3 before:absolute before:-inset-2 before:content-['']"
              size="icon-sm"
            >
              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
              <span className="sr-only">Close</span>
            </Button>
          </SheetPrimitive.Close>
        )}
      </SheetPrimitive.Content>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-0.5 p-4", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  const { isBottomDrawer } = React.useContext(SheetModeContext)
  if (isBottomDrawer) {
    return (
      <DrawerPrimitive.Title
        data-slot="sheet-title"
        className={cn(
          "font-heading text-base font-medium text-foreground",
          className
        )}
        {...props}
      />
    )
  }
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        "font-heading text-base font-medium text-foreground",
        className
      )}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  const { isBottomDrawer } = React.useContext(SheetModeContext)
  if (isBottomDrawer) {
    return (
      <DrawerPrimitive.Description
        data-slot="sheet-description"
        className={cn("text-sm text-muted-foreground", className)}
        {...props}
      />
    )
  }
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
