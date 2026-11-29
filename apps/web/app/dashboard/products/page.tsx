"use client"

import * as React from "react"
import Image from "next/image"
import { PackageIcon, PlusIcon } from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { useDrawerStore } from "@workspace/ui/components/ui/drawer"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { LinearProgress } from "@workspace/ui/components/ui/progress-bar"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import {
  SegmentedToggleGroup,
  SegmentedToggleGroupItem,
} from "@workspace/ui/components/ui/segmented-tabs"
import { AddProductDialog } from "@/components/dashboard/add-product-dialog"
import {
  AdjustStockDialog,
  type StockAdjustTarget,
} from "@/components/dashboard/adjust-stock-dialog"
import {
  DashboardInlineError,
  DashboardInlineListSkeleton,
  DashboardListSkeleton,
  DashboardQueryError,
} from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ProductDetailsDrawer } from "@/components/dashboard/product-details-drawer"
import { ProductRowActions } from "@/components/dashboard/product-row-actions"
import {
  formatMoney,
  hasStorePermission,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"

const STOCK_HISTORY_DRAWER_ID = "hangbong-stock-history"

function StockHistoryDrawerBody() {
  const { stockHistory, stockHistoryStatus } = useHangBong()

  return (
    <div className="flex flex-col gap-3">
      <p className="text-body-mini-regular text-text-secondary">
        Every manual adjustment and order reservation recorded for this store.
      </p>
      {stockHistoryStatus.loading ? (
        <DashboardInlineListSkeleton label="Loading stock history" rows={5} />
      ) : stockHistoryStatus.error && stockHistory.length === 0 ? (
        <DashboardQueryError
          title="Could not load stock history"
          message={stockHistoryStatus.error}
          onRetry={() => void stockHistoryStatus.retry()}
          retrying={stockHistoryStatus.refreshing}
        />
      ) : stockHistory.length === 0 ? (
        <p className="py-6 text-body-small-regular text-text-tertiary">
          No stock adjustments recorded yet.
        </p>
      ) : (
        <div className="flex flex-col divide-y divide-border-gray">
          {stockHistory.map((entry) => (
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
      )}
    </div>
  )
}

export default function ProductsPage() {
  const {
    activeStore,
    role,
    locale,
    currency,
    products,
    productsStatus,
    categories,
    adjustStock,
    addProduct,
    updateProduct,
    postProductToChannel,
    addCategory,
    isActionPending,
  } = useHangBong()

  const [search, setSearch] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "published" | "draft"
  >("all")

  const openHistoryDrawer = React.useCallback(() => {
    useDrawerStore.getState().openDrawer({
      id: STOCK_HISTORY_DRAWER_ID,
      placement: "right",
      width: 440,
      header: {
        title: "Stock audit history",
        showCloseButton: true,
      },
      content: <StockHistoryDrawerBody />,
    })
  }, [])

  React.useEffect(() => {
    return () => {
      useDrawerStore.getState().closeDrawer(STOCK_HISTORY_DRAWER_ID)
    }
  }, [])

  // Product details drawer state
  const [selectedProductId, setSelectedProductId] = React.useState<
    string | null
  >(null)
  const selectedProduct = React.useMemo(
    () =>
      selectedProductId
        ? (products.find((item) => item.id === selectedProductId) ?? null)
        : null,
    [products, selectedProductId]
  )

  const [adjustTarget, setAdjustTarget] =
    React.useState<StockAdjustTarget | null>(null)
  const [addProductOpen, setAddProductOpen] = React.useState(false)

  const canEditCatalog = hasStorePermission(role, "catalog:edit")
  const canAdjustStock = hasStorePermission(role, "inventory:adjust")

  const sortedCategories = React.useMemo(
    () => [...categories].sort((a, b) => a.order - b.order),
    [categories]
  )

  const filteredProducts = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((product) => {
      if (statusFilter === "published" && !product.active) return false
      if (statusFilter === "draft" && product.active) return false
      if (!q) return true
      return (
        product.name.toLowerCase().includes(q) ||
        product.nameKm.toLowerCase().includes(q) ||
        product.variants.some((v) => v.sku.toLowerCase().includes(q))
      )
    })
  }, [products, search, statusFilter])

  const publishedCount = React.useMemo(
    () => products.filter((p) => p.active).length,
    [products]
  )
  const draftCount = products.length - publishedCount

  const handleTogglePublish = (product: ProductRecord) => {
    void updateProduct(product.id, { active: !product.active })
  }

  const quotaPct = Math.min(
    100,
    Math.round((products.length / activeStore.maxProducts) * 100)
  )

  const openAdjustDialog = React.useCallback(
    (product: ProductRecord, variant: ProductVariant) => {
      setAdjustTarget({ product, variant })
    },
    []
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
          <div className="flex items-center gap-2">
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
                iconStart={<PlusIcon aria-hidden="true" />}
                onClick={() => setAddProductOpen(true)}
              >
                Add product
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 rounded-xl border border-border-gray bg-bg-primary p-3.5">
          <div className="flex items-center justify-between text-body-mini-medium">
            <span className="text-text-secondary">
              {activeStore.plan} plan catalog quota
            </span>
            <span className="text-text-primary tabular-nums">
              {products.length} / {activeStore.maxProducts} products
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
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search product or SKU"
              clearLabel="Clear product search"
            />
          </div>
          <SegmentedToggleGroup
            value={statusFilter}
            onValueChange={(next) =>
              setStatusFilter(next as "all" | "published" | "draft")
            }
          >
            <SegmentedToggleGroupItem value="all">
              All ({products.length})
            </SegmentedToggleGroupItem>
            <SegmentedToggleGroupItem value="published">
              Published ({publishedCount})
            </SegmentedToggleGroupItem>
            <SegmentedToggleGroupItem value="draft">
              Draft ({draftCount})
            </SegmentedToggleGroupItem>
          </SegmentedToggleGroup>
        </div>

        {productsStatus.error && products.length > 0 ? (
          <DashboardInlineError
            message={productsStatus.error}
            onRetry={() => void productsStatus.retry()}
            retrying={productsStatus.refreshing}
          />
        ) : null}

        {productsStatus.loading ? (
          <DashboardListSkeleton label="Loading products" rows={6} />
        ) : productsStatus.error && products.length === 0 ? (
          <DashboardQueryError
            title="Could not load products"
            message={productsStatus.error}
            onRetry={() => void productsStatus.retry()}
            retrying={productsStatus.refreshing}
          />
        ) : filteredProducts.length === 0 ? (
              <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
                <EmptyState
                  size="section"
                  icon={<PackageIcon aria-hidden="true" />}
                  title="No products found"
                  description="Clear your search or add your first product to populate your Telegram Mini App."
                  action={
                    canEditCatalog ? (
                      <Button
                        mode="primary"
                        onClick={() => setAddProductOpen(true)}
                      >
                        Add product
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <>
                {/* Compact mobile inventory list (< sm) */}
                <div className="divide-y divide-border-gray overflow-hidden rounded-xl border border-border-gray bg-bg-primary sm:hidden">
                  {filteredProducts.flatMap((product) =>
                    product.variants.map((variant) => {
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
                          <div className="flex items-baseline justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedProductId(product.id)}
                              className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left"
                            >
                              {toSafeMediaUrl(product.imageUrl) ? (
                                <Image
                                  src={toSafeMediaUrl(product.imageUrl) ?? ""}
                                  alt={product.name}
                                  width={36}
                                  height={36}
                                  unoptimized
                                  className="size-9 shrink-0 rounded-md bg-bg-secondary object-cover ring-1 ring-inset ring-border"
                                />
                              ) : null}
                              <div className="flex min-w-0 flex-col gap-0.5">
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
                              </div>
                            </button>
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
                              onEdit={setSelectedProductId}
                              onAdjustStock={openAdjustDialog}
                              onTogglePublish={handleTogglePublish}
                              onPostToChannel={postProductToChannel}
                            />
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>

                {/* Desktop table (>= sm) */}
                <div className="hidden overflow-x-auto rounded-xl border border-border-gray bg-bg-primary sm:block">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-border-gray bg-bg-secondary/60 text-body-mini-medium text-text-secondary">
                        <th className="px-4 py-2.5 font-medium">
                          Product & variant
                        </th>
                        <th className="px-4 py-2.5 font-medium">Status</th>
                        <th className="hidden px-4 py-2.5 font-medium md:table-cell">
                          SKU
                        </th>
                        <th className="px-4 py-2.5 text-right font-medium">
                          Price
                        </th>
                        <th className="px-4 py-2.5 font-medium">
                          Available stock
                        </th>
                        {canAdjustStock || canEditCatalog ? (
                          <th className="px-4 py-2.5 text-right font-medium">
                            Actions
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-gray">
                      {filteredProducts.flatMap((product) =>
                        product.variants.map((variant) => {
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
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedProductId(product.id)
                                  }
                                  className="flex cursor-pointer items-center gap-3 text-left"
                                >
                                  {toSafeMediaUrl(product.imageUrl) ? (
                                    <Image
                                      src={
                                        toSafeMediaUrl(product.imageUrl) ?? ""
                                      }
                                      alt={product.name}
                                      width={36}
                                      height={36}
                                      unoptimized
                                      className="size-9 shrink-0 rounded-md bg-bg-secondary object-cover ring-1 ring-inset ring-border"
                                    />
                                  ) : null}
                                  <div className="flex flex-col gap-0.5">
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
                                  </div>
                                </button>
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
                                    onEdit={setSelectedProductId}
                                    onAdjustStock={openAdjustDialog}
                                    onTogglePublish={handleTogglePublish}
                                    onPostToChannel={postProductToChannel}
                                  />
                                </td>
                              ) : null}
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {productsStatus.hasMore ? (
                  <div className="flex justify-center pt-1">
                    <Button
                      type="button"
                      mode="secondary"
                      size="small"
                      loading={{ isLoading: productsStatus.loadingMore }}
                      onClick={() => void productsStatus.loadMore()}
                    >
                      Load more products
                    </Button>
                  </div>
                ) : null}
              </>
            )}
      </div>

      <AdjustStockDialog
        target={adjustTarget}
        onClose={() => setAdjustTarget(null)}
        onConfirm={adjustStock}
      />

      <AddProductDialog
        open={addProductOpen}
        onOpenChange={setAddProductOpen}
        storeId={activeStore.id}
        botConnected={activeStore.botConnected}
        telegramChannelId={activeStore.telegramChannelId}
        categories={sortedCategories}
        canEditCatalog={canEditCatalog}
        locale={locale}
        onAddCategory={addCategory}
        onCreateProduct={addProduct}
      />

      <ProductDetailsDrawer
        product={selectedProduct}
        onClose={() => setSelectedProductId(null)}
        onAdjustStock={openAdjustDialog}
      />
    </>
  )
}
