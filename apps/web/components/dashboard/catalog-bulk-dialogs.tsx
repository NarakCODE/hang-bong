"use client"

import * as React from "react"
import {
  FileSpreadsheetIcon,
  UploadIcon,
} from "lucide-react"

import type { Currency } from "@hangbong/contracts"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Checkbox } from "@workspace/ui/components/ui/checkbox"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { ScrollArea } from "@workspace/ui/components/ui/scroll-area"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  formatMoney,
  type CategoryRecord,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"
import {
  parseCatalogCsvImport,
  serializeCatalogToCsv,
} from "@/lib/static-mvp-helpers"
import { useStaticMvp } from "@/lib/static-mvp-store"
import { HugeiconsIcon } from "@hugeicons/react";
import { Tick02Icon, DownloadIcon } from "@hugeicons/core-free-icons";

const SAMPLE_CSV_USD = [
  "sku,name,name_km,variant_title,price,cost_cogs,stock_qty,low_stock_threshold",
  "MK-ARB-500,Mondulkiri Arabica Roast,កាហ្វេមណ្ឌលគិរីលីង,500g Whole Bean,12.00,6.20,40,8",
  "PDN-LAT-16,Iced Pandan Latte,កាហ្វេតើយទឹកកក,Regular 16oz,3.50,1.35,25,5",
].join("\n")

const SAMPLE_CSV_KHR = [
  "sku,name,name_km,variant_title,price,cost_cogs,stock_qty,low_stock_threshold",
  "MK-ARB-500,Mondulkiri Arabica Roast,កាហ្វេមណ្ឌលគិរីលីង,500g Whole Bean,48000,24800,40,8",
  "PDN-LAT-16,Iced Pandan Latte,កាហ្វេតើយទឹកកក,Regular 16oz,14000,5400,25,5",
].join("\n")

function downloadCsvFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 500)
}

export interface BulkImportExportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  products: ProductRecord[]
  categories: CategoryRecord[]
  currency: Currency
  canEditCatalog: boolean
  onImportComplete?: () => void
}

export function BulkImportExportDialog({
  open,
  onOpenChange,
  products,
  categories,
  currency,
  canEditCatalog,
  onImportComplete,
}: BulkImportExportDialogProps) {
  const { activeStore, ownerProfile, addProduct, updateProduct } = useHangBong()
  const {
    productExtras,
    saveProductExtras,
    getVariantCostMinor,
    recordStockMovement,
    logActivity,
  } = useStaticMvp()

  const [csvText, setCsvText] = React.useState("")
  const [applying, setApplying] = React.useState(false)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)

  const previewRows = React.useMemo(
    () => parseCatalogCsvImport(csvText, currency),
    [csvText, currency]
  )
  const validRows = React.useMemo(
    () => previewRows.filter((row) => row.error === null),
    [previewRows]
  )
  const errorRows = React.useMemo(
    () => previewRows.filter((row) => row.error !== null),
    [previewRows]
  )

  const handleExportCsv = () => {
    const exportRows = products.flatMap((product) =>
      product.variants.map((variant) => ({
        sku: variant.sku,
        name: product.name,
        nameKm: product.nameKm,
        variantTitle: variant.title,
        priceMinor: variant.priceMinor,
        costMinor: getVariantCostMinor(
          product.id,
          variant.id,
          variant.priceMinor
        ),
        stockQty: variant.onHand,
        lowStockThreshold: variant.lowStockThreshold,
      }))
    )
    const csv = serializeCatalogToCsv(exportRows, currency)
    downloadCsvFile(
      `hangbong-catalog-${activeStore.slug || "store"}.csv`,
      csv
    )
    toast.success({
      heading: `Exported ${exportRows.length} variants to CSV`,
    })
  }

  const handleDownloadTemplate = () => {
    downloadCsvFile(
      "hangbong-catalog-template.csv",
      currency === "KHR" ? SAMPLE_CSV_KHR : SAMPLE_CSV_USD
    )
    toast.success({ heading: "CSV template downloaded" })
  }

  const handleFileSelected = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    const text = await file.text()
    setCsvText(text)
  }

  const handleApplyValidRows = async () => {
    if (!canEditCatalog || validRows.length === 0 || applying) return
    setApplying(true)
    try {
      const defaultCategoryId = categories[0]?.id ?? ""
      const existingBySku = new Map<
        string,
        { product: ProductRecord; variant: ProductVariant }
      >()
      for (const product of products) {
        for (const variant of product.variants) {
          existingBySku.set(variant.sku.toUpperCase(), { product, variant })
        }
      }

      let updatedCount = 0
      let createdCount = 0

      for (const row of validRows) {
        const match = existingBySku.get(row.sku.toUpperCase())
        if (match) {
          const prevExtras = productExtras[match.product.id]
          saveProductExtras({
            productId: match.product.id,
            isPreorder: prevExtras?.isPreorder ?? false,
            preorderEta: prevExtras?.preorderEta ?? "",
            publishAt: prevExtras?.publishAt ?? null,
            modifierGroups: prevExtras?.modifierGroups ?? [],
            costByVariantId: {
              ...(prevExtras?.costByVariantId ?? {}),
              [match.variant.id]: row.costMinor,
            },
            priceTiersByVariantId: prevExtras?.priceTiersByVariantId ?? {},
          })

          const stockDelta = row.stockQty - match.variant.onHand
          if (stockDelta !== 0) {
            recordStockMovement({
              productId: match.product.id,
              variantId: match.variant.id,
              productName: row.name,
              variantTitle: row.variantTitle,
              sku: row.sku,
              movementType: stockDelta > 0 ? "restock" : "adjustment",
              qtyDelta: stockDelta,
              resultingStockQty: row.stockQty,
              unitCostMinor: row.costMinor,
              refLabel: "CSV-IMPORT",
              note: "Updated via CSV bulk import",
              actorName: ownerProfile.name || "Store staff",
            })
          }

          await updateProduct(match.product.id, {
            name: row.name,
            nameKm: row.nameKm || match.product.nameKm,
            variants: match.product.variants.map((v) =>
              v.id === match.variant.id
                ? {
                    ...v,
                    title: row.variantTitle,
                    priceMinor: row.priceMinor,
                    lowStockThreshold: row.lowStockThreshold,
                  }
                : v
            ),
          })
          updatedCount += 1
        } else {
          const variantId = `csv_${Date.now()}_${row.rowNumber}`
          if (defaultCategoryId) {
            await addProduct({
              name: row.name,
              nameKm: row.nameKm || row.name,
              categoryId: defaultCategoryId,
              description: "Imported via HangBong CSV catalog import.",
              active: true,
              imageLabel: row.name,
              variants: [
                {
                  id: variantId,
                  title: row.variantTitle,
                  sku: row.sku,
                  priceMinor: row.priceMinor,
                  onHand: row.stockQty,
                  reserved: 0,
                  lowStockThreshold: row.lowStockThreshold,
                },
              ],
            })
          }
          recordStockMovement({
            productId: row.sku,
            variantId,
            productName: row.name,
            variantTitle: row.variantTitle,
            sku: row.sku,
            movementType: "restock",
            qtyDelta: row.stockQty,
            resultingStockQty: row.stockQty,
            unitCostMinor: row.costMinor,
            refLabel: "CSV-IMPORT",
            note: "Initial stock via CSV bulk import",
            actorName: ownerProfile.name || "Store staff",
          })
          createdCount += 1
        }
      }

      logActivity(
        "inventory",
        "Imported catalog CSV",
        `${validRows.length} rows`,
        `${createdCount} created, ${updatedCount} updated`
      )
      toast.success({
        heading: `Applied ${validRows.length} CSV rows`,
        description: `${createdCount} created · ${updatedCount} updated`,
      })
      setCsvText("")
      onImportComplete?.()
      onOpenChange(false)
    } finally {
      setApplying(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        variant="structured"
        size="xl"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
      >
        <DialogHeader divider>
          <DialogTitle className="text-title-mini-medium text-text-primary">
            Import & export catalog CSV
          </DialogTitle>
          <DialogDescription className="text-body-mini-regular text-text-secondary">
            Upload or paste CSV rows with live validation before applying updates.
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          <div className="flex flex-col gap-5">
            {/* Export & template bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-bg-secondary p-4">
              <div className="flex flex-col gap-0.5">
                <span className="text-body-small-medium text-text-primary">
                  Catalog spreadsheet tools
                </span>
                <span className="text-body-mini-regular text-text-secondary">
                  Export active variants with COGS & stock or grab the import header.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  iconStart={<FileSpreadsheetIcon aria-hidden="true" />}
                  onClick={handleDownloadTemplate}
                >
                  Download template
                </Button>
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  iconStart={<HugeiconsIcon icon={DownloadIcon} strokeWidth={2} aria-hidden="true" />}
                  onClick={handleExportCsv}
                >
                  Export CSV
                </Button>
              </div>
            </div>

            {/* File upload & paste area */}
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="catalog-csv-paste"
                  className="text-body-small-medium text-text-primary"
                >
                  CSV data
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(event) => void handleFileSelected(event)}
                  />
                  <Button
                    type="button"
                    mode="ghost"
                    size="micro"
                    onClick={() =>
                      setCsvText(
                        currency === "KHR" ? SAMPLE_CSV_KHR : SAMPLE_CSV_USD
                      )
                    }
                  >
                    Load sample
                  </Button>
                  <Button
                    type="button"
                    mode="secondary"
                    size="micro"
                    iconStart={<UploadIcon aria-hidden="true" />}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Upload CSV file
                  </Button>
                </div>
              </div>
              <Textarea
                id="catalog-csv-paste"
                rows={5}
                value={csvText}
                onChange={(event) => setCsvText(event.target.value)}
                placeholder="sku,name,name_km,variant_title,price,cost_cogs,stock_qty,low_stock_threshold"
                className="font-mono text-body-mini-regular"
              />
            </div>

            {/* Live dry-run preview table */}
            {previewRows.length > 0 ? (
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    Dry-run preview
                  </span>
                  <div className="flex items-center gap-2">
                    <Badge
                      title={`${validRows.length} valid`}
                      type="green"
                      size="small"
                    />
                    {errorRows.length > 0 ? (
                      <Badge
                        title={`${errorRows.length} errors`}
                        type="red"
                        size="small"
                      />
                    ) : null}
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-border-gray">
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                      <tr className="border-b border-border-gray bg-bg-secondary text-body-mini-medium text-text-secondary">
                        <th className="w-[8%] px-3 py-2 font-medium">Row</th>
                        <th className="w-[16%] px-3 py-2 font-medium">SKU</th>
                        <th className="w-[26%] px-3 py-2 font-medium">
                          Product & variant
                        </th>
                        <th className="w-[12%] px-3 py-2 text-right font-medium">
                          Price
                        </th>
                        <th className="w-[12%] px-3 py-2 text-right font-medium">
                          COGS
                        </th>
                        <th className="w-[8%] px-3 py-2 text-right font-medium">
                          Stock
                        </th>
                        <th className="w-[18%] px-3 py-2 font-medium">
                          Validation
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-gray text-body-mini-regular">
                      {previewRows.map((row) => (
                        <tr key={`${row.rowNumber}-${row.sku}`}>
                          <td className="px-3 py-2 text-text-tertiary tabular-nums">
                            {row.rowNumber}
                          </td>
                          <td className="truncate px-3 py-2 font-mono text-text-primary">
                            {row.sku || "—"}
                          </td>
                          <td className="truncate px-3 py-2 text-text-primary">
                            <span className="font-medium">{row.name || "—"}</span>
                            <span className="text-text-tertiary">
                              {" "}
                              · {row.variantTitle}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right text-text-primary tabular-nums">
                            {formatMoney(row.priceMinor, currency)}
                          </td>
                          <td className="px-3 py-2 text-right text-text-secondary tabular-nums">
                            {formatMoney(row.costMinor, currency)}
                          </td>
                          <td className="px-3 py-2 text-right text-text-primary tabular-nums">
                            {row.stockQty}
                          </td>
                          <td className="truncate px-3 py-2">
                            {row.error ? (
                              <Badge
                                title={row.error}
                                type="red"
                                size="micro"
                              />
                            ) : (
                              <Badge title="Valid" type="green" size="micro" />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        </DialogBody>

        <DialogFooter divider>
          <Button
            type="button"
            mode="secondary"
            size="small"
            disabled={applying}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            mode="primary"
            size="small"
            iconStart={<UploadIcon aria-hidden="true" />}
            loading={{ isLoading: applying }}
            disabled={!canEditCatalog || validRows.length === 0 || applying}
            onClick={() => void handleApplyValidRows()}
          >
            Apply {validRows.length} valid{" "}
            {validRows.length === 1 ? "row" : "rows"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

type BatchActionMode =
  | "price_pct_up"
  | "price_pct_down"
  | "price_set"
  | "cost_set"
  | "stock_delta"

const BATCH_ACTION_OPTIONS: ReadonlyArray<{
  id: BatchActionMode
  label: string
}> = [
  { id: "price_pct_up", label: "Increase price by %" },
  { id: "price_pct_down", label: "Decrease price by %" },
  { id: "price_set", label: "Set fixed price" },
  { id: "cost_set", label: "Set cost (COGS)" },
  { id: "stock_delta", label: "Adjust stock (+/-)" },
]

export interface BatchEditDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  products: ProductRecord[]
  currency: Currency
  canEditCatalog: boolean
  canAdjustStock: boolean
  onBatchComplete?: () => void
}

export function BatchEditDialog({
  open,
  onOpenChange,
  products,
  currency,
  canEditCatalog,
  canAdjustStock,
  onBatchComplete,
}: BatchEditDialogProps) {
  const { ownerProfile, updateProduct, adjustStock } = useHangBong()
  const {
    productExtras,
    saveProductExtras,
    getVariantCostMinor,
    recordStockMovement,
    logActivity,
  } = useStaticMvp()

  const [filter, setFilter] = React.useState("")
  const [selectedIds, setSelectedIds] = React.useState<string[]>([])
  const [actionMode, setActionMode] =
    React.useState<BatchActionMode>("price_pct_up")
  const [valueInput, setValueInput] = React.useState("10")
  const [note, setNote] = React.useState("")
  const [applying, setApplying] = React.useState(false)

  const allRows = React.useMemo(
    () =>
      products.flatMap((product) =>
        product.variants.map((variant) => ({ product, variant }))
      ),
    [products]
  )

  const filteredRows = React.useMemo(() => {
    const q = filter.trim().toLowerCase()
    if (!q) return allRows
    return allRows.filter(
      ({ product, variant }) =>
        product.name.toLowerCase().includes(q) ||
        variant.title.toLowerCase().includes(q) ||
        variant.sku.toLowerCase().includes(q)
    )
  }, [allRows, filter])

  const selectedRows = React.useMemo(
    () => allRows.filter(({ variant }) => selectedIds.includes(variant.id)),
    [allRows, selectedIds]
  )

  const parsedNum = Number.parseFloat(valueInput)
  const hasValidValue = Number.isFinite(parsedNum)

  const computeNextMetric = React.useCallback(
    (product: ProductRecord, variant: ProductVariant) => {
      const currentCost = getVariantCostMinor(
        product.id,
        variant.id,
        variant.priceMinor
      )
      const toMinor = (n: number) =>
        currency === "KHR" ? Math.round(n) : Math.round(n * 100)

      if (actionMode === "price_pct_up") {
        const nextPrice = Math.max(
          0,
          Math.round(variant.priceMinor * (1 + (parsedNum || 0) / 100))
        )
        return {
          currentLabel: formatMoney(variant.priceMinor, currency),
          nextLabel: formatMoney(nextPrice, currency),
          nextPriceMinor: nextPrice,
          nextCostMinor: currentCost,
          stockDelta: 0,
        }
      }
      if (actionMode === "price_pct_down") {
        const nextPrice = Math.max(
          0,
          Math.round(variant.priceMinor * (1 - (parsedNum || 0) / 100))
        )
        return {
          currentLabel: formatMoney(variant.priceMinor, currency),
          nextLabel: formatMoney(nextPrice, currency),
          nextPriceMinor: nextPrice,
          nextCostMinor: currentCost,
          stockDelta: 0,
        }
      }
      if (actionMode === "price_set") {
        const nextPrice = Math.max(0, toMinor(parsedNum || 0))
        return {
          currentLabel: formatMoney(variant.priceMinor, currency),
          nextLabel: formatMoney(nextPrice, currency),
          nextPriceMinor: nextPrice,
          nextCostMinor: currentCost,
          stockDelta: 0,
        }
      }
      if (actionMode === "cost_set") {
        const nextCost = Math.max(0, toMinor(parsedNum || 0))
        return {
          currentLabel: formatMoney(currentCost, currency),
          nextLabel: formatMoney(nextCost, currency),
          nextPriceMinor: variant.priceMinor,
          nextCostMinor: nextCost,
          stockDelta: 0,
        }
      }
      const delta = Math.trunc(parsedNum || 0)
      const nextStock = Math.max(0, variant.onHand + delta)
      return {
        currentLabel: `${variant.onHand} on hand`,
        nextLabel: `${nextStock} on hand`,
        nextPriceMinor: variant.priceMinor,
        nextCostMinor: currentCost,
        stockDelta: nextStock - variant.onHand,
      }
    },
    [actionMode, currency, getVariantCostMinor, parsedNum]
  )

  const toggleVariant = (variantId: string) => {
    setSelectedIds((prev) =>
      prev.includes(variantId)
        ? prev.filter((id) => id !== variantId)
        : [...prev, variantId]
    )
  }

  const allFilteredSelected =
    filteredRows.length > 0 &&
    filteredRows.every(({ variant }) => selectedIds.includes(variant.id))

  const handleApplyBatch = async () => {
    if (selectedRows.length === 0 || !hasValidValue || applying) return
    if (actionMode === "stock_delta" && !canAdjustStock) return
    if (actionMode !== "stock_delta" && !canEditCatalog) return

    setApplying(true)
    try {
      const byProduct = new Map<
        string,
        Array<{ product: ProductRecord; variant: ProductVariant }>
      >()
      for (const row of selectedRows) {
        const list = byProduct.get(row.product.id) ?? []
        list.push(row)
        byProduct.set(row.product.id, list)
      }

      for (const [productId, group] of byProduct.entries()) {
        const product = group[0]!.product
        if (actionMode === "cost_set") {
          const prevExtras = productExtras[productId]
          const nextCostMap = { ...(prevExtras?.costByVariantId ?? {}) }
          for (const { variant } of group) {
            const calc = computeNextMetric(product, variant)
            nextCostMap[variant.id] = calc.nextCostMinor
          }
          saveProductExtras({
            productId,
            isPreorder: prevExtras?.isPreorder ?? false,
            preorderEta: prevExtras?.preorderEta ?? "",
            publishAt: prevExtras?.publishAt ?? null,
            modifierGroups: prevExtras?.modifierGroups ?? [],
            costByVariantId: nextCostMap,
            priceTiersByVariantId: prevExtras?.priceTiersByVariantId ?? {},
          })
        } else if (actionMode === "stock_delta") {
          for (const { variant } of group) {
            const calc = computeNextMetric(product, variant)
            if (calc.stockDelta === 0) continue
            recordStockMovement({
              productId,
              variantId: variant.id,
              productName: product.name,
              variantTitle: variant.title,
              sku: variant.sku,
              movementType: calc.stockDelta > 0 ? "restock" : "adjustment",
              qtyDelta: calc.stockDelta,
              resultingStockQty: Math.max(0, variant.onHand + calc.stockDelta),
              unitCostMinor: calc.nextCostMinor,
              refLabel: "BATCH-EDIT",
              note: note.trim() || "Batch stock update",
              actorName: ownerProfile.name || "Store staff",
            })
            await adjustStock({
              productId,
              variantId: variant.id,
              delta: calc.stockDelta,
              reason: calc.stockDelta > 0 ? "Restock" : "Recount",
              note: note.trim() || "Batch stock update",
            })
          }
        } else {
          const updatedVariants = product.variants.map((variant) => {
            const selected = group.some((g) => g.variant.id === variant.id)
            if (!selected) return variant
            const calc = computeNextMetric(product, variant)
            return { ...variant, priceMinor: calc.nextPriceMinor }
          })
          await updateProduct(productId, { variants: updatedVariants })
        }
      }

      const modeLabel =
        BATCH_ACTION_OPTIONS.find((item) => item.id === actionMode)?.label ??
        actionMode
      logActivity(
        "inventory",
        "Batch edited variants",
        `${selectedRows.length} variants`,
        `${modeLabel}: ${valueInput}`
      )
      toast.success({
        heading: `Updated ${selectedRows.length} variants`,
        description: modeLabel,
      })
      setSelectedIds([])
      setNote("")
      onBatchComplete?.()
      onOpenChange(false)
    } finally {
      setApplying(false)
    }
  }

  const activeModeLabel =
    BATCH_ACTION_OPTIONS.find((item) => item.id === actionMode)?.label ?? ""

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        variant="structured"
        size="xl"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
      >
        <DialogHeader divider>
          <DialogTitle className="text-title-mini-medium text-text-primary">
            Batch edit variants
          </DialogTitle>
          <DialogDescription className="text-body-mini-regular text-text-secondary">
            Select variants and apply price, COGS, or stock updates atomically.
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          <div className="flex flex-col gap-5">
            {/* Action controls */}
            <div className="grid items-start gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-body-small-medium text-text-primary">
                  Adjustment type
                </span>
                <Dropdown.Root>
                  <Dropdown.Trigger
                    fullSizeAndButtonWithChevronToTheRight
                    size="small"
                    aria-label="Adjustment type"
                    className="w-full"
                  >
                    {activeModeLabel}
                  </Dropdown.Trigger>
                  <Dropdown.Content align="start" fullWidth>
                    <Dropdown.RadioGroup
                      value={actionMode}
                      onValueChange={(next) => {
                        const matched = BATCH_ACTION_OPTIONS.find(
                          (item) => item.id === next
                        )
                        if (matched) setActionMode(matched.id)
                      }}
                    >
                      {BATCH_ACTION_OPTIONS.map((option) => (
                        <Dropdown.RadioItem key={option.id} value={option.id}>
                          {option.label}
                        </Dropdown.RadioItem>
                      ))}
                    </Dropdown.RadioGroup>
                  </Dropdown.Content>
                </Dropdown.Root>
              </div>

              <Input
                size="small"
                label={
                  actionMode === "price_pct_up" ||
                  actionMode === "price_pct_down"
                    ? "Percentage (%)"
                    : actionMode === "stock_delta"
                      ? "Quantity delta (+/-)"
                      : `Amount (${currency})`
                }
                type="number"
                step={
                  actionMode === "stock_delta"
                    ? "1"
                    : currency === "KHR" &&
                        (actionMode === "price_set" ||
                          actionMode === "cost_set")
                      ? "100"
                      : "0.01"
                }
                value={valueInput}
                onChange={(event) => setValueInput(event.target.value)}
                inputClassName="font-mono tabular-nums"
              />

              <Input
                size="small"
                label="Audit note"
                endLabel="Optional"
                placeholder="Seasonal pricing update"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>

            <Separator />

            {/* Variant selector table */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="w-full sm:max-w-xs">
                  <SearchField
                    size="small"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                    placeholder="Filter variants by name or SKU"
                    clearLabel="Clear variant filter"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-body-mini-regular text-text-secondary tabular-nums">
                    {selectedIds.length} of {allRows.length} selected
                  </span>
                  <Button
                    type="button"
                    mode="ghost"
                    size="micro"
                    onClick={() =>
                      setSelectedIds(
                        allFilteredSelected
                          ? []
                          : filteredRows.map(({ variant }) => variant.id)
                      )
                    }
                  >
                    {allFilteredSelected ? "Clear selection" : "Select visible"}
                  </Button>
                </div>
              </div>

              <ScrollArea
                className="rounded-lg border border-border-gray"
                viewportClassName="max-h-72"
                viewportLabel="Batch edit variants list"
              >
                <table className="w-full table-fixed border-collapse text-left">
                  <thead className="sticky top-0 z-10 bg-bg-secondary">
                    <tr className="border-b border-border-gray text-body-mini-medium text-text-secondary">
                      <th className="w-[8%] px-3 py-2 font-medium">Pick</th>
                      <th className="w-[38%] px-3 py-2 font-medium">
                        Product & variant
                      </th>
                      <th className="w-[18%] px-3 py-2 font-medium">SKU</th>
                      <th className="w-[18%] px-3 py-2 text-right font-medium">
                        Current
                      </th>
                      <th className="w-[18%] px-3 py-2 text-right font-medium">
                        Preview
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-gray text-body-mini-regular">
                    {filteredRows.map(({ product, variant }) => {
                      const isPicked = selectedIds.includes(variant.id)
                      const preview = computeNextMetric(product, variant)
                      return (
                        <tr
                          key={variant.id}
                          className="transition-none hover:bg-control-hover/40"
                        >
                          <td className="px-3 py-2">
                            <Checkbox
                              disablePadding
                              checked={isPicked}
                              aria-label={`Select ${product.name} ${variant.title}`}
                              onCheckedChange={() => toggleVariant(variant.id)}
                            />
                          </td>
                          <td className="truncate px-3 py-2 text-text-primary">
                            <span className="font-medium">{product.name}</span>
                            <span className="text-text-tertiary">
                              {" "}
                              · {variant.title}
                            </span>
                          </td>
                          <td className="truncate px-3 py-2 font-mono text-text-secondary">
                            {variant.sku}
                          </td>
                          <td className="px-3 py-2 text-right text-text-secondary tabular-nums">
                            {preview.currentLabel}
                          </td>
                          <td className="px-3 py-2 text-right font-medium text-text-primary tabular-nums">
                            {isPicked && hasValidValue
                              ? preview.nextLabel
                              : "—"}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </ScrollArea>
            </div>
          </div>
        </DialogBody>

        <DialogFooter divider>
          <Button
            type="button"
            mode="secondary"
            size="small"
            disabled={applying}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            mode="primary"
            size="small"
            iconStart={<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />}
            loading={{ isLoading: applying }}
            disabled={selectedRows.length === 0 || !hasValidValue || applying}
            onClick={() => void handleApplyBatch()}
          >
            Apply to {selectedRows.length}{" "}
            {selectedRows.length === 1 ? "variant" : "variants"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
