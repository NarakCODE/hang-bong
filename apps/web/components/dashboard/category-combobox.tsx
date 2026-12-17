"use client"

import * as React from "react"
import { Button } from "@workspace/ui/components/ui/button"
import { Combobox } from "@workspace/ui/components/ui/combobox"
import { Input } from "@workspace/ui/components/ui/input"
import { Spinner } from "@workspace/ui/components/ui/spinner"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import type { CategoryRecord, Locale } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft02Icon, Tick02Icon, Add01Icon } from "@hugeicons/core-free-icons";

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

  return (
    <Combobox.Root open={open} onOpenChange={handleOpenChange}>
      <Combobox.Trigger
        ref={triggerRef}
        id={id}
        fullSizeAndButtonWithChevronToTheRight
        mode="secondary"
        size="regular"
        disabled={disabled}
        loading={{ isLoading: creating }}
        aria-label="Category"
        className={cn("w-full font-normal", className)}
        childrenClassName={cn(
          "min-w-0 truncate text-body-small-regular",
          isPlaceholderLabel ? "text-text-tertiary" : "text-text-primary",
          (locale === "km" || containsKhmer(triggerLabel)) && "leading-relaxed"
        )}
      >
        {triggerLabel}
      </Combobox.Trigger>

      <Combobox.Content
        fullWidth
        align="start"
        sideOffset={6}
        className="border border-border-gray"
      >
        {mode === "create" ? (
          <div
            onKeyDown={handleCreateKeyDown}
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3 transition-opacity duration-150 ease-out starting:opacity-0 motion-reduce:transition-none"
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={exitCreateMode}
                disabled={creating}
                aria-label="Back to categories"
                className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
              >
                <HugeiconsIcon icon={ArrowLeft02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
              </button>
              <span className="text-body-small-medium text-text-primary">
                New category
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-body-small-medium text-text-primary">
                Name
              </span>
              <div className="flex flex-col gap-2.5">
                <Input
                  ref={createInputRef}
                  label={
                    <span className="text-body-mini-medium text-text-secondary">
                      English
                    </span>
                  }
                  placeholder="e.g. Matcha & tea"
                  maxLength={80}
                  value={draftName}
                  disabled={creating}
                  error={Boolean(draftError)}
                  errorMessage={draftError ?? undefined}
                  onChange={(event) => {
                    setDraftName(event.target.value)
                    if (draftError) setDraftError(null)
                  }}
                />
                <Input
                  label={
                    <span className="text-body-mini-medium text-text-secondary">
                      Khmer
                    </span>
                  }
                  placeholder="Optional"
                  maxLength={80}
                  value={draftNameKm}
                  disabled={creating}
                  onChange={(event) => setDraftNameKm(event.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
              <Button
                type="button"
                mode="ghost"
                disabled={creating}
                onClick={exitCreateMode}
              >
                Cancel
              </Button>
              <Button
                type="button"
                mode="primary"
                iconStart="plus"
                disabled={creating}
                loading={{ isLoading: creating }}
                onClick={() => void performCreate(draftName, draftNameKm)}
              >
                Create category
              </Button>
            </div>
          </div>
        ) : (
          <Combobox.Command shouldFilter={false}>
            <Combobox.Input
              placeholder={
                canCreate
                  ? "Search or create category..."
                  : "Search categories..."
              }
              value={search}
              onValueChange={setSearch}
              onClear={() => setSearch("")}
              clearLabel="Clear category search"
              loading={creating}
            />

            <Combobox.List height={240}>
              {allowUncategorized && !normalizedSearch ? (
                <Combobox.Group>
                  <Combobox.Item
                    value="__uncategorized__"
                    onSelect={() => handleSelect("")}
                    disableTooltip
                    className="transition-none"
                    end={
                      value === "" ? (
                        <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0 text-blue-emphasis" />
                      ) : null
                    }
                  >
                    <span className="text-text-secondary">Uncategorized</span>
                  </Combobox.Item>
                </Combobox.Group>
              ) : null}

              {filteredCategories.length === 0 && !showQuickCreate ? (
                <div className="px-3 py-4 text-center text-body-small-regular text-text-tertiary">
                  {mergedCategories.length === 0
                    ? "No custom categories yet."
                    : "No matching categories."}
                </div>
              ) : null}

              {filteredCategories.length > 0 ? (
                <Combobox.Group>
                  {filteredCategories.map((cat) => {
                    const isSelected = cat.id === value
                    const primaryLabel =
                      locale === "km" && cat.nameKm ? cat.nameKm : cat.name
                    const secondaryLabel =
                      locale === "km"
                        ? cat.name !== cat.nameKm
                          ? cat.name
                          : null
                        : cat.nameKm && cat.nameKm !== cat.name
                          ? cat.nameKm
                          : null

                    return (
                      <Combobox.Item
                        key={cat.id}
                        value={cat.id}
                        onSelect={() => handleSelect(cat.id)}
                        disableTooltip
                        className="transition-none"
                        end={
                          isSelected ? (
                            <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0 text-blue-emphasis" />
                          ) : null
                        }
                      >
                        <div className="flex min-w-0 items-baseline gap-2">
                          <span
                            className={cn(
                              "truncate text-body-small-regular",
                              isSelected
                                ? "font-medium text-text-primary"
                                : "text-text-primary",
                              (locale === "km" || containsKhmer(primaryLabel)) &&
                                "leading-relaxed"
                            )}
                          >
                            {primaryLabel}
                          </span>
                          {secondaryLabel ? (
                            <span
                              className={cn(
                                "truncate text-body-mini-regular text-text-tertiary",
                                containsKhmer(secondaryLabel) &&
                                  "leading-relaxed"
                              )}
                            >
                              {secondaryLabel}
                            </span>
                          ) : null}
                        </div>
                      </Combobox.Item>
                    )
                  })}
                </Combobox.Group>
              ) : null}

              {showQuickCreate ? (
                <Combobox.Group>
                  <Combobox.Item
                    value={`__create__:${trimmedSearch}`}
                    disabled={creating}
                    onSelect={() => void performCreate(trimmedSearch)}
                    disableTooltip
                    className="transition-none text-blue-emphasis"
                    start={
                      creating ? (
                        <Spinner
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-blue-emphasis"
                        />
                      ) : (
                        <HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0 text-blue-emphasis" />
                      )
                    }
                  >
                    <span className="truncate font-medium">
                      Create &ldquo;{trimmedSearch}&rdquo;
                    </span>
                  </Combobox.Item>
                </Combobox.Group>
              ) : null}
            </Combobox.List>

            {canCreate ? (
              <>
                <Combobox.Separator alwaysRender />
                <div className="p-1">
                  <Combobox.StandaloneButton
                    start="plus"
                    disabled={creating}
                    onClick={enterCreateMode}
                    className="min-w-0 text-text-secondary hover:text-text-primary"
                  >
                    <span className="min-w-0 truncate">
                      {trimmedSearch
                        ? `New category "${trimmedSearch.slice(0, 40)}${trimmedSearch.length > 40 ? "…" : ""}" with Khmer name`
                        : "New category"}
                    </span>
                  </Combobox.StandaloneButton>
                </div>
              </>
            ) : null}
          </Combobox.Command>
        )}
      </Combobox.Content>
    </Combobox.Root>
  )
}
