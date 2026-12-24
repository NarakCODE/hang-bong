"use client"

import type { ReactElement, ReactNode } from "react"
import {
  Menu as AriaMenu,
  MenuTrigger as AriaMenuTrigger,
  Popover as AriaPopover,
  Pressable,
} from "react-aria-components"
import type { PopoverProps as AriaPopoverProps } from "react-aria-components"

import {
  ContextMenuItem,
  ContextMenuSection,
  ContextMenuSeparator,
  ContextMenuSubmenu,
} from "@workspace/ui/components/base/context-menu/context-menu"
import {
  MENU_POPOVER_COMPACT,
  MENU_POPOVER_SURFACE,
} from "@workspace/ui/components/base/dropdown/menu-styles"
import { cx } from "@workspace/ui/utils/cx"

export interface ActionMenuProps extends Pick<
  AriaPopoverProps,
  "placement" | "offset"
> {
  /** Any BoardUI button: it must forward its ref and spread its props. */
  trigger: ReactElement
  /** Names the menu for screen readers. */
  "aria-label": string
  isOpen?: boolean
  onOpenChange?: (isOpen: boolean) => void
  /** Classes on the panel, such as a width. */
  className?: string
  children: ReactNode
}

/**
 * HangBong addition. A menu of actions behind a button, for table rows and
 * toolbars. BoardUI's Dropdown is a panel of plain buttons; this one has the
 * same look with the arrow keys, typeahead and closing of React Aria's Menu,
 * and shares its rows with BoardUI's ContextMenu.
 */
export function ActionMenu({
  trigger,
  "aria-label": ariaLabel,
  isOpen,
  onOpenChange,
  placement = "bottom end",
  offset = 4,
  className,
  children,
}: ActionMenuProps) {
  return (
    <AriaMenuTrigger isOpen={isOpen} onOpenChange={onOpenChange}>
      <Pressable>
        {trigger as ReactElement<Record<string, unknown>, string>}
      </Pressable>
      <AriaPopover
        placement={placement}
        offset={offset}
        className={cx(
          "min-w-52",
          MENU_POPOVER_SURFACE,
          MENU_POPOVER_COMPACT,
          className
        )}
      >
        <AriaMenu
          aria-label={ariaLabel}
          className="flex flex-col gap-1 outline-none"
        >
          {children}
        </AriaMenu>
      </AriaPopover>
    </AriaMenuTrigger>
  )
}

export {
  ContextMenuItem as ActionMenuItem,
  ContextMenuSection as ActionMenuSection,
  ContextMenuSeparator as ActionMenuSeparator,
  ContextMenuSubmenu as ActionMenuSubmenu,
}
