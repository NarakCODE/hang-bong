"use client"

import * as React from "react"
import Image from "next/image"
import { Trash2Icon, UploadIcon, XIcon } from "lucide-react"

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
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/ui/sheet"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { CategoryCombobox } from "@/components/dashboard/category-combobox"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { useUploadProductImage } from "@/hooks"
import {
  formatMoney,
  hasStorePermission,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"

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
  } = useHangBong()

  const canEditCatalog = hasStorePermission(role, "catalog:edit")
  const canAdjustStock = hasStorePermission(role, "inventory:adjust")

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
  const [uploadingImage, setUploadingImage] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const uploadImageMutation = useUploadProductImage(activeStore.id)

  const sortedCategories = React.useMemo(
    () => [...categories].sort((a, b) => a.order - b.order),
    [categories]
  )

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ""
    if (files.length === 0) return
    const allowed = ["image/jpeg", "image/png", "image/webp"] as const
    const remainingSlots = Math.max(0, 10 - images.length)
    const batch = files.slice(0, remainingSlots)
    if (batch.length === 0) {
      toast.warning({ heading: "Maximum 10 images per product" })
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
      setImages((prev) => [...prev, ...uploaded].slice(0, 10))
      toast.success({
        heading:
          uploaded.length === 1
            ? "Image uploaded"
            : `Uploaded ${uploaded.length} images`,
      })
    }
  }

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canEditCatalog || saving || !name.trim()) return
    setSaving(true)
    const ok = await updateProduct(product.id, {
      name: name.trim(),
      nameKm: nameKm.trim() || name.trim(),
      categoryId,
      description: description.trim(),
      active,
      imageUrl: images[0] ?? null,
      galleryUrls: images,
    })
    setSaving(false)
    if (ok) onClose()
  }

  const handleConfirmDelete = async () => {
    if (deleting) return
    setDeleting(true)
    const ok = await deleteProduct(product.id)
    setDeleting(false)
    if (ok) {
      setDeleteConfirmOpen(false)
      onClose()
    }
  }

  return (
    <>
      <Sheet open onOpenChange={(open) => !open && onClose()}>
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-y-auto border-border-gray bg-bg-primary p-0 text-text-primary shadow-high duration-200 ease-out data-closed:duration-150 sm:max-w-lg"
        >
          <SheetHeader className="border-b border-border-gray px-6 py-4">
            <div className="flex items-center gap-2 pr-8">
              <SheetTitle className="truncate text-title-mini-medium text-text-primary">
                {product.name}
              </SheetTitle>
              <Badge
                title={product.active ? "Published" : "Draft"}
                type={product.active ? "green" : "gray"}
                size="small"
              />
            </div>
            <SheetDescription className="text-body-mini-regular text-text-secondary">
              {product.variants.length}{" "}
              {product.variants.length === 1 ? "variant" : "variants"}
            </SheetDescription>
          </SheetHeader>

          <form
            onSubmit={(event) => void handleSave(event)}
            className="flex flex-col gap-6 p-6"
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
                  {images.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="relative aspect-square overflow-hidden rounded-lg bg-bg-secondary ring-1 ring-inset ring-border"
                    >
                      <Image
                        src={url}
                        alt={`${product.name} photo ${idx + 1}`}
                        width={120}
                        height={120}
                        unoptimized
                        className="size-full object-cover"
                      />
                      {canEditCatalog ? (
                        <button
                          type="button"
                          aria-label="Remove photo"
                          onClick={() =>
                            setImages((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="absolute top-1 right-1 flex size-5 cursor-pointer items-center justify-center rounded-full bg-bg-primary/90 text-text-primary hover:bg-bg-primary"
                        >
                          <XIcon aria-hidden="true" className="size-3" />
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
              {canEditCatalog && images.length < 10 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(event) => void handleFileChange(event)}
                  />
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    iconStart={<UploadIcon aria-hidden="true" />}
                    loading={{ isLoading: uploadingImage }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {images.length > 0 ? "Add more photos" : "Upload photos"}
                  </Button>
                </div>
              ) : null}
            </section>

            <Separator />

            {/* Core product fields */}
            <section className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Product name (English)"
                  value={name}
                  disabled={!canEditCatalog}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
                <Input
                  label="Product name (Khmer)"
                  value={nameKm}
                  disabled={!canEditCatalog}
                  onChange={(event) => setNameKm(event.target.value)}
                />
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
                  <span className="text-body-small-medium text-text-primary">
                    Published
                  </span>
                  <span className="text-body-mini-regular text-text-secondary">
                    Published products appear in your Telegram bot photo feed
                    and Mini App. Turn off to keep as draft.
                  </span>
                </div>
                <Switch
                  checked={active}
                  disabled={!canEditCatalog}
                  onCheckedChange={setActive}
                />
              </div>
            </section>

            <Separator />

            {/* Variants & stock */}
            <section className="flex flex-col gap-3">
              <span className="text-body-small-medium text-text-primary">
                Variants and inventory
              </span>
              <div className="divide-y divide-border-gray">
                {product.variants.map((variant) => {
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
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {variant.title}
                          </span>
                          <span className="font-mono text-body-mini-regular text-text-tertiary">
                            {variant.sku}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="text-body-mini-medium text-text-primary tabular-nums">
                            {formatMoney(variant.priceMinor, currency)}
                          </span>
                          <Badge
                            title={
                              isOut
                                ? "Out of stock"
                                : `${available} available`
                            }
                            type={isOut ? "red" : isLow ? "amber" : "green"}
                            size="micro"
                          />
                        </div>
                      </div>
                      {canAdjustStock ? (
                        <Button
                          type="button"
                          mode="secondary"
                          size="micro"
                          onClick={() => onAdjustStock(product, variant)}
                        >
                          Adjust stock
                        </Button>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </section>

            {canEditCatalog ? (
              <>
                <Separator />
                <div className="flex items-center justify-between gap-3">
                  <Button
                    type="button"
                    mode="ghost"
                    size="small"
                    iconStart={<Trash2Icon aria-hidden="true" />}
                    onClick={() => setDeleteConfirmOpen(true)}
                  >
                    Delete
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      mode="secondary"
                      size="small"
                      onClick={onClose}
                    >
                      Close
                    </Button>
                    <Button
                      type="submit"
                      mode="primary"
                      size="small"
                      loading={{ isLoading: saving }}
                    >
                      Save changes
                    </Button>
                  </div>
                </div>
              </>
            ) : null}
          </form>
        </SheetContent>
      </Sheet>

      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete product</DialogTitle>
            <DialogDescription>
              Products with past orders will be archived and hidden from your
              storefront.
            </DialogDescription>
            <DialogCloseButton />
          </DialogHeader>
          <DialogBody>
            <p className="text-body-small-regular text-text-secondary">
              Remove <span className="text-text-primary">{product.name}</span>{" "}
              from your active catalog?
            </p>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              mode="secondary"
              size="small"
              onClick={() => setDeleteConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              mode="destructive"
              size="small"
              loading={{ isLoading: deleting }}
              onClick={() => void handleConfirmDelete()}
            >
              Delete product
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
