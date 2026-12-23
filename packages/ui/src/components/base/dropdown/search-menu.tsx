"use client"

import type { ReactNode } from "react"
import { RiCheckLine } from "@remixicon/react"
import {
  Autocomplete as AriaAutocomplete,
  Menu as AriaMenu,
  MenuItem as AriaMenuItem,
  useFilter,
} from "react-aria-components"

import {
  MENU_ITEM,
  MENU_ITEM_COMPACT,
} from "@workspace/ui/components/base/dropdown/menu-styles"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import { cx } from "@workspace/ui/utils/cx"

export interface SearchMenuItem {
  id: string
  /** Text the search looks through. */
  textValue: string
  content: ReactNode
}

export interface SearchMenuProps {
  /** Names the list and the search field. */
  "aria-label": string
  items: readonly SearchMenuItem[]
  selectedIds: Iterable<string>
  selectionMode?: "single" | "multiple"
  onAction: (id: string) => void
  placeholder: string
  clearLabel: string
  emptyState: ReactNode
  className?: string
}

/**
 * HangBong addition. A search field over a list of choices, for the inside of
 * a compact DropdownPopover. The field keeps focus while the arrow keys move
 * through the list and Enter picks.
 */
export function SearchMenu({
  "aria-label": ariaLabel,
  items,
  selectedIds,
  selectionMode = "single",
  onAction,
  placeholder,
  clearLabel,
  emptyState,
  className,
}: SearchMenuProps) {
  const { contains } = useFilter({ sensitivity: "base" })

  return (
    <AriaAutocomplete filter={contains}>
      <SearchField
        autoFocus
        size="small"
        aria-label={placeholder}
        placeholder={placeholder}
        clearLabel={clearLabel}
        className="p-1"
      />
      <AriaMenu
        aria-label={ariaLabel}
        items={items}
        selectionMode={selectionMode}
        selectedKeys={selectedIds}
        onAction={(key) => onAction(String(key))}
        renderEmptyState={() => (
          <p className="px-2 py-3 text-body-2-regular text-text-tertiary">
            {emptyState}
          </p>
        )}
        className={cx(
          "flex max-h-55 flex-col gap-1 overflow-y-auto overscroll-contain outline-none",
          className
        )}
      >
        {(item) => (
          <AriaMenuItem
            id={item.id}
            textValue={item.textValue}
            className={cx(
              MENU_ITEM,
              MENU_ITEM_COMPACT,
              "shrink-0 data-[focused]:bg-dropdown-item-hover-background data-[hovered]:bg-dropdown-item-hover-background"
            )}
          >
            {({ isSelected }) => (
              <>
                {item.content}
                <RiCheckLine
                  aria-hidden="true"
                  className={cx(
                    "ms-auto size-4 shrink-0 text-accent-500",
                    !isSelected && "invisible"
                  )}
                />
              </>
            )}
          </AriaMenuItem>
        )}
      </AriaMenu>
    </AriaAutocomplete>
  )
}
