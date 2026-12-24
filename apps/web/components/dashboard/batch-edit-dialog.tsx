"use client"

import * as React from "react"
import { RiArrowRightLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Checkbox } from "@workspace/ui/components/base/checkbox/checkbox"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Input } from "@workspace/ui/components/base/input/input"
import { LabeledField } from "@workspace/ui/components/base/input/labeled-field"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { NumberField } from "@workspace/ui/components/base/number-field/number-field"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { cx } from "@workspace/ui/utils/cx"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  applyBatchEdit,
  isBatchValueValid,
  isStockMode,
  type BatchEditMode,
  type BatchPriceMode,
  type BatchStockMode,
} from "@/lib/batch-edit"
import {
  formatMoney,
  type CategoryRecord,
  type Currency,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"
import { toast } from "@/lib/toast"

type BatchTarget = "price" | "stock"

const PRICE_MODES: readonly { id: BatchPriceMode; label: string }[] = [
  { id: "raise_pct", label: "Raise by %" },
  { id: "lower_pct", label: "Lower by %" },
  { id: "set_price", label: "Set to a price" },
]

const STOCK_MODES: readonly { id: BatchStockMode; label: string }[] = [
  { id: "add_stock", label: "Add units" },
  { id: "remove_stock", label: "Remove units" },
  { id: "set_stock", label: "Set to a count" },
]

const VALUE_LABELS: Record<BatchEditMode, string> = {
  raise_pct: "Percentage",
  lower_pct: "Percentage",
  set_price: "New price",
  add_stock: "Units to add",
  remove_stock: "Units to remove",
  set_stock: "New count",
}

const ALL_CATEGORIES = "all"

interface BatchRow {
  product: ProductRecord
  variant: ProductVariant
}

export interface BatchEditDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  products: ProductRecord[]
  categories: readonly CategoryRecord[]
  currency: Currency
  canEditCatalog: boolean
  canAdjustStock: boolean
  onBatchComplete?: () => void
}

/**
 * Changes the price or the stock of many variants at once: pick the change,
 * tick the variants, and check each new value in the list before saving.
 */
export function BatchEditDialog({
  open,
  onOpenChange,
  ...props
}: BatchEditDialogProps) {
  const [saving, setSaving] = React.useState(false)

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (next || !saving) onOpenChange(next)
      }}
      size="xl"
    >
      <BatchEditForm
        {...props}
        saving={saving}
        onSavingChange={setSaving}
        onClose={() => onOpenChange(false)}
      />
    </Modal>
  )
}

function BatchEditForm({
  products,
  categories,
  currency,
  canEditCatalog,
  canAdjustStock,
  onBatchComplete,
  saving,
  onSavingChange,
  onClose,
}: Omit<BatchEditDialogProps, "open" | "onOpenChange"> & {
  saving: boolean
  onSavingChange: (saving: boolean) => void
  onClose: () => void
}) {
  const { updateProduct, adjustStock } = useHangBong()

  const [target, setTarget] = React.useState<BatchTarget>(
    canEditCatalog ? "price" : "stock"
  )
  const [priceMode, setPriceMode] = React.useState<BatchPriceMode>("raise_pct")
  const [stockMode, setStockMode] = React.useState<BatchStockMode>("add_stock")
  const [value, setValue] = React.useState(Number.NaN)
  const [note, setNote] = React.useState("")
  const [search, setSearch] = React.useState("")
  const [categoryId, setCategoryId] = React.useState(ALL_CATEGORIES)
  const [selectedIds, setSelectedIds] = React.useState<ReadonlySet<string>>(
    () => new Set()
  )
  const [doneCount, setDoneCount] = React.useState(0)

  const mode: BatchEditMode = target === "price" ? priceMode : stockMode
  const valueReady = isBatchValueValid(mode, value)

  const allRows = React.useMemo<BatchRow[]>(
    () =>
      products.flatMap((product) =>
        product.variants.map((variant) => ({ product, variant }))
      ),
    [products]
  )

  const usedCategories = React.useMemo(() => {
    const used = new Set(products.map((product) => product.categoryId))
    return categories.filter((category) => used.has(category.id))
  }, [categories, products])

  const visibleRows = React.useMemo(() => {
    const query = search.trim().toLowerCase()
    return allRows.filter(({ product, variant }) => {
      if (categoryId !== ALL_CATEGORIES && product.categoryId !== categoryId) {
        return false
      }
      if (!query) return true
      return [product.name, product.nameKm, variant.title, variant.sku].some(
        (text) => text.toLowerCase().includes(query)
      )
    })
  }, [allRows, categoryId, search])

  const selectedRows = allRows.filter(({ variant }) =>
    selectedIds.has(variant.id)
  )
  const changedRows = selectedRows.filter(
    ({ variant }) => applyBatchEdit(variant, mode, value, currency).changed
  )
  const selectedVisibleCount = visibleRows.filter(({ variant }) =>
    selectedIds.has(variant.id)
  ).length
  const allVisibleSelected =
    visibleRows.length > 0 && selectedVisibleCount === visibleRows.length
  const isFiltered = search.trim() !== "" || categoryId !== ALL_CATEGORIES

  const setSelected = (ids: readonly string[], selected: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      for (const id of ids) {
        if (selected) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  const formatValue = (
    variant: Pick<ProductVariant, "priceMinor" | "onHand">
  ) =>
    target === "price"
      ? formatMoney(variant.priceMinor, currency)
      : variant.onHand.toLocaleString("en-US")

  const saveProduct = async (
    product: ProductRecord,
    variantIds: ReadonlySet<string>
  ): Promise<string[]> => {
    if (!isStockMode(mode)) {
      const ok = await updateProduct(
        product.id,
        {
          variants: product.variants.map((variant) =>
            variantIds.has(variant.id)
              ? {
                  ...variant,
                  priceMinor: applyBatchEdit(variant, mode, value, currency)
                    .priceMinor,
                }
              : variant
          ),
        },
        { quiet: true }
      )
      return ok ? [...variantIds] : []
    }
    const saved: string[] = []
    for (const variant of product.variants) {
      if (!variantIds.has(variant.id)) continue
      const next = applyBatchEdit(variant, mode, value, currency)
      const ok = await adjustStock({
        productId: product.id,
        variantId: variant.id,
        delta: next.onHand - variant.onHand,
        reason: mode === "add_stock" ? "Restock" : "Recount",
        note: note.trim() || "Batch stock update",
        quiet: true,
      })
      if (ok) saved.push(variant.id)
    }
    return saved
  }

  const handleSave = async () => {
    if (saving || !valueReady || changedRows.length === 0) return
    const byProduct = new Map<
      string,
      { product: ProductRecord; ids: Set<string> }
    >()
    for (const { product, variant } of changedRows) {
      const entry = byProduct.get(product.id) ?? { product, ids: new Set() }
      entry.ids.add(variant.id)
      byProduct.set(product.id, entry)
    }

    const total = changedRows.length
    let saved = 0
    setDoneCount(0)
    onSavingChange(true)
    try {
      for (const { product, ids } of byProduct.values()) {
        const savedIds = await saveProduct(product, ids)
        saved += savedIds.length
        setDoneCount(saved)
        // What stays ticked after a failure is what still needs saving.
        setSelected(savedIds, false)
      }
    } finally {
      onSavingChange(false)
    }

    if (saved > 0) onBatchComplete?.()
    if (saved === total) {
      toast.success(`Updated ${total} ${total === 1 ? "variant" : "variants"}`)
      onClose()
      return
    }
    toast.warning(`${total - saved} of ${total} variants were not updated`, {
      description: "They are still selected, so you can try again.",
    })
  }

  if (allRows.length === 0) {
    return (
      <>
        <ModalHeader title="Batch edit" />
        <ModalBody>
          <div className="py-4">
            <EmptyState
              figure="no-files"
              size="inline"
              title="No variants to edit"
              description="Add a product first, then change prices or stock here."
            />
          </div>
        </ModalBody>
      </>
    )
  }

  return (
    <>
      <ModalHeader
        title="Batch edit"
        description="Choose a change, then tick the variants it applies to."
      />

      <ModalBody className="flex flex-col gap-5">
        <div className="flex flex-col gap-4">
          {canEditCatalog && canAdjustStock ? (
            <SegmentedControl
              aria-label="What to change"
              className="self-start"
              isDisabled={saving}
              selectedKeys={[target]}
              onSelectionChange={(keys) => {
                const next = [...keys][0]
                if (!next) return
                setTarget(next as BatchTarget)
                setValue(Number.NaN)
              }}
            >
              <SegmentedControlItem id="price">Price</SegmentedControlItem>
              <SegmentedControlItem id="stock">Stock</SegmentedControlItem>
            </SegmentedControl>
          ) : null}

          <div className="grid items-start gap-x-3 gap-y-4 sm:grid-cols-2">
            <Select
              label="Change"
              triggerClassName="w-full"
              popoverClassName="w-(--trigger-width)"
              isDisabled={saving}
              selectedKey={mode}
              onSelectionChange={(key) => {
                if (target === "price") setPriceMode(key as BatchPriceMode)
                else setStockMode(key as BatchStockMode)
                setValue(Number.NaN)
              }}
            >
              {(target === "price" ? PRICE_MODES : STOCK_MODES).map(
                (option) => (
                  <SelectItem
                    key={option.id}
                    id={option.id}
                    textValue={option.label}
                  >
                    {option.label}
                  </SelectItem>
                )
              )}
            </Select>
            <NumberField
              key={mode}
              label={VALUE_LABELS[mode]}
              isDisabled={saving}
              value={value}
              onChange={setValue}
              minValue={0}
              maxValue={mode === "lower_pct" ? 100 : undefined}
              formatOptions={
                mode === "set_price"
                  ? {
                      style: "currency",
                      currency,
                      maximumFractionDigits: currency === "KHR" ? 0 : 2,
                    }
                  : isStockMode(mode)
                    ? { maximumFractionDigits: 0 }
                    : {
                        style: "unit",
                        unit: "percent",
                        maximumFractionDigits: 2,
                      }
              }
              placeholder={
                mode === "set_price"
                  ? currency === "KHR"
                    ? "8,000"
                    : "4.50"
                  : "10"
              }
            />
            {target === "stock" ? (
              <div className="sm:col-span-2">
                <LabeledField
                  label="Note"
                  action={
                    <span className="text-body-2-regular text-text-tertiary">
                      Optional
                    </span>
                  }
                >
                  {(labelId) => (
                    <Input
                      aria-labelledby={labelId}
                      isDisabled={saving}
                      placeholder="Shown in the stock history"
                      value={note}
                      onChange={setNote}
                    />
                  )}
                </LabeledField>
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchField
              aria-label="Search variants"
              className="sm:max-w-64"
              value={search}
              placeholder="Search name or SKU"
              onChange={setSearch}
            />
            {usedCategories.length > 1 ? (
              <Select
                aria-label="Category"
                className="sm:w-48"
                triggerClassName="w-full"
                selectedKey={categoryId}
                onSelectionChange={(key) => setCategoryId(String(key))}
              >
                <SelectItem id={ALL_CATEGORIES} textValue="All categories">
                  All categories
                </SelectItem>
                <>
                  {usedCategories.map((category) => (
                    <SelectItem
                      key={category.id}
                      id={category.id}
                      textValue={category.name}
                    >
                      {category.name}
                    </SelectItem>
                  ))}
                </>
              </Select>
            ) : null}
            <div className="flex min-h-8 items-center justify-between gap-2 sm:ms-auto">
              <span
                role="status"
                className="text-body-2-regular text-text-secondary tabular-nums"
              >
                {selectedRows.length} of {allRows.length} selected
              </span>
              {selectedRows.length > 0 ? (
                <Button
                  variant="ghost"
                  size="small"
                  type="button"
                  disabled={saving}
                  onClick={() => setSelectedIds(new Set())}
                >
                  Clear
                </Button>
              ) : null}
            </div>
          </div>

          {visibleRows.length === 0 ? (
            <div className="rounded-2xl bg-background-secondary-default px-4 py-8">
              <EmptyState
                figure="no-results"
                size="inline"
                title="No matching variants"
                description="Try another name, SKU or category."
                actions={
                  <Button
                    variant="secondary"
                    size="small"
                    type="button"
                    onClick={() => {
                      setSearch("")
                      setCategoryId(ALL_CATEGORIES)
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            </div>
          ) : (
            <div
              data-slot="data-table-card"
              data-plain=""
              role="region"
              aria-label="Variants"
              tabIndex={0}
              className="max-h-80 scroll-pt-9 overflow-y-auto rounded-2xl border border-border-table"
            >
              <Table aria-label="Variants" size="sm" className="table-fixed">
                <TableHeader>
                  <TableColumn className="w-10">
                    <Checkbox
                      isSelected={allVisibleSelected}
                      isIndeterminate={
                        selectedVisibleCount > 0 && !allVisibleSelected
                      }
                      isDisabled={saving}
                      aria-label={
                        isFiltered
                          ? "Select all matching variants"
                          : "Select all variants"
                      }
                      onChange={() =>
                        setSelected(
                          visibleRows.map(({ variant }) => variant.id),
                          !allVisibleSelected
                        )
                      }
                      slot={null}
                    />
                  </TableColumn>
                  <TableColumn isRowHeader className="w-auto">
                    Variant
                  </TableColumn>
                  <TableColumn className="hidden w-36 sm:table-cell">
                    SKU
                  </TableColumn>
                  <TableColumn className="w-36 text-end sm:w-48">
                    {target === "price" ? "Price" : "In stock"}
                  </TableColumn>
                </TableHeader>
                <TableBody>
                  {visibleRows.map(({ product, variant }) => {
                    const selected = selectedIds.has(variant.id)
                    const next = applyBatchEdit(variant, mode, value, currency)
                    const toggle = () => {
                      if (!saving) setSelected([variant.id], !selected)
                    }
                    return (
                      <TableRow
                        key={variant.id}
                        id={variant.id}
                        onAction={toggle}
                        className={cx(
                          "cursor-pointer hover:bg-background-secondary-default",
                          selected && "bg-background-secondary-default"
                        )}
                      >
                        <TableCell>
                          <Checkbox
                            isSelected={selected}
                            isDisabled={saving}
                            aria-label={`Select ${product.name} ${variant.title}`}
                            onChange={toggle}
                            slot={null}
                          />
                        </TableCell>
                        <TableCell className="min-w-0">
                          <span className="block text-body-medium sm:truncate text-text-primary">
                            {product.name}
                          </span>
                          <span className="block truncate text-body-2-regular text-text-tertiary">
                            {variant.title}
                          </span>
                        </TableCell>
                        <TableCell className="hidden truncate font-mono text-body-2-regular sm:table-cell">
                          {variant.sku}
                        </TableCell>
                        <TableCell className="text-end whitespace-nowrap tabular-nums">
                          {selected && next.changed ? (
                            <span className="inline-flex items-center justify-end gap-1.5">
                              <span className="text-text-tertiary">
                                {formatValue(variant)}
                              </span>
                              <RiArrowRightLine
                                role="img"
                                aria-label="becomes"
                                className="size-3.5 shrink-0 text-foreground-icon-secondary"
                              />
                              <span className="text-body-medium text-text-primary">
                                {formatValue(next)}
                              </span>
                            </span>
                          ) : (
                            formatValue(variant)
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </ModalBody>

      <ModalFooter>
        <span
          role="status"
          className="text-body-2-regular text-text-secondary tabular-nums sm:me-auto"
        >
          {saving
            ? `Saved ${doneCount} so far`
            : selectedRows.length === 0
              ? "Tick at least one variant."
              : !valueReady
                ? `Enter the ${VALUE_LABELS[mode].toLowerCase()} to see the result.`
                : changedRows.length < selectedRows.length
                  ? `${selectedRows.length - changedRows.length} selected already match and stay as they are.`
                  : null}
        </span>
        <Button
          variant="secondary"
          type="button"
          disabled={saving}
          onClick={onClose}
        >
          Cancel
        </Button>
        <LoadingButton
          type="button"
          isLoading={saving}
          disabled={!valueReady || changedRows.length === 0}
          onClick={() => void handleSave()}
        >
          {changedRows.length === 0
            ? "Update variants"
            : `Update ${changedRows.length} ${changedRows.length === 1 ? "variant" : "variants"}`}
        </LoadingButton>
      </ModalFooter>
    </>
  )
}
