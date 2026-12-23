"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  RiImageLine,
  RiAddLine,
  RiDownloadLine,
  RiPencilLine,
  RiTimeLine,
  RiUpload2Line,
} from "@remixicon/react"

import {
  Drawer,
  DrawerBody,
  DrawerHeader,
} from "@workspace/ui/components/base/drawer/drawer"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { cx } from "@workspace/ui/utils/cx"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  AdjustStockDialog,
  type StockAdjustTarget,
} from "@/components/dashboard/adjust-stock-dialog"
import {
  BatchEditDialog,
  ExportCatalogCsvDialog,
  ImportCatalogCsvDialog,
} from "@/components/dashboard/catalog-bulk-dialogs"
import {
  DashboardInlineError,
  DashboardInlineListSkeleton,
  DashboardListSkeleton,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ProductRowActions } from "@/components/dashboard/product-row-actions"
import { useProductPage, useStockHistory } from "@/hooks"
import { mapApiProductToUi, mapStockAdjustmentLogToUi } from "@/lib/api/mappers"
import type { PageMeta, ProductStatusFilter } from "@/lib/api/schemas"
import { PRODUCT_STATUS_FILTERS } from "@/lib/api/schemas"
import {
  formatMoney,
  hasStorePermission,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  DataTableCard,
  DataTableMessage,
  DataTableSearch,
  DataTableSkeleton,
} from "@/components/ui/data-table"
import { ListPagination } from "@/components/ui/list-pagination"
import { ButtonNextLink } from "@/components/ui/links"

const PAGE_SIZE_OPTIONS = [10, 25, 50] as const
const STATUS_FILTER_LABELS: Record<ProductStatusFilter, string> = {
  all: "All",
  published: "Published",
  draft: "Draft",
}
const STOCK_HISTORY_PAGE_SIZE = 10
const SEARCH_DEBOUNCE_MS = 300
const SEARCH_MAX_LENGTH = 80

function resolveTotalPages(meta: PageMeta | undefined, page: number): number {
  if (!meta) return 1
  if (meta.totalPages !== undefined) return Math.max(1, meta.totalPages)
  return meta.hasMore ? page + 1 : page
}

function ProductThumbnail({
  imageUrl,
  name,
}: {
  imageUrl?: string | null
  name: string
}) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)
  const safeSrc = toSafeMediaUrl(imageUrl)

  if (safeSrc && failedSrc !== safeSrc) {
    return (
      <LightboxImage
        src={safeSrc}
        alt={name}
        width={36}
        height={36}
        onError={() => setFailedSrc(safeSrc)}
        buttonClassName="size-9 shrink-0 rounded-md bg-background-secondary-default ring-1 ring-inset ring-border-button-default"
        className="size-full object-cover"
      />
    )
  }

  return (
    <span
      aria-hidden="true"
      className="text-icon-tertiary flex size-9 shrink-0 items-center justify-center rounded-md bg-background-secondary-default ring-1 ring-border-button-default ring-inset"
    >
      <RiImageLine className="size-4.5" />
    </span>
  )
}

function StockHistoryDrawerBody() {
  const { catalogScope } = useHangBong()
  const storeId = catalogScope.storeId
  const [pageState, setPageState] = React.useState({ storeId, page: 1 })
  const page = pageState.storeId === storeId ? pageState.page : 1

  const query = useStockHistory(
    storeId,
    { page, limit: STOCK_HISTORY_PAGE_SIZE },
    catalogScope
  )
  const result = query.data
  const entries = React.useMemo(
    () => (result?.data ?? []).map(mapStockAdjustmentLogToUi),
    [result]
  )
  const totalPages = resolveTotalPages(result?.meta, page)
  const switchingPage = query.isPlaceholderData

  const loadedTotalPages = query.isPlaceholderData
    ? undefined
    : query.data?.meta.totalPages
  if (loadedTotalPages !== undefined && page > Math.max(1, loadedTotalPages)) {
    setPageState({ storeId, page: Math.max(1, loadedTotalPages) })
  }

  const goToPage = (next: number) =>
    setPageState({ storeId, page: Math.max(1, Math.min(totalPages, next)) })

  return (
    <div className="flex flex-col gap-3">
      {query.error && result !== undefined ? (
        <DashboardInlineError
          message={query.error.message}
          onRetry={() => void query.refresh()}
          retrying={query.refreshing || query.loading}
        />
      ) : null}
      {query.loading && result === undefined ? (
        <DashboardInlineListSkeleton label="Loading stock history" rows={5} />
      ) : query.error && result === undefined ? (
        <DashboardQueryError
          title="Could not load stock history"
          message={query.error.message}
          onRetry={() => void query.refresh()}
          retrying={query.refreshing || query.loading}
        />
      ) : entries.length === 0 ? (
        <EmptyState
          figure="no-files"
          size="section"
          title="No stock adjustments yet"
          description="Restocks, recounts, and damaged-stock changes will appear here as your team updates inventory."
        />
      ) : (
        <>
          <div
            aria-busy={switchingPage}
            className={cx(
              "flex flex-col divide-y divide-separator-border transition-opacity duration-150 ease-out motion-reduce:transition-none",
              switchingPage && "opacity-60"
            )}
          >
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between gap-3 py-3 first:pt-0"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-body-medium text-text-primary">
                    {entry.productName} · {entry.variantTitle}
                  </span>
                  <span className="text-body-2-regular text-text-secondary">
                    {entry.reason}
                    {entry.note ? ` — ${entry.note}` : ""}
                  </span>
                  <span className="text-body-2-regular text-text-tertiary">
                    {entry.actor} · {entry.createdAt}
                  </span>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <Chip
                    variant="caption"
                    color={entry.delta > 0 ? "lime" : "yellow"}
                  >
                    {entry.delta > 0 ? `+${entry.delta}` : `${entry.delta}`}
                  </Chip>
                  <span className="text-body-2-regular text-text-tertiary tabular-nums">
                    {entry.resultingAvailable} avail
                  </span>
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 ? (
            result?.meta.total !== undefined ? (
              <ListPagination
                page={page}
                limit={result.meta.limit ?? STOCK_HISTORY_PAGE_SIZE}
                totalItems={result.meta.total}
                onPageChange={goToPage}
                isLoading={switchingPage}
                aria-label="Stock history pagination"
                className="flex-wrap pt-2"
              />
            ) : (
              <ListPagination
                page={page}
                hasNextPage={Boolean(result?.meta.hasMore)}
                onPageChange={goToPage}
                isLoading={switchingPage}
                aria-label="Stock history pagination"
                className="flex-wrap pt-2"
              />
            )
          ) : null}
        </>
      )}
    </div>
  )
}

export default function ProductsPage() {
  const router = useRouter()
  const {
    activeStore,
    role,
    locale,
    currency,
    products: storeProducts,
    categories,
    catalogScope,
    adjustStock,
    updateProduct,
    deleteProduct,
    postProductToChannel,
    isActionPending,
  } = useHangBong()

  const [importOpen, setImportOpen] = React.useState(false)
  const [exportOpen, setExportOpen] = React.useState(false)
  const [batchEditOpen, setBatchEditOpen] = React.useState(false)

  const [search, setSearch] = React.useState("")
  const [q, setQ] = React.useState("")
  const [statusFilter, setStatusFilter] =
    React.useState<ProductStatusFilter>("all")
  const [pageSize, setPageSize] =
    React.useState<(typeof PAGE_SIZE_OPTIONS)[number]>(10)
  const [pageState, setPageState] = React.useState({
    key: "",
    page: 1,
  })

  React.useEffect(() => {
    const next = search.trim().slice(0, SEARCH_MAX_LENGTH)
    const timer = window.setTimeout(() => setQ(next), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [search])

  const [historyOpen, setHistoryOpen] = React.useState(false)
  const [adjustTarget, setAdjustTarget] =
    React.useState<StockAdjustTarget | null>(null)
  const [deleteTarget, setDeleteTarget] = React.useState<ProductRecord | null>(
    null
  )
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const deletingRef = React.useRef(false)

  const canEditCatalog = hasStorePermission(role, "catalog:edit")
  const canAdjustStock = hasStorePermission(role, "inventory:adjust")

  // Search, status, page size, and store changes all start again at page 1.
  const paginationKey = `${catalogScope.storeId}:${statusFilter}:${q}:${pageSize}`
  const currentPage = pageState.key === paginationKey ? pageState.page : 1

  const productsQuery = useProductPage(
    catalogScope.storeId,
    { page: currentPage, limit: pageSize, q, status: statusFilter },
    catalogScope
  )
  const productPage = productsQuery.data
  const products = React.useMemo(
    () => (productPage?.data ?? []).map(mapApiProductToUi),
    [productPage]
  )
  const pageMeta = productPage?.meta
  const counts = pageMeta?.counts
  const totalPages = resolveTotalPages(pageMeta, currentPage)
  const matchingTotal = pageMeta?.total
  const switchingPage = productsQuery.isPlaceholderData
  const isFiltered = q !== "" || statusFilter !== "all"

  const loadedTotalPages = productsQuery.isPlaceholderData
    ? undefined
    : productsQuery.data?.meta.totalPages
  if (
    loadedTotalPages !== undefined &&
    currentPage > Math.max(1, loadedTotalPages)
  ) {
    setPageState({ key: paginationKey, page: Math.max(1, loadedTotalPages) })
  }

  const pagedRows = React.useMemo(
    () =>
      products.flatMap((product) =>
        product.variants.map((variant) => ({ product, variant }))
      ),
    [products]
  )
  const bulkCatalogProducts = React.useMemo(() => {
    const byId = new Map<string, ProductRecord>()
    for (const product of storeProducts) byId.set(product.id, product)
    for (const product of products) byId.set(product.id, product)
    return [...byId.values()]
  }, [products, storeProducts])
  const displayPage = pageMeta?.page ?? currentPage
  const displayLimit = pageMeta?.limit ?? pageSize

  const goToPage = React.useCallback(
    (nextPage: number) => {
      setPageState({
        key: paginationKey,
        page: Math.max(1, Math.min(totalPages, nextPage)),
      })
    },
    [paginationKey, totalPages]
  )

  const clearFilters = () => {
    setSearch("")
    setQ("")
    setStatusFilter("all")
  }

  const handleTogglePublish = (product: ProductRecord) => {
    void updateProduct(product.id, { active: !product.active })
  }

  const openAdjustDialog = React.useCallback(
    (product: ProductRecord, variant: ProductVariant) => {
      setAdjustTarget({ product, variant })
    },
    []
  )

  const openDeleteDialog = React.useCallback((product: ProductRecord) => {
    setDeleteTarget(product)
    setDeleteConfirmOpen(true)
  }, [])

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deletingRef.current) return
    deletingRef.current = true
    setDeleting(true)
    try {
      const ok = await deleteProduct(deleteTarget.id)
      if (ok) {
        setDeleteConfirmOpen(false)
      }
    } finally {
      deletingRef.current = false
      setDeleting(false)
    }
  }

  const pageSizeSelector = (
    <Select
      aria-label="Products per page"
      className="min-w-24 justify-between tabular-nums"
      selectedKey={String(pageSize)}
      onSelectionChange={(key) => {
        const next = String(key)
        const parsed = PAGE_SIZE_OPTIONS.find(
          (option) => String(option) === next
        )
        if (parsed) setPageSize(parsed)
      }}
    >
      {PAGE_SIZE_OPTIONS.map((option) => (
        <SelectItem id={String(option)} key={option}>
          {option} per page
        </SelectItem>
      ))}
    </Select>
  )

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-4 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-0.5">
            <h1
              className={cx(
                "text-title-1-medium text-text-primary",
                locale === "km" && "leading-relaxed"
              )}
            >
              {locale === "km" ? "ផលិតផល និងស្តុក" : "Products & inventory"}
            </h1>
            {!canEditCatalog ? (
              <p className="text-body-regular text-text-secondary">
                Read-only catalog view for your role.
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canEditCatalog ? (
              <Button
                variant="secondary"
                size="small"
                leadingIcon={RiUpload2Line}
                onClick={() => setImportOpen(true)}
              >
                Import
              </Button>
            ) : null}
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiDownloadLine}
              onClick={() => setExportOpen(true)}
            >
              Export
            </Button>
            {canEditCatalog || canAdjustStock ? (
              <Button
                variant="secondary"
                size="small"
                leadingIcon={RiPencilLine}
                onClick={() => setBatchEditOpen(true)}
              >
                Batch edit
              </Button>
            ) : null}
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiTimeLine}
              onClick={() => setHistoryOpen(true)}
            >
              Stock history
            </Button>
            {canEditCatalog ? (
              <ButtonNextLink
                size="small"
                leadingIcon={RiAddLine}
                href="/dashboard/products/new"
              >
                Add product
              </ButtonNextLink>
            ) : null}
          </div>
        </div>

        {productsQuery.error && productPage !== undefined ? (
          <DashboardInlineError
            message={productsQuery.error.message}
            onRetry={() => void productsQuery.refresh()}
            retrying={productsQuery.refreshing || productsQuery.loading}
          />
        ) : null}

        <DataTableCard
          label="Total results"
          count={
            matchingTotal !== undefined
              ? `${matchingTotal} ${matchingTotal === 1 ? "product" : "products"}`
              : `${products.length} on this page`
          }
          countLoading={productsQuery.loading && productPage === undefined}
          isBusy={switchingPage}
          filters={
            <Select
              aria-label="Filter products by status"
              className="min-w-36 justify-between tabular-nums"
              selectedKey={statusFilter}
              onSelectionChange={(key) => {
                const next = String(key)
                const parsed = PRODUCT_STATUS_FILTERS.find(
                  (option) => option === next
                )
                if (parsed) setStatusFilter(parsed)
              }}
            >
              {PRODUCT_STATUS_FILTERS.map((option) => (
                <SelectItem id={option} key={option}>
                  <span className="inline-flex items-center gap-1.5">
                    <span>{STATUS_FILTER_LABELS[option]}</span>
                    <span className="min-w-[2ch] text-body-2-regular text-text-tertiary tabular-nums">
                      {counts ? counts[option] : "–"}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </Select>
          }
          search={
            <DataTableSearch
              value={search}
              maxLength={SEARCH_MAX_LENGTH}
              placeholder="Search product or SKU"
              clearLabel="Clear product search"
              onChange={(value) => {
                const next = value
                setSearch(next)
                if (next.trim() === "") setQ("")
              }}
            />
          }
          footer={
            products.length > 0 ? (
              matchingTotal !== undefined ? (
                <ListPagination
                  page={displayPage}
                  limit={displayLimit}
                  totalItems={matchingTotal}
                  onPageChange={goToPage}
                  isLoading={switchingPage}
                  aria-label="Products pagination"
                  className="flex-wrap"
                  leftContent={pageSizeSelector}
                />
              ) : (
                <ListPagination
                  page={displayPage}
                  hasNextPage={Boolean(pageMeta?.hasMore)}
                  onPageChange={goToPage}
                  isLoading={switchingPage}
                  aria-label="Products pagination"
                  className="flex-wrap"
                  leftContent={pageSizeSelector}
                />
              )
            ) : undefined
          }
        >
          {productsQuery.loading && productPage === undefined ? (
            <DataTableSkeleton label="Loading products" columns={6} />
          ) : productsQuery.error && productPage === undefined ? (
            <DashboardQueryError
              title="Could not load products"
              message={productsQuery.error.message}
              onRetry={() => void productsQuery.refresh()}
              retrying={productsQuery.refreshing || productsQuery.loading}
              framed={false}
            />
          ) : products.length === 0 ? (
            <DataTableMessage>
              {isFiltered ? (
                <EmptyState
                  figure="no-results"
                  size="section"
                  title="No matching products"
                  description="Try another search term or status filter."
                  actions={
                    <Button
                      variant="secondary"
                      size="small"
                      onClick={clearFilters}
                    >
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  figure="no-files"
                  size="section"
                  title="No products yet"
                  description="Add your first product to populate your Telegram Mini App."
                  actions={
                    canEditCatalog ? (
                      <ButtonNextLink
                        size="small"
                        href="/dashboard/products/new"
                      >
                        Add product
                      </ButtonNextLink>
                    ) : undefined
                  }
                />
              )}
            </DataTableMessage>
          ) : (
            <>
              {/* Compact mobile inventory list (< sm) */}
              <div
                key={`cards:${paginationKey}:${currentPage}`}
                aria-busy={switchingPage}
                className={cx(
                  "divide-y divide-separator-border border-t border-separator-border transition-opacity duration-150 ease-out motion-reduce:transition-none sm:hidden",
                  switchingPage && "opacity-60"
                )}
              >
                {pagedRows.map(({ product, variant }) => {
                  const available = Math.max(
                    0,
                    variant.onHand - variant.reserved
                  )
                  const isOut = available === 0
                  const isLow = !isOut && available <= variant.lowStockThreshold
                  return (
                    <div
                      key={variant.id}
                      className="flex flex-col gap-2.5 px-3 py-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <ProductThumbnail
                            imageUrl={product.imageUrl}
                            name={product.name}
                          />
                          <Link
                            href={`/dashboard/products/${product.id}`}
                            className="flex min-w-0 flex-col gap-0.5 text-left focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                          >
                            <span
                              className={cx(
                                "truncate text-body-medium text-text-primary hover:text-accent-600",
                                locale === "km" && "leading-relaxed"
                              )}
                            >
                              {locale === "km" ? product.nameKm : product.name}
                            </span>
                            <span className="truncate text-body-2-regular text-text-tertiary">
                              {variant.title} · {variant.sku}
                            </span>
                          </Link>
                        </div>
                        <span className="shrink-0 text-body-medium whitespace-nowrap text-text-primary tabular-nums">
                          {formatMoney(variant.priceMinor, currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Chip
                            variant="caption"
                            color={product.active ? "lime" : "soft"}
                          >
                            {product.active ? "Published" : "Draft"}
                          </Chip>
                          <span
                            className={cx(
                              "text-body-2-medium tabular-nums",
                              isOut
                                ? "text-text-error-primary"
                                : isLow
                                  ? "text-status-yellow-text"
                                  : "text-text-secondary"
                            )}
                          >
                            {isOut
                              ? "Out of stock"
                              : isLow
                                ? `${available} left`
                                : `${available} in stock`}
                          </span>
                          <span className="text-body-2-regular text-text-tertiary tabular-nums">
                            · {variant.onHand} on hand · {variant.reserved} res
                          </span>
                        </div>
                        <ProductRowActions
                          product={product}
                          variant={variant}
                          botUsername={activeStore.botUsername}
                          botConnected={activeStore.botConnected}
                          telegramChannelId={activeStore.telegramChannelId}
                          canEditCatalog={canEditCatalog}
                          canAdjustStock={canAdjustStock}
                          isTogglingPublish={isActionPending(
                            `product:${product.id}`
                          )}
                          onEdit={(id) =>
                            router.push(`/dashboard/products/${id}`)
                          }
                          onAdjustStock={openAdjustDialog}
                          onTogglePublish={handleTogglePublish}
                          onPostToChannel={postProductToChannel}
                          onDelete={openDeleteDialog}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Desktop table (>= sm) */}
              <div
                key={`table:${paginationKey}:${currentPage}`}
                aria-busy={switchingPage}
                className={cx(
                  "hidden transition-opacity duration-150 ease-out motion-reduce:transition-none sm:block",
                  switchingPage && "opacity-60"
                )}
              >
                <Table
                  aria-label="Products table"
                  className="w-full table-fixed"
                >
                  <TableHeader>
                    <TableColumn
                      isRowHeader
                      className={cx(
                        "",
                        canAdjustStock || canEditCatalog ? "w-[28%]" : "w-[31%]"
                      )}
                    >
                      Product & variant
                    </TableColumn>
                    <TableColumn
                      className={cx(
                        "",
                        canAdjustStock || canEditCatalog ? "w-[11%]" : "w-[12%]"
                      )}
                    >
                      Status
                    </TableColumn>
                    <TableColumn
                      className={cx(
                        "hidden md:table-cell",
                        canAdjustStock || canEditCatalog ? "w-[12%]" : "w-[14%]"
                      )}
                    >
                      SKU
                    </TableColumn>
                    <TableColumn
                      className={cx(
                        "text-end",
                        canAdjustStock || canEditCatalog ? "w-[10%]" : "w-[11%]"
                      )}
                    >
                      Price
                    </TableColumn>
                    <TableColumn
                      className={cx(
                        "",
                        canAdjustStock || canEditCatalog ? "w-[18%]" : "w-[20%]"
                      )}
                    >
                      Available stock
                    </TableColumn>
                    <TableColumn className="w-[12%] text-end">
                      Stock amount
                    </TableColumn>
                    {canAdjustStock || canEditCatalog ? (
                      <TableColumn className="w-[9%] text-end">
                        Actions
                      </TableColumn>
                    ) : null}
                  </TableHeader>
                  <TableBody>
                    {pagedRows.map(({ product, variant }) => {
                      const available = Math.max(
                        0,
                        variant.onHand - variant.reserved
                      )
                      const isOut = available === 0
                      const isLow =
                        !isOut && available <= variant.lowStockThreshold
                      return (
                        <TableRow
                          key={variant.id}
                          id={variant.id}
                          className="cursor-pointer hover:bg-background-secondary-default"
                        >
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <ProductThumbnail
                                imageUrl={product.imageUrl}
                                name={product.name}
                              />
                              <Link
                                href={`/dashboard/products/${product.id}`}
                                className="flex flex-col gap-0.5 text-left focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                              >
                                <span
                                  className={cx(
                                    "text-body-medium text-text-primary hover:text-accent-600",
                                    locale === "km" && "leading-relaxed"
                                  )}
                                >
                                  {locale === "km"
                                    ? product.nameKm
                                    : product.name}
                                </span>
                                <span className="text-body-2-regular text-text-tertiary">
                                  {variant.title}
                                </span>
                              </Link>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Chip
                              variant="bold"
                              color={product.active ? "lime" : "soft"}
                            >
                              {product.active ? "Published" : "Draft"}
                            </Chip>
                          </TableCell>
                          <TableCell className="hidden whitespace-nowrap md:table-cell">
                            {variant.sku}
                          </TableCell>
                          <TableCell className="text-end whitespace-nowrap">
                            <Chip
                              variant="subtle"
                              color="gray"
                              className="tabular-nums"
                            >
                              {formatMoney(variant.priceMinor, currency)}
                            </Chip>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col gap-0.5">
                              <span
                                className={cx(
                                  "text-body-medium",
                                  isOut
                                    ? "text-text-error-primary"
                                    : isLow
                                      ? "text-status-yellow-text"
                                      : "text-text-primary"
                                )}
                              >
                                {isOut
                                  ? "Out of stock"
                                  : isLow
                                    ? "Low stock"
                                    : "In stock"}
                              </span>
                              <span className="text-body-2-regular wrap-anywhere text-text-tertiary tabular-nums">
                                {variant.onHand} on hand · {variant.reserved}{" "}
                                reserved
                              </span>
                            </div>
                          </TableCell>
                          <TableCell
                            className={cx(
                              "text-end whitespace-nowrap tabular-nums",
                              isOut
                                ? ""
                                : isLow
                                  ? "text-status-yellow-text"
                                  : ""
                            )}
                          >
                            {available}
                          </TableCell>
                          {canAdjustStock || canEditCatalog ? (
                            <TableCell className="text-end whitespace-nowrap">
                              <ProductRowActions
                                product={product}
                                variant={variant}
                                botUsername={activeStore.botUsername}
                                botConnected={activeStore.botConnected}
                                telegramChannelId={
                                  activeStore.telegramChannelId
                                }
                                canEditCatalog={canEditCatalog}
                                canAdjustStock={canAdjustStock}
                                isTogglingPublish={isActionPending(
                                  `product:${product.id}`
                                )}
                                onEdit={(id) =>
                                  router.push(`/dashboard/products/${id}`)
                                }
                                onAdjustStock={openAdjustDialog}
                                onTogglePublish={handleTogglePublish}
                                onPostToChannel={postProductToChannel}
                                onDelete={openDeleteDialog}
                              />
                            </TableCell>
                          ) : null}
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

      <Drawer size="lg" isOpen={historyOpen} onOpenChange={setHistoryOpen}>
        <DrawerHeader
          title="Stock audit history"
          description="Every manual adjustment and order reservation recorded for this store."
        />
        <DrawerBody>
          <StockHistoryDrawerBody />
        </DrawerBody>
      </Drawer>

      <AdjustStockDialog
        target={adjustTarget}
        onClose={() => setAdjustTarget(null)}
        onConfirm={adjustStock}
      />

      <ConfirmModal
        variant="danger"
        isOpen={deleteConfirmOpen && deleteTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!deletingRef.current) setDeleteConfirmOpen(nextOpen)
        }}
        title="Delete this product?"
        description={
          deleteTarget
            ? `“${deleteTarget.name}” will be removed from your active catalog. Products with past orders will be archived and hidden from your storefront.`
            : ""
        }
        confirmLabel="Delete product"
        isLoading={deleting}
        onConfirm={() => void handleConfirmDelete()}
      />

      <ImportCatalogCsvDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        products={bulkCatalogProducts}
        categories={categories}
        currency={activeStore.currency}
        canEditCatalog={canEditCatalog}
        onImportComplete={() => void productsQuery.refresh()}
      />

      <ExportCatalogCsvDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        products={bulkCatalogProducts}
        currency={activeStore.currency}
      />

      <BatchEditDialog
        open={batchEditOpen}
        onOpenChange={setBatchEditOpen}
        products={bulkCatalogProducts}
        currency={activeStore.currency}
        canEditCatalog={canEditCatalog}
        canAdjustStock={canAdjustStock}
        onBatchComplete={() => void productsQuery.refresh()}
      />
    </>
  )
}
