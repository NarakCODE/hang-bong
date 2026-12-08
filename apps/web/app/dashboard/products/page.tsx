"use client"

import * as React from "react"
import { LightboxImage } from "@/components/ui/image-lightbox"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { SlidersHorizontalIcon, UploadIcon } from "lucide-react"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { useDrawerStore } from "@workspace/ui/components/ui/drawer"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { LinearProgress } from "@workspace/ui/components/ui/progress-bar"
import { Pagination } from "@workspace/ui/components/ui/pagination"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Tabs } from "@workspace/ui/components/ui/tabs"
import {
  AdjustStockDialog,
  type StockAdjustTarget,
} from "@/components/dashboard/adjust-stock-dialog"
import {
  BatchEditDialog,
  BulkImportExportDialog,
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
import {
  mapApiProductToUi,
  mapStockAdjustmentLogToUi,
} from "@/lib/api/mappers"
import type { PageMeta, ProductStatusFilter } from "@/lib/api/schemas"
import { PRODUCT_STATUS_FILTERS } from "@/lib/api/schemas"
import {
  formatMoney,
  hasStorePermission,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import type {
  StockMovementRecord,
  StockMovementType,
} from "@/lib/static-mvp-helpers"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";

const STOCK_HISTORY_DRAWER_ID = "hangbong-stock-history"
const PAGE_SIZE_OPTIONS = [10, 25, 50] as const
const STOCK_HISTORY_PAGE_SIZE = 10
const SEARCH_DEBOUNCE_MS = 300
const SEARCH_MAX_LENGTH = 80

/**
 * Keeps the last loaded value visible while the next page/filter loads, so
 * paging does not flash a skeleton. Dropped when `scopeKey` (store) changes.
 */
function useHeldValue<T>(value: T | undefined, scopeKey: string) {
  const [held, setHeld] = React.useState<{ key: string; value: T } | null>(
    null
  )
  if (
    value !== undefined &&
    (held === null || held.key !== scopeKey || held.value !== value)
  ) {
    setHeld({ key: scopeKey, value })
  }
  if (value !== undefined) return value
  return held !== null && held.key === scopeKey ? held.value : undefined
}

function resolveTotalPages(meta: PageMeta | undefined, page: number): number {
  if (!meta) return 1
  if (meta.totalPages !== undefined) return Math.max(1, meta.totalPages)
  return meta.hasMore ? page + 1 : page
}

const MOVEMENT_TYPE_BADGE: Record<
  StockMovementType,
  { label: string; type: BadgeType }
> = {
  restock: { label: "Restock", type: "green" },
  transfer_in: { label: "Transfer in", type: "green" },
  refund_restock: { label: "Refund restock", type: "green" },
  pos_sale: { label: "POS sale", type: "blue" },
  sale: { label: "Order sale", type: "blue" },
  transfer_out: { label: "Transfer out", type: "cyan" },
  adjustment: { label: "Adjustment", type: "amber" },
  edit_delta: { label: "Order edit", type: "amber" },
}

function formatMovementTime(iso: string): string {
  const parsed = Date.parse(iso)
  if (Number.isNaN(parsed)) return iso
  return new Date(parsed).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function StockHistoryDrawerBody({
  lowStockAutoAlertEnabled = true,
  onLowStockAutoAlertChange,
}: {
  lowStockAutoAlertEnabled?: boolean
  onLowStockAutoAlertChange?: (enabled: boolean) => void
}) {
  const { catalogScope, currency, products } = useHangBong()
  const [localAlertEnabled, setLocalAlertEnabled] = React.useState(
    lowStockAutoAlertEnabled
  )
  const effectiveAlertEnabled = onLowStockAutoAlertChange
    ? lowStockAutoAlertEnabled
    : localAlertEnabled
  const handleAlertToggle =
    onLowStockAutoAlertChange ?? setLocalAlertEnabled
  const stockMovements: StockMovementRecord[] = []
  const storeId = catalogScope.storeId
  const [drawerTab, setDrawerTab] = React.useState<"movements" | "audit">(
    "movements"
  )
  const [pageState, setPageState] = React.useState({ storeId, page: 1 })
  const page = pageState.storeId === storeId ? pageState.page : 1

  const stockAlertCounts = React.useMemo(() => {
    let low = 0
    let out = 0
    for (const product of products) {
      for (const variant of product.variants) {
        const available = Math.max(0, variant.onHand - variant.reserved)
        if (available === 0) out += 1
        else if (available <= variant.lowStockThreshold) low += 1
      }
    }
    return { low, out }
  }, [products])

  const query = useStockHistory(
    storeId,
    { page, limit: STOCK_HISTORY_PAGE_SIZE },
    catalogScope
  )
  const result = useHeldValue(
    query.data,
    `${storeId}:${catalogScope.impersonationSessionId ?? ""}`
  )
  const entries = React.useMemo(
    () => (result?.data ?? []).map(mapStockAdjustmentLogToUi),
    [result]
  )
  const totalPages = resolveTotalPages(result?.meta, page)
  const switchingPage = query.loading && result !== undefined

  const loadedTotalPages = query.data?.meta.totalPages
  if (
    loadedTotalPages !== undefined &&
    page > Math.max(1, loadedTotalPages)
  ) {
    setPageState({ storeId, page: Math.max(1, loadedTotalPages) })
  }

  const goToPage = (next: number) =>
    setPageState({ storeId, page: Math.max(1, Math.min(totalPages, next)) })

  return (
    <div className="flex flex-col gap-4">
      {/* Automated low-stock alerts */}
      <div className="flex flex-col gap-2.5 rounded-xl bg-bg-secondary p-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-body-small-medium text-text-primary">
              Automated low-stock alerts
            </span>
            <span className="text-body-micro-regular text-text-secondary">
              Notify Telegram staff when available stock hits variant threshold.
            </span>
          </div>
          <Switch
            size="sm"
            checked={effectiveAlertEnabled}
            onCheckedChange={handleAlertToggle}
            aria-label="Automated low-stock alerts"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            title={`${stockAlertCounts.low} low stock`}
            type={stockAlertCounts.low > 0 ? "amber" : "gray"}
            size="micro"
          />
          <Badge
            title={`${stockAlertCounts.out} out of stock`}
            type={stockAlertCounts.out > 0 ? "red" : "gray"}
            size="micro"
          />
        </div>
      </div>

      <Tabs.Root
        value={drawerTab}
        onValueChange={(next) => {
          if (next === "movements" || next === "audit") setDrawerTab(next)
        }}
      >
        <Tabs.List className="border-b border-fill-quaternary">
          <Tabs.Trigger value="movements" className="h-9 tabular-nums">
            Movements & COGS ({stockMovements.length})
          </Tabs.Trigger>
          <Tabs.Trigger value="audit" className="h-9">
            Audit log
          </Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="movements" className="pt-3">
          {stockMovements.length === 0 ? (
            <p className="py-6 text-body-small-regular text-text-tertiary">
              No stock movements recorded yet.
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-border-gray">
              {stockMovements.map((mov) => {
                const typeMeta = MOVEMENT_TYPE_BADGE[mov.movementType]
                return (
                  <div
                    key={mov.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0"
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="truncate text-body-small-medium text-text-primary">
                        {mov.productName} · {mov.variantTitle}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          title={typeMeta.label}
                          type={typeMeta.type}
                          size="micro"
                        />
                        <span className="font-mono text-body-micro-regular text-text-secondary">
                          {mov.sku} · {mov.refLabel}
                        </span>
                      </div>
                      <span className="text-body-micro-regular text-text-tertiary">
                        {mov.note ? `${mov.note} · ` : ""}
                        {mov.actorName} · {formatMovementTime(mov.createdAt)}
                      </span>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <Badge
                        title={
                          mov.qtyDelta > 0
                            ? `+${mov.qtyDelta}`
                            : `${mov.qtyDelta}`
                        }
                        type={mov.qtyDelta > 0 ? "green" : "amber"}
                        size="small"
                      />
                      <span className="text-body-micro-regular text-text-secondary tabular-nums">
                        COGS {formatMoney(mov.unitCostMinor, currency)}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Tabs.Content>

        <Tabs.Content value="audit" className="flex flex-col gap-3 pt-3">
          <p className="text-body-mini-regular text-text-secondary">
            Every manual adjustment and order reservation recorded for this store.
          </p>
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
            <p className="py-6 text-body-small-regular text-text-tertiary">
              No stock adjustments recorded yet.
            </p>
          ) : (
            <>
              <div
                aria-busy={switchingPage}
                className={cn(
                  "flex flex-col divide-y divide-border-gray transition-opacity duration-150 ease-out motion-reduce:transition-none",
                  switchingPage && "opacity-60"
                )}
              >
                {entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-body-small-medium text-text-primary">
                        {entry.productName} · {entry.variantTitle}
                      </span>
                      <span className="text-body-mini-regular text-text-secondary">
                        {entry.reason}
                        {entry.note ? ` — ${entry.note}` : ""}
                      </span>
                      <span className="text-body-mini-regular text-text-tertiary">
                        {entry.actor} · {entry.createdAt}
                      </span>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <Badge
                        title={
                          entry.delta > 0 ? `+${entry.delta}` : `${entry.delta}`
                        }
                        type={entry.delta > 0 ? "green" : "amber"}
                        size="small"
                      />
                      <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                        {entry.resultingAvailable} avail
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {totalPages > 1 ? (
                result?.meta.total !== undefined ? (
                  <Pagination
                    page={page}
                    limit={result.meta.limit ?? STOCK_HISTORY_PAGE_SIZE}
                    offset={
                      (page - 1) * (result.meta.limit ?? STOCK_HISTORY_PAGE_SIZE)
                    }
                    totalItems={result.meta.total}
                    onPageChange={goToPage}
                    isLoading={switchingPage}
                    showPageIndicatorBetweenArrows
                    aria-label="Stock history pagination"
                    className="flex-wrap pt-2"
                  />
                ) : (
                  <Pagination
                    mode="cursor"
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
        </Tabs.Content>
      </Tabs.Root>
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
    postProductToChannel,
    isActionPending,
  } = useHangBong()
  const [lowStockAutoAlertEnabled, setLowStockAutoAlertEnabled] =
    React.useState(true)

  const [bulkImportOpen, setBulkImportOpen] = React.useState(false)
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

  const openHistoryDrawer = React.useCallback(() => {
    useDrawerStore.getState().openDrawer({
      id: STOCK_HISTORY_DRAWER_ID,
      placement: "right",
      width: 800,
      header: {
        title: "Stock audit history",
        showCloseButton: true,
      },
      content: (
        <StockHistoryDrawerBody
          lowStockAutoAlertEnabled={lowStockAutoAlertEnabled}
          onLowStockAutoAlertChange={setLowStockAutoAlertEnabled}
        />
      ),
      footer: {
        customRenderer: ({ closeDrawer }) => (
          <div className="flex justify-end gap-2 border-t border-fill-quaternary p-4">
            <Button mode="secondary" onClick={closeDrawer}>
              Close
            </Button>
          </div>
        ),
      },
    })
  }, [lowStockAutoAlertEnabled])

  React.useEffect(() => {
    return () => {
      useDrawerStore.getState().closeDrawer(STOCK_HISTORY_DRAWER_ID)
    }
  }, [])

  const [adjustTarget, setAdjustTarget] =
    React.useState<StockAdjustTarget | null>(null)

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
  const productPage = useHeldValue(
    productsQuery.data,
    `${catalogScope.storeId}:${catalogScope.impersonationSessionId ?? ""}`
  )
  const products = React.useMemo(
    () => (productPage?.data ?? []).map(mapApiProductToUi),
    [productPage]
  )
  const pageMeta = productPage?.meta
  const counts = pageMeta?.counts
  const totalPages = resolveTotalPages(pageMeta, currentPage)
  const matchingTotal = pageMeta?.total
  const switchingPage = productsQuery.loading && productPage !== undefined
  const isFiltered = q !== "" || statusFilter !== "all"

  const loadedTotalPages = productsQuery.data?.meta.totalPages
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
  const lowStockVariantCount = React.useMemo(() => {
    let count = 0
    for (const product of bulkCatalogProducts) {
      for (const variant of product.variants) {
        const available = Math.max(0, variant.onHand - variant.reserved)
        if (available <= variant.lowStockThreshold) count += 1
      }
    }
    return count
  }, [bulkCatalogProducts])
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

  const storeProductCount = counts?.all
  const quotaPct =
    storeProductCount === undefined || activeStore.maxProducts <= 0
      ? 0
      : Math.min(
          100,
          Math.round((storeProductCount / activeStore.maxProducts) * 100)
        )

  const openAdjustDialog = React.useCallback(
    (product: ProductRecord, variant: ProductVariant) => {
      setAdjustTarget({ product, variant })
    },
    []
  )

  const pageSizeSelector = (
    <Dropdown.Root>
      <Dropdown.Trigger
        buttonWithChevron
        size="small"
        aria-label="Products per page"
        className="min-w-24 justify-between tabular-nums"
      >
        {pageSize} / page
      </Dropdown.Trigger>
      <Dropdown.Content align="start" size={148}>
        <Dropdown.RadioGroup
          value={String(pageSize)}
          onValueChange={(next) => {
            const parsed = PAGE_SIZE_OPTIONS.find(
              (option) => String(option) === next
            )
            if (parsed) setPageSize(parsed)
          }}
        >
          {PAGE_SIZE_OPTIONS.map((option) => (
            <Dropdown.RadioItem
              key={option}
              value={String(option)}
              className="tabular-nums"
            >
              {option} per page
            </Dropdown.RadioItem>
          ))}
        </Dropdown.RadioGroup>
      </Dropdown.Content>
    </Dropdown.Root>
  )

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
              {locale === "km"
                ? "ផលិតផល និងស្តុក"
                : "Products & inventory"}
            </h1>
            {!canEditCatalog ? (
              <p className="text-body-small-regular text-text-secondary">
                Read-only catalog view for your role.
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              mode="secondary"
              size="small"
              iconStart={<UploadIcon aria-hidden="true" />}
              onClick={() => setBulkImportOpen(true)}
            >
              Import / export
            </Button>
            {canEditCatalog || canAdjustStock ? (
              <Button
                mode="secondary"
                size="small"
                iconStart={<SlidersHorizontalIcon aria-hidden="true" />}
                onClick={() => setBatchEditOpen(true)}
              >
                Batch edit
              </Button>
            ) : null}
            <Button
              mode="secondary"
              size="small"
              onClick={openHistoryDrawer}
            >
              Stock history
            </Button>
            {canEditCatalog ? (
              <Button
                mode="primary"
                size="small"
                href="/dashboard/products/new"
                iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
              >
                Add product
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 rounded-xl border border-border-gray bg-bg-primary p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-body-mini-medium">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-text-secondary">
                {activeStore.plan} plan catalog quota
              </span>
              {lowStockVariantCount > 0 ? (
                <Badge
                  title={`${lowStockVariantCount} low-stock ${lowStockAutoAlertEnabled ? "· alerts on" : "· alerts off"}`}
                  type="amber"
                  size="micro"
                />
              ) : null}
            </div>
            <span className="text-text-primary tabular-nums">
              <span className="inline-block min-w-[2ch] text-right tabular-nums">
                {storeProductCount ?? "–"}
              </span>{" "}
              / {activeStore.maxProducts} products
            </span>
          </div>
          <LinearProgress
            value={quotaPct}
            size="sm"
            aria-label="Product plan quota"
          />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full sm:max-w-sm">
            <SearchField
              value={search}
              onChange={(event) => {
                const next = event.target.value
                setSearch(next)
                if (next.trim() === "") setQ("")
              }}
              maxLength={SEARCH_MAX_LENGTH}
              placeholder="Search product or SKU"
              clearLabel="Clear product search"
            />
          </div>
          <Tabs.Root
            value={statusFilter}
            onValueChange={(next) => {
              const parsed = PRODUCT_STATUS_FILTERS.find(
                (option) => option === next
              )
              if (parsed) setStatusFilter(parsed)
            }}
          >
            <Tabs.List
              aria-label="Filter products by status"
              className="flex-wrap border-b border-fill-quaternary"
            >
              <Tabs.Trigger value="all" className="h-9 tabular-nums">
                All (
                <span className="inline-block min-w-[2ch] text-center tabular-nums">
                  {counts ? counts.all : "–"}
                </span>
                )
              </Tabs.Trigger>
              <Tabs.Trigger value="published" className="h-9 tabular-nums">
                Published (
                <span className="inline-block min-w-[2ch] text-center tabular-nums">
                  {counts ? counts.published : "–"}
                </span>
                )
              </Tabs.Trigger>
              <Tabs.Trigger value="draft" className="h-9 tabular-nums">
                Draft (
                <span className="inline-block min-w-[2ch] text-center tabular-nums">
                  {counts ? counts.draft : "–"}
                </span>
                )
              </Tabs.Trigger>
            </Tabs.List>
          </Tabs.Root>
        </div>

        {productsQuery.error && productPage !== undefined ? (
          <DashboardInlineError
            message={productsQuery.error.message}
            onRetry={() => void productsQuery.refresh()}
            retrying={productsQuery.refreshing || productsQuery.loading}
          />
        ) : null}

        {productsQuery.loading && productPage === undefined ? (
          <DashboardListSkeleton label="Loading products" rows={6} />
        ) : productsQuery.error && productPage === undefined ? (
          <DashboardQueryError
            title="Could not load products"
            message={productsQuery.error.message}
            onRetry={() => void productsQuery.refresh()}
            retrying={productsQuery.refreshing || productsQuery.loading}
          />
        ) : products.length === 0 ? (
              <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
                {isFiltered ? (
                  <EmptyState
                    size="section"
                    icon="search"
                    title="No matching products"
                    description="Try another search term or status filter."
                    action={
                      <Button mode="secondary" onClick={clearFilters}>
                        Clear filters
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    size="section"
                    icon="box"
                    title="No products yet"
                    description="Add your first product to populate your Telegram Mini App."
                    action={
                      canEditCatalog ? (
                        <Button mode="primary" href="/dashboard/products/new">
                          Add product
                        </Button>
                      ) : undefined
                    }
                  />
                )}
              </div>
            ) : (
              <>
                {/* Compact mobile inventory list (< sm) */}
                <div
                  key={`${paginationKey}:${currentPage}`}
                  aria-busy={switchingPage}
                  className={cn(
                    "divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary transition-opacity duration-150 ease-out motion-reduce:transition-none sm:hidden",
                    switchingPage && "opacity-60"
                  )}
                >
                  {pagedRows.map(({ product, variant }) => {
                    const available = Math.max(
                      0,
                      variant.onHand - variant.reserved
                    )
                    const isOut = available === 0
                    const isLow =
                      !isOut && available <= variant.lowStockThreshold
                    return (
                      <div
                        key={variant.id}
                        className="flex flex-col gap-2.5 p-3.5"
                      >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2.5">
                              {toSafeMediaUrl(product.imageUrl) ? (
                                <LightboxImage
                                  src={toSafeMediaUrl(product.imageUrl) ?? ""}
                                  alt={product.name}
                                  width={36}
                                  height={36}
                                  buttonClassName="size-9 shrink-0 rounded-md bg-bg-secondary ring-1 ring-inset ring-border"
                                  className="size-full object-cover"
                                />
                              ) : null}
                              <Link
                                href={`/dashboard/products/${product.id}`}
                                className="flex min-w-0 flex-col gap-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <span
                                  className={cn(
                                    "truncate text-body-small-medium text-text-primary hover:text-blue-emphasis",
                                    locale === "km" && "leading-relaxed"
                                  )}
                                >
                                  {locale === "km"
                                    ? product.nameKm
                                    : product.name}
                                </span>
                                <span className="truncate text-body-mini-regular text-text-tertiary">
                                  {variant.title} · {variant.sku}
                                </span>
                              </Link>
                            </div>
                            <span className="shrink-0 text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                              {formatMoney(variant.priceMinor, currency)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge
                                title={product.active ? "Published" : "Draft"}
                                type={product.active ? "green" : "gray"}
                                size="small"
                              />
                              <Badge
                                title={
                                  isOut
                                    ? "Out of stock"
                                    : isLow
                                      ? `${available} left`
                                      : `${available} available`
                                }
                                type={isOut ? "red" : isLow ? "amber" : "green"}
                                size="small"
                              />
                              <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                                {variant.onHand} on hand · {variant.reserved}{" "}
                                res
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
                            />
                          </div>
                        </div>
                      )
                    })}
                </div>

                {/* Desktop table (>= sm) */}
                <div
                  key={`${paginationKey}:${currentPage}`}
                  aria-busy={switchingPage}
                  className={cn(
                    "hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary transition-opacity duration-150 ease-out motion-reduce:transition-none sm:block",
                    switchingPage && "opacity-60"
                  )}
                >
                  <table className="w-full table-fixed border-collapse text-left">
                    <thead>
                      <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                        <th
                          className={cn(
                            "px-4 py-2.5 font-medium",
                            canAdjustStock || canEditCatalog
                              ? "w-[32%]"
                              : "w-[36%]"
                          )}
                        >
                          Product & variant
                        </th>
                        <th className="w-[12%] px-4 py-2.5 font-medium">
                          Status
                        </th>
                        <th
                          className={cn(
                            "hidden px-4 py-2.5 font-medium md:table-cell",
                            canAdjustStock || canEditCatalog
                              ? "w-[14%]"
                              : "w-[16%]"
                          )}
                        >
                          SKU
                        </th>
                        <th
                          className={cn(
                            "px-4 py-2.5 text-right font-medium",
                            canAdjustStock || canEditCatalog
                              ? "w-[11%]"
                              : "w-[13%]"
                          )}
                        >
                          Price
                        </th>
                        <th
                          className={cn(
                            "px-4 py-2.5 font-medium",
                            canAdjustStock || canEditCatalog
                              ? "w-[21%]"
                              : "w-[23%]"
                          )}
                        >
                          Available stock
                        </th>
                        {canAdjustStock || canEditCatalog ? (
                          <th className="w-[10%] px-4 py-2.5 text-right font-medium">
                            Actions
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-gray">
                      {pagedRows.map(({ product, variant }) => {
                        const available = Math.max(
                          0,
                          variant.onHand - variant.reserved
                        )
                        const isOut = available === 0
                        const isLow =
                          !isOut && available <= variant.lowStockThreshold
                        return (
                          <tr
                            key={variant.id}
                            className="transition-none hover:bg-control-hover/40"
                          >
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-3">
                                  {toSafeMediaUrl(product.imageUrl) ? (
                                    <LightboxImage
                                      src={
                                        toSafeMediaUrl(product.imageUrl) ?? ""
                                      }
                                      alt={product.name}
                                      width={36}
                                      height={36}
                                      buttonClassName="size-9 shrink-0 rounded-md bg-bg-secondary ring-1 ring-inset ring-border"
                                      className="size-full object-cover"
                                    />
                                  ) : null}
                                  <Link
                                    href={`/dashboard/products/${product.id}`}
                                    className="flex flex-col gap-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    <span
                                      className={cn(
                                        "text-body-small-medium text-text-primary hover:text-blue-emphasis",
                                        locale === "km" && "leading-relaxed"
                                      )}
                                    >
                                      {locale === "km"
                                        ? product.nameKm
                                        : product.name}
                                    </span>
                                    <span className="text-body-mini-regular text-text-tertiary">
                                      {variant.title}
                                    </span>
                                  </Link>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <Badge
                                  title={product.active ? "Published" : "Draft"}
                                  type={product.active ? "green" : "gray"}
                                  size="small"
                                />
                              </td>
                              <td className="hidden px-4 py-3 font-mono text-body-mini-regular whitespace-nowrap text-text-secondary md:table-cell">
                                {variant.sku}
                              </td>
                              <td className="px-4 py-3 text-right text-body-small-medium whitespace-nowrap text-text-primary tabular-nums">
                                {formatMoney(variant.priceMinor, currency)}
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge
                                    title={
                                      isOut
                                        ? "Out of stock"
                                        : isLow
                                          ? `${available} left`
                                          : `${available} available`
                                    }
                                    type={
                                      isOut ? "red" : isLow ? "amber" : "green"
                                    }
                                    size="small"
                                  />
                                  <span className="text-body-mini-regular whitespace-nowrap text-text-tertiary tabular-nums">
                                    {variant.onHand} on hand ·{" "}
                                    {variant.reserved} reserved
                                  </span>
                                </div>
                              </td>
                              {canAdjustStock || canEditCatalog ? (
                                <td className="px-4 py-3 text-right whitespace-nowrap">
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
                                  />
                                </td>
                              ) : null}
                            </tr>
                          )
                        })}
                    </tbody>
                  </table>
                </div>

                {matchingTotal !== undefined ? (
                  <Pagination
                    page={displayPage}
                    limit={displayLimit}
                    offset={(displayPage - 1) * displayLimit}
                    totalItems={matchingTotal}
                    onPageChange={goToPage}
                    isLoading={switchingPage}
                    showPageIndicatorBetweenArrows
                    aria-label="Products pagination"
                    className="flex-wrap"
                    leftContent={pageSizeSelector}
                  />
                ) : (
                  <Pagination
                    mode="cursor"
                    page={displayPage}
                    hasNextPage={Boolean(pageMeta?.hasMore)}
                    onPageChange={goToPage}
                    isLoading={switchingPage}
                    aria-label="Products pagination"
                    className="flex-wrap"
                    leftContent={pageSizeSelector}
                  />
                )}
              </>
            )}
      </div>

      <AdjustStockDialog
        target={adjustTarget}
        onClose={() => setAdjustTarget(null)}
        onConfirm={adjustStock}
      />

      <BulkImportExportDialog
        open={bulkImportOpen}
        onOpenChange={setBulkImportOpen}
        products={bulkCatalogProducts}
        categories={categories}
        currency={activeStore.currency}
        canEditCatalog={canEditCatalog}
        onImportComplete={() => void productsQuery.refresh()}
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
