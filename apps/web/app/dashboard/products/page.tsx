"use client"

import * as React from "react"
import Image from "next/image"
import { PackageIcon, PlusIcon, UploadIcon, XIcon } from "lucide-react"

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
import { useDrawerStore } from "@workspace/ui/components/ui/drawer"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { LinearProgress } from "@workspace/ui/components/ui/progress-bar"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import {
  SegmentedToggleGroup,
  SegmentedToggleGroupItem,
} from "@workspace/ui/components/ui/segmented-tabs"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { CategoryCombobox } from "@/components/dashboard/category-combobox"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { ProductDetailsDrawer } from "@/components/dashboard/product-details-drawer"
import { ProductRowActions } from "@/components/dashboard/product-row-actions"
import { useUploadProductImage } from "@/hooks"
import {
  formatMoney,
  hasStorePermission,
  type ProductRecord,
  type ProductVariant,
  type StockAdjustmentReason,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"

const STOCK_HISTORY_DRAWER_ID = "hangbong-stock-history"

const ADJUSTMENT_REASONS: StockAdjustmentReason[] = [
  "Restock",
  "Damaged",
  "Recount",
  "Return",
]

function StockHistoryDrawerBody() {
  const { stockHistory } = useHangBong()

  return (
    <div className="flex flex-col gap-3">
      <p className="text-body-mini-regular text-text-secondary">
        Every manual adjustment and order reservation recorded for this store.
      </p>
      {stockHistory.length === 0 ? (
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
    categories,
    adjustStock,
    addProduct,
    updateProduct,
    postProductToChannel,
    addCategory,
  } = useHangBong()

  const [search, setSearch] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState<
    "all" | "published" | "draft"
  >("all")
  const [togglingProductId, setTogglingProductId] = React.useState<
    string | null
  >(null)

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

  // Stock adjustment modal state
  const [adjustTarget, setAdjustTarget] = React.useState<{
    product: ProductRecord
    variant: ProductVariant
  } | null>(null)
  const [adjustDirection, setAdjustDirection] = React.useState<
    "add" | "remove"
  >("add")
  const [adjustAmount, setAdjustAmount] = React.useState("10")
  const [adjustReason, setAdjustReason] =
    React.useState<StockAdjustmentReason>("Restock")
  const [adjustNote, setAdjustNote] = React.useState("")

  // Add product modal state
  const [addProductOpen, setAddProductOpen] = React.useState(false)
  const [newName, setNewName] = React.useState("")
  const [newNameKm, setNewNameKm] = React.useState("")
  const [newCategoryId, setNewCategoryId] = React.useState(
    categories[0]?.id ?? ""
  )
  const [newDescription, setNewDescription] = React.useState("")
  const [newImages, setNewImages] = React.useState<string[]>([])
  const [uploadingImage, setUploadingImage] = React.useState(false)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const uploadImageMutation = useUploadProductImage(activeStore.id)
  const [hasMultiVariants, setHasMultiVariants] = React.useState(false)
  const [newPublishStatus, setNewPublishStatus] = React.useState<
    "published" | "draft"
  >("published")
  const [newPostToChannel, setNewPostToChannel] = React.useState(false)
  const [simplePriceUsd, setSimplePriceUsd] = React.useState("3.50")
  const [simpleStock, setSimpleStock] = React.useState("20")
  const [variantDrafts, setVariantDrafts] = React.useState([
    { title: "Regular", sku: "HB-NEW-REG", priceUsd: "3.00", stock: "15" },
    { title: "Large", sku: "HB-NEW-LRG", priceUsd: "3.75", stock: "10" },
  ])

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

  const handleTogglePublish = async (product: ProductRecord) => {
    setTogglingProductId(product.id)
    await updateProduct(product.id, { active: !product.active })
    setTogglingProductId(null)
  }

  const parsedQty = Math.max(0, Number.parseInt(adjustAmount, 10) || 0)
  const signedDelta = adjustDirection === "add" ? parsedQty : -parsedQty
  const currentOnHand = adjustTarget?.variant.onHand ?? 0
  const currentReserved = adjustTarget?.variant.reserved ?? 0
  const currentAvailable = Math.max(0, currentOnHand - currentReserved)
  const resultingOnHand = Math.max(currentReserved, currentOnHand + signedDelta)
  const resultingAvailable = Math.max(0, resultingOnHand - currentReserved)

  const handleConfirmStockAdjust = () => {
    if (!adjustTarget || parsedQty === 0) return
    adjustStock({
      productId: adjustTarget.product.id,
      variantId: adjustTarget.variant.id,
      delta: signedDelta,
      reason: adjustReason,
      note: adjustNote.trim() || undefined,
    })
    setAdjustTarget(null)
    setAdjustNote("")
    setAdjustAmount("10")
    setAdjustDirection("add")
  }

  const handleImageFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ""
    if (files.length === 0) return
    const allowed = ["image/jpeg", "image/png", "image/webp"] as const
    const remaining = Math.max(0, 10 - newImages.length)
    const batch = files.slice(0, remaining)
    if (batch.length === 0) {
      toast.warning({ heading: "Maximum 10 photos per product" })
      return
    }
    setUploadingImage(true)
    const uploaded: string[] = []
    for (const file of batch) {
      if (!allowed.includes(file.type as (typeof allowed)[number])) {
        toast.warning({ heading: `Skipped ${file.name} (use JPG, PNG, or WebP)` })
        continue
      }
      if (file.size > 5_000_000) {
        toast.warning({ heading: `Skipped ${file.name} (max 5 MB)` })
        continue
      }
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader()
        reader.onload = () =>
          resolve(typeof reader.result === "string" ? reader.result : null)
        reader.onerror = () => resolve(null)
        reader.readAsDataURL(file)
      })
      if (!dataUrl) continue
      const base64 = dataUrl.includes(",")
        ? (dataUrl.split(",")[1] ?? "")
        : dataUrl
      const result = await uploadImageMutation.mutate({
        imageBase64: base64,
        contentType: file.type as (typeof allowed)[number],
      })
      if (!result.ok) {
        toast.warning({ heading: result.message })
        continue
      }
      uploaded.push(result.data.url)
    }
    setUploadingImage(false)
    if (uploaded.length > 0) {
      setNewImages((prev) => [...prev, ...uploaded].slice(0, 10))
      toast.success({
        heading:
          uploaded.length === 1
            ? "Product image uploaded"
            : `Uploaded ${uploaded.length} photos`,
      })
    }
  }

  const handleCreateProduct = (event: React.FormEvent) => {
    event.preventDefault()
    if (!newName.trim()) return

    const builtVariants: ProductVariant[] = hasMultiVariants
      ? variantDrafts.map((draft, idx) => ({
          id: `var-new-${Date.now()}-${idx}`,
          title: draft.title.trim() || `Option ${idx + 1}`,
          sku: draft.sku.trim() || `HB-${idx + 1}`,
          priceMinor: Math.max(
            0,
            Math.round((Number.parseFloat(draft.priceUsd) || 0) * 100)
          ),
          onHand: Math.max(0, Number.parseInt(draft.stock, 10) || 0),
          reserved: 0,
          lowStockThreshold: 5,
        }))
      : [
          {
            id: `var-new-${Date.now()}`,
            title: "Standard",
            sku: `HB-${Date.now().toString().slice(-4)}`,
            priceMinor: Math.max(
              0,
              Math.round((Number.parseFloat(simplePriceUsd) || 0) * 100)
            ),
            onHand: Math.max(0, Number.parseInt(simpleStock, 10) || 0),
            reserved: 0,
            lowStockThreshold: 5,
          },
        ]

    addProduct({
      name: newName.trim(),
      nameKm: newNameKm.trim() || newName.trim(),
      categoryId: newCategoryId,
      description: newDescription.trim() || "Freshly stocked in HangBong.",
      active: newPublishStatus === "published",
      imageLabel: newName.trim(),
      imageUrl: newImages[0] ?? null,
      galleryUrls: newImages,
      postToChannel: newPublishStatus === "published" && newPostToChannel,
      variants: builtVariants,
    })

    setNewName("")
    setNewNameKm("")
    setNewDescription("")
    setNewImages([])
    setHasMultiVariants(false)
    setNewPublishStatus("published")
    setNewPostToChannel(false)
    setAddProductOpen(false)
  }

  const quotaPct = Math.min(
    100,
    Math.round((products.length / activeStore.maxProducts) * 100)
  )

  const openAdjustDialog = (
    product: ProductRecord,
    variant: ProductVariant
  ) => {
    setAdjustTarget({ product, variant })
    setAdjustDirection("add")
    setAdjustAmount("10")
    setAdjustReason("Restock")
    setAdjustNote("")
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

        {filteredProducts.length === 0 ? (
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
                              isTogglingPublish={
                                togglingProductId === product.id
                              }
                              onEdit={setSelectedProductId}
                              onAdjustStock={openAdjustDialog}
                              onTogglePublish={(item) =>
                                void handleTogglePublish(item)
                              }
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
                                    isTogglingPublish={
                                      togglingProductId === product.id
                                    }
                                    onEdit={setSelectedProductId}
                                    onAdjustStock={openAdjustDialog}
                                    onTogglePublish={(item) =>
                                      void handleTogglePublish(item)
                                    }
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
              </>
            )}
      </div>

      {/* Audit-Safe Stock Adjustment Modal */}
      <Dialog
        open={Boolean(adjustTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setAdjustTarget(null)
        }}
      >
        <DialogContent
          variant="structured"
          size="md"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          {adjustTarget ? (
            <>
              <DialogHeader divider>
                <div className="flex items-start justify-between gap-3">
                  <DialogTitle>Adjust stock</DialogTitle>
                  <DialogCloseButton />
                </div>
                <DialogDescription>
                  {adjustTarget.product.name} · {adjustTarget.variant.title} (
                  {adjustTarget.variant.sku})
                </DialogDescription>
              </DialogHeader>
              <DialogBody className="flex flex-col gap-4">
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-bg-secondary p-3 text-center">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-mini-regular text-text-tertiary">
                      On hand
                    </span>
                    <span className="text-body-regular-medium text-text-primary tabular-nums">
                      {currentOnHand}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-mini-regular text-text-tertiary">
                      Reserved
                    </span>
                    <span className="text-body-regular-medium text-text-secondary tabular-nums">
                      −{currentReserved}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-mini-regular text-text-tertiary">
                      Available
                    </span>
                    <span className="text-body-regular-medium text-blue-emphasis tabular-nums">
                      {currentAvailable}
                    </span>
                  </div>
                </div>

                <SegmentedToggleGroup
                  value={adjustDirection}
                  onValueChange={(next) =>
                    setAdjustDirection(next as "add" | "remove")
                  }
                  aria-label="Stock adjustment direction"
                  className="w-full"
                >
                  <SegmentedToggleGroupItem value="add" className="flex-1">
                    Add stock
                  </SegmentedToggleGroupItem>
                  <SegmentedToggleGroupItem value="remove" className="flex-1">
                    Remove stock
                  </SegmentedToggleGroupItem>
                </SegmentedToggleGroup>

                <Input
                  label="Quantity"
                  type="number"
                  min={1}
                  value={adjustAmount}
                  onChange={(event) => setAdjustAmount(event.target.value)}
                />

                <div className="flex flex-col gap-1.5">
                  <span className="text-body-small-medium text-text-primary">
                    Reason
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {ADJUSTMENT_REASONS.map((reason) => {
                      const active = adjustReason === reason
                      return (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => setAdjustReason(reason)}
                          className={cn(
                            "min-h-9 rounded-lg border px-3 py-1.5 text-body-small-medium transition-none",
                            active
                              ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                              : "border-border-gray bg-bg-primary text-text-secondary hover:bg-control-hover"
                          )}
                        >
                          {reason}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <Textarea
                  value={adjustNote}
                  onChange={(event) => setAdjustNote(event.target.value)}
                  placeholder="Optional audit note (e.g. morning supplier delivery)"
                  rows={2}
                />

                <Separator />

                <div className="flex items-center justify-between text-body-small-medium">
                  <span className="text-text-secondary">
                    Resulting available stock
                  </span>
                  <span className="text-text-primary tabular-nums">
                    {currentAvailable} → {resultingAvailable}
                  </span>
                </div>
              </DialogBody>
              <DialogFooter divider>
                <Button
                  type="button"
                  mode="secondary"
                  onClick={() => setAdjustTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  mode="primary"
                  disabled={parsedQty === 0}
                  onClick={handleConfirmStockAdjust}
                >
                  Save adjustment
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Add Product Modal (Simple vs Multi-Variant Toggle) */}
      <Dialog open={addProductOpen} onOpenChange={setAddProductOpen}>
        <DialogContent
          variant="structured"
          size="lg"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle>Add product</DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Start simple with one price and stock count, or add options for
              sizes and flavors.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <form
              id="add-product-form"
              onSubmit={handleCreateProduct}
              className="flex flex-col gap-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Product name (English)"
                  placeholder="e.g. Iced pandan latte"
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  required
                />
                <Input
                  label="Product name (Khmer)"
                  placeholder="e.g. កាហ្វេតើយទឹកកក"
                  value={newNameKm}
                  onChange={(event) => setNewNameKm(event.target.value)}
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    Product photos ({newImages.length} / 10)
                  </span>
                  <span className="text-body-mini-regular text-text-tertiary">
                    2+ photos send as a Telegram album
                  </span>
                </div>
                {newImages.length > 0 ? (
                  <div className="grid grid-cols-5 gap-2">
                    {newImages.map((url, idx) => {
                      const safeUrl = toSafeMediaUrl(url)
                      if (!safeUrl) return null
                      return (
                      <div
                        key={`${url}-${idx}`}
                        className="relative aspect-square overflow-hidden rounded-lg bg-bg-secondary ring-1 ring-inset ring-border"
                      >
                        <Image
                          src={safeUrl}
                          alt={`Product preview ${idx + 1}`}
                          width={96}
                          height={96}
                          unoptimized
                          className="size-full object-cover"
                        />
                        <button
                          type="button"
                          aria-label="Remove photo"
                          onClick={() =>
                            setNewImages((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="absolute top-1 right-1 flex size-5 cursor-pointer items-center justify-center rounded-full bg-bg-primary/90 text-text-primary hover:bg-bg-primary"
                        >
                          <XIcon aria-hidden="true" className="size-3" />
                        </button>
                      </div>
                      )
                    })}
                  </div>
                ) : null}
                {newImages.length < 10 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(event) => void handleImageFileChange(event)}
                    />
                    <Button
                      type="button"
                      mode="secondary"
                      size="small"
                      iconStart={<UploadIcon aria-hidden="true" />}
                      loading={{ isLoading: uploadingImage }}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {newImages.length > 0
                        ? "Add more photos"
                        : "Upload photos"}
                    </Button>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="new-product-category"
                  className="text-body-small-medium text-text-primary"
                >
                  Category
                </label>
                <CategoryCombobox
                  id="new-product-category"
                  categories={sortedCategories}
                  value={newCategoryId}
                  onValueChange={setNewCategoryId}
                  onCreateCategory={canEditCatalog ? addCategory : undefined}
                  locale={locale}
                />
              </div>

              <Textarea
                value={newDescription}
                onChange={(event) => setNewDescription(event.target.value)}
                placeholder="Short description shown on the Telegram product sheet"
                rows={2}
              />

              <div className="flex flex-col gap-2 rounded-lg bg-bg-secondary px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-small-medium text-text-primary">
                    Telegram bot status
                  </span>
                  <span className="text-body-mini-regular text-text-tertiary">
                    Published items appear in the bot photo feed immediately.
                  </span>
                </div>
                <SegmentedToggleGroup
                  value={newPublishStatus}
                  onValueChange={(next) =>
                    setNewPublishStatus(next as "published" | "draft")
                  }
                >
                  <SegmentedToggleGroupItem value="published">
                    Published
                  </SegmentedToggleGroupItem>
                  <SegmentedToggleGroupItem value="draft">
                    Draft
                  </SegmentedToggleGroupItem>
                </SegmentedToggleGroup>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-bg-secondary px-3 py-2.5">
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-small-medium text-text-primary">
                    Multiple options (size, color, flavor)
                  </span>
                  <span className="text-body-mini-regular text-text-tertiary">
                    Track price and inventory per variant.
                  </span>
                </div>
                <Switch
                  checked={hasMultiVariants}
                  onCheckedChange={setHasMultiVariants}
                  aria-label="Enable multiple variants"
                />
              </div>

              {!hasMultiVariants ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Price (USD)"
                    type="number"
                    step="0.05"
                    min="0"
                    value={simplePriceUsd}
                    onChange={(event) => setSimplePriceUsd(event.target.value)}
                  />
                  <Input
                    label="Initial stock"
                    type="number"
                    min="0"
                    value={simpleStock}
                    onChange={(event) => setSimpleStock(event.target.value)}
                  />
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {variantDrafts.map((draft, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-2 gap-2 rounded-lg bg-bg-secondary p-2.5 sm:grid-cols-4"
                    >
                      <Input
                        label="Option"
                        size="small"
                        value={draft.title}
                        onChange={(event) =>
                          setVariantDrafts((prev) =>
                            prev.map((d, i) =>
                              i === idx
                                ? { ...d, title: event.target.value }
                                : d
                            )
                          )
                        }
                      />
                      <Input
                        label="SKU"
                        size="small"
                        value={draft.sku}
                        onChange={(event) =>
                          setVariantDrafts((prev) =>
                            prev.map((d, i) =>
                              i === idx ? { ...d, sku: event.target.value } : d
                            )
                          )
                        }
                      />
                      <Input
                        label="USD"
                        size="small"
                        type="number"
                        step="0.05"
                        value={draft.priceUsd}
                        onChange={(event) =>
                          setVariantDrafts((prev) =>
                            prev.map((d, i) =>
                              i === idx
                                ? { ...d, priceUsd: event.target.value }
                                : d
                            )
                          )
                        }
                      />
                      <Input
                        label="Stock"
                        size="small"
                        type="number"
                        value={draft.stock}
                        onChange={(event) =>
                          setVariantDrafts((prev) =>
                            prev.map((d, i) =>
                              i === idx
                                ? { ...d, stock: event.target.value }
                                : d
                            )
                          )
                        }
                      />
                    </div>
                  ))}
                  <Button
                    type="button"
                    mode="ghost"
                    size="small"
                    className="self-start"
                    iconStart={<PlusIcon aria-hidden="true" />}
                    onClick={() =>
                      setVariantDrafts((prev) => [
                        ...prev,
                        {
                          title: `Option ${prev.length + 1}`,
                          sku: `HB-NEW-${prev.length + 1}`,
                          priceUsd: "3.50",
                          stock: "10",
                        },
                      ])
                    }
                  >
                    Add variant row
                  </Button>
                </div>
              )}

              <Separator />

              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-small-medium text-text-primary">
                    Post to Telegram channel
                  </span>
                  <span className="text-body-mini-regular text-text-secondary">
                    {activeStore.telegramChannelId
                      ? `Share a product card to ${activeStore.telegramChannelId} with an Order Now deep link and auto sold-out sync.`
                      : "Configure a Telegram channel in Store settings to enable channel publishing."}
                  </span>
                </div>
                <Switch
                  checked={
                    newPublishStatus === "published" && newPostToChannel
                  }
                  disabled={
                    newPublishStatus !== "published" ||
                    !activeStore.botConnected ||
                    !activeStore.telegramChannelId
                  }
                  onCheckedChange={setNewPostToChannel}
                />
              </div>
            </form>
          </DialogBody>
          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => setAddProductOpen(false)}
            >
              Cancel
            </Button>
            <Button mode="primary" type="submit" form="add-product-form">
              {newPublishStatus === "published"
                ? "Publish product"
                : "Save draft"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ProductDetailsDrawer
        product={selectedProduct}
        onClose={() => setSelectedProductId(null)}
        onAdjustStock={(prod, variant) => openAdjustDialog(prod, variant)}
      />
    </>
  )
}
