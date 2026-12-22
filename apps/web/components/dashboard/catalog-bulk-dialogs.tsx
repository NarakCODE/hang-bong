"use client"

import * as React from "react"

import type { Currency } from "@hangbong/contracts"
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
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import { ScrollArea } from "@workspace/ui/components/ui/scroll-area"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  formatMoney,
  type CategoryRecord,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  DownloadIcon,
  FileSpreadsheetIcon,
  Tick02Icon,
  Upload01Icon,
} from "@hugeicons/core-free-icons"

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
    const cols = line.split(",").map((part) => part.trim().replace(/^"|"$/g, ""))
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

      toast.success({
        heading: `Imported ${validRows.length} CSV ${validRows.length === 1 ? "row" : "rows"}`,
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
          <DialogTitle>Import catalog CSV</DialogTitle>
          <DialogDescription>
            Upload or paste CSV rows to create new products or update variants by SKU.
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          <div className="flex flex-col gap-6">
            {/* Upload & template strip */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-bg-secondary p-3.5">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-start">
                  <span className="text-body-small-medium text-text-primary">
                    Upload a CSV file
                  </span>
                  <span className="wrap-anywhere text-body-mini-regular text-text-secondary">
                    Columns: sku, name, name_km, variant_title, price, stock_qty, low_stock_threshold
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
                    type="button"
                    mode="ghost"
                    size="small"
                    iconStart={
                      <HugeiconsIcon
                        icon={FileSpreadsheetIcon}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    }
                    onClick={handleDownloadTemplate}
                  >
                    Template
                  </Button>
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    iconStart={
                      <HugeiconsIcon
                        icon={Upload01Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    }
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
                    className="text-body-small-medium text-text-primary select-none"
                  >
                    CSV rows
                  </label>
                  <div className="flex items-center gap-1">
                    {csvText.trim().length > 0 ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="small"
                        onClick={() => setCsvText("")}
                      >
                        Clear
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      mode="ghost"
                      size="small"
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
                  onChange={(event) => setCsvText(event.target.value)}
                  placeholder="sku,name,name_km,variant_title,price,stock_qty,low_stock_threshold"
                  contentClassName="font-mono text-body-mini-regular"
                />
              </div>
            </div>

            {/* Live dry-run preview */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Dry-run preview
                </span>
                {previewRows.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Tag className="border border-green-border bg-green-muted-fill text-body-mini-medium text-green-emphasis tabular-nums">
                      {validRows.length} valid
                    </Tag>
                    {errorRows.length > 0 ? (
                      <Tag className="border border-red-border bg-red-muted-fill text-body-mini-medium text-red-emphasis tabular-nums">
                        {errorRows.length}{" "}
                        {errorRows.length === 1 ? "error" : "errors"}
                      </Tag>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {previewRows.length === 0 ? (
                <div className="rounded-lg bg-bg-secondary px-4 py-6">
                  <EmptyState
                    size="inline"
                    icon="drop-files"
                    title="No rows to preview yet"
                    description="Choose a .csv file or paste rows above to validate SKUs, prices, and stock before importing."
                  />
                </div>
              ) : (
                <div className="overflow-hidden rounded-lg border border-border-gray">
                  <ScrollArea
                    viewportClassName="max-h-64 scroll-pt-9"
                    viewportLabel="CSV import preview"
                  >
                    <table className="w-full table-fixed border-collapse text-start">
                      <thead className="sticky top-0 z-10 bg-bg-secondary">
                        <tr className="border-b border-border-gray text-body-mini-medium text-text-secondary">
                          <th className="w-12 px-2.5 py-2 font-medium sm:px-3">
                            Row
                          </th>
                          <th className="hidden w-28 px-3 py-2 font-medium sm:table-cell">
                            SKU
                          </th>
                          <th className="w-auto px-2.5 py-2 font-medium sm:px-3">
                            Product & variant
                          </th>
                          <th className="w-20 px-2.5 py-2 text-end font-medium sm:w-24 sm:px-3">
                            Price
                          </th>
                          <th className="hidden w-16 px-3 py-2 text-end font-medium md:table-cell">
                            Stock
                          </th>
                          <th className="w-24 px-2.5 py-2 text-end font-medium sm:w-32 sm:px-3">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-gray text-body-mini-regular">
                        {previewRows.map((row) => {
                          const fullName = `${row.name || "—"} · ${row.variantTitle}`
                          return (
                            <tr key={`${row.rowNumber}-${row.sku}`}>
                              <td className="px-2.5 py-2 text-text-tertiary tabular-nums sm:px-3">
                                {row.rowNumber}
                              </td>
                              <td
                                title={row.sku || undefined}
                                className="hidden truncate px-3 py-2 font-mono text-text-primary sm:table-cell"
                              >
                                {row.sku || "—"}
                              </td>
                              <td
                                title={fullName}
                                className="min-w-0 px-2.5 py-2 text-text-primary sm:px-3"
                              >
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
                                    className="truncate font-mono text-body-micro-regular text-text-tertiary sm:hidden"
                                  >
                                    {row.sku}
                                  </div>
                                ) : null}
                              </td>
                              <td className="px-2.5 py-2 text-end text-text-primary tabular-nums sm:px-3">
                                {formatMoney(row.priceMinor, currency)}
                              </td>
                              <td className="hidden px-3 py-2 text-end text-text-primary tabular-nums md:table-cell">
                                {row.stockQty}
                              </td>
                              <td
                                title={row.error ?? "Valid"}
                                className="px-2.5 py-2 text-end sm:px-3"
                              >
                                {row.error ? (
                                  <Tag className="max-w-full border border-red-border bg-red-muted-fill text-body-micro-medium text-red-emphasis">
                                    <span className="truncate">{row.error}</span>
                                  </Tag>
                                ) : (
                                  <Tag className="border border-green-border bg-green-muted-fill text-body-micro-medium text-green-emphasis">
                                    Valid
                                  </Tag>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </ScrollArea>
                </div>
              )}
            </div>
          </div>
        </DialogBody>

        <DialogFooter divider>
          <Button
            type="button"
            mode="secondary"
            disabled={applying}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            mode="primary"
            iconStart={
              <HugeiconsIcon
                icon={Upload01Icon}
                strokeWidth={2}
                aria-hidden="true"
              />
            }
            loading={{ isLoading: applying }}
            disabled={!canEditCatalog || validRows.length === 0 || applying}
            onClick={() => void handleApplyValidRows()}
          >
            Import {validRows.length}{" "}
            {validRows.length === 1 ? "row" : "rows"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
    toast.success({
      heading: `Exported ${selectedRows.length} ${selectedRows.length === 1 ? "variant" : "variants"} to CSV`,
    })
    onOpenChange(false)
  }

  const handleDownloadTemplate = () => {
    downloadCsvFile(
      "hangbong-catalog-template.csv",
      currency === "KHR" ? SAMPLE_CSV_KHR : SAMPLE_CSV_USD
    )
    toast.success({ heading: "CSV template downloaded" })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
      >
        <DialogHeader divider>
          <DialogTitle>Export catalog CSV</DialogTitle>
          <DialogDescription>
            Download store variants with SKU, price, and current stock levels.
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          {rowsByScope.all.length === 0 ? (
            <div className="py-4">
              <EmptyState
                size="inline"
                icon="box"
                title="No products to export"
                description="Add products to your catalog first, or download a blank CSV template to prepare an import."
                action={
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    iconStart={
                      <HugeiconsIcon
                        icon={FileSpreadsheetIcon}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    }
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
                <span className="text-body-small-medium text-text-primary">
                  Products to include
                </span>
                <RadioGroup
                  value={scope}
                  onValueChange={(next) =>
                    setScope(next as ExportCatalogScope)
                  }
                  aria-label="Products to include in export"
                >
                  <RadioGroupItem value="all">
                    <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                      <span>All products</span>
                      <span className="shrink-0 text-body-mini-regular text-text-tertiary tabular-nums">
                        {rowsByScope.all.length}{" "}
                        {rowsByScope.all.length === 1 ? "variant" : "variants"}
                      </span>
                    </span>
                  </RadioGroupItem>
                  <RadioGroupItem
                    value="published"
                    disabled={rowsByScope.published.length === 0}
                  >
                    <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                      <span>Published only</span>
                      <span className="shrink-0 text-body-mini-regular text-text-tertiary tabular-nums">
                        {rowsByScope.published.length}{" "}
                        {rowsByScope.published.length === 1
                          ? "variant"
                          : "variants"}
                      </span>
                    </span>
                  </RadioGroupItem>
                  <RadioGroupItem
                    value="draft"
                    disabled={rowsByScope.draft.length === 0}
                  >
                    <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                      <span>Drafts only</span>
                      <span className="shrink-0 text-body-mini-regular text-text-tertiary tabular-nums">
                        {rowsByScope.draft.length}{" "}
                        {rowsByScope.draft.length === 1
                          ? "variant"
                          : "variants"}
                      </span>
                    </span>
                  </RadioGroupItem>
                </RadioGroup>
              </div>

              <dl className="grid grid-cols-1 gap-2 rounded-lg bg-bg-secondary p-3.5 text-body-mini-regular sm:grid-cols-2">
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

              <div className="flex flex-wrap items-center justify-between gap-2 text-body-mini-regular text-text-secondary">
                <span>Need an empty spreadsheet for importing?</span>
                <Button
                  type="button"
                  mode="ghost"
                  size="small"
                  iconStart={
                    <HugeiconsIcon
                      icon={FileSpreadsheetIcon}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  }
                  onClick={handleDownloadTemplate}
                >
                  Download template
                </Button>
              </div>
            </div>
          )}
        </DialogBody>

        <DialogFooter divider>
          <Button
            type="button"
            mode="secondary"
            onClick={() => onOpenChange(false)}
          >
            {rowsByScope.all.length === 0 ? "Close" : "Cancel"}
          </Button>
          {rowsByScope.all.length > 0 ? (
            <Button
              type="button"
              mode="primary"
              iconStart={
                <HugeiconsIcon
                  icon={DownloadIcon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
              disabled={selectedRows.length === 0}
              onClick={handleExportCsv}
            >
              Export {selectedRows.length}{" "}
              {selectedRows.length === 1 ? "variant" : "variants"}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

type BatchActionMode =
  | "price_pct_up"
  | "price_pct_down"
  | "price_set"
  | "stock_delta"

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
            Select variants and apply price or stock updates atomically.
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          {allRows.length === 0 ? (
            <div className="py-4">
              <EmptyState
                size="inline"
                icon="box"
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
                      className="w-max text-body-small-medium text-text-primary select-none"
                    >
                      Adjustment type
                    </label>
                    <Dropdown.Root>
                      <Dropdown.Trigger
                        id={adjustmentTypeId}
                        fullSizeAndButtonWithChevronToTheRight
                        mode="field"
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
                        : currency === "KHR" && actionMode === "price_set"
                          ? "100"
                          : "0.01"
                    }
                    value={valueInput}
                    onChange={(event) => setValueInput(event.target.value)}
                    inputClassName="font-mono tabular-nums"
                  />
                </div>

                {actionMode === "stock_delta" ? (
                  <Input
                    label="Audit note"
                    endLabel="Optional"
                    placeholder="Seasonal restock or recount"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                ) : null}
              </div>

              {/* Variant selector */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 sm:max-w-xs">
                    <SearchField
                      value={filter}
                      onChange={(event) => setFilter(event.target.value)}
                      placeholder="Filter variants by name or SKU"
                      clearLabel="Clear variant filter"
                    />
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-body-mini-regular text-text-secondary tabular-nums">
                      {selectedIds.length} of {allRows.length} selected
                    </span>
                    {selectedIds.length > 0 ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="small"
                        onClick={() => setSelectedIds([])}
                      >
                        Clear
                      </Button>
                    ) : null}
                  </div>
                </div>

                {filteredRows.length === 0 ? (
                  <div className="rounded-lg bg-bg-secondary px-4 py-8">
                    <EmptyState
                      size="inline"
                      icon="filter"
                      title="No matching variants"
                      description={`No variants match "${filter.trim()}".`}
                      action={
                        <Button
                          type="button"
                          mode="secondary"
                          size="small"
                          onClick={() => setFilter("")}
                        >
                          Clear filter
                        </Button>
                      }
                    />
                  </div>
                ) : (
                  <ScrollArea
                    className="rounded-lg border border-border-gray"
                    viewportClassName="max-h-72 scroll-pt-9"
                    viewportLabel="Batch edit variants list"
                  >
                    <table className="w-full table-fixed border-collapse text-start">
                      <thead className="sticky top-0 z-10 bg-bg-secondary">
                        <tr className="border-b border-border-gray text-body-mini-medium text-text-secondary">
                          <th className="w-10 px-2.5 py-2 font-medium sm:px-3">
                            <Checkbox
                              disablePadding
                              checked={allFilteredSelected}
                              aria-label={
                                allFilteredSelected
                                  ? "Clear visible selection"
                                  : "Select visible variants"
                              }
                              onCheckedChange={() =>
                                setSelectedIds(
                                  allFilteredSelected
                                    ? []
                                    : filteredRows.map(
                                        ({ variant }) => variant.id
                                      )
                                )
                              }
                            />
                          </th>
                          <th className="w-auto px-2.5 py-2 font-medium sm:px-3">
                            Product & variant
                          </th>
                          <th className="hidden w-28 px-3 py-2 font-medium sm:table-cell">
                            SKU
                          </th>
                          <th className="w-20 px-2.5 py-2 text-end font-medium sm:w-28 sm:px-3">
                            Current
                          </th>
                          <th className="w-20 px-2.5 py-2 text-end font-medium sm:w-28 sm:px-3">
                            Preview
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-gray text-body-mini-regular">
                        {filteredRows.map(({ product, variant }) => {
                          const isPicked = selectedIds.includes(variant.id)
                          const preview = computeNextMetric(product, variant)
                          const fullTitle = `${product.name} · ${variant.title}`
                          return (
                            <tr
                              key={variant.id}
                              className="transition-none hover:bg-brand-tint-subtle"
                            >
                              <td className="px-2.5 py-2 sm:px-3">
                                <Checkbox
                                  disablePadding
                                  checked={isPicked}
                                  aria-label={`Select ${product.name} ${variant.title}`}
                                  onCheckedChange={() =>
                                    toggleVariant(variant.id)
                                  }
                                />
                              </td>
                              <td
                                title={fullTitle}
                                className="min-w-0 px-2.5 py-2 text-text-primary sm:px-3"
                              >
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
                                    className="truncate font-mono text-body-micro-regular text-text-tertiary sm:hidden"
                                  >
                                    {variant.sku}
                                  </div>
                                ) : null}
                              </td>
                              <td
                                title={variant.sku}
                                className="hidden truncate px-3 py-2 font-mono text-text-secondary sm:table-cell"
                              >
                                {variant.sku}
                              </td>
                              <td className="px-2.5 py-2 text-end text-text-secondary tabular-nums sm:px-3">
                                {preview.currentLabel}
                              </td>
                              <td className="px-2.5 py-2 text-end font-medium text-text-primary tabular-nums sm:px-3">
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
                )}
              </div>
            </div>
          )}
        </DialogBody>

        <DialogFooter divider>
          <Button
            type="button"
            mode="secondary"
            disabled={applying}
            onClick={() => onOpenChange(false)}
          >
            {allRows.length === 0 ? "Close" : "Cancel"}
          </Button>
          {allRows.length > 0 ? (
            <Button
              type="button"
              mode="primary"
              iconStart={<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" />}
              loading={{ isLoading: applying }}
              disabled={selectedRows.length === 0 || !hasValidValue || applying}
              onClick={() => void handleApplyBatch()}
            >
              Apply to {selectedRows.length}{" "}
              {selectedRows.length === 1 ? "variant" : "variants"}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
