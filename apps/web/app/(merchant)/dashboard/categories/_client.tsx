"use client"

import * as React from "react"
import { RiAddLine, RiArrowDownLine, RiArrowUpLine } from "@remixicon/react"

import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTrigger,
} from "@workspace/ui/components/base/modal/modal"
import { Input } from "@workspace/ui/components/base/input/input"
import { LabeledField } from "@workspace/ui/components/base/input/labeled-field"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { cx } from "@workspace/ui/utils/cx"
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { hasStorePermission } from "@/lib/hangbong-types"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import {
  DataTableCard,
  DataTableList,
  DataTableMessage,
  DataTableSearch,
  DataTableSkeleton,
} from "@/components/ui/data-table"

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
    <div className="flex w-full flex-1 flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-0.5">
          <h1
            className={cx(
              "text-title-1-medium text-text-primary",
              locale === "km" && "leading-relaxed"
            )}
          >
            {locale === "km" ? "ប្រភេទទំនិញ" : "Categories"}
          </h1>
          {!canEditCatalog ? (
            <p className="text-body-regular text-text-secondary">
              Read-only category view for your role.
            </p>
          ) : null}
        </div>
        {canEditCatalog ? (
          <ModalTrigger
            isOpen={addOpen}
            onOpenChange={(nextOpen) => {
              if (!nextOpen && creatingRef.current) return
              if (!nextOpen) setNameError(null)
              setAddOpen(nextOpen)
            }}
          >
            <Button size="small" leadingIcon={RiAddLine}>
              Add category
            </Button>
            <Modal>
              {({ close }) => (
                <>
                  <ModalHeader
                    title="Add category"
                    description="Group products into sections shown in your Telegram Mini App storefront."
                  />
                  <ModalBody>
                    <form
                      id="add-category-form"
                      noValidate
                      onSubmit={(event) => void handleAddCategory(event)}
                      className="flex flex-col gap-4"
                    >
                      <Input
                        ref={categoryNameInputRef}
                        label="English name"
                        placeholder="e.g. Seasonal specials"
                        value={newCategoryName}
                        errorMessage={nameError ?? undefined}
                        isRequired
                        onChange={(value) => {
                          setNewCategoryName(value)
                          if (nameError) setNameError(null)
                        }}
                        isInvalid={Boolean(nameError)}
                        validationBehavior="aria"
                      />
                      <Input
                        label="Khmer name"
                        hint="Optional"
                        placeholder="e.g. ភេសជ្ជៈពិសេស"
                        value={newCategoryKm}
                        onChange={(value) => setNewCategoryKm(value)}
                      />
                      {rootCategories.length > 0 ? (
                        <LabeledField
                          label="Parent category"
                          action={
                            <span className="text-body-2-regular text-text-tertiary">
                              Optional
                            </span>
                          }
                        >
                          {(labelId) => (
                            <Select
                              aria-labelledby={labelId}
                              triggerClassName="w-full"
                              popoverClassName="w-(--trigger-width)"
                              selectedKey={newParentId || "none"}
                              onSelectionChange={(key) =>
                                setNewParentId(
                                  key === "none" ? "" : String(key)
                                )
                              }
                            >
                              <SelectItem
                                id="none"
                                textValue="None (top-level category)"
                              >
                                None (top-level category)
                              </SelectItem>
                              {rootCategories.map((root) => (
                                <SelectItem
                                  key={root.id}
                                  id={root.id}
                                  textValue={root.name}
                                >
                                  {root.name}
                                </SelectItem>
                              ))}
                            </Select>
                          )}
                        </LabeledField>
                      ) : null}
                    </form>
                  </ModalBody>
                  <ModalFooter>
                    <Button
                      variant="secondary"
                      type="button"
                      disabled={creating}
                      onClick={close}
                    >
                      Cancel
                    </Button>
                    <LoadingButton
                      isLoading={creating}
                      type="submit"
                      form="add-category-form"
                    >
                      Add category
                    </LoadingButton>
                  </ModalFooter>
                </>
              )}
            </Modal>
          </ModalTrigger>
        ) : null}
      </div>

      <DataTableCard
        search={
          <DataTableSearch
            value={search}
            placeholder="Search categories"
            clearLabel="Clear category search"
            onChange={(value) => setSearch(value)}
          />
        }
      >
        {categoriesStatus.loading ? (
          <DataTableSkeleton
            label="Loading categories"
            rows={5}
            columns={canEditCatalog ? 4 : 3}
          />
        ) : categoriesStatus.error && categories.length === 0 ? (
          <DashboardQueryError
            title="Could not load categories"
            message={categoriesStatus.error}
            onRetry={() => void categoriesStatus.retry()}
            retrying={categoriesStatus.refreshing}
            framed={false}
          />
        ) : filteredCategories.length === 0 ? (
          <DataTableMessage>
            <EmptyState
              figure="no-files"
              size="section"
              title="No categories found"
              description="Clear your search or add a category to organize products in your Telegram Mini App."
              actions={
                search ? (
                  <Button
                    variant="secondary"
                    size="small"
                    onClick={() => setSearch("")}
                  >
                    Clear search
                  </Button>
                ) : canEditCatalog ? (
                  <Button size="small" onClick={() => setAddOpen(true)}>
                    Add category
                  </Button>
                ) : undefined
              }
            />
          </DataTableMessage>
        ) : (
          <>
            <DataTableList className="sm:hidden">
              {filteredCategories.map((category, index) => {
                const count = products.filter(
                  (product) => product.categoryId === category.id
                ).length
                const parentName = category.parentId
                  ? categoryNameById.get(category.parentId)
                  : undefined
                return (
                  <div
                    key={category.id}
                    className="flex items-center justify-between gap-3 px-3 py-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {canEditCatalog ? (
                        <div className="flex shrink-0 items-center gap-0.5">
                          <IconButton
                            size="xs"
                            icon={RiArrowUpLine}
                            isLoading={reorderingKey === `${category.id}:up`}
                            aria-label={`Move ${category.name} up`}
                            disabled={
                              isSearching ||
                              index === 0 ||
                              reorderingKey !== null ||
                              isActionPending("category:reorder")
                            }
                            onClick={() => void handleReorder(category.id, "up")}
                          />
                          <IconButton
                            size="xs"
                            icon={RiArrowDownLine}
                            isLoading={reorderingKey === `${category.id}:down`}
                            aria-label={`Move ${category.name} down`}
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
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="truncate text-body-medium leading-relaxed text-text-primary">
                            {locale === "km" ? category.nameKm : category.name}
                          </span>
                          {parentName ? (
                            <Chip variant="caption" color="blue">
                              {`In ${parentName}`}
                            </Chip>
                          ) : null}
                        </div>
                        <span className="truncate text-body-2-regular leading-relaxed text-text-tertiary">
                          {locale === "km" ? category.name : category.nameKm}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <Chip
                        variant="caption"
                        color="soft"
                        className="tabular-nums"
                      >{`${count} ${count === 1 ? "product" : "products"}`}</Chip>
                      <Switch
                        aria-label={`Toggle ${category.name} visibility`}
                        isSelected={category.active}
                        onChange={() => void toggleCategory(category.id)}
                        isDisabled={
                          !canEditCatalog ||
                          isActionPending(`category:${category.id}`)
                        }
                      />
                    </div>
                  </div>
                )
              })}
            </DataTableList>

            <div className="hidden sm:block">
              <Table
                aria-label="Categories table"
                className="w-full table-fixed"
              >
                <TableHeader>
                  {canEditCatalog ? (
                    <TableColumn className="w-22">Order</TableColumn>
                  ) : null}
                  <TableColumn isRowHeader className="w-auto">
                    Category
                  </TableColumn>
                  <TableColumn className="w-36 text-end">Products</TableColumn>
                  <TableColumn className="w-24 text-end">Visible</TableColumn>
                </TableHeader>
                <TableBody>
                  {filteredCategories.map((category, index) => {
                    const count = products.filter(
                      (product) => product.categoryId === category.id
                    ).length
                    const parentName = category.parentId
                      ? categoryNameById.get(category.parentId)
                      : undefined
                    return (
                      <TableRow key={category.id} id={category.id}>
                        {canEditCatalog ? (
                          <TableCell className="whitespace-nowrap">
                            <div className="flex items-center gap-0.5">
                              <IconButton
                                size="xs"
                                icon={RiArrowUpLine}
                                isLoading={
                                  reorderingKey === `${category.id}:up`
                                }
                                aria-label={`Move ${category.name} up`}
                                disabled={
                                  isSearching ||
                                  index === 0 ||
                                  reorderingKey !== null ||
                                  isActionPending("category:reorder")
                                }
                                onClick={() =>
                                  void handleReorder(category.id, "up")
                                }
                              />
                              <IconButton
                                size="xs"
                                icon={RiArrowDownLine}
                                isLoading={
                                  reorderingKey === `${category.id}:down`
                                }
                                aria-label={`Move ${category.name} down`}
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
                          </TableCell>
                        ) : null}
                        <TableCell>
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="truncate text-body-medium leading-relaxed text-text-primary">
                                {locale === "km"
                                  ? category.nameKm
                                  : category.name}
                              </span>
                              {parentName ? (
                                <Chip variant="bold" color="blue">
                                  {`In ${parentName}`}
                                </Chip>
                              ) : null}
                            </div>
                            <span className="truncate text-body-2-regular leading-relaxed text-text-tertiary">
                              {locale === "km"
                                ? category.name
                                : category.nameKm}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-end whitespace-nowrap">
                          <Chip
                            variant="subtle"
                            color="gray"
                            className="tabular-nums"
                          >{`${count} ${count === 1 ? "product" : "products"}`}</Chip>
                        </TableCell>
                        <TableCell className="text-end whitespace-nowrap">
                          <div className="flex justify-end">
                            <Switch
                              aria-label={`Toggle ${category.name} visibility`}
                              isSelected={category.active}
                              onChange={() => void toggleCategory(category.id)}
                              isDisabled={
                                !canEditCatalog ||
                                isActionPending(`category:${category.id}`)
                              }
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </DataTableCard>
    </div>
  )
}
