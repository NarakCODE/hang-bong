"use client"

import * as React from "react"
import { RiAddLine, RiArrowLeftLine } from "@remixicon/react"

import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { SearchMenu } from "@workspace/ui/components/base/dropdown/search-menu"
import {
  Popover,
  PopoverTrigger,
} from "@workspace/ui/components/base/popover/popover"
import { ChevronDownSmall } from "@workspace/ui/components/foundations/icons/chevrons"
import { Input } from "@workspace/ui/components/base/input/input"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { cx } from "@workspace/ui/utils/cx"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import type { CategoryRecord, Locale } from "@/lib/hangbong-types"

const UNCATEGORIZED_ID = "uncategorized"
const QUICK_CREATE_ID = "quick-create"
const COMPOSE_ID = "compose"

export interface CategoryComboboxProps {
  id?: string
  categories: CategoryRecord[]
  value: string
  onValueChange: (categoryId: string) => void
  onCreateCategory?: (
    name: string,
    nameKm?: string
  ) => Promise<CategoryRecord | null>
  locale?: Locale
  disabled?: boolean
  allowUncategorized?: boolean
  placeholder?: string
  className?: string
}

/**
 * Searchable category selector with two in-place creation paths:
 * 1) Search-to-create: type a new name and press Enter / click "+ Create".
 * 2) Inline composer: click "New category" to enter English + optional Khmer name.
 */
export function CategoryCombobox({
  id,
  categories,
  value,
  onValueChange,
  onCreateCategory,
  locale = "en",
  disabled = false,
  allowUncategorized = true,
  placeholder = "Select category",
  className,
}: CategoryComboboxProps) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const [mode, setMode] = React.useState<"select" | "create">("select")
  const [draftName, setDraftName] = React.useState("")
  const [draftNameKm, setDraftNameKm] = React.useState("")
  const [draftError, setDraftError] = React.useState<string | null>(null)
  const [creating, setCreating] = React.useState(false)
  const [recentlyCreated, setRecentlyCreated] = React.useState<
    CategoryRecord[]
  >([])

  const triggerRef = React.useRef<HTMLButtonElement | null>(null)
  const createInputRef = React.useRef<HTMLInputElement | null>(null)
  const creatingRef = React.useRef(false)

  const mergedCategories = React.useMemo(() => {
    const map = new Map<string, CategoryRecord>()
    for (const cat of categories) {
      map.set(cat.id, cat)
    }
    for (const cat of recentlyCreated) {
      if (!map.has(cat.id)) {
        map.set(cat.id, cat)
      }
    }
    return [...map.values()].sort((a, b) => a.order - b.order)
  }, [categories, recentlyCreated])

  const selectedCategory = React.useMemo(
    () => mergedCategories.find((cat) => cat.id === value) ?? null,
    [mergedCategories, value]
  )

  const trimmedSearch = search.trim()
  const normalizedSearch = trimmedSearch.toLowerCase()

  const filteredCategories = React.useMemo(() => {
    if (!normalizedSearch) return mergedCategories
    return mergedCategories.filter(
      (cat) =>
        cat.name.toLowerCase().includes(normalizedSearch) ||
        cat.nameKm.toLowerCase().includes(normalizedSearch)
    )
  }, [mergedCategories, normalizedSearch])

  const hasExactMatch = React.useMemo(() => {
    if (!normalizedSearch) return false
    return mergedCategories.some(
      (cat) =>
        cat.name.trim().toLowerCase() === normalizedSearch ||
        cat.nameKm.trim().toLowerCase() === normalizedSearch
    )
  }, [mergedCategories, normalizedSearch])

  const canCreate = Boolean(onCreateCategory) && !disabled
  const showQuickCreate =
    canCreate && trimmedSearch.length > 0 && !hasExactMatch

  const handleOpenChange = (nextOpen: boolean) => {
    if (creating) return
    if (nextOpen) {
      // Reset on open (not close) so the closing transition never flashes an unfiltered list.
      setSearch("")
      setMode("select")
      setDraftName("")
      setDraftNameKm("")
      setDraftError(null)
    }
    setOpen(nextOpen)
  }

  const handleSelect = (nextId: string) => {
    if (creating) return
    onValueChange(nextId)
    setOpen(false)
  }

  const performCreate = async (name: string, nameKm = "") => {
    if (!onCreateCategory || creatingRef.current) return
    const trimmed = name.trim()
    const trimmedKm = nameKm.trim()
    if (!trimmed) {
      setDraftError("Enter a category name.")
      createInputRef.current?.focus()
      return
    }
    if (trimmed.length > 80 || trimmedKm.length > 80) {
      setDraftError("Category names must be 80 characters or fewer.")
      createInputRef.current?.focus()
      return
    }
    const duplicate = mergedCategories.find(
      (cat) => cat.name.trim().toLowerCase() === trimmed.toLowerCase()
    )
    if (duplicate) {
      onValueChange(duplicate.id)
      setOpen(false)
      return
    }
    creatingRef.current = true
    setCreating(true)
    setDraftError(null)
    try {
      const created = await onCreateCategory(trimmed, nameKm.trim())
      if (!created) return
      setRecentlyCreated((prev) => [
        ...prev.filter((item) => item.id !== created.id),
        created,
      ])
      onValueChange(created.id)
      setOpen(false)
      requestAnimationFrame(() => {
        triggerRef.current?.focus()
      })
    } finally {
      creatingRef.current = false
      setCreating(false)
    }
  }

  const enterCreateMode = () => {
    setDraftName(trimmedSearch)
    setDraftNameKm("")
    setDraftError(null)
    setMode("create")
    requestAnimationFrame(() => {
      createInputRef.current?.focus()
      createInputRef.current?.select()
    })
  }

  const exitCreateMode = () => {
    if (creating) return
    setMode("select")
    setDraftError(null)
  }

  const handleCreateKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      exitCreateMode()
      return
    }
    if (event.key === "Enter") {
      event.preventDefault()
      event.stopPropagation()
      void performCreate(draftName, draftNameKm)
    }
  }

  const triggerLabel = selectedCategory
    ? locale === "km" && selectedCategory.nameKm
      ? selectedCategory.nameKm
      : selectedCategory.name
    : allowUncategorized && value === ""
      ? "Uncategorized"
      : placeholder

  const isPlaceholderLabel = !selectedCategory

  const items = [
    ...(allowUncategorized
      ? [
          {
            id: UNCATEGORIZED_ID,
            textValue: "Uncategorized",
            content: (
              <span className="min-w-0 flex-1 truncate text-body-medium text-text-secondary">
                Uncategorized
              </span>
            ),
          },
        ]
      : []),
    ...mergedCategories.map((cat) => {
      const names =
        locale === "km" && cat.nameKm
          ? [cat.nameKm, cat.name]
          : [cat.name, cat.nameKm]
      return {
        id: cat.id,
        textValue: `${cat.name} ${cat.nameKm}`,
        content: (
          <span className="flex min-w-0 flex-1 items-baseline gap-2">
            <span className="truncate text-body-medium leading-relaxed">
              {names[0]}
            </span>
            {names[1] && names[1] !== names[0] ? (
              <span className="truncate text-body-2-regular leading-relaxed text-text-tertiary">
                {names[1]}
              </span>
            ) : null}
          </span>
        ),
      }
    }),
    ...(showQuickCreate
      ? [
          {
            id: QUICK_CREATE_ID,
            textValue: `Create ${trimmedSearch}`,
            isPinned: true,
            isDisabled: creating,
            content: (
              <>
                {creating ? (
                  <Spinner aria-hidden size="sm" />
                ) : (
                  <RiAddLine
                    aria-hidden="true"
                    className="size-4 shrink-0 text-accent-600"
                  />
                )}
                <span className="min-w-0 flex-1 truncate text-body-medium text-accent-600">
                  Create &ldquo;{trimmedSearch}&rdquo;
                </span>
              </>
            ),
          },
        ]
      : []),
    ...(canCreate
      ? [
          {
            id: COMPOSE_ID,
            textValue: "New category",
            isPinned: true,
            isDisabled: creating,
            content: (
              <>
                <RiAddLine
                  aria-hidden="true"
                  className="size-4 shrink-0 text-foreground-icon-secondary"
                />
                <span className="min-w-0 flex-1 truncate text-body-medium">
                  {trimmedSearch
                    ? `New category "${trimmedSearch.slice(0, 40)}${trimmedSearch.length > 40 ? "…" : ""}" with Khmer name`
                    : "New category"}
                </span>
              </>
            ),
          },
        ]
      : []),
  ]

  const handleAction = (nextId: string) => {
    if (nextId === COMPOSE_ID) enterCreateMode()
    else if (nextId === QUICK_CREATE_ID) void performCreate(trimmedSearch)
    else handleSelect(nextId === UNCATEGORIZED_ID ? "" : nextId)
  }

  return (
    <PopoverTrigger isOpen={open} onOpenChange={handleOpenChange}>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        disabled={disabled || creating}
        aria-label={`Category: ${triggerLabel}`}
        className={cx(
          "flex h-9 w-full min-w-0 cursor-pointer items-center justify-between gap-1.5 rounded-2lg border border-border-button-default bg-background-primary-default px-2.5 text-body-medium shadow-xs transition-[background-color,border-color] duration-200 outline-none hover:border-border-button-hover hover:bg-background-primary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-background-primary-disabled disabled:text-text-tertiary disabled:shadow-none",
          className
        )}
      >
        <span
          className={cx(
            "min-w-0 truncate",
            isPlaceholderLabel ? "text-text-tertiary" : "text-text-primary",
            (locale === "km" || containsKhmer(triggerLabel)) &&
              "leading-relaxed"
          )}
        >
          {triggerLabel}
        </span>
        <ChevronDownSmall
          className={cx(
            "size-4 shrink-0 text-text-secondary transition-transform duration-200",
            open && "rotate-180"
          )}
        />
      </button>

      <Popover
        placement="bottom start"
        offset={4}
        aria-label="Category"
        className="w-(--trigger-width) min-w-64 rounded-2xl p-1"
        dialogClassName="gap-1 p-0"
      >
        {mode === "create" ? (
          <div
            onKeyDown={handleCreateKeyDown}
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-2 transition-opacity duration-150 ease-out motion-reduce:transition-none starting:opacity-0"
          >
            <div className="flex items-center gap-1.5">
              <IconButton
                icon={RiArrowLeftLine}
                size="xs"
                aria-label="Back to categories"
                disabled={creating}
                onClick={exitCreateMode}
              />
              <span className="text-body-medium text-text-primary">
                New category
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-body-medium text-text-primary">Name</span>
              <div className="flex flex-col gap-2.5">
                <Input
                  ref={createInputRef}
                  label={
                    <span className="text-body-2-medium leading-5 text-text-secondary">
                      English
                    </span>
                  }
                  placeholder="e.g. Matcha & tea"
                  maxLength={80}
                  value={draftName}
                  isDisabled={creating}
                  errorMessage={draftError ?? undefined}
                  onChange={(value) => {
                    setDraftName(value)
                    if (draftError) setDraftError(null)
                  }}
                  isInvalid={Boolean(draftError)}
                  validationBehavior="aria"
                />
                <Input
                  label={
                    <span className="text-body-2-medium leading-5 text-text-secondary">
                      Khmer
                    </span>
                  }
                  placeholder="Optional"
                  maxLength={80}
                  value={draftNameKm}
                  isDisabled={creating}
                  onChange={(value) => setDraftNameKm(value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
              <Button
                variant="secondary"
                size="small"
                type="button"
                disabled={creating}
                onClick={exitCreateMode}
              >
                Cancel
              </Button>
              <LoadingButton
                size="small"
                leadingIcon={RiAddLine}
                isLoading={creating}
                type="button"
                disabled={creating}
                onClick={() => void performCreate(draftName, draftNameKm)}
              >
                Create category
              </LoadingButton>
            </div>
          </div>
        ) : (
          <SearchMenu
            aria-label="Categories"
            items={items}
            selectedIds={[value || UNCATEGORIZED_ID]}
            inputValue={search}
            onInputChange={setSearch}
            onAction={handleAction}
            placeholder={
              canCreate ? "Search or create category" : "Search categories"
            }
            clearLabel="Clear category search"
            note={
              mergedCategories.length === 0
                ? "No custom categories yet."
                : trimmedSearch && filteredCategories.length === 0
                  ? "No matching categories."
                  : null
            }
          />
        )}
      </Popover>
    </PopoverTrigger>
  )
}
