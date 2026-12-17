"use client"

import * as React from "react"
import { ImageCropperDialog } from "@/components/ui/image-cropper-dialog"
import {
  LightboxImage,
  type LightboxMediaItem,
} from "@/components/ui/image-lightbox"
import {
  ScanBarcodeIcon,
  UploadIcon
} from "lucide-react"
import { BarcodeScannerDialog } from "@/components/pos/barcode-scanner-dialog"
import { buildProductDeepLink } from "@hangbong/contracts"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { useDrawerStore } from "@workspace/ui/components/ui/drawer"
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { CategoryCombobox } from "@/components/dashboard/category-combobox"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { MediaPickerDialog } from "@/components/media/media-picker-dialog"
import { useUploadProductImage } from "@/hooks"
import {
  formatMoney,
  hasStorePermission,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"
import { DEFAULT_IMAGE_CROP_PRESETS } from "@/lib/image-crop"
import { mergeSelectedMediaUrls } from "@/lib/media-library"
import { toSafeMediaUrl } from "@/lib/media-url"
import { inferImageMimeType, uploadValidatedImages } from "@/lib/upload-image"
import { HugeiconsIcon } from "@hugeicons/react";
import { Copy01Icon, Add01Icon, SentIcon, Delete02Icon, Cancel01Icon } from "@hugeicons/core-free-icons";

export function ProductDetailsDrawer({
  product,
  onClose,
  onAdjustStock,
}: {
  product: ProductRecord | null
  onClose: () => void
  onAdjustStock: (product: ProductRecord, variant: ProductVariant) => void
}) {
  if (!product) return null
  return (
    <ProductDetailsDrawerInner
      key={product.id}
      product={product}
      onClose={onClose}
      onAdjustStock={onAdjustStock}
    />
  )
}

type EditableVariantDraft = {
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

function formatPriceInput(priceMinor: number, storeCurrency: "USD" | "KHR"): string {
  if (storeCurrency === "KHR") return String(priceMinor)
  return (priceMinor / 100).toFixed(2)
}

function parsePriceInput(raw: string, storeCurrency: "USD" | "KHR"): number {
  const cleaned = raw.replace(/,/g, "").trim()
  const value = Number.parseFloat(cleaned)
  if (!Number.isFinite(value) || value < 0) return 0
  return storeCurrency === "KHR" ? Math.round(value) : Math.round(value * 100)
}

function ProductDetailsDrawerInner({
  product,
  onClose,
  onAdjustStock,
}: {
  product: ProductRecord
  onClose: () => void
  onAdjustStock: (product: ProductRecord, variant: ProductVariant) => void
}) {
  const {
    activeStore,
    role,
    locale,
    currency,
    categories,
    addCategory,
    updateProduct,
    deleteProduct,
    postProductToChannel,
  } = useHangBong()

  const canEditCatalog = hasStorePermission(role, "catalog:edit")
  const canDeleteMedia = hasStorePermission(role, "media:delete")
  const canAdjustStock = hasStorePermission(role, "inventory:adjust")
  const [mediaPickerOpen, setMediaPickerOpen] = React.useState(false)

  const [name, setName] = React.useState(product.name)
  const [nameKm, setNameKm] = React.useState(product.nameKm)
  const [categoryId, setCategoryId] = React.useState(product.categoryId)
  const [description, setDescription] = React.useState(product.description)
  const [active, setActive] = React.useState(product.active)
  const [images, setImages] = React.useState<string[]>(() => {
    const initial = [
      ...(product.imageUrl ? [product.imageUrl] : []),
      ...(product.galleryUrls ?? []),
    ]
    return [...new Set(initial.filter(Boolean))]
  })
  const [variantDrafts, setVariantDrafts] = React.useState<
    EditableVariantDraft[]
  >(() =>
    product.variants.map((variant) => ({
      id: variant.id,
      isNew: false,
      title: variant.title,
      sku: variant.sku,
      priceInput: formatPriceInput(variant.priceMinor, activeStore.currency),
      lowStockThreshold: String(variant.lowStockThreshold),
      barcode: variant.barcode ?? "",
      liveCode: variant.liveCode ?? "",
      initialStock: String(variant.onHand),
      onHand: variant.onHand,
      reserved: variant.reserved,
    }))
  )
  const [uploadingImage, setUploadingImage] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [postingChannel, setPostingChannel] = React.useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false)
  const [scanVariantId, setScanVariantId] = React.useState<string | null>(null)
  const [deleting, setDeleting] = React.useState(false)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const uploadingRef = React.useRef(false)
  const savingRef = React.useRef(false)
  const postingChannelRef = React.useRef(false)
  const deletingRef = React.useRef(false)
  const uploadImageMutation = useUploadProductImage(activeStore.id)

  const sortedCategories = React.useMemo(
    () => [...categories].sort((a, b) => a.order - b.order),
    [categories]
  )

  const [cropImageFile, setCropImageFile] = React.useState<File | null>(null)
  const uploadProductFiles = async (files: File[]) => {
    if (files.length === 0 || uploadingRef.current) return
    uploadingRef.current = true
    setUploadingImage(true)
    try {
      const uploaded = await uploadValidatedImages({
        files,
        maxRemaining: 10 - images.length,
        maxReachedMessage: "Maximum 10 images per product",
        upload: uploadImageMutation.mutate,
      })
      if (uploaded.length > 0) {
        setImages((prev) => [...prev, ...uploaded].slice(0, 10))
        toast.success({
          heading:
            uploaded.length === 1
              ? "Image uploaded"
              : `Uploaded ${uploaded.length} images`,
        })
      }
    } finally {
      uploadingRef.current = false
      setUploadingImage(false)
    }
  }

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ""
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

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canEditCatalog || savingRef.current || deletingRef.current || !name.trim()) return
    const cleanedVariants = variantDrafts.map((draft, idx) => ({
      id: draft.id,
      title: draft.title.trim() || `Option ${idx + 1}`,
      sku: draft.sku.trim(),
      priceMinor: parsePriceInput(draft.priceInput, activeStore.currency),
      onHand: draft.isNew
        ? Math.max(0, Number.parseInt(draft.initialStock, 10) || 0)
        : draft.onHand,
      reserved: draft.reserved,
      lowStockThreshold: Math.max(
        0,
        Number.parseInt(draft.lowStockThreshold, 10) || 0
      ),
      barcode: draft.barcode.trim() || null,
      liveCode: draft.liveCode.trim().toUpperCase() || null,
    }))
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
    setSaving(true)
    try {
      const ok = await updateProduct(product.id, {
        name: name.trim(),
        nameKm: nameKm.trim() || name.trim(),
        categoryId,
        description: description.trim(),
        active,
        imageUrl: images[0] ?? null,
        galleryUrls: images,
        variants: cleanedVariants,
      })
      if (ok) onClose()
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const handlePostChannel = async () => {
    if (postingChannelRef.current) return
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
    if (deletingRef.current || savingRef.current) return
    deletingRef.current = true
    setDeleting(true)
    try {
      const ok = await deleteProduct(product.id)
      if (ok) {
        setDeleteConfirmOpen(false)
        onClose()
      }
    } finally {
      deletingRef.current = false
      setDeleting(false)
    }
  }

  const PRODUCT_DETAILS_DRAWER_ID = "dashboard-product-details"
  const PRODUCT_DETAILS_FORM_ID = "dashboard-product-details-form"

  const onCloseRef = React.useRef(onClose)
  const programmaticCloseRef = React.useRef(false)
  const openedRef = React.useRef(false)

  React.useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  const drawerContent = (
    <form
      id={PRODUCT_DETAILS_FORM_ID}
      onSubmit={(event) => void handleSave(event)}
      className="flex flex-col gap-6"
    >
            {/* Product image album */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Product photos ({images.length} / 10)
                </span>
                <span className="text-body-mini-regular text-text-tertiary">
                  2+ photos send as a Telegram album
                </span>
              </div>
              {images.length > 0 ? (
                <div className="grid grid-cols-4 gap-2">
                  {(() => {
                    const gallery: LightboxMediaItem[] = images
                      .map((raw, i) => ({
                        src: toSafeMediaUrl(raw) ?? "",
                        alt: `${product.name} photo ${i + 1}`,
                      }))
                      .filter((item) => Boolean(item.src))
                    return gallery.map((item, idx) => {
                      const safeUrl = item.src
                      const url = images[idx] ?? safeUrl
                      return (
                    <div
                      key={`${url}-${idx}`}
                      className="relative aspect-square overflow-hidden rounded-lg bg-bg-secondary ring-1 ring-inset ring-border"
                    >
                      <LightboxImage
                        src={safeUrl}
                        alt={item.alt ?? product.name}
                        width={120}
                        height={120}
                        gallery={gallery}
                        initialIndex={idx}
                        overDrawer
                        buttonClassName="size-full"
                        className="size-full object-cover"
                      />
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
                              className="absolute bottom-1 left-1 cursor-pointer rounded-sm bg-bg-primary/90 px-1.5 py-0.5 text-body-micro-medium text-text-primary hover:bg-bg-primary"
                            >
                              Cover
                            </button>
                          ) : (
                            <span className="absolute bottom-1 left-1 rounded-sm bg-bg-primary/90 px-1.5 py-0.5 text-body-micro-medium text-text-secondary">
                              Cover
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label="Remove photo"
                            onClick={() =>
                              setImages((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="absolute top-1 right-1 flex size-5 cursor-pointer items-center justify-center rounded-full bg-bg-primary/90 text-text-primary hover:bg-bg-primary"
                          >
                            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" className="size-3" />
                          </button>
                        </>
                      ) : null}
                    </div>
                      )
                    })
                  })()}
                </div>
              ) : null}
              {canEditCatalog && images.length < 10 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                    className="hidden"
                    onChange={(event) => void handleFileChange(event)}
                  />
                  <Button
                    type="button"
                    mode="secondary"
                    iconStart={<UploadIcon aria-hidden="true" />}
                    loading={{ isLoading: uploadingImage }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {images.length > 0 ? "Add more photos" : "Upload photos"}
                  </Button>
                  <Button
                    type="button"
                    mode="secondary"
                    disabled={uploadingImage}
                    onClick={() => setMediaPickerOpen(true)}
                  >
                    {locale === "km" ? "ជ្រើសពីបណ្ណាល័យ" : "Add media"}
                  </Button>
                </div>
              ) : null}
            </section>

            <Separator />

            {/* Core product fields */}
            <section className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Product name
                </span>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label={
                      <span className="text-body-mini-medium text-text-secondary">
                        English
                      </span>
                    }
                    value={name}
                    disabled={!canEditCatalog}
                    onChange={(event) => setName(event.target.value)}
                    required
                  />
                  <Input
                    label={
                      <span className="text-body-mini-medium text-text-secondary">
                        Khmer
                      </span>
                    }
                    value={nameKm}
                    disabled={!canEditCatalog}
                    onChange={(event) => setNameKm(event.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="edit-product-category"
                  className="text-body-small-medium text-text-primary"
                >
                  Category
                </label>
                <CategoryCombobox
                  id="edit-product-category"
                  categories={sortedCategories}
                  value={categoryId}
                  disabled={!canEditCatalog}
                  onValueChange={setCategoryId}
                  onCreateCategory={canEditCatalog ? addCategory : undefined}
                  locale={locale}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="edit-product-description"
                  className="text-body-small-medium text-text-primary"
                >
                  Description
                </label>
                <Textarea
                  id="edit-product-description"
                  rows={3}
                  disabled={!canEditCatalog}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <label
                    htmlFor="product-details-published"
                    className="text-body-small-medium text-text-primary"
                  >
                    Published
                  </label>
                  <span className="text-body-mini-regular text-text-secondary">
                    Published products appear in your Telegram bot photo feed
                    and Mini App. Turn off to keep as draft.
                  </span>
                </div>
                <Switch
                  id="product-details-published"
                  checked={active}
                  disabled={!canEditCatalog}
                  onCheckedChange={setActive}
                />
              </div>
            </section>

            <Separator />

            {/* Telegram sharing & channel publishing */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Telegram sharing
                </span>
                {product.telegramChannelMessageId ? (
                  <Badge
                    title="Posted to channel"
                    type="green"
                    size="micro"
                  />
                ) : null}
              </div>
              {activeStore.botUsername ? (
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
                    iconStart={<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} aria-hidden="true" />}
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
                    Copy link
                  </Button>
                </div>
              ) : (
                <p className="text-body-mini-regular text-text-secondary">
                  Connect your Telegram bot in Store settings to generate a
                  shareable product link.
                </p>
              )}
              {canEditCatalog ? (
                <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-body-mini-regular text-text-secondary">
                    {activeStore.telegramChannelId
                      ? `Channel ${activeStore.telegramChannelId} · caption syncs automatically when stock changes.`
                      : "Set a Telegram channel in Store settings to publish product cards."}
                  </span>
                  <Button
                    type="button"
                    mode="secondary"
                    iconStart={<HugeiconsIcon icon={SentIcon} strokeWidth={2} aria-hidden="true" />}
                    disabled={
                      !activeStore.botConnected ||
                      !activeStore.telegramChannelId ||
                      !active ||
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
            </section>

            <Separator />

            {/* Variants & stock */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Variants and pricing
                </span>
                {canEditCatalog ? (
                  <Button
                    type="button"
                    mode="ghost"
                    size="micro"
                    iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                    onClick={() =>
                      setVariantDrafts((prev) => [
                        ...prev,
                        {
                          id: `new-${Date.now()}-${prev.length}`,
                          isNew: true,
                          title: `Option ${prev.length + 1}`,
                          sku: `HB-${Date.now().toString().slice(-4)}-${prev.length + 1}`,
                          priceInput:
                            activeStore.currency === "KHR" ? "10000" : "3.50",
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
              <div className="divide-y divide-border-gray">
                {variantDrafts.map((draft, idx) => {
                  const existingVariant = product.variants.find(
                    (item) => item.id === draft.id
                  )
                  const available = Math.max(0, draft.onHand - draft.reserved)
                  const lowThreshold =
                    Number.parseInt(draft.lowStockThreshold, 10) || 0
                  const isOut = !draft.isNew && available === 0
                  const isLow =
                    !draft.isNew && !isOut && available <= lowThreshold
                  return (
                    <div
                      key={draft.id}
                      className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-body-mini-medium text-text-secondary">
                            {draft.isNew ? "New variant" : `Variant ${idx + 1}`}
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
                        </div>
                        <div className="flex items-center gap-1.5">
                          {canAdjustStock && existingVariant ? (
                            <Button
                              type="button"
                              mode="secondary"
                              size="micro"
                              onClick={() =>
                                onAdjustStock(product, existingVariant)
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
                              iconStart={<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />}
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

                      {canEditCatalog ? (
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <Input
                            label="Option title"
                            value={draft.title}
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
                            step={activeStore.currency === "KHR" ? "100" : "0.01"}
                            min="0"
                            value={draft.priceInput}
                            required
                            onChange={(event) =>
                              setVariantDrafts((prev) =>
                                prev.map((item) =>
                                  item.id === draft.id
                                    ? { ...item, priceInput: event.target.value }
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
                          </div>
                          <Input
                            label="Live sale code"
                            placeholder="e.g. A01"
                            value={draft.liveCode}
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
                      ) : (
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {draft.title}{" "}
                            <span className="font-mono text-body-mini-regular text-text-tertiary">
                              {draft.sku}
                            </span>
                          </span>
                          <span className="text-body-mini-medium text-text-primary tabular-nums">
                            {formatMoney(
                              parsePriceInput(
                                draft.priceInput,
                                activeStore.currency
                              ),
                              currency
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          </form>
  )

  const drawerHeader = {
    title: product.name,
    headerEnd: (
      <div className="flex items-center gap-2">
        <Badge
          title={product.active ? "Published" : "Draft"}
          type={product.active ? "green" : "gray"}
          size="small"
        />
        <span className="text-body-mini-regular text-text-secondary tabular-nums">
          {new Intl.PluralRules("en-US").select(product.variants.length) === "one"
            ? `${product.variants.length} variant`
            : `${product.variants.length} variants`}
        </span>
      </div>
    ),
    showCloseButton: true,
  }

  const drawerFooter = {
    customRenderer: ({ closeDrawer }: { closeDrawer: () => void }) =>
      canEditCatalog ? (
        <div className="flex justify-between gap-2 border-t border-fill-quaternary p-4">
          <Button
            type="button"
            mode="ghost"
            disabled={saving || deleting}
            iconStart={<HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" />}
            onClick={() => setDeleteConfirmOpen(true)}
          >
            Delete
          </Button>
          <div className="flex gap-2">
            <Button
              type="button"
              mode="ghost"
              disabled={saving || deleting}
              onClick={closeDrawer}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form={PRODUCT_DETAILS_FORM_ID}
              mode="primary"
              iconStart="check"
              disabled={deleting}
              loading={{ isLoading: saving }}
            >
              Save changes
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-2 border-t border-fill-quaternary p-4">
          <Button type="button" mode="secondary" onClick={closeDrawer}>
            Close
          </Button>
        </div>
      ),
  }

  React.useEffect(() => {
    if (!openedRef.current) {
      openedRef.current = true
      useDrawerStore.getState().openDrawer({
        id: PRODUCT_DETAILS_DRAWER_ID,
        placement: "right",
        width: 800,
        header: drawerHeader,
        content: drawerContent,
        footer: drawerFooter,
        beforeClose: () => !savingRef.current && !deletingRef.current,
        onClose: () => {
          openedRef.current = false
          if (!programmaticCloseRef.current) {
            onCloseRef.current()
          }
        },
      })
    } else {
      useDrawerStore.getState().updateDrawer(PRODUCT_DETAILS_DRAWER_ID, {
        width: 800,
        header: drawerHeader,
        content: drawerContent,
        footer: drawerFooter,
      })
    }
  })

  React.useEffect(() => {
    return () => {
      if (openedRef.current) {
        openedRef.current = false
        programmaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(PRODUCT_DETAILS_DRAWER_ID)
        programmaticCloseRef.current = false
      }
    }
  }, [])

  return (
    <>
      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={(nextOpen) => {
          if (!deletingRef.current) setDeleteConfirmOpen(nextOpen)
        }}
        title="Delete this product?"
        description={`“${product.name}” will be removed from your active catalog. Products with past orders will be archived and hidden from your storefront.`}
        confirmText="Delete product"
        variant="destructive"
        overlayZIndex="drawer"
        isLoading={deleting}
        onConfirm={() => void handleConfirmDelete()}
      />

      <BarcodeScannerDialog
        open={Boolean(scanVariantId)}
        overlayZIndex="drawer"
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

      <MediaPickerDialog
        open={mediaPickerOpen}
        onOpenChange={setMediaPickerOpen}
        storeId={activeStore.id}
        locale={locale}
        existingUrls={images}
        maxSelect={Math.max(0, 10 - images.length)}
        canUpload={canEditCatalog}
        canDelete={canDeleteMedia}
        overlayZIndex="drawer"
        onSelect={(selectedUrls) => {
          setImages((prev) => mergeSelectedMediaUrls(prev, selectedUrls, 10))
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
        overlayZIndex="drawer"
        onConfirm={(croppedFile) => uploadProductFiles([croppedFile])}
      />
    </>
  )
}
