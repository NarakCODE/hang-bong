"use client"

import * as React from "react"
import { ImageCropperDialog } from "@/components/ui/image-cropper-dialog"
import { LightboxImage } from "@/components/ui/image-lightbox"
import { UploadIcon } from "lucide-react"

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
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { CategoryCombobox } from "@/components/dashboard/category-combobox"
import { MediaPickerDialog } from "@/components/media/media-picker-dialog"
import { useUploadProductImage } from "@/hooks"
import type {
  CategoryRecord,
  Locale,
  ProductRecord,
  ProductVariant,
} from "@/lib/hangbong-types"
import { DEFAULT_IMAGE_CROP_PRESETS } from "@/lib/image-crop"
import { mergeSelectedMediaUrls } from "@/lib/media-library"
import { toSafeMediaUrl } from "@/lib/media-url"
import { inferImageMimeType, uploadValidatedImages } from "@/lib/upload-image"
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Cancel01Icon } from "@hugeicons/core-free-icons";

const DEFAULT_VARIANT_DRAFTS = [
  { title: "Regular", sku: "HB-NEW-REG", priceUsd: "3.00", stock: "15" },
  { title: "Large", sku: "HB-NEW-LRG", priceUsd: "3.75", stock: "10" },
]

export function AddProductDialog({
  open,
  onOpenChange,
  storeId,
  botConnected,
  telegramChannelId,
  categories,
  canEditCatalog,
  canDeleteMedia = false,
  locale,
  onAddCategory,
  onCreateProduct,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  storeId: string
  botConnected: boolean
  telegramChannelId?: string
  categories: CategoryRecord[]
  canEditCatalog: boolean
  canDeleteMedia?: boolean
  locale: Locale
  onAddCategory: (name: string, nameKm?: string) => Promise<CategoryRecord | null>
  onCreateProduct: (
    product: Omit<ProductRecord, "id"> & { postToChannel?: boolean }
  ) => Promise<boolean>
}) {
  const [newName, setNewName] = React.useState("")
  const [newNameKm, setNewNameKm] = React.useState("")
  const [newCategoryId, setNewCategoryId] = React.useState(
    categories[0]?.id ?? ""
  )
  const [newDescription, setNewDescription] = React.useState("")
  const [newImages, setNewImages] = React.useState<string[]>([])
  const [uploadingImage, setUploadingImage] = React.useState(false)
  const [cropImageFile, setCropImageFile] = React.useState<File | null>(null)
  const [mediaPickerOpen, setMediaPickerOpen] = React.useState(false)
  const [submittingAction, setSubmittingAction] = React.useState<
    "publish" | "draft" | null
  >(null)
  const submitting = submittingAction !== null
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const uploadingRef = React.useRef(false)
  const submittingRef = React.useRef(false)
  const uploadImageMutation = useUploadProductImage(storeId)
  const [hasMultiVariants, setHasMultiVariants] = React.useState(false)
  const [newPostToChannel, setNewPostToChannel] = React.useState(false)
  const [simplePriceUsd, setSimplePriceUsd] = React.useState("3.50")
  const [simpleStock, setSimpleStock] = React.useState("20")
  const [variantDrafts, setVariantDrafts] = React.useState(
    DEFAULT_VARIANT_DRAFTS
  )

  const uploadProductFiles = async (files: File[]) => {
    if (files.length === 0 || uploadingRef.current) return
    uploadingRef.current = true
    setUploadingImage(true)
    try {
      const uploaded = await uploadValidatedImages({
        files,
        maxRemaining: 10 - newImages.length,
        maxReachedMessage: "Maximum 10 photos per product",
        upload: uploadImageMutation.mutate,
      })
      if (uploaded.length > 0) {
        setNewImages((prev) => [...prev, ...uploaded].slice(0, 10))
        toast.success({
          heading:
            uploaded.length === 1
              ? "Product image uploaded"
              : `Uploaded ${uploaded.length} photos`,
        })
      }
    } finally {
      uploadingRef.current = false
      setUploadingImage(false)
    }
  }

  const handleImageFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ""
    if (files.length === 0 || uploadingRef.current) return
    if (files.length === 1 && 10 - newImages.length > 0) {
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

  const submitProduct = async (targetActive: boolean) => {
    if (submittingRef.current || uploadingRef.current || !newName.trim()) return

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

    submittingRef.current = true
    setSubmittingAction(targetActive ? "publish" : "draft")
    try {
      const ok = await onCreateProduct({
        name: newName.trim(),
        nameKm: newNameKm.trim() || newName.trim(),
        categoryId: newCategoryId,
        description: newDescription.trim() || "Freshly stocked in HangBong.",
        active: targetActive,
        imageLabel: newName.trim(),
        imageUrl: newImages[0] ?? null,
        galleryUrls: newImages,
        postToChannel: targetActive && newPostToChannel,
        variants: builtVariants,
      })
      if (!ok) return

      setNewName("")
      setNewNameKm("")
      setNewDescription("")
      setNewImages([])
      setHasMultiVariants(false)
      setNewPostToChannel(false)
      onOpenChange(false)
    } finally {
      submittingRef.current = false
      setSubmittingAction(null)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && submittingRef.current) return
        onOpenChange(nextOpen)
      }}
    >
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
            onSubmit={(event) => {
              event.preventDefault()
              void submitProduct(true)
            }}
            className="flex flex-col gap-4"
          >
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
                  placeholder="e.g. Iced pandan latte"
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  required
                />
                <Input
                  label={
                    <span className="text-body-mini-medium text-text-secondary">
                      Khmer
                    </span>
                  }
                  placeholder="e.g. កាហ្វេតើយទឹកកក"
                  value={newNameKm}
                  onChange={(event) => setNewNameKm(event.target.value)}
                />
              </div>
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
                        <LightboxImage
                          src={safeUrl}
                          alt={`Product preview ${idx + 1}`}
                          width={96}
                          height={96}
                          gallery={newImages
                            .map((raw, i) => ({
                              src: toSafeMediaUrl(raw) ?? "",
                              alt: `Product preview ${i + 1}`,
                            }))
                            .filter((item) => Boolean(item.src))}
                          initialIndex={idx}
                          overDrawer
                          buttonClassName="size-full"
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
                          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" className="size-3" />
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
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                    className="hidden"
                    onChange={(event) => void handleImageFileChange(event)}
                  />
                  <Button
                    type="button"
                    mode="secondary"
                    iconStart={<UploadIcon aria-hidden="true" />}
                    loading={{ isLoading: uploadingImage }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {newImages.length > 0 ? "Add more photos" : "Upload photos"}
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
                categories={categories}
                value={newCategoryId}
                onValueChange={setNewCategoryId}
                onCreateCategory={canEditCatalog ? onAddCategory : undefined}
                locale={locale}
              />
            </div>

            <Textarea
              label="Description"
              endLabel="Optional"
              value={newDescription}
              onChange={(event) => setNewDescription(event.target.value)}
              placeholder="Short description shown on the Telegram product sheet"
              rows={2}
            />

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
                  className="self-start"
                  iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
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
                <label
                  htmlFor="add-product-post-channel"
                  className="text-body-small-medium text-text-primary"
                >
                  Post to Telegram channel
                </label>
                <span className="text-body-mini-regular text-text-secondary">
                  {telegramChannelId
                    ? `Share a product card to ${telegramChannelId} with an Order Now deep link and auto sold-out sync.`
                    : "Configure a Telegram channel in Store settings to enable channel publishing."}
                </span>
              </div>
              <Switch
                id="add-product-post-channel"
                checked={newPostToChannel}
                disabled={!botConnected || !telegramChannelId}
                onCheckedChange={setNewPostToChannel}
              />
            </div>
          </form>
        </DialogBody>
        <DialogFooter divider>
          <Button
            type="button"
            mode="ghost"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            mode="secondary"
            iconStart="documents"
            disabled={uploadingImage || submitting || !newName.trim()}
            loading={{ isLoading: submittingAction === "draft" }}
            onClick={() => void submitProduct(false)}
          >
            Save as draft
          </Button>
          <Button
            mode="primary"
            type="submit"
            form="add-product-form"
            iconStart="plus"
            disabled={uploadingImage || submitting || !newName.trim()}
            loading={{ isLoading: submittingAction === "publish" }}
          >
            Publish product
          </Button>
        </DialogFooter>
      </DialogContent>

      <MediaPickerDialog
        open={mediaPickerOpen}
        onOpenChange={setMediaPickerOpen}
        storeId={storeId}
        locale={locale}
        existingUrls={newImages}
        maxSelect={Math.max(0, 10 - newImages.length)}
        canUpload={canEditCatalog}
        canDelete={canDeleteMedia}
        overlayZIndex="drawer"
        onSelect={(selectedUrls) => {
          setNewImages((prev) => mergeSelectedMediaUrls(prev, selectedUrls, 10))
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
    </Dialog>
  )
}
