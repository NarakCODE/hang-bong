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
  isDisabled?: boolean
  /** Stays in the list whatever the search is, such as "Create label". */
  isPinned?: boolean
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
  emptyState?: ReactNode
  /** Text above the list, such as why nothing more can be picked. */
  note?: ReactNode
  /** For lists that offer to create what was typed. */
  inputValue?: string
  onInputChange?: (value: string) => void
  maxLength?: number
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
  note,
  inputValue,
  onInputChange,
  maxLength,
  className,
}: SearchMenuProps) {
  const { contains } = useFilter({ sensitivity: "base" })
  const pinnedIds = new Set(
    items.filter((item) => item.isPinned).map((item) => item.id)
  )

  return (
    <AriaAutocomplete
      inputValue={inputValue}
      onInputChange={onInputChange}
      filter={(text, input, node) =>
        pinnedIds.has(String(node.key)) || contains(text, input.trim())
      }
    >
      <SearchField
        autoFocus
        size="small"
        value={inputValue}
        aria-label={placeholder}
        placeholder={placeholder}
        clearLabel={clearLabel}
        maxLength={maxLength}
        className="p-1"
      />
      {note ? (
        <p className="px-2 pt-1 pb-2 text-body-2-regular leading-relaxed text-text-tertiary">
          {note}
        </p>
      ) : null}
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
        {(item) => <SearchMenuRow item={item} hasCheck={!item.isPinned} />}
      </AriaMenu>
    </AriaAutocomplete>
  )
}

function SearchMenuRow({
  item,
  hasCheck,
}: {
  item: SearchMenuItem
  hasCheck: boolean
}) {
  return (
    <AriaMenuItem
      id={item.id}
      textValue={item.textValue}
      isDisabled={item.isDisabled}
      className={cx(
        MENU_ITEM,
        MENU_ITEM_COMPACT,
        "shrink-0 text-body-regular data-[disabled]:cursor-not-allowed data-[disabled]:text-text-disabled data-[focused]:bg-dropdown-item-hover-background data-[hovered]:bg-dropdown-item-hover-background"
      )}
    >
      {({ isSelected }) => (
        <>
          {item.content}
          {hasCheck ? (
            <RiCheckLine
              aria-hidden="true"
              className={cx(
                "ms-auto size-4 shrink-0 text-accent-500",
                !isSelected && "invisible"
              )}
            />
          ) : null}
        </>
      )}
    </AriaMenuItem>
  )
}

export interface SearchResultsProps {
  /** Names the list. */
  "aria-label": string
  /** Already filtered by the page, such as results from the server. */
  items: readonly SearchMenuItem[]
  onAction: (id: string) => void
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  value: string
  onChange: (value: string) => void
  placeholder: string
  clearLabel: string
  isLoading?: boolean
  isDisabled?: boolean
  /** Shown above the list when it has nothing to offer. */
  note?: ReactNode
  className?: string
  listClassName?: string
}

/**
 * HangBong addition. A search field with its results on the page itself, not
 * in a popover. The field keeps focus while the arrow keys move through the
 * results and Enter picks. Escape, or leaving it, closes the results.
 */
export function SearchResults({
  "aria-label": ariaLabel,
  items,
  onAction,
  isOpen,
  onOpenChange,
  value,
  onChange,
  placeholder,
  clearLabel,
  isLoading,
  isDisabled,
  note,
  className,
  listClassName,
}: SearchResultsProps) {
  return (
    <div
      inert={isDisabled}
      className={cx("flex min-h-0 flex-col", className)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          onOpenChange(false)
        }
      }}
      onKeyDownCapture={(event) => {
        if (event.key === "ArrowDown" && !isOpen) onOpenChange(true)
        if (event.key === "Escape" && (isOpen || value)) {
          event.preventDefault()
          event.stopPropagation()
          onChange("")
          onOpenChange(false)
        }
      }}
    >
      <AriaAutocomplete inputValue={value} onInputChange={onChange}>
        <div className="shrink-0" onClick={() => onOpenChange(true)}>
          <SearchField
            value={value}
            aria-label={placeholder}
            placeholder={placeholder}
            clearLabel={clearLabel}
            isLoading={isLoading}
          />
        </div>
        {isOpen ? (
          <div
            // Keeps focus in the field while the pointer picks a result.
            onMouseDown={(event) => event.preventDefault()}
            className={cx("min-h-0 flex-1 overflow-y-auto", listClassName)}
          >
            {note}
            <AriaMenu
              aria-label={ariaLabel}
              items={items}
              onAction={(key) => onAction(String(key))}
              className="flex flex-col gap-0.5 outline-none"
            >
              {(item) => <SearchMenuRow item={item} hasCheck={false} />}
            </AriaMenu>
          </div>
        ) : null}
      </AriaAutocomplete>
    </div>
  )
}
