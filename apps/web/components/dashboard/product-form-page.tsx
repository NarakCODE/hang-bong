"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ImageCropperDialog } from "@/components/ui/image-cropper-dialog"
import { LightboxImage } from "@/components/ui/image-lightbox"
import { ScanBarcodeIcon, SlidersHorizontalIcon } from "lucide-react"
import { BarcodeScannerDialog } from "@/components/pos/barcode-scanner-dialog"
import { buildProductDeepLink } from "@hangbong/contracts"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  AdjustStockDialog,
  type StockAdjustTarget,
} from "@/components/dashboard/adjust-stock-dialog"
import { CategoryCombobox } from "@/components/dashboard/category-combobox"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { useUploadProductImage } from "@/hooks"
import {
  formatMoney,
  hasStorePermission,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"
import { DEFAULT_IMAGE_CROP_PRESETS } from "@/lib/image-crop"
import { toSafeMediaUrl } from "@/lib/media-url"
import { inferImageMimeType, uploadValidatedImages } from "@/lib/upload-image"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Add01Icon,
  Cancel01Icon,
  Copy01Icon,
  Delete02Icon,
  Loading03Icon,
  PreferenceHorizontalIcon,
  SentIcon,
  Upload04Icon,
} from "@hugeicons/core-free-icons"

type VariantDraft = {
  id: string
  isNew: boolean
  title: string
  sku: string
  priceInput: string
  lowStockThreshold: string
  barcode: string
  liveCode: string
  initialStock: string
  onHand: number
  reserved: number
}

function formatPriceInput(
  priceMinor: number,
  storeCurrency: "USD" | "KHR"
): string {
  if (storeCurrency === "KHR") return String(priceMinor)
  return (priceMinor / 100).toFixed(2)
}

function parsePriceInput(raw: string, storeCurrency: "USD" | "KHR"): number {
  const cleaned = raw.replace(/,/g, "").trim()
  const value = Number.parseFloat(cleaned)
  if (!Number.isFinite(value) || value < 0) return 0
  return storeCurrency === "KHR" ? Math.round(value) : Math.round(value * 100)
}

function defaultPriceInput(storeCurrency: "USD" | "KHR"): string {
  return storeCurrency === "KHR" ? "14000" : "3.50"
}

function buildInitialVariantDrafts(
  product: ProductRecord | undefined,
  storeCurrency: "USD" | "KHR"
): VariantDraft[] {
  if (product && product.variants.length > 0) {
    return product.variants.map((variant) => ({
      id: variant.id,
      isNew: false,
      title: variant.title,
      sku: variant.sku,
      priceInput: formatPriceInput(variant.priceMinor, storeCurrency),
      lowStockThreshold: String(variant.lowStockThreshold),
      barcode: variant.barcode ?? "",
      liveCode: variant.liveCode ?? "",
      initialStock: String(variant.onHand),
      onHand: variant.onHand,
      reserved: variant.reserved,
    }))
  }
  const suffix = Date.now().toString().slice(-4)
  return [
    {
      id: `var-new-${Date.now()}-0`,
      isNew: true,
      title: "Standard",
      sku: `HB-${suffix}`,
      priceInput: defaultPriceInput(storeCurrency),
      lowStockThreshold: "5",
      barcode: "",
      liveCode: "",
      initialStock: "20",
      onHand: 20,
      reserved: 0,
    },
  ]
}

export function ProductFormPage({
  mode,
  product,
}: {
  mode: "create" | "edit"
  product?: ProductRecord
}) {
  const router = useRouter()
  const {
    activeStore,
    role,
    locale,
    currency,
    categories,
    addCategory,
    addProduct,
    updateProduct,
    deleteProduct,
    postProductToChannel,
    adjustStock,
  } = useHangBong()

  const canEditCatalog = hasStorePermission(role, "catalog:edit")
  const canAdjustStock = hasStorePermission(role, "inventory:adjust")
  const isCreate = mode === "create"
  const isReadOnly = !canEditCatalog

  const sortedCategories = React.useMemo(
    () => [...categories].sort((a, b) => a.order - b.order),
    [categories]
  )

  const [name, setName] = React.useState(product?.name ?? "")
  const [nameKm, setNameKm] = React.useState(product?.nameKm ?? "")
  const [categoryIdState, setCategoryIdState] = React.useState<string | null>(
    product?.categoryId ?? null
  )
  const effectiveCategoryId =
    categoryIdState ?? (isCreate ? (sortedCategories[0]?.id ?? "") : "")
  const [description, setDescription] = React.useState(
    product?.description ?? ""
  )
  const [postToChannel, setPostToChannel] = React.useState(false)
  const [hasMultiVariants, setHasMultiVariants] = React.useState(
    () => (product?.variants.length ?? 0) > 1
  )
  const [images, setImages] = React.useState<string[]>(() => {
    if (!product) return []
    const initial = [
      ...(product.imageUrl ? [product.imageUrl] : []),
      ...(product.galleryUrls ?? []),
    ]
    return [...new Set(initial.filter(Boolean))]
  })
  const [variantDrafts, setVariantDrafts] = React.useState<VariantDraft[]>(() =>
    buildInitialVariantDrafts(product, activeStore.currency)
  )

  const [uploadingImage, setUploadingImage] = React.useState(false)
  const [isDraggingMedia, setIsDraggingMedia] = React.useState(false)
  const [cropImageFile, setCropImageFile] = React.useState<File | null>(null)
  const [savingAction, setSavingAction] = React.useState<
    "publish" | "draft" | null
  >(null)
  const saving = savingAction !== null
  const [postingChannel, setPostingChannel] = React.useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const [adjustTarget, setAdjustTarget] =
    React.useState<StockAdjustTarget | null>(null)

  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const mediaDragDepthRef = React.useRef(0)
  const uploadingRef = React.useRef(false)
  const savingRef = React.useRef(false)
  const postingChannelRef = React.useRef(false)
  const deletingRef = React.useRef(false)
  const formRef = React.useRef<HTMLFormElement | null>(null)
  const uploadImageMutation = useUploadProductImage(activeStore.id)

  const initialSnapshot = React.useMemo(
    () =>
      JSON.stringify({
        name: product?.name ?? "",
        nameKm: product?.nameKm ?? "",
        categoryId: product?.categoryId ?? sortedCategories[0]?.id ?? "",
        description: product?.description ?? "",
        images: product
          ? [
              ...new Set(
                [
                  ...(product.imageUrl ? [product.imageUrl] : []),
                  ...(product.galleryUrls ?? []),
                ].filter(Boolean)
              ),
            ]
          : [],
      }),
    [product, sortedCategories]
  )

  const currentSnapshot = React.useMemo(
    () =>
      JSON.stringify({
        name,
        nameKm,
        categoryId: effectiveCategoryId,
        description,
        images,
      }),
    [description, effectiveCategoryId, images, name, nameKm]
  )

  const isDirty = isCreate
    ? Boolean(
        name.trim() || nameKm.trim() || description.trim() || images.length > 0
      )
    : currentSnapshot !== initialSnapshot ||
      variantDrafts.some((draft) => draft.isNew) ||
      variantDrafts.length !== (product?.variants.length ?? 0) ||
      variantDrafts.some((draft, index) => {
        const orig = product?.variants[index]
        if (!orig) return true
        return (
          draft.title !== orig.title ||
          draft.sku !== orig.sku ||
          parsePriceInput(draft.priceInput, activeStore.currency) !==
            orig.priceMinor ||
          Number.parseInt(draft.lowStockThreshold, 10) !==
            orig.lowStockThreshold ||
          draft.barcode !== (orig.barcode ?? "") ||
          draft.liveCode !== (orig.liveCode ?? "")
        )
      })

  const [scanVariantId, setScanVariantId] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!isDirty || saving || deleting) return
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", handleBeforeUnload)
    return () => window.removeEventListener("beforeunload", handleBeforeUnload)
  }, [deleting, isDirty, saving])

  React.useEffect(() => {
    if (isReadOnly) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault()
        formRef.current?.requestSubmit()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isReadOnly])

  const uploadProductFiles = async (files: File[]) => {
    if (files.length === 0 || uploadingRef.current) return
    uploadingRef.current = true
    setUploadingImage(true)
    try {
      const uploaded = await uploadValidatedImages({
        files,
        maxRemaining: 10 - images.length,
        maxReachedMessage: "Maximum 10 photos per product",
        upload: uploadImageMutation.mutate,
      })
      if (uploaded.length > 0) {
        setImages((prev) => [...prev, ...uploaded].slice(0, 10))
        toast.success({
          heading:
            uploaded.length === 1
              ? "Product photo uploaded"
              : `Uploaded ${uploaded.length} photos`,
        })
      }
    } finally {
      uploadingRef.current = false
      setUploadingImage(false)
    }
  }

  const processSelectedImageFiles = async (files: File[]) => {
    if (files.length === 0 || uploadingRef.current) return
    if (files.length === 1 && 10 - images.length > 0) {
      const candidate = files[0]!
      if (!inferImageMimeType(candidate)) {
        toast.warning({
          heading: `Skipped ${candidate.name} (use JPG, PNG, WebP, GIF, or AVIF)`,
        })
        return
      }
      setCropImageFile(candidate)
      return
    }
    await uploadProductFiles(files)
  }

  const handleImageFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ""
    await processSelectedImageFiles(files)
  }

  const handleMediaDragEnter = (event: React.DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (uploadingImage || images.length >= 10) return
    mediaDragDepthRef.current += 1
    setIsDraggingMedia(true)
  }

  const handleMediaDragOver = (event: React.DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (uploadingImage || images.length >= 10) {
      event.dataTransfer.dropEffect = "none"
      return
    }
    event.dataTransfer.dropEffect = "copy"
    if (!isDraggingMedia) setIsDraggingMedia(true)
  }

  const handleMediaDragLeave = (event: React.DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    mediaDragDepthRef.current = Math.max(0, mediaDragDepthRef.current - 1)
    if (mediaDragDepthRef.current === 0) {
      setIsDraggingMedia(false)
    }
  }

  const handleMediaDrop = (event: React.DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    mediaDragDepthRef.current = 0
    setIsDraggingMedia(false)
    if (uploadingImage || images.length >= 10) return
    const files = Array.from(event.dataTransfer.files ?? [])
    void processSelectedImageFiles(files)
  }

  const handleVariantModeChange = (nextMode: string) => {
    if (nextMode !== "single" && nextMode !== "multi") return
    const multi = nextMode === "multi"
    setHasMultiVariants(multi)
    if (multi && variantDrafts.length < 2) {
      const base =
        variantDrafts[0] ??
        buildInitialVariantDrafts(undefined, activeStore.currency)[0]!
      const suffix = Date.now().toString().slice(-4)
      setVariantDrafts([
        {
          ...base,
          title: base.title === "Standard" ? "Regular" : base.title,
        },
        {
          id: `var-new-${Date.now()}-1`,
          isNew: true,
          title: "Large",
          sku: `HB-${suffix}-2`,
          priceInput: base.priceInput,
          lowStockThreshold: "5",
          barcode: "",
          liveCode: "",
          initialStock: base.initialStock,
          onHand: Number.parseInt(base.initialStock, 10) || 0,
          reserved: 0,
        },
      ])
    } else if (!multi && variantDrafts.length > 1) {
      setVariantDrafts((prev) => [prev[0]!])
    }
  }

  const submitProduct = async (targetActive: boolean) => {
    if (
      isReadOnly ||
      savingRef.current ||
      deletingRef.current ||
      uploadingRef.current ||
      !name.trim()
    ) {
      return
    }

    const activeDrafts =
      isCreate && !hasMultiVariants ? variantDrafts.slice(0, 1) : variantDrafts
    const cleanedVariants: ProductVariant[] = activeDrafts.map((draft, idx) => {
      const live = !draft.isNew
        ? product?.variants.find((v) => v.id === draft.id)
        : undefined
      return {
        id: draft.id,
        title:
          draft.title.trim() ||
          (activeDrafts.length === 1 ? "Standard" : `Option ${idx + 1}`),
        sku:
          draft.sku.trim() ||
          `HB-${Date.now().toString().slice(-4)}-${idx + 1}`,
        priceMinor: parsePriceInput(draft.priceInput, activeStore.currency),
        onHand: draft.isNew
          ? Math.max(0, Number.parseInt(draft.initialStock, 10) || 0)
          : (live?.onHand ?? draft.onHand),
        reserved: live?.reserved ?? draft.reserved,
        lowStockThreshold: Math.max(
          0,
          Number.parseInt(draft.lowStockThreshold, 10) || 0
        ),
        barcode: draft.barcode.trim() || null,
        liveCode: draft.liveCode.trim().toUpperCase() || null,
      }
    })

    if (cleanedVariants.length === 0) {
      toast.warning({ heading: "Add at least one variant" })
      return
    }

    const invalidSku = cleanedVariants.find(
      (variant) => !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(variant.sku)
    )
    if (invalidSku) {
      toast.warning({
        heading: "Invalid SKU format",
        description:
          "Use letters, numbers, dots, underscores, or hyphens starting with a letter or number.",
      })
      return
    }

    savingRef.current = true
    setSavingAction(targetActive ? "publish" : "draft")
    try {
      if (isCreate) {
        const ok = await addProduct({
          name: name.trim(),
          nameKm: nameKm.trim() || name.trim(),
          categoryId: effectiveCategoryId,
          description: description.trim() || "Freshly stocked in HangBong.",
          active: targetActive,
          imageLabel: name.trim(),
          imageUrl: images[0] ?? null,
          galleryUrls: images,
          postToChannel: targetActive && postToChannel,
          variants: cleanedVariants,
        })
        if (ok) {
          router.push("/dashboard/products")
        }
      } else if (product) {
        const ok = await updateProduct(product.id, {
          name: name.trim(),
          nameKm: nameKm.trim() || name.trim(),
          categoryId: effectiveCategoryId,
          description: description.trim(),
          active: targetActive,
          imageUrl: images[0] ?? null,
          galleryUrls: images,
          variants: cleanedVariants,
        })
        if (ok) {
          router.push("/dashboard/products")
        }
      }
    } finally {
      savingRef.current = false
      setSavingAction(null)
    }
  }

  const handlePostChannel = async () => {
    if (!product || postingChannelRef.current) return
    postingChannelRef.current = true
    setPostingChannel(true)
    try {
      await postProductToChannel(product.id)
    } finally {
      postingChannelRef.current = false
      setPostingChannel(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!product || deletingRef.current || savingRef.current) return
    deletingRef.current = true
    setDeleting(true)
    try {
      const ok = await deleteProduct(product.id)
      if (ok) {
        setDeleteConfirmOpen(false)
        router.push("/dashboard/products")
      }
    } finally {
      deletingRef.current = false
      setDeleting(false)
    }
  }

  const displayedDrafts =
    isCreate && !hasMultiVariants ? variantDrafts.slice(0, 1) : variantDrafts
  const priceSummary = React.useMemo(() => {
    const prices = displayedDrafts.map((d) =>
      parsePriceInput(d.priceInput, activeStore.currency)
    )
    if (prices.length === 0) return formatMoney(0, currency)
    const min = Math.min(...prices)
    const max = Math.max(...prices)
    return min === max
      ? formatMoney(min, currency)
      : `${formatMoney(min, currency)} – ${formatMoney(max, currency)}`
  }, [activeStore.currency, currency, displayedDrafts])

  const totalStock = React.useMemo(
    () =>
      displayedDrafts.reduce((sum, draft) => {
        const live = !draft.isNew
          ? product?.variants.find((v) => v.id === draft.id)
          : undefined
        const onHand = live?.onHand ?? draft.onHand
        const reserved = live?.reserved ?? draft.reserved
        const count = draft.isNew
          ? Math.max(0, Number.parseInt(draft.initialStock, 10) || 0)
          : Math.max(0, onHand - reserved)
        return sum + count
      }, 0),
    [displayedDrafts, product]
  )

  if (isCreate && !canEditCatalog) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="rounded-xl border border-border-gray bg-bg-primary p-6">
          <EmptyState
            size="section"
            icon="lock"
            title="Catalog editing restricted"
            description="Your current role has read-only access to products."
            action={
              <Button mode="secondary" href="/dashboard/products">
                Back to products
              </Button>
            }
          />
        </div>
      </div>
    )
  }

  const pageTitle = isCreate
    ? "New product"
    : name.trim() || product?.name || "Edit product"

  return (
    <>
      <form
        ref={formRef}
        onSubmit={(event) => {
          event.preventDefault()
          void submitProduct(true)
        }}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6"
      >
        {/* Sticky page header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1
                className={cn(
                  "truncate text-title-small-medium text-text-primary",
                  locale === "km" && "leading-relaxed"
                )}
              >
                {pageTitle}
              </h1>
              {!isCreate && product ? (
                <Badge
                  title={product.active ? "Published" : "Draft"}
                  type={product.active ? "green" : "gray"}
                  size="small"
                />
              ) : null}
              {!isCreate && isDirty ? (
                <Badge title="Unsaved changes" type="amber" size="small" />
              ) : null}
            </div>
          </div>

          {canEditCatalog ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                mode="ghost"
                href="/dashboard/products"
                disabled={saving || deleting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                mode="secondary"
                iconStart="documents"
                disabled={uploadingImage || deleting || saving || !name.trim()}
                loading={{ isLoading: savingAction === "draft" }}
                onClick={() => void submitProduct(false)}
              >
                {!isCreate && product && !product.active
                  ? "Save draft"
                  : "Save as draft"}
              </Button>
              <Button
                type="submit"
                mode="primary"
                iconStart="check"
                disabled={uploadingImage || deleting || saving || !name.trim()}
                loading={{ isLoading: savingAction === "publish" }}
              >
                {isCreate || !product?.active
                  ? "Publish product"
                  : "Save changes"}
              </Button>
            </div>
          ) : null}
        </div>

        {/* Two-column form layout */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Primary column */}
          <div className="flex min-w-0 flex-col gap-6 lg:col-span-8">
            {/* Details */}
            <section className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-body-regular-medium text-text-primary">
                  Product details
                </h2>
                <p className="text-body-mini-regular text-text-secondary">
                  Bilingual names, category placement, and catalog description.
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Product name
                </span>
                <div className="grid items-start gap-4 sm:grid-cols-2">
                  <Input
                    label={
                      <span className="text-body-mini-medium text-text-secondary">
                        English
                      </span>
                    }
                    placeholder="e.g. Iced pandan latte"
                    value={name}
                    disabled={isReadOnly}
                    onChange={(event) => setName(event.target.value)}
                    required
                  />
                  <Input
                    label={
                      <span className="text-body-mini-medium text-text-secondary">
                        Khmer
                      </span>
                    }
                    placeholder="e.g. កាហ្វេតើយទឹកកក"
                    value={nameKm}
                    disabled={isReadOnly}
                    onChange={(event) => setNameKm(event.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="product-form-category"
                  className="text-body-small-medium text-text-primary"
                >
                  Category
                </label>
                <CategoryCombobox
                  id="product-form-category"
                  categories={sortedCategories}
                  value={effectiveCategoryId}
                  disabled={isReadOnly}
                  onValueChange={setCategoryIdState}
                  onCreateCategory={canEditCatalog ? addCategory : undefined}
                  locale={locale}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="product-form-description"
                  className="text-body-small-medium text-text-primary"
                >
                  Description
                </label>
                <Textarea
                  id="product-form-description"
                  rows={4}
                  disabled={isReadOnly}
                  value={description}
                  placeholder="Short description shown on your Telegram product sheet and Mini App."
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
            </section>

            {/* Media gallery */}
            <section className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-body-regular-medium text-text-primary">
                    Upload photos
                  </h2>
                  <p className="text-body-mini-regular text-text-secondary">
                    Adding 2 or more photos sends a Telegram album.
                  </p>
                </div>
                <span className="shrink-0 text-body-mini-medium text-text-tertiary tabular-nums">
                  {images.length} / 10
                </span>
              </div>

              {canEditCatalog ? (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                    className="hidden"
                    onChange={(event) => void handleImageFileChange(event)}
                  />

                  <button
                    type="button"
                    disabled={uploadingImage || images.length >= 10}
                    onClick={() => fileInputRef.current?.click()}
                    onDragEnter={handleMediaDragEnter}
                    onDragOver={handleMediaDragOver}
                    onDragLeave={handleMediaDragLeave}
                    onDrop={handleMediaDrop}
                    className={cn(
                      "group flex min-h-44 w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-8 text-center",
                      "transition-[border-color,background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
                      "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      "motion-reduce:transition-none",
                      images.length >= 10
                        ? "cursor-not-allowed border-border-gray bg-bg-secondary/30 opacity-60"
                        : isDraggingMedia
                          ? "cursor-copy border-text-primary bg-bg-secondary/70"
                          : "cursor-pointer border-border-gray bg-bg-secondary/25 active:bg-bg-secondary/60 [@media(hover:hover)_and_(pointer:fine)]:hover:border-text-tertiary [@media(hover:hover)_and_(pointer:fine)]:hover:bg-bg-secondary/50"
                    )}
                  >
                    {uploadingImage ? (
                      <HugeiconsIcon
                        icon={Loading03Icon}
                        strokeWidth={1.75}
                        aria-hidden="true"
                        className="size-7 animate-spin text-text-secondary motion-reduce:animate-none"
                      />
                    ) : (
                      <HugeiconsIcon
                        icon={Upload04Icon}
                        strokeWidth={1.6}
                        aria-hidden="true"
                        className={cn(
                          "size-7 transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                          isDraggingMedia
                            ? "-translate-y-0.5 text-text-primary motion-reduce:translate-y-0"
                            : "text-text-secondary [@media(hover:hover)_and_(pointer:fine)]:group-hover:text-text-primary"
                        )}
                      />
                    )}

                    <div className="flex flex-col gap-1">
                      <span className="text-body-regular-medium text-text-primary">
                        {uploadingImage
                          ? "Uploading photos..."
                          : images.length >= 10
                            ? "Maximum 10 photos reached"
                            : isDraggingMedia
                              ? "Drop photos to upload"
                              : "Drag & drop or choose files to upload"}
                      </span>
                      <span className="text-body-mini-regular text-text-secondary">
                        Max 10 files · Up to 5MB
                      </span>
                    </div>
                  </button>
                </>
              ) : null}

              {images.length > 0 ? (
                (() => {
                  const gallery = images
                    .map((raw, i) => ({
                      src: toSafeMediaUrl(raw) ?? "",
                      alt: `${pageTitle} photo ${i + 1}`,
                    }))
                    .filter((item) => Boolean(item.src))

                  return (
                    <div className="grid grid-cols-2 gap-3.5 pt-1 sm:grid-cols-4">
                      {images.map((url, idx) => {
                        const safeUrl = toSafeMediaUrl(url)
                        if (!safeUrl) return null
                        return (
                          <div
                            key={`${url}-${idx}`}
                            className="group relative aspect-square"
                          >
                            <div className="size-full overflow-hidden rounded-xl bg-bg-secondary ring-1 ring-border ring-inset">
                              <LightboxImage
                                src={safeUrl}
                                alt={`${pageTitle} photo ${idx + 1}`}
                                width={240}
                                height={240}
                                gallery={gallery}
                                initialIndex={idx}
                                buttonClassName="size-full"
                                className="size-full object-cover"
                              />
                            </div>

                            {canEditCatalog ? (
                              <>
                                {idx > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setImages((prev) => {
                                        const picked = prev[idx]
                                        if (!picked) return prev
                                        return [
                                          picked,
                                          ...prev.filter((_, i) => i !== idx),
                                        ]
                                      })
                                    }
                                    className="absolute bottom-2 left-2 z-10 cursor-pointer rounded-md bg-bg-primary/95 px-2 py-0.5 text-body-micro-medium text-text-primary ring-1 ring-border transition-[opacity,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ring-inset focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-bg-primary"
                                  >
                                    Make cover
                                  </button>
                                ) : (
                                  <span className="pointer-events-none absolute bottom-2 left-2 z-10 rounded-md bg-bg-primary/95 px-2 py-0.5 text-body-micro-medium text-text-secondary ring-1 ring-border ring-inset">
                                    Cover
                                  </span>
                                )}

                                <button
                                  type="button"
                                  aria-label={`Remove photo ${idx + 1}`}
                                  onClick={() =>
                                    setImages((prev) =>
                                      prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="absolute -top-2 -right-2 z-10 flex size-6 cursor-pointer items-center justify-center rounded-full border border-border-gray bg-bg-primary text-text-secondary transition-[color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] after:absolute after:-inset-1.5 after:content-[''] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:bg-bg-tertiary motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:hover:bg-bg-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:text-text-primary"
                                >
                                  <HugeiconsIcon
                                    icon={Cancel01Icon}
                                    strokeWidth={2}
                                    aria-hidden="true"
                                    className="size-3.5"
                                  />
                                </button>
                              </>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>
                  )
                })()
              ) : !canEditCatalog ? (
                <p className="text-body-mini-regular text-text-tertiary">
                  No product photos uploaded yet.
                </p>
              ) : null}
            </section>
            {/* Pricing, variants & inventory */}
            <section className="@container flex flex-col gap-5 rounded-xl border border-border-gray bg-bg-primary p-5">
              <div className="flex flex-col gap-3 @sm:flex-row @sm:items-center @sm:justify-between">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <h2 className="text-body-regular-medium text-text-primary">
                    Pricing and variants
                  </h2>
                  <p className="text-body-mini-regular text-text-secondary">
                    {isCreate
                      ? "Start with a single price or configure multiple sizes and options."
                      : "Manage pricing, SKUs, and per-variant stock thresholds."}
                  </p>
                </div>

                {isCreate ? (
                  <div className="shrink-0 self-start @sm:self-auto">
                    <Dropdown.Root>
                      <Dropdown.Trigger
                        buttonWithChevron
                        aria-label="Pricing mode"
                        className="min-w-36 justify-between"
                      >
                        {hasMultiVariants ? "Multiple options" : "Single price"}
                      </Dropdown.Trigger>
                      <Dropdown.Content align="end" size={184}>
                        <Dropdown.RadioGroup
                          value={hasMultiVariants ? "multi" : "single"}
                          onValueChange={handleVariantModeChange}
                        >
                          <Dropdown.RadioItem value="single">
                            Single price
                          </Dropdown.RadioItem>
                          <Dropdown.RadioItem value="multi">
                            Multiple options
                          </Dropdown.RadioItem>
                        </Dropdown.RadioGroup>
                      </Dropdown.Content>
                    </Dropdown.Root>
                  </div>
                ) : canEditCatalog ? (
                  <Button
                    type="button"
                    mode="secondary"
                    className="shrink-0 self-start @sm:self-auto"
                    iconStart={
                      <HugeiconsIcon
                        icon={Add01Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    }
                    onClick={() =>
                      setVariantDrafts((prev) => [
                        ...prev,
                        {
                          id: `new-${Date.now()}-${prev.length}`,
                          isNew: true,
                          title: `Option ${prev.length + 1}`,
                          sku: `HB-${Date.now().toString().slice(-4)}-${prev.length + 1}`,
                          priceInput: defaultPriceInput(activeStore.currency),
                          lowStockThreshold: "5",
                          barcode: "",
                          liveCode: "",
                          initialStock: "10",
                          onHand: 10,
                          reserved: 0,
                        },
                      ])
                    }
                  >
                    Add variant
                  </Button>
                ) : null}
              </div>

              {isCreate && !hasMultiVariants ? (
                <div className="grid grid-cols-1 items-start gap-4 @sm:grid-cols-2">
                  <Input
                    label={
                      activeStore.currency === "KHR"
                        ? "Price (KHR)"
                        : "Price (USD)"
                    }
                    type="number"
                    step={activeStore.currency === "KHR" ? "100" : "0.01"}
                    min="0"
                    value={variantDrafts[0]?.priceInput ?? ""}
                    onChange={(event) =>
                      setVariantDrafts((prev) =>
                        prev.map((item, idx) =>
                          idx === 0
                            ? { ...item, priceInput: event.target.value }
                            : item
                        )
                      )
                    }
                    required
                  />
                  <Input
                    label="Initial stock"
                    type="number"
                    min="0"
                    value={variantDrafts[0]?.initialStock ?? "20"}
                    onChange={(event) =>
                      setVariantDrafts((prev) =>
                        prev.map((item, idx) =>
                          idx === 0
                            ? { ...item, initialStock: event.target.value }
                            : item
                        )
                      )
                    }
                    required
                  />
                </div>
              ) : (
                <div className="flex flex-col divide-y divide-border-gray">
                  {variantDrafts.map((draft, idx) => {
                    const existingVariant = product?.variants.find(
                      (item) => item.id === draft.id
                    )
                    const liveOnHand = existingVariant?.onHand ?? draft.onHand
                    const liveReserved =
                      existingVariant?.reserved ?? draft.reserved
                    const available = Math.max(0, liveOnHand - liveReserved)
                    const lowThreshold =
                      Number.parseInt(draft.lowStockThreshold, 10) || 0
                    const isOut = !draft.isNew && available === 0
                    const isLow =
                      !draft.isNew && !isOut && available <= lowThreshold
                    return (
                      <div
                        key={draft.id}
                        className="flex flex-col gap-4 py-5 first:pt-0 last:pb-0"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                            <span className="text-body-small-medium text-text-primary">
                              {draft.isNew
                                ? `Option ${idx + 1}`
                                : draft.title || `Variant ${idx + 1}`}
                            </span>
                            {!draft.isNew ? (
                              <Badge
                                title={
                                  isOut
                                    ? "Out of stock"
                                    : `${available} available`
                                }
                                type={isOut ? "red" : isLow ? "amber" : "green"}
                                size="micro"
                              />
                            ) : null}
                            {!draft.isNew ? (
                              <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                                {liveOnHand} on hand · {liveReserved} reserved
                              </span>
                            ) : null}
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {!isCreate &&
                            canAdjustStock &&
                            product &&
                            existingVariant ? (
                              <Button
                                type="button"
                                mode="secondary"
                                size="micro"
                                iconStart={
                                  <SlidersHorizontalIcon aria-hidden="true" />
                                }
                                onClick={() =>
                                  setAdjustTarget({
                                    product,
                                    variant: existingVariant,
                                  })
                                }
                              >
                                Adjust stock
                              </Button>
                            ) : null}
                            {canEditCatalog && variantDrafts.length > 1 ? (
                              <Button
                                type="button"
                                mode="ghost"
                                size="micro"
                                aria-label={`Remove ${draft.title || "variant"}`}
                                iconStart={
                                  <HugeiconsIcon
                                    icon={Cancel01Icon}
                                    strokeWidth={2}
                                    aria-hidden="true"
                                  />
                                }
                                onClick={() =>
                                  setVariantDrafts((prev) =>
                                    prev.filter((item) => item.id !== draft.id)
                                  )
                                }
                              >
                                Remove
                              </Button>
                            ) : null}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 items-start gap-4 @sm:grid-cols-2 @lg:grid-cols-3">
                          <Input
                            label="Option title"
                            value={draft.title}
                            disabled={isReadOnly}
                            required
                            onChange={(event) =>
                              setVariantDrafts((prev) =>
                                prev.map((item) =>
                                  item.id === draft.id
                                    ? { ...item, title: event.target.value }
                                    : item
                                )
                              )
                            }
                          />
                          <Input
                            label="SKU"
                            value={draft.sku}
                            disabled={isReadOnly}
                            required
                            onChange={(event) =>
                              setVariantDrafts((prev) =>
                                prev.map((item) =>
                                  item.id === draft.id
                                    ? { ...item, sku: event.target.value }
                                    : item
                                )
                              )
                            }
                          />
                          <Input
                            label={
                              activeStore.currency === "KHR"
                                ? "Price (KHR)"
                                : "Price (USD)"
                            }
                            type="number"
                            step={
                              activeStore.currency === "KHR" ? "100" : "0.01"
                            }
                            min="0"
                            value={draft.priceInput}
                            disabled={isReadOnly}
                            required
                            onChange={(event) =>
                              setVariantDrafts((prev) =>
                                prev.map((item) =>
                                  item.id === draft.id
                                    ? {
                                        ...item,
                                        priceInput: event.target.value,
                                      }
                                    : item
                                )
                              )
                            }
                          />
                          {draft.isNew ? (
                            <Input
                              label="Initial stock"
                              type="number"
                              min="0"
                              value={draft.initialStock}
                              disabled={isReadOnly}
                              onChange={(event) =>
                                setVariantDrafts((prev) =>
                                  prev.map((item) =>
                                    item.id === draft.id
                                      ? {
                                          ...item,
                                          initialStock: event.target.value,
                                        }
                                      : item
                                  )
                                )
                              }
                            />
                          ) : (
                            <Input
                              label="Low stock alert"
                              type="number"
                              min="0"
                              value={draft.lowStockThreshold}
                              disabled={isReadOnly}
                              onChange={(event) =>
                                setVariantDrafts((prev) =>
                                  prev.map((item) =>
                                    item.id === draft.id
                                      ? {
                                          ...item,
                                          lowStockThreshold: event.target.value,
                                        }
                                      : item
                                  )
                                )
                              }
                            />
                          )}
                          <div className="flex min-w-0 items-end gap-2">
                            <div className="min-w-0 flex-1">
                              <Input
                                label="Barcode"
                                placeholder="8850123456789"
                                value={draft.barcode}
                                disabled={isReadOnly}
                                onChange={(event) =>
                                  setVariantDrafts((prev) =>
                                    prev.map((item) =>
                                      item.id === draft.id
                                        ? { ...item, barcode: event.target.value }
                                        : item
                                    )
                                  )
                                }
                              />
                            </div>
                            {!isReadOnly ? (
                              <Button
                                type="button"
                                mode="secondary"
                                aria-label="Scan barcode"
                                className="shrink-0"
                                onClick={() => setScanVariantId(draft.id)}
                                iconStart={
                                  <ScanBarcodeIcon className="size-4" aria-hidden="true" />
                                }
                              />
                            ) : null}
                          </div>
                          <Input
                            label="Live sale code"
                            placeholder="e.g. A01"
                            value={draft.liveCode}
                            disabled={isReadOnly}
                            onChange={(event) =>
                              setVariantDrafts((prev) =>
                                prev.map((item) =>
                                  item.id === draft.id
                                    ? {
                                        ...item,
                                        liveCode: event.target.value.toUpperCase(),
                                      }
                                    : item
                                )
                              )
                            }
                          />
                        </div>
                      </div>
                    )
                  })}

                  {isCreate && canEditCatalog ? (
                    <div className="pt-4">
                      <Button
                        type="button"
                        mode="ghost"
                        iconStart={
                          <HugeiconsIcon
                            icon={Add01Icon}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        }
                        onClick={() =>
                          setVariantDrafts((prev) => [
                            ...prev,
                            {
                              id: `var-new-${Date.now()}-${prev.length}`,
                              isNew: true,
                              title: `Option ${prev.length + 1}`,
                              sku: `HB-${Date.now().toString().slice(-4)}-${prev.length + 1}`,
                              priceInput: defaultPriceInput(
                                activeStore.currency
                              ),
                              lowStockThreshold: "5",
                              barcode: "",
                              liveCode: "",
                              initialStock: "10",
                              onHand: 10,
                              reserved: 0,
                            },
                          ])
                        }
                      >
                        Add option
                      </Button>
                    </div>
                  ) : null}
                </div>
              )}
            </section>
          </div>

          {/* Sidebar column */}
          <div className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-20 lg:col-span-4">
            {/* Telegram */}
            <section className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-body-regular-medium text-text-primary">
                  Telegram
                </h2>
                <p className="text-body-mini-regular text-text-secondary">
                  Published items appear in your Telegram bot and Mini App.
                </p>
              </div>

              {isCreate ? (
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-small-medium text-text-primary">
                      Post to Telegram channel
                    </span>
                    <span className="text-body-mini-regular text-text-secondary">
                      {activeStore.telegramChannelId
                        ? `Share to ${activeStore.telegramChannelId} when publishing.`
                        : "Set a Telegram channel in Store settings to enable."}
                    </span>
                  </div>
                  <Switch
                    checked={postToChannel}
                    disabled={
                      isReadOnly ||
                      !activeStore.botConnected ||
                      !activeStore.telegramChannelId
                    }
                    onCheckedChange={setPostToChannel}
                    aria-label="Post to Telegram channel"
                  />
                </div>
              ) : product ? (
                <div className="flex flex-col gap-3">
                  {activeStore.botUsername ? (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-body-small-medium text-text-primary">
                        Telegram deep link
                      </span>
                      <div className="flex items-center gap-2">
                        <Input
                          readOnly
                          value={buildProductDeepLink(
                            activeStore.botUsername,
                            product.id
                          )}
                          aria-label="Telegram product deep link"
                          className="font-mono text-body-mini-regular"
                        />
                        <Button
                          type="button"
                          mode="secondary"
                          iconStart={
                            <HugeiconsIcon
                              icon={Copy01Icon}
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                          }
                          onClick={() => {
                            const url = buildProductDeepLink(
                              activeStore.botUsername,
                              product.id
                            )
                            void navigator.clipboard.writeText(url).then(() => {
                              toast.success({ heading: "Product link copied" })
                            })
                          }}
                        >
                          Copy
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-body-mini-regular text-text-secondary">
                      Connect your Telegram bot in Store settings to generate a
                      shareable product link.
                    </p>
                  )}

                  {canEditCatalog ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-body-small-medium text-text-primary">
                          Channel card
                        </span>
                        {product.telegramChannelMessageId ? (
                          <Badge title="Posted" type="green" size="micro" />
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        mode="secondary"
                        iconStart={
                          <HugeiconsIcon
                            icon={SentIcon}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        }
                        disabled={
                          !activeStore.botConnected ||
                          !activeStore.telegramChannelId ||
                          !product.active ||
                          saving ||
                          deleting
                        }
                        loading={{ isLoading: postingChannel }}
                        onClick={() => void handlePostChannel()}
                      >
                        {product.telegramChannelMessageId
                          ? "Repost to channel"
                          : "Post to channel"}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>

            {/* Summary & Danger zone */}
            <section className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
              <h2 className="text-body-regular-medium text-text-primary">
                Summary
              </h2>

              <div className="flex flex-col gap-2.5 text-body-small-regular">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-text-secondary">Price range</span>
                  <span className="font-medium text-text-primary tabular-nums">
                    {priceSummary}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-text-secondary">Variants</span>
                  <span className="font-medium text-text-primary tabular-nums">
                    {displayedDrafts.length}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-text-secondary">Available stock</span>
                  <span className="font-medium text-text-primary tabular-nums">
                    {totalStock}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-text-secondary">Photos</span>
                  <span className="font-medium text-text-primary tabular-nums">
                    {images.length} / 10
                  </span>
                </div>
              </div>

              {!isCreate && canEditCatalog && product ? (
                <>
                  <Separator />
                  <div className="flex flex-col gap-2">
                    <span className="text-body-mini-regular text-text-secondary">
                      Products with past orders are archived and hidden from
                      your storefront.
                    </span>
                    <Button
                      type="button"
                      mode="destructive"
                      className="self-start"
                      disabled={saving || deleting}
                      iconStart={
                        <HugeiconsIcon
                          icon={Delete02Icon}
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      }
                      onClick={() => setDeleteConfirmOpen(true)}
                    >
                      Delete product
                    </Button>
                  </div>
                </>
              ) : null}
            </section>
          </div>
        </div>
      </form>

      {product ? (
        <>
          <AdjustStockDialog
            target={adjustTarget}
            onClose={() => setAdjustTarget(null)}
            onConfirm={adjustStock}
          />

          <ConfirmDialog
            open={deleteConfirmOpen}
            onOpenChange={(nextOpen) => {
              if (!deletingRef.current) setDeleteConfirmOpen(nextOpen)
            }}
            title="Delete this product?"
            description={`“${product.name}” will be removed from your active catalog. Products with past orders will be archived and hidden from your storefront.`}
            confirmText="Delete product"
            variant="destructive"
            isLoading={deleting}
            onConfirm={() => void handleConfirmDelete()}
          />
        </>
      ) : null}

      <BarcodeScannerDialog
        open={Boolean(scanVariantId)}
        onOpenChange={(open) => {
          if (!open) setScanVariantId(null)
        }}
        onDetected={(code) => {
          if (!scanVariantId) return
          setVariantDrafts((prev) =>
            prev.map((item) =>
              item.id === scanVariantId ? { ...item, barcode: code } : item
            )
          )
          setScanVariantId(null)
        }}
      />

      <ImageCropperDialog
        open={Boolean(cropImageFile)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setCropImageFile(null)
        }}
        file={cropImageFile}
        title="Crop product photo"
        shape="rect"
        aspectPresets={DEFAULT_IMAGE_CROP_PRESETS}
        initialAspectId="square"
        confirmLabel="Upload photo"
        onConfirm={(croppedFile) => uploadProductFiles([croppedFile])}
      />
    </>
  )
}
