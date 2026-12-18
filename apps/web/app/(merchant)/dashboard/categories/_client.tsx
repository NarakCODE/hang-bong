"use client"

import * as React from "react"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Switch } from "@workspace/ui/components/ui/switch"
import {
  DashboardListSkeleton,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDownIcon, ArrowUpIcon, Add01Icon } from "@hugeicons/core-free-icons";

export default function CategoriesPage() {
  const {
    role,
    locale,
    products,
    categories,
    categoriesStatus,
    toggleCategory,
    reorderCategory,
    addCategory,
    isActionPending,
  } = useHangBong()

  const [search, setSearch] = React.useState("")
  const [addOpen, setAddOpen] = React.useState(false)
  const [newCategoryName, setNewCategoryName] = React.useState("")
  const [newCategoryKm, setNewCategoryKm] = React.useState("")
  const [newParentId, setNewParentId] = React.useState("")
  const [nameError, setNameError] = React.useState<string | null>(null)
  const [creating, setCreating] = React.useState(false)
  const creatingRef = React.useRef(false)
  const categoryNameInputRef = React.useRef<HTMLInputElement | null>(null)
  const [reorderingKey, setReorderingKey] = React.useState<string | null>(null)
  const reorderingRef = React.useRef(false)

  const canEditCatalog = hasStorePermission(role, "catalog:edit")
  const isSearching = search.trim().length > 0

  const sortedCategories = React.useMemo(
    () => [...categories].sort((a, b) => a.order - b.order),
    [categories]
  )
  const rootCategories = React.useMemo(
    () => sortedCategories.filter((c) => !c.parentId),
    [sortedCategories]
  )
  const categoryNameById = React.useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  )

  const filteredCategories = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return sortedCategories
    return sortedCategories.filter(
      (category) =>
        category.name.toLowerCase().includes(q) ||
        category.nameKm.toLowerCase().includes(q)
    )
  }, [sortedCategories, search])

  const handleAddCategory = async (event: React.FormEvent) => {
    event.preventDefault()
    if (creatingRef.current) return
    if (!newCategoryName.trim()) {
      setNameError("Enter a category name.")
      categoryNameInputRef.current?.focus()
      return
    }
    setNameError(null)
    creatingRef.current = true
    setCreating(true)
    try {
      const created = await addCategory(
        newCategoryName.trim(),
        newCategoryKm.trim(),
        newParentId || null
      )
      if (!created) return
      setNewCategoryName("")
      setNewCategoryKm("")
      setNewParentId("")
      setAddOpen(false)
    } finally {
      creatingRef.current = false
      setCreating(false)
    }
  }

  const handleReorder = async (
    categoryId: string,
    direction: "up" | "down"
  ) => {
    if (reorderingRef.current || isActionPending("category:reorder")) return
    const key = `${categoryId}:${direction}`
    reorderingRef.current = true
    setReorderingKey(key)
    try {
      await reorderCategory(categoryId, direction)
    } finally {
      reorderingRef.current = false
      setReorderingKey(null)
    }
  }

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-0.5">
            <h1
              className={cn(
                "text-title-mini-medium text-text-primary",
                locale === "km" && "leading-relaxed"
              )}
            >
              {locale === "km" ? "ប្រភេទទំនិញ" : "Categories"}
            </h1>
            {!canEditCatalog ? (
              <p className="text-body-small-regular text-text-secondary">
                Read-only category view for your role.
              </p>
            ) : null}
          </div>
          {canEditCatalog ? (
            <Button
              mode="primary"
              iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
              onClick={() => setAddOpen(true)}
            >
              Add category
            </Button>
          ) : null}
        </div>

        <div className="w-full sm:max-w-sm">
          <SearchField
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search categories"
            clearLabel="Clear category search"
          />
        </div>

        {categoriesStatus.loading ? (
          <DashboardListSkeleton label="Loading categories" rows={5} />
        ) : categoriesStatus.error && categories.length === 0 ? (
          <DashboardQueryError
            title="Could not load categories"
            message={categoriesStatus.error}
            onRetry={() => void categoriesStatus.retry()}
            retrying={categoriesStatus.refreshing}
          />
        ) : filteredCategories.length === 0 ? (
          <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
            <EmptyState
              size="section"
              icon="layers"
              title="No categories found"
              description="Clear your search or add a category to organize products in your Telegram Mini App."
              action={
                search ? (
                  <Button mode="secondary" onClick={() => setSearch("")}>
                    Clear search
                  </Button>
                ) : canEditCatalog ? (
                  <Button mode="primary" onClick={() => setAddOpen(true)}>
                    Add category
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary">
            {filteredCategories.map((category, index) => {
              const count = products.filter(
                (product) => product.categoryId === category.id
              ).length
              return (
                <div
                  key={category.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {canEditCatalog ? (
                      <div className="flex items-center gap-0.5">
                        <Button
                          mode="ghost"
                          size="icon-xs"
                          aria-label={`Move ${category.name} up`}
                          iconStart={<HugeiconsIcon icon={ArrowUpIcon} strokeWidth={2} aria-hidden="true" />}
                          loading={{
                            isLoading: reorderingKey === `${category.id}:up`,
                          }}
                          disabled={
                            isSearching ||
                            index === 0 ||
                            reorderingKey !== null ||
                            isActionPending("category:reorder")
                          }
                          onClick={() => void handleReorder(category.id, "up")}
                        />
                        <Button
                          mode="ghost"
                          size="icon-xs"
                          aria-label={`Move ${category.name} down`}
                          iconStart={<HugeiconsIcon icon={ArrowDownIcon} strokeWidth={2} aria-hidden="true" />}
                          loading={{
                            isLoading: reorderingKey === `${category.id}:down`,
                          }}
                          disabled={
                            isSearching ||
                            index === filteredCategories.length - 1 ||
                            reorderingKey !== null ||
                            isActionPending("category:reorder")
                          }
                          onClick={() =>
                            void handleReorder(category.id, "down")
                          }
                        />
                      </div>
                    ) : null}
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-body-small-medium leading-relaxed text-text-primary">
                          {locale === "km" ? category.nameKm : category.name}
                        </span>
                        {category.parentId && categoryNameById.get(category.parentId) ? (
                          <Badge
                            title={`In ${categoryNameById.get(category.parentId)}`}
                            type="blue"
                            size="small"
                          />
                        ) : null}
                      </div>
                      <span className="truncate text-body-mini-regular leading-relaxed text-text-tertiary">
                        {locale === "km" ? category.name : category.nameKm}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <Badge
                      title={`${count} ${count === 1 ? "product" : "products"}`}
                      type="gray"
                      size="small"
                    />
                    <Switch
                      checked={category.active}
                      disabled={!canEditCatalog}
                      isLoading={isActionPending(`category:${category.id}`)}
                      aria-label={`Toggle ${category.name} visibility`}
                      onCheckedChange={() => void toggleCategory(category.id)}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <Dialog
        open={addOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && creatingRef.current) return
          if (!nextOpen) setNameError(null)
          setAddOpen(nextOpen)
        }}
      >
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Add category</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Group products into sections shown in your Telegram Mini App
              storefront.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <form
              id="add-category-form"
              noValidate
              onSubmit={(event) => void handleAddCategory(event)}
              className="flex flex-col gap-4"
            >
              <div className="flex flex-col gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Name
                </span>
                <div className="flex flex-col gap-3">
                  <Input
                    ref={categoryNameInputRef}
                    label={
                      <span className="text-body-mini-medium text-text-secondary">
                        English
                      </span>
                    }
                    placeholder="e.g. Seasonal specials"
                    value={newCategoryName}
                    error={Boolean(nameError)}
                    errorMessage={nameError ?? undefined}
                    reserveFeedbackSpace
                    onChange={(event) => {
                      setNewCategoryName(event.target.value)
                      if (nameError) setNameError(null)
                    }}
                    required
                  />
                  <Input
                    label={
                      <span className="text-body-mini-medium text-text-secondary">
                        Khmer
                      </span>
                    }
                    placeholder="e.g. ភេសជ្ជៈពិសេស"
                    value={newCategoryKm}
                    onChange={(event) => setNewCategoryKm(event.target.value)}
                  />
                  {rootCategories.length > 0 ? (
                    <label className="flex flex-col gap-1.5">
                      <span className="text-body-mini-medium text-text-secondary">
                        Parent category (optional sub-category)
                      </span>
                      <select
                        value={newParentId}
                        onChange={(event) => setNewParentId(event.target.value)}
                        className="h-9 rounded-lg border border-border-control bg-bg-primary px-3 text-body-small-regular text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <option value="">None (top-level category)</option>
                        {rootCategories.map((root) => (
                          <option key={root.id} value={root.id}>
                            {root.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </div>
              </div>
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              disabled={creating}
              onClick={() => setAddOpen(false)}
            >
              Cancel
            </Button>
            <Button
              mode="primary"
              type="submit"
              form="add-category-form"
              iconStart="plus"
              loading={{ isLoading: creating }}
            >
              Add category
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
