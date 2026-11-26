"use client"

import * as React from "react"
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TagsIcon } from "lucide-react"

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
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission } from "@/lib/hangbong-types"
import { cn } from "@/lib/utils"

export default function CategoriesPage() {
  const {
    role,
    locale,
    products,
    categories,
    toggleCategory,
    reorderCategory,
    addCategory,
  } = useHangBong()

  const [search, setSearch] = React.useState("")
  const [addOpen, setAddOpen] = React.useState(false)
  const [newCategoryName, setNewCategoryName] = React.useState("")
  const [newCategoryKm, setNewCategoryKm] = React.useState("")

  const canEditCatalog = hasStorePermission(role, "catalog:edit")
  const isSearching = search.trim().length > 0

  const sortedCategories = React.useMemo(
    () => [...categories].sort((a, b) => a.order - b.order),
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

  const handleAddCategory = (event: React.FormEvent) => {
    event.preventDefault()
    if (!newCategoryName.trim()) return
    addCategory(newCategoryName.trim(), newCategoryKm.trim())
    setNewCategoryName("")
    setNewCategoryKm("")
    setAddOpen(false)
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
              size="small"
              iconStart={<PlusIcon aria-hidden="true" />}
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

        {filteredCategories.length === 0 ? (
          <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
            <EmptyState
              size="section"
              icon={<TagsIcon aria-hidden="true" />}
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
                          disabled={isSearching || index === 0}
                          onClick={() => reorderCategory(category.id, "up")}
                        >
                          <ArrowUpIcon aria-hidden="true" />
                        </Button>
                        <Button
                          mode="ghost"
                          size="icon-xs"
                          aria-label={`Move ${category.name} down`}
                          disabled={
                            isSearching ||
                            index === filteredCategories.length - 1
                          }
                          onClick={() => reorderCategory(category.id, "down")}
                        >
                          <ArrowDownIcon aria-hidden="true" />
                        </Button>
                      </div>
                    ) : null}
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-body-small-medium leading-relaxed text-text-primary">
                        {locale === "km" ? category.nameKm : category.name}
                      </span>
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
                      aria-label={`Toggle ${category.name} visibility`}
                      onCheckedChange={() => toggleCategory(category.id)}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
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
              onSubmit={handleAddCategory}
              className="flex flex-col gap-4"
            >
              <Input
                label="Category name (English)"
                placeholder="e.g. Seasonal specials"
                value={newCategoryName}
                onChange={(event) => setNewCategoryName(event.target.value)}
                required
              />
              <Input
                label="Category name (Khmer)"
                placeholder="e.g. ភេសជ្ជៈពិសេស"
                value={newCategoryKm}
                onChange={(event) => setNewCategoryKm(event.target.value)}
              />
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setAddOpen(false)}
            >
              Cancel
            </Button>
            <Button mode="primary" type="submit" form="add-category-form">
              Add category
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
