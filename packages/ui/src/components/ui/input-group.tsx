"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { Button, type ButtonMode } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { cn } from "@workspace/ui/lib/utils"

export type InputGroupSize = "micro" | "small" | "regular" | "large"

const INPUT_GROUP_SIZE_CLASSES: Record<InputGroupSize, string> = {
  micro: "h-6 rounded-sm text-body-mini-regular",
  small: "h-7 rounded-sm text-body-mini-regular",
  regular: "h-8 rounded-md text-body-small-regular",
  large: "h-9 rounded-md text-body-regular",
}

function InputGroup({
  size = "regular",
  className,
  onMouseDown,
  ...props
}: React.ComponentProps<"div"> & { size?: InputGroupSize }) {
  return (
    <div
      data-slot="input-group"
      data-size={size}
      role="group"
      onMouseDown={(event) => {
        onMouseDown?.(event)
        if (event.defaultPrevented || event.button !== 0) return
        const target = event.target
        if (!(target instanceof Element)) return
        if (
          target.closest(
            'input, textarea, select, button, a, label, [contenteditable="true"]'
          )
        ) {
          return
        }
        const control = event.currentTarget.querySelector<HTMLElement>(
          "input:not(:disabled), textarea:not(:disabled)"
        )
        if (!control) return
        event.preventDefault()
        control.focus()
      }}
      className={cn(
        "group/input-group relative flex w-full min-w-0 items-center border-[1.5px] border-transparent bg-bg-primary text-text-primary shadow-low transition-[background-color,border-color,box-shadow] duration-150 ease-out outline-none not-has-[:disabled]:not-has-[:read-only]:cursor-text motion-reduce:transition-none dark:bg-bg-secondary",
        INPUT_GROUP_SIZE_CLASSES[size],
        "has-[>textarea]:h-auto",
        "has-[>[data-align=inline-start]]:[&>input]:pl-2",
        "has-[>[data-align=inline-end]]:[&>input]:pr-2",
        "has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>[data-align=block-start]]:items-stretch",
        "has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-end]]:items-stretch",
        "not-has-[[data-slot=input-group-control]:focus-visible]:not-has-[:disabled]:not-has-[:read-only]:hover:bg-control-hover dark:not-has-[[data-slot=input-group-control]:focus-visible]:not-has-[:disabled]:not-has-[:read-only]:hover:bg-control-bg",
        "has-[:disabled]:cursor-not-allowed has-[:disabled]:bg-bg-tertiary has-[:disabled]:text-text-quaternary dark:has-[:disabled]:bg-bg-secondary",
        "has-[[data-slot=input-group-control]:focus-visible]:border-ring/70 has-[[data-slot=input-group-control]:focus-visible]:ring-[3px] has-[[data-slot=input-group-control]:focus-visible]:ring-ring/20 forced-colors:has-[[data-slot=input-group-control]:focus-visible]:outline-2 forced-colors:has-[[data-slot=input-group-control]:focus-visible]:outline-[Highlight]",
        "not-has-[:disabled]:has-[[data-slot][aria-invalid=true]]:border-fill-red not-has-[:disabled]:has-[[data-slot][aria-invalid=true]]:has-[[data-slot=input-group-control]:focus-visible]:ring-[3px] not-has-[:disabled]:has-[[data-slot][aria-invalid=true]]:has-[[data-slot=input-group-control]:focus-visible]:ring-fill-red/20",
        className
      )}
      {...props}
    />
  )
}

const inputGroupAddonVariants = cva(
  "flex h-auto cursor-text items-center justify-center gap-1.5 text-body-small-medium text-text-secondary select-none group-data-[disabled=true]/input-group:opacity-50 group-data-[size=micro]/input-group:text-body-mini-medium group-data-[size=small]/input-group:text-body-mini-medium [&>kbd]:rounded-xs [&>svg:not([class*='size-'])]:size-4 group-data-[size=micro]/input-group:[&>svg:not([class*='size-'])]:size-3 group-data-[size=small]/input-group:[&>svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      align: {
        "inline-start":
          "order-first pl-2.5 has-[>button]:-ml-1 has-[>kbd]:-ml-1",
        "inline-end":
          "order-last pr-2.5 has-[>button]:-mr-1 has-[>kbd]:-mr-1",
        "block-start":
          "order-first w-full justify-start px-3 pt-2.5 pb-1 [.border-b]:pb-2",
        "block-end":
          "order-last w-full justify-between px-2.5 pt-1 pb-2 [.border-t]:pt-2",
      },
    },
    defaultVariants: {
      align: "inline-start",
    },
  }
)

function InputGroupAddon({
  className,
  align = "inline-start",
  onMouseDown,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      role="group"
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      onMouseDown={(event) => {
        onMouseDown?.(event)
        if (event.defaultPrevented || event.button !== 0) return
        if (
          (event.target as HTMLElement).closest(
            "button, a, label, input, textarea, select"
          )
        ) {
          return
        }
        const control =
          event.currentTarget.parentElement?.querySelector<HTMLElement>(
            "input:not(:disabled), textarea:not(:disabled)"
          )
        if (!control) return
        event.preventDefault()
        control.focus()
      }}
      {...props}
    />
  )
}

const inputGroupButtonVariants = cva("flex items-center gap-1.5 shadow-none", {
  variants: {
    size: {
      xs: "h-6 rounded-sm px-2 text-body-micro-medium [&>svg:not([class*='size-'])]:size-3.5",
      sm: "h-7 rounded-sm px-2.5 text-body-mini-medium",
      "icon-xs": "size-6 rounded-sm p-0 [&>svg:not([class*='size-'])]:size-3.5",
      "icon-sm": "size-7 rounded-sm p-0 [&>svg:not([class*='size-'])]:size-4",
    },
  },
  defaultVariants: {
    size: "xs",
  },
})

function InputGroupButton({
  className,
  type = "button",
  mode = "ghost",
  size = "xs",
  ...props
}: Omit<React.ComponentProps<typeof Button>, "size" | "mode"> & {
  mode?: ButtonMode
} & VariantProps<typeof inputGroupButtonVariants>) {
  return (
    <Button
      type={type}
      mode={mode}
      size={size ?? "xs"}
      className={cn(inputGroupButtonVariants({ size }), className)}
      {...props}
    />
  )
}

function InputGroupText({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="input-group-text"
      className={cn(
        "flex items-center gap-2 text-body-small-regular text-text-secondary [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  )
}

function InputGroupInput({
  className,
  ...props
}: React.ComponentProps<typeof Input>) {
  return (
    <Input
      data-slot="input-group-control"
      className={cn(
        "flex-1 rounded-none border-0 bg-transparent shadow-none focus-visible:ring-0",
        className
      )}
      {...props}
    />
  )
}

function InputGroupTextarea({
  className,
  ...props
}: React.ComponentProps<typeof Textarea>) {
  return (
    <Textarea
      data-slot="input-group-control"
      className={cn(
        "flex-1 resize-none rounded-none border-0 bg-transparent px-3 py-2.5 shadow-none focus-visible:ring-0",
        className
      )}
      {...props}
    />
  )
}

export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupInput,
  InputGroupTextarea,
}
