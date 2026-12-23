"use client"

import * as React from "react"
import type { Currency } from "@hangbong/contracts"
import {
  RiCheckLine,
  RiDownloadLine,
  RiFileExcel2Line,
  RiUpload2Line,
} from "@remixicon/react"

import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Radio, RadioGroup } from "@workspace/ui/components/base/radio/radio"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { NumberInput } from "@workspace/ui/components/base/input/number-input"
import { Input } from "@workspace/ui/components/base/input/input"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import { cx } from "@workspace/ui/utils/cx"
import { Checkbox } from "@workspace/ui/components/base/checkbox/checkbox"
import { toast } from "@/lib/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  formatMoney,
  type CategoryRecord,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"

interface CsvImportRowPreview {
  rowNumber: number
  sku: string
  name: string
  nameKm: string
  variantTitle: string
  priceMinor: number
  stockQty: number
  lowStockThreshold: number
  error: string | null
}

function parseCatalogCsvImport(
  csvText: string,
  currency: Currency
): CsvImportRowPreview[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return []
  const firstLower = lines[0]!.toLowerCase()
  const hasHeader =
    firstLower.includes("sku") &&
    (firstLower.includes("name") || firstLower.includes("price"))
  const dataLines = hasHeader ? lines.slice(1) : lines
  const seenSkus = new Set<string>()

  return dataLines.map((line, idx) => {
    const cols = line
      .split(",")
      .map((part) => part.trim().replace(/^"|"$/g, ""))
    const [
      sku = "",
      name = "",
      nameKm = "",
      variantTitle = "Standard",
      priceRaw = "",
      stockRaw = "0",
      thresholdRaw = "5",
    ] = cols
    const rowNumber = hasHeader ? idx + 2 : idx + 1
    const parsedPrice = Number.parseFloat(priceRaw)
    const parsedStock = Number.parseInt(stockRaw || "0", 10)
    const parsedThreshold = Number.parseInt(thresholdRaw || "5", 10)

    let error: string | null = null
    if (!sku || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(sku)) {
      error = "Invalid SKU format"
    } else if (seenSkus.has(sku.toUpperCase())) {
      error = "Duplicate SKU in CSV"
    } else if (!name) {
      error = "Product name is required"
    } else if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      error = "Price must be a non-negative number"
    } else if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      error = "Stock quantity must be a non-negative integer"
    }
    seenSkus.add(sku.toUpperCase())

    const toMinor = (val: number) =>
      currency === "KHR" ? Math.round(val) : Math.round(val * 100)

    return {
      rowNumber,
      sku,
      name,
      nameKm,
      variantTitle: variantTitle || "Standard",
      priceMinor: Number.isFinite(parsedPrice) ? toMinor(parsedPrice) : 0,
      stockQty: Number.isInteger(parsedStock) ? parsedStock : 0,
      lowStockThreshold:
        Number.isInteger(parsedThreshold) && parsedThreshold >= 0
          ? parsedThreshold
          : 5,
      error,
    }
  })
}

function serializeCatalogToCsv(
  rows: ReadonlyArray<{
    sku: string
    name: string
    nameKm: string
    variantTitle: string
    priceMinor: number
    stockQty: number
    lowStockThreshold: number
  }>,
  currency: Currency
): string {
  const escapeCsv = (val: string) =>
    /[,"\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val
  const fromMinor = (minor: number) =>
    currency === "KHR" ? String(minor) : (minor / 100).toFixed(2)
  const header =
    "sku,name,name_km,variant_title,price,stock_qty,low_stock_threshold"
  const body = rows.map((row) =>
    [
      escapeCsv(row.sku),
      escapeCsv(row.name),
      escapeCsv(row.nameKm),
      escapeCsv(row.variantTitle),
      fromMinor(row.priceMinor),
      String(row.stockQty),
      String(row.lowStockThreshold),
    ].join(",")
  )
  return [header, ...body].join("\n")
}

const SAMPLE_CSV_USD = [
  "sku,name,name_km,variant_title,price,stock_qty,low_stock_threshold",
  "MK-ARB-500,Mondulkiri Arabica Roast,កាហ្វេមណ្ឌលគិរីលីង,500g Whole Bean,12.00,40,8",
  "PDN-LAT-16,Iced Pandan Latte,កាហ្វេតើយទឹកកក,Regular 16oz,3.50,25,5",
].join("\n")

const SAMPLE_CSV_KHR = [
  "sku,name,name_km,variant_title,price,stock_qty,low_stock_threshold",
  "MK-ARB-500,Mondulkiri Arabica Roast,កាហ្វេមណ្ឌលគិរីលីង,500g Whole Bean,48000,40,8",
  "PDN-LAT-16,Iced Pandan Latte,កាហ្វេតើយទឹកកក,Regular 16oz,14000,25,5",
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

export interface ImportCatalogCsvDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  products: ProductRecord[]
  categories: CategoryRecord[]
  currency: Currency
  canEditCatalog: boolean
  onImportComplete?: () => void
}

export function ImportCatalogCsvDialog({
  open,
  onOpenChange,
  products,
  categories,
  currency,
  canEditCatalog,
  onImportComplete,
}: ImportCatalogCsvDialogProps) {
  const { addProduct, updateProduct } = useHangBong()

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

  const handleDownloadTemplate = () => {
    downloadCsvFile(
      "hangbong-catalog-template.csv",
      currency === "KHR" ? SAMPLE_CSV_KHR : SAMPLE_CSV_USD
    )
    toast.success("CSV template downloaded")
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
          createdCount += 1
        }
      }

      toast.success(
        `Imported ${validRows.length} CSV ${validRows.length === 1 ? "row" : "rows"}`,
        {
          description: `${createdCount} created · ${updatedCount} updated`,
        }
      )
      setCsvText("")
      onImportComplete?.()
      onOpenChange(false)
    } finally {
      setApplying(false)
    }
  }

  return (
    <Modal isOpen={open} onOpenChange={onOpenChange} size="xl">
      <ModalHeader
        title="Import catalog CSV"
        description="Upload or paste CSV rows to create new products or update variants by SKU."
        showCloseButton={false}
      />

      <ModalBody>
        <div className="flex flex-col gap-6">
          {/* Upload & template strip */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-background-secondary-default p-3.5">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-start">
                <span className="text-body-medium text-text-primary">
                  Upload a CSV file
                </span>
                <span className="text-body-2-regular wrap-anywhere text-text-secondary">
                  Columns: sku, name, name_km, variant_title, price, stock_qty,
                  low_stock_threshold
                </span>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(event) => void handleFileSelected(event)}
                />
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiFileExcel2Line}
                  type="button"
                  onClick={handleDownloadTemplate}
                >
                  Template
                </Button>
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiUpload2Line}
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Choose CSV
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="catalog-csv-paste"
                  className="text-body-medium text-text-primary select-none"
                >
                  CSV rows
                </label>
                <div className="flex items-center gap-1">
                  {csvText.trim().length > 0 ? (
                    <Button
                      variant="secondary"
                      size="small"
                      type="button"
                      onClick={() => setCsvText("")}
                    >
                      Clear
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    size="small"
                    type="button"
                    onClick={() =>
                      setCsvText(
                        currency === "KHR" ? SAMPLE_CSV_KHR : SAMPLE_CSV_USD
                      )
                    }
                  >
                    Load sample
                  </Button>
                </div>
              </div>
              <Textarea
                id="catalog-csv-paste"
                rows={5}
                value={csvText}
                placeholder="sku,name,name_km,variant_title,price,stock_qty,low_stock_threshold"
                onChange={(value) => setCsvText(value)}
              />
            </div>
          </div>

          {/* Live dry-run preview */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-body-medium text-text-primary">
                Dry-run preview
              </span>
              {previewRows.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Chip variant="caption" color="lime" className="tabular-nums">
                    {validRows.length} valid
                  </Chip>
                  {errorRows.length > 0 ? (
                    <Chip
                      variant="caption"
                      color="rose"
                      className="tabular-nums"
                    >
                      {errorRows.length}{" "}
                      {errorRows.length === 1 ? "error" : "errors"}
                    </Chip>
                  ) : null}
                </div>
              ) : null}
            </div>

            {previewRows.length === 0 ? (
              <div className="rounded-lg bg-background-secondary-default px-4 py-6">
                <EmptyState
                  figure="drop-files"
                  size="inline"
                  title="No rows to preview yet"
                  description="Choose a .csv file or paste rows above to validate SKUs, prices, and stock before importing."
                />
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-border-table">
                <div
                  data-slot="data-table-card"
                  data-plain=""
                  role="region"
                  aria-label="CSV import preview"
                  tabIndex={0}
                  className="max-h-64 scroll-pt-9 overflow-y-auto"
                >
                  <Table
                    aria-label="CSV import preview"
                    size="sm"
                    className="table-fixed"
                  >
                    <TableHeader>
                      <TableColumn isRowHeader className="w-12">
                        Row
                      </TableColumn>
                      <TableColumn className="hidden w-28 sm:table-cell">
                        SKU
                      </TableColumn>
                      <TableColumn className="w-auto">
                        Product & variant
                      </TableColumn>
                      <TableColumn className="w-20 text-end sm:w-24">
                        Price
                      </TableColumn>
                      <TableColumn className="hidden w-16 text-end md:table-cell">
                        Stock
                      </TableColumn>
                      <TableColumn className="w-24 text-end sm:w-32">
                        Status
                      </TableColumn>
                    </TableHeader>
                    <TableBody>
                      {previewRows.map((row) => {
                        const fullName = `${row.name || "—"} · ${row.variantTitle}`
                        return (
                          <TableRow
                            key={`${row.rowNumber}-${row.sku}`}
                            id={`${row.rowNumber}-${row.sku}`}
                          >
                            <TableCell className="tabular-nums">
                              {row.rowNumber}
                            </TableCell>
                            <TableCell className="hidden truncate sm:table-cell">
                              {row.sku || "—"}
                            </TableCell>
                            <TableCell className="min-w-0">
                              <div className="truncate">
                                <span className="font-medium">
                                  {row.name || "—"}
                                </span>
                                <span className="text-text-tertiary">
                                  {" "}
                                  · {row.variantTitle}
                                </span>
                              </div>
                              {row.sku ? (
                                <div
                                  title={row.sku}
                                  className="truncate font-mono text-caption-1-regular text-text-tertiary sm:hidden"
                                >
                                  {row.sku}
                                </div>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-end tabular-nums">
                              {formatMoney(row.priceMinor, currency)}
                            </TableCell>
                            <TableCell className="hidden text-end tabular-nums md:table-cell">
                              {row.stockQty}
                            </TableCell>
                            <TableCell className="text-end">
                              {row.error ? (
                                <Chip
                                  title={row.error}
                                  variant="caption"
                                  color="rose"
                                  className="max-w-full"
                                >
                                  <span className="truncate">{row.error}</span>
                                </Chip>
                              ) : (
                                <Chip variant="caption" color="lime">
                                  Valid
                                </Chip>
                              )}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>
        </div>
      </ModalBody>

      <ModalFooter>
        <Button
          variant="secondary"
          size="small"
          type="button"
          disabled={applying}
          onClick={() => onOpenChange(false)}
        >
          Cancel
        </Button>
        <LoadingButton
          size="small"
          leadingIcon={RiUpload2Line}
          isLoading={applying}
          type="button"
          disabled={!canEditCatalog || validRows.length === 0 || applying}
          onClick={() => void handleApplyValidRows()}
        >
          Import {validRows.length} {validRows.length === 1 ? "row" : "rows"}
        </LoadingButton>
      </ModalFooter>
    </Modal>
  )
}

type ExportCatalogScope = "all" | "published" | "draft"

export interface ExportCatalogCsvDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  products: ProductRecord[]
  currency: Currency
}

export function ExportCatalogCsvDialog({
  open,
  onOpenChange,
  products,
  currency,
}: ExportCatalogCsvDialogProps) {
  const { activeStore } = useHangBong()
  const [scope, setScope] = React.useState<ExportCatalogScope>("all")

  const rowsByScope = React.useMemo(() => {
    const toRows = (list: ProductRecord[]) =>
      list.flatMap((product) =>
        product.variants.map((variant) => ({
          sku: variant.sku,
          name: product.name,
          nameKm: product.nameKm,
          variantTitle: variant.title,
          priceMinor: variant.priceMinor,
          stockQty: variant.onHand,
          lowStockThreshold: variant.lowStockThreshold,
        }))
      )

    const all = toRows(products)
    const published = toRows(products.filter((product) => product.active))
    const draft = toRows(products.filter((product) => !product.active))
    return { all, published, draft }
  }, [products])

  const selectedRows = rowsByScope[scope]
  const fileName =
    scope === "all"
      ? `hangbong-catalog-${activeStore.slug || "store"}.csv`
      : `hangbong-catalog-${activeStore.slug || "store"}-${scope}.csv`

  const handleExportCsv = () => {
    if (selectedRows.length === 0) return
    const csv = serializeCatalogToCsv(selectedRows, currency)
    downloadCsvFile(fileName, csv)
    toast.success(
      `Exported ${selectedRows.length} ${selectedRows.length === 1 ? "variant" : "variants"} to CSV`
    )
    onOpenChange(false)
  }

  const handleDownloadTemplate = () => {
    downloadCsvFile(
      "hangbong-catalog-template.csv",
      currency === "KHR" ? SAMPLE_CSV_KHR : SAMPLE_CSV_USD
    )
    toast.success("CSV template downloaded")
  }

  return (
    <Modal isOpen={open} onOpenChange={onOpenChange}>
      <ModalHeader
        title="Export catalog CSV"
        description="Download store variants with SKU, price, and current stock levels."
        showCloseButton={false}
      />

      <ModalBody>
        {rowsByScope.all.length === 0 ? (
          <div className="py-4">
            <EmptyState
              figure="no-files"
              size="inline"
              title="No products to export"
              description="Add products to your catalog first, or download a blank CSV template to prepare an import."
              actions={
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiFileExcel2Line}
                  type="button"
                  onClick={handleDownloadTemplate}
                >
                  Download template
                </Button>
              }
            />
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <span className="text-body-medium text-text-primary">
                Products to include
              </span>
              <RadioGroup
                value={scope}
                aria-label="Products to include in export"
                onChange={(next) => setScope(next as ExportCatalogScope)}
              >
                <Radio value="all">
                  <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                    <span>All products</span>
                    <span className="shrink-0 text-body-2-regular text-text-tertiary tabular-nums">
                      {rowsByScope.all.length}{" "}
                      {rowsByScope.all.length === 1 ? "variant" : "variants"}
                    </span>
                  </span>
                </Radio>
                <Radio
                  value="published"
                  isDisabled={rowsByScope.published.length === 0}
                >
                  <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                    <span>Published only</span>
                    <span className="shrink-0 text-body-2-regular text-text-tertiary tabular-nums">
                      {rowsByScope.published.length}{" "}
                      {rowsByScope.published.length === 1
                        ? "variant"
                        : "variants"}
                    </span>
                  </span>
                </Radio>
                <Radio
                  value="draft"
                  isDisabled={rowsByScope.draft.length === 0}
                >
                  <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                    <span>Drafts only</span>
                    <span className="shrink-0 text-body-2-regular text-text-tertiary tabular-nums">
                      {rowsByScope.draft.length}{" "}
                      {rowsByScope.draft.length === 1 ? "variant" : "variants"}
                    </span>
                  </span>
                </Radio>
              </RadioGroup>
            </div>

            <dl className="grid grid-cols-1 gap-2 rounded-lg bg-background-secondary-default p-3.5 text-body-2-regular sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-0.5 sm:col-span-2">
                <dt className="text-text-tertiary">File name</dt>
                <dd
                  title={fileName}
                  className="truncate font-mono text-text-primary"
                >
                  {fileName}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-text-tertiary">Rows</dt>
                <dd className="text-text-primary tabular-nums">
                  {selectedRows.length}{" "}
                  {selectedRows.length === 1 ? "variant" : "variants"}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-text-tertiary">Currency</dt>
                <dd className="font-mono text-text-primary">{currency}</dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center justify-between gap-2 text-body-2-regular text-text-secondary">
              <span>Need an empty spreadsheet for importing?</span>
              <Button
                variant="secondary"
                size="small"
                leadingIcon={RiFileExcel2Line}
                type="button"
                onClick={handleDownloadTemplate}
              >
                Download template
              </Button>
            </div>
          </div>
        )}
      </ModalBody>

      <ModalFooter>
        <Button
          variant="secondary"
          size="small"
          type="button"
          onClick={() => onOpenChange(false)}
        >
          {rowsByScope.all.length === 0 ? "Close" : "Cancel"}
        </Button>
        {rowsByScope.all.length > 0 ? (
          <Button
            size="small"
            leadingIcon={RiDownloadLine}
            type="button"
            disabled={selectedRows.length === 0}
            onClick={handleExportCsv}
          >
            Export {selectedRows.length}{" "}
            {selectedRows.length === 1 ? "variant" : "variants"}
          </Button>
        ) : null}
      </ModalFooter>
    </Modal>
  )
}

type BatchActionMode =
  "price_pct_up" | "price_pct_down" | "price_set" | "stock_delta"

const BATCH_ACTION_OPTIONS: ReadonlyArray<{
  id: BatchActionMode
  label: string
}> = [
  { id: "price_pct_up", label: "Increase price by %" },
  { id: "price_pct_down", label: "Decrease price by %" },
  { id: "price_set", label: "Set fixed price" },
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
  const { updateProduct, adjustStock } = useHangBong()

  const [filter, setFilter] = React.useState("")
  const [selectedIds, setSelectedIds] = React.useState<string[]>([])
  const [actionMode, setActionMode] =
    React.useState<BatchActionMode>("price_pct_up")
  const [valueInput, setValueInput] = React.useState("10")
  const [note, setNote] = React.useState("")
  const [applying, setApplying] = React.useState(false)
  const adjustmentTypeId = React.useId()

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
    (_product: ProductRecord, variant: ProductVariant) => {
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
          stockDelta: 0,
        }
      }
      if (actionMode === "price_set") {
        const nextPrice = Math.max(0, toMinor(parsedNum || 0))
        return {
          currentLabel: formatMoney(variant.priceMinor, currency),
          nextLabel: formatMoney(nextPrice, currency),
          nextPriceMinor: nextPrice,
          stockDelta: 0,
        }
      }
      const delta = Math.trunc(parsedNum || 0)
      const nextStock = Math.max(0, variant.onHand + delta)
      return {
        currentLabel: `${variant.onHand} on hand`,
        nextLabel: `${nextStock} on hand`,
        nextPriceMinor: variant.priceMinor,
        stockDelta: nextStock - variant.onHand,
      }
    },
    [actionMode, currency, parsedNum]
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
        if (actionMode === "stock_delta") {
          for (const { variant } of group) {
            const calc = computeNextMetric(product, variant)
            if (calc.stockDelta === 0) continue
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
      toast.success(`Updated ${selectedRows.length} variants`, {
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
    <Modal isOpen={open} onOpenChange={onOpenChange} size="xl">
      <ModalHeader
        title="Batch edit variants"
        description="Select variants and apply price or stock updates atomically."
        showCloseButton={false}
      />

      <ModalBody>
        {allRows.length === 0 ? (
          <div className="py-4">
            <EmptyState
              figure="no-files"
              size="inline"
              title="No variants to edit"
              description="Add products with variants to your catalog before running batch price or stock updates."
            />
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {/* Action controls */}
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <label
                    htmlFor={adjustmentTypeId}
                    className="w-max text-body-medium text-text-primary select-none"
                  >
                    Adjustment type
                  </label>
                  <Select
                    className="w-full"
                    selectedKey={actionMode}
                    onSelectionChange={(key) => {
                      const next = String(key)
                      const matched = BATCH_ACTION_OPTIONS.find(
                        (item) => item.id === next
                      )
                      if (matched) setActionMode(matched.id)
                    }}
                  >
                    {BATCH_ACTION_OPTIONS.map((option) => (
                      <SelectItem
                        id={option.id}
                        key={option.id}
                        textValue={option.label}
                      >
                        {option.label}
                      </SelectItem>
                    ))}
                  </Select>
                </div>

                <NumberInput
                  label={
                    actionMode === "price_pct_up" ||
                    actionMode === "price_pct_down"
                      ? "Percentage (%)"
                      : actionMode === "stock_delta"
                        ? "Quantity delta (+/-)"
                        : `Amount (${currency})`
                  }
                  step={
                    actionMode === "stock_delta"
                      ? "1"
                      : currency === "KHR" && actionMode === "price_set"
                        ? "100"
                        : "0.01"
                  }
                  value={valueInput}
                  onChange={(value) => setValueInput(value)}
                  inputClassName="font-mono tabular-nums"
                />
              </div>

              {actionMode === "stock_delta" ? (
                <Input
                  label="Audit note"
                  placeholder="Seasonal restock or recount"
                  value={note}
                  onChange={(value) => setNote(value)}
                  hint="Optional"
                />
              ) : null}
            </div>

            {/* Variant selector */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1 sm:max-w-xs">
                  <SearchField
                    value={filter}
                    placeholder="Filter variants by name or SKU"
                    clearLabel="Clear variant filter"
                    onChange={(value) => setFilter(value)}
                  />
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-body-2-regular text-text-secondary tabular-nums">
                    {selectedIds.length} of {allRows.length} selected
                  </span>
                  {selectedIds.length > 0 ? (
                    <Button
                      variant="secondary"
                      size="small"
                      type="button"
                      onClick={() => setSelectedIds([])}
                    >
                      Clear
                    </Button>
                  ) : null}
                </div>
              </div>

              {filteredRows.length === 0 ? (
                <div className="rounded-lg bg-background-secondary-default px-4 py-8">
                  <EmptyState
                    figure="no-results"
                    size="inline"
                    title="No matching variants"
                    description={`No variants match "${filter.trim()}".`}
                    actions={
                      <Button
                        variant="secondary"
                        size="small"
                        type="button"
                        onClick={() => setFilter("")}
                      >
                        Clear filter
                      </Button>
                    }
                  />
                </div>
              ) : (
                <div
                  data-slot="data-table-card"
                  data-plain=""
                  role="region"
                  aria-label="Batch edit variants list"
                  tabIndex={0}
                  className="max-h-72 scroll-pt-9 overflow-y-auto rounded-2xl border border-border-table"
                >
                  <Table
                    aria-label="Batch edit variants list"
                    size="sm"
                    className="table-fixed"
                  >
                    <TableHeader>
                      <TableColumn className="w-10">
                        <Checkbox
                          isSelected={allFilteredSelected}
                          aria-label={
                            allFilteredSelected
                              ? "Clear visible selection"
                              : "Select visible variants"
                          }
                          onChange={() =>
                            setSelectedIds(
                              allFilteredSelected
                                ? []
                                : filteredRows.map(({ variant }) => variant.id)
                            )
                          }
                          slot={null}
                        />
                      </TableColumn>
                      <TableColumn isRowHeader className="w-auto">
                        Product & variant
                      </TableColumn>
                      <TableColumn className="hidden w-28 sm:table-cell">
                        SKU
                      </TableColumn>
                      <TableColumn className="w-20 text-end sm:w-28">
                        Current
                      </TableColumn>
                      <TableColumn className="w-20 text-end sm:w-28">
                        Preview
                      </TableColumn>
                    </TableHeader>
                    <TableBody>
                      {filteredRows.map(({ product, variant }) => {
                        const isPicked = selectedIds.includes(variant.id)
                        const preview = computeNextMetric(product, variant)
                        const fullTitle = `${product.name} · ${variant.title}`
                        return (
                          <TableRow
                            key={variant.id}
                            id={variant.id}
                            onAction={() => toggleVariant(variant.id)}
                            className={cx(
                              "cursor-pointer hover:bg-background-secondary-default",
                              isPicked && "bg-background-secondary-default"
                            )}
                          >
                            <TableCell>
                              <Checkbox
                                isSelected={isPicked}
                                aria-label={`Select ${product.name} ${variant.title}`}
                                onChange={() => toggleVariant(variant.id)}
                                slot={null}
                              />
                            </TableCell>
                            <TableCell className="min-w-0">
                              <div className="truncate">
                                <span className="font-medium">
                                  {product.name}
                                </span>
                                <span className="text-text-tertiary">
                                  {" "}
                                  · {variant.title}
                                </span>
                              </div>
                              {variant.sku ? (
                                <div
                                  title={variant.sku}
                                  className="truncate font-mono text-caption-1-regular text-text-tertiary sm:hidden"
                                >
                                  {variant.sku}
                                </div>
                              ) : null}
                            </TableCell>
                            <TableCell className="hidden truncate sm:table-cell">
                              {variant.sku}
                            </TableCell>
                            <TableCell className="text-end tabular-nums">
                              {preview.currentLabel}
                            </TableCell>
                            <TableCell className="text-end tabular-nums">
                              {isPicked && hasValidValue
                                ? preview.nextLabel
                                : "—"}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </div>
        )}
      </ModalBody>

      <ModalFooter>
        <Button
          variant="secondary"
          size="small"
          type="button"
          disabled={applying}
          onClick={() => onOpenChange(false)}
        >
          {allRows.length === 0 ? "Close" : "Cancel"}
        </Button>
        {allRows.length > 0 ? (
          <LoadingButton
            size="small"
            leadingIcon={RiCheckLine}
            isLoading={applying}
            type="button"
            disabled={selectedRows.length === 0 || !hasValidValue || applying}
            onClick={() => void handleApplyBatch()}
          >
            Apply to {selectedRows.length}{" "}
            {selectedRows.length === 1 ? "variant" : "variants"}
          </LoadingButton>
        ) : null}
      </ModalFooter>
    </Modal>
  )
}
