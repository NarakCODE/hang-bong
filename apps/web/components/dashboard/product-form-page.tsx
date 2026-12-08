"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  SlidersHorizontalIcon,
  UploadIcon
} from "lucide-react"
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
import { toSafeMediaUrl } from "@/lib/media-url"
import type {
  ModifierGroup,
  PriceTier,
  ProductCatalogExtras,
} from "@/lib/static-mvp-helpers"
import { uploadValidatedImages } from "@/lib/upload-image"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { Copy01Icon, Add01Icon, SentIcon, Delete02Icon, Cancel01Icon } from "@hugeicons/core-free-icons";

type VariantDraft = {
  id: string
  isNew: boolean
  title: string
  sku: string
  priceInput: string
  lowStockThreshold: string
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

function parsePriceInput(
  raw: string,
  storeCurrency: "USD" | "KHR"
): number {
  const cleaned = raw.replace(/,/g, "").trim()
  const value = Number.parseFloat(cleaned)
  if (!Number.isFinite(value) || value < 0) return 0
  return storeCurrency === "KHR" ? Math.round(value) : Math.round(value * 100)
}

function defaultPriceInput(storeCurrency: "USD" | "KHR"): string {
  return storeCurrency === "KHR" ? "14000" : "3.50"
}

type TierDraft = {
  id: string
  minQty: string
  unitPriceInput: string
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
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
  const [productExtras, setProductExtras] = React.useState<
    Record<string, ProductCatalogExtras>
  >({})
  const saveProductExtras = React.useCallback((extras: ProductCatalogExtras) => {
    setProductExtras((prev) => ({
      ...prev,
      [extras.productId]: extras,
    }))
  }, [])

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

  const initialExtras = React.useMemo(() => {
    if (!product) return undefined
    return (
      productExtras[product.id] ??
      (product.variants[0]?.sku
        ? productExtras[product.variants[0].sku]
        : undefined)
    )
  }, [product, productExtras])

  const [costInputByVariant, setCostInputByVariant] = React.useState<
    Record<string, string>
  >(() => {
    const map: Record<string, string> = {}
    if (product) {
      for (const variant of product.variants) {
        const saved = initialExtras?.costByVariantId?.[variant.id]
        if (typeof saved === "number" && Number.isFinite(saved)) {
          map[variant.id] = formatPriceInput(saved, activeStore.currency)
        }
      }
    }
    return map
  })

  const [tiersByVariant, setTiersByVariant] = React.useState<
    Record<string, TierDraft[]>
  >(() => {
    const map: Record<string, TierDraft[]> = {}
    if (initialExtras?.priceTiersByVariantId) {
      for (const [vid, tiers] of Object.entries(
        initialExtras.priceTiersByVariantId
      )) {
        map[vid] = tiers.map((tier) => ({
          id: tier.id,
          minQty: String(tier.minQty),
          unitPriceInput: formatPriceInput(
            tier.unitPriceMinor,
            activeStore.currency
          ),
        }))
      }
    }
    return map
  })

  const [modifierGroups, setModifierGroups] = React.useState<ModifierGroup[]>(
    () => initialExtras?.modifierGroups ?? []
  )
  const [isPreorder, setIsPreorder] = React.useState(
    () => initialExtras?.isPreorder ?? false
  )
  const [preorderEta, setPreorderEta] = React.useState(
    () => initialExtras?.preorderEta ?? ""
  )
  const [publishAtInput, setPublishAtInput] = React.useState(() =>
    toDatetimeLocalValue(initialExtras?.publishAt)
  )
  const [extrasDirty, setExtrasDirty] = React.useState(false)

  const buildExtrasPayload = React.useCallback(
    (targetProductId: string, drafts: VariantDraft[]): ProductCatalogExtras => {
      const costByVariantId: Record<string, number> = {}
      const priceTiersByVariantId: Record<string, PriceTier[]> = {}
      for (const draft of drafts) {
        const rawCost = costInputByVariant[draft.id]
        if (rawCost !== undefined && rawCost.trim() !== "") {
          costByVariantId[draft.id] = parsePriceInput(
            rawCost,
            activeStore.currency
          )
        }
        const draftTiers = tiersByVariant[draft.id] ?? []
        const cleanedTiers = draftTiers
          .map((tier) => ({
            id: tier.id,
            minQty: Math.max(2, Number.parseInt(tier.minQty, 10) || 2),
            unitPriceMinor: parsePriceInput(
              tier.unitPriceInput,
              activeStore.currency
            ),
          }))
          .filter((tier) => tier.unitPriceMinor >= 0)
          .sort((a, b) => a.minQty - b.minQty)
        if (cleanedTiers.length > 0) {
          priceTiersByVariantId[draft.id] = cleanedTiers
        }
      }

      const publishAtIso = publishAtInput
        ? Number.isNaN(Date.parse(publishAtInput))
          ? null
          : new Date(publishAtInput).toISOString()
        : null

      return {
        productId: targetProductId,
        isPreorder,
        preorderEta: preorderEta.trim(),
        publishAt: publishAtIso,
        modifierGroups,
        costByVariantId,
        priceTiersByVariantId,
      }
    },
    [
      activeStore.currency,
      costInputByVariant,
      isPreorder,
      modifierGroups,
      preorderEta,
      publishAtInput,
      tiersByVariant,
    ]
  )

  const [uploadingImage, setUploadingImage] = React.useState(false)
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
        name.trim() ||
          nameKm.trim() ||
          description.trim() ||
          images.length > 0 ||
          extrasDirty
      )
    : extrasDirty ||
      currentSnapshot !== initialSnapshot ||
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
            orig.lowStockThreshold
        )
      })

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

  const handleImageFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ""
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

  const handleVariantModeChange = (nextMode: string) => {
    if (nextMode !== "single" && nextMode !== "multi") return
    const multi = nextMode === "multi"
    setHasMultiVariants(multi)
    if (multi && variantDrafts.length < 2) {
      const base = variantDrafts[0] ?? buildInitialVariantDrafts(undefined, activeStore.currency)[0]!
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
    const cleanedVariants: ProductVariant[] = activeDrafts.map(
      (draft, idx) => {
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
        }
      }
    )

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
          const fallbackKey = cleanedVariants[0]?.sku
          if (fallbackKey) {
            saveProductExtras(buildExtrasPayload(fallbackKey, activeDrafts))
          }
          setExtrasDirty(false)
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
          saveProductExtras(buildExtrasPayload(product.id, activeDrafts))
          setExtrasDirty(false)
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
                size="small"
                href="/dashboard/products"
                disabled={saving || deleting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                mode="secondary"
                size="small"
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
                size="small"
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
          <div className="flex flex-col gap-6 lg:col-span-8">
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
                    Media gallery
                  </h2>
                  <p className="text-body-mini-regular text-text-secondary">
                    Upload up to 10 photos. Adding 2 or more sends a Telegram album.
                  </p>
                </div>
                <span className="shrink-0 text-body-mini-medium text-text-tertiary tabular-nums">
                  {images.length} / 10
                </span>
              </div>

              {images.length > 0 ? (
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
                  {images.map((url, idx) => {
                    const safeUrl = toSafeMediaUrl(url)
                    if (!safeUrl) return null
                    return (
                      <div
                        key={`${url}-${idx}`}
                        className="group relative aspect-square overflow-hidden rounded-lg bg-bg-secondary ring-1 ring-inset ring-border"
                      >
                        <LightboxImage
                          src={safeUrl}
                          alt={`${pageTitle} photo ${idx + 1}`}
                          width={160}
                          height={160}
                          gallery={images
                            .map((raw, i) => ({
                              src: toSafeMediaUrl(raw) ?? "",
                              alt: `${pageTitle} photo ${i + 1}`,
                            }))
                            .filter((item) => Boolean(item.src))}
                          initialIndex={idx}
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
                                className="absolute bottom-1.5 left-1.5 cursor-pointer rounded-sm bg-bg-primary/95 px-1.5 py-0.5 text-body-micro-medium text-text-primary opacity-95 transition-opacity duration-150 ease-out hover:bg-bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                              >
                                Make cover
                              </button>
                            ) : (
                              <span className="absolute bottom-1.5 left-1.5 rounded-sm bg-bg-primary/95 px-1.5 py-0.5 text-body-micro-medium text-text-secondary">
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
                              className="absolute top-1.5 right-1.5 flex size-6 cursor-pointer items-center justify-center rounded-full bg-bg-primary/95 text-text-primary transition-colors duration-150 ease-out hover:bg-bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                            >
                              <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                            </button>
                          </>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              ) : null}

              {canEditCatalog && images.length < 10 ? (
                <div className="flex flex-wrap items-center gap-3">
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

            {/* Pricing, variants & inventory */}
            <section className="flex flex-col gap-4 rounded-xl border border-border-gray bg-bg-primary p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-0.5">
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
                  <Dropdown.Root>
                    <Dropdown.Trigger
                      buttonWithChevron
                      size="small"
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
                ) : canEditCatalog ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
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
                <div className="grid items-start gap-4 sm:grid-cols-2">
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
                        className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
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

                          <div className="flex items-center gap-1.5">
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

                        <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <Input
                            label="Option title"
                            size="small"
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
                            size="small"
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
                            size="small"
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
                                    ? { ...item, priceInput: event.target.value }
                                    : item
                                )
                              )
                            }
                          />
                          {draft.isNew ? (
                            <Input
                              label="Initial stock"
                              size="small"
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
                              size="small"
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
                        </div>
                      </div>
                    )
                  })}

                  {isCreate && canEditCatalog ? (
                    <div className="pt-3">
                      <Button
                        type="button"
                        mode="ghost"
                        size="small"
                        iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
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

            {/* Pricing, COGS, modifiers & launch */}
            <section className="flex flex-col gap-5 rounded-xl border border-border-gray bg-bg-primary p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-body-regular-medium text-text-primary">
                    Pricing, COGS, modifiers & launch
                  </h2>
                  <p className="text-body-mini-regular text-text-secondary">
                    Unit cost margins, wholesale quantity tiers, customizable add-ons, and launch timing.
                  </p>
                </div>
                {!isCreate && product && canEditCatalog ? (
                  <Button
                    type="button"
                    mode="secondary"
                    size="small"
                    onClick={() => {
                      saveProductExtras(
                        buildExtrasPayload(product.id, displayedDrafts)
                      )
                      setExtrasDirty(false)
                      toast.success({
                        heading: "Pricing & modifiers saved",
                      })
                    }}
                  >
                    Save pricing & modifiers
                  </Button>
                ) : null}
              </div>

              {/* Per-variant COGS & gross margin */}
              <div className="flex flex-col gap-3">
                <h3 className="text-body-small-medium text-text-primary">
                  Cost (COGS) & gross margin
                </h3>
                <div className="flex flex-col divide-y divide-border-gray">
                  {displayedDrafts.map((draft, idx) => {
                    const priceMinor = parsePriceInput(
                      draft.priceInput,
                      activeStore.currency
                    )
                    const costRaw = costInputByVariant[draft.id] ?? ""
                    const hasCost = costRaw.trim() !== ""
                    const costMinor = hasCost
                      ? parsePriceInput(costRaw, activeStore.currency)
                      : Math.round(priceMinor * 0.48)
                    const profitMinor = priceMinor - costMinor
                    const marginPct =
                      priceMinor > 0
                        ? Math.round((profitMinor / priceMinor) * 1000) / 10
                        : 0
                    const marginBadgeType =
                      marginPct >= 35
                        ? "green"
                        : marginPct >= 15
                          ? "amber"
                          : "red"

                    return (
                      <div
                        key={`cogs-${draft.id}`}
                        className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-end sm:justify-between"
                      >
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate text-body-small-medium text-text-primary">
                            {draft.title.trim() || `Option ${idx + 1}`}
                          </span>
                          <span className="font-mono text-body-micro-regular text-text-tertiary tabular-nums">
                            {draft.sku || "SKU"} · Sell{" "}
                            {formatMoney(priceMinor, currency)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-end gap-3">
                          <Input
                            size="small"
                            label={`Cost (${activeStore.currency})`}
                            type="number"
                            min="0"
                            step={activeStore.currency === "KHR" ? "100" : "0.01"}
                            placeholder={formatPriceInput(
                              Math.round(priceMinor * 0.48),
                              activeStore.currency
                            )}
                            value={costRaw}
                            disabled={isReadOnly}
                            onChange={(event) => {
                              setCostInputByVariant((prev) => ({
                                ...prev,
                                [draft.id]: event.target.value,
                              }))
                              setExtrasDirty(true)
                            }}
                            className="w-36"
                            inputClassName="font-mono tabular-nums"
                          />
                          <div className="flex min-w-28 flex-col items-end gap-1 pb-0.5">
                            <Badge
                              title={`${marginPct.toFixed(1)}% margin`}
                              type={marginBadgeType}
                              size="small"
                            />
                            <span className="text-body-micro-regular text-text-secondary tabular-nums">
                              {profitMinor >= 0 ? "+" : "-"}
                              {formatMoney(Math.abs(profitMinor), currency)} / unit
                            </span>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              <Separator />

              {/* Wholesale & tiered quantity pricing */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-0.5">
                  <h3 className="text-body-small-medium text-text-primary">
                    Wholesale & tiered quantity pricing
                  </h3>
                  <p className="text-body-mini-regular text-text-secondary">
                    Automatically lower unit price in POS and checkout when buyers hit minimum quantities.
                  </p>
                </div>

                <div className="flex flex-col gap-4">
                  {displayedDrafts.map((draft, idx) => {
                    const baseMinor = parsePriceInput(
                      draft.priceInput,
                      activeStore.currency
                    )
                    const variantTiers = tiersByVariant[draft.id] ?? []
                    return (
                      <div
                        key={`tiers-${draft.id}`}
                        className="flex flex-col gap-2.5 rounded-lg bg-bg-secondary p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-body-mini-medium text-text-primary">
                            {draft.title.trim() || `Option ${idx + 1}`} (Base{" "}
                            {formatMoney(baseMinor, currency)})
                          </span>
                          {canEditCatalog ? (
                            <Button
                              type="button"
                              mode="secondary"
                              size="micro"
                              iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                              onClick={() => {
                                const suggestedQty =
                                  variantTiers.length === 0
                                    ? "5"
                                    : String(
                                        (Number.parseInt(
                                          variantTiers[variantTiers.length - 1]
                                            ?.minQty ?? "5",
                                          10
                                        ) || 5) + 5
                                      )
                                const suggestedMinor = Math.max(
                                  0,
                                  Math.round(baseMinor * 0.9)
                                )
                                setTiersByVariant((prev) => ({
                                  ...prev,
                                  [draft.id]: [
                                    ...(prev[draft.id] ?? []),
                                    {
                                      id: `tier_${Date.now()}_${variantTiers.length}`,
                                      minQty: suggestedQty,
                                      unitPriceInput: formatPriceInput(
                                        suggestedMinor,
                                        activeStore.currency
                                      ),
                                    },
                                  ],
                                }))
                                setExtrasDirty(true)
                              }}
                            >
                              Add tier
                            </Button>
                          ) : null}
                        </div>

                        {variantTiers.length === 0 ? (
                          <p className="text-body-micro-regular text-text-tertiary">
                            No wholesale tiers configured for this variant.
                          </p>
                        ) : (
                          <div className="flex flex-col gap-2">
                            {variantTiers.map((tier) => {
                              const tierPriceMinor = parsePriceInput(
                                tier.unitPriceInput,
                                activeStore.currency
                              )
                              const savingsPct =
                                baseMinor > 0 && tierPriceMinor < baseMinor
                                  ? Math.round(
                                      ((baseMinor - tierPriceMinor) /
                                        baseMinor) *
                                        100
                                    )
                                  : 0
                              return (
                                <div
                                  key={tier.id}
                                  className="grid items-end gap-2 sm:grid-cols-12"
                                >
                                  <Input
                                    size="small"
                                    label="Min qty"
                                    type="number"
                                    min="2"
                                    disabled={isReadOnly}
                                    value={tier.minQty}
                                    onChange={(event) => {
                                      setTiersByVariant((prev) => ({
                                        ...prev,
                                        [draft.id]: (prev[draft.id] ?? []).map(
                                          (item) =>
                                            item.id === tier.id
                                              ? {
                                                  ...item,
                                                  minQty: event.target.value,
                                                }
                                              : item
                                        ),
                                      }))
                                      setExtrasDirty(true)
                                    }}
                                    className="sm:col-span-4"
                                    inputClassName="font-mono tabular-nums"
                                  />
                                  <Input
                                    size="small"
                                    label={`Unit price (${activeStore.currency})`}
                                    type="number"
                                    min="0"
                                    step={
                                      activeStore.currency === "KHR"
                                        ? "100"
                                        : "0.01"
                                    }
                                    disabled={isReadOnly}
                                    value={tier.unitPriceInput}
                                    onChange={(event) => {
                                      setTiersByVariant((prev) => ({
                                        ...prev,
                                        [draft.id]: (prev[draft.id] ?? []).map(
                                          (item) =>
                                            item.id === tier.id
                                              ? {
                                                  ...item,
                                                  unitPriceInput:
                                                    event.target.value,
                                                }
                                              : item
                                        ),
                                      }))
                                      setExtrasDirty(true)
                                    }}
                                    className="sm:col-span-5"
                                    inputClassName="font-mono tabular-nums"
                                  />
                                  <div className="flex items-center justify-between gap-2 pb-1 sm:col-span-3 sm:justify-end">
                                    {savingsPct > 0 ? (
                                      <Badge
                                        title={`-${savingsPct}%`}
                                        type="blue"
                                        size="micro"
                                      />
                                    ) : null}
                                    {canEditCatalog ? (
                                      <Button
                                        type="button"
                                        mode="ghost"
                                        size="micro"
                                        aria-label="Remove tier"
                                        onClick={() => {
                                          setTiersByVariant((prev) => ({
                                            ...prev,
                                            [draft.id]: (
                                              prev[draft.id] ?? []
                                            ).filter((item) => item.id !== tier.id),
                                          }))
                                          setExtrasDirty(true)
                                        }}
                                      >
                                        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                                      </Button>
                                    ) : null}
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>

              <Separator />

              {/* Product modifiers & add-on options builder */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col gap-0.5">
                    <h3 className="text-body-small-medium text-text-primary">
                      Modifiers & add-on options
                    </h3>
                    <p className="text-body-mini-regular text-text-secondary">
                      Let shoppers pick add-ons, packaging, gift wrap, or custom upgrades.
                    </p>
                  </div>
                  {canEditCatalog ? (
                    <Button
                      type="button"
                      mode="secondary"
                      size="micro"
                      iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                      onClick={() => {
                        setModifierGroups((prev) => [
                          ...prev,
                          {
                            id: `mod_grp_${Date.now()}_${prev.length}`,
                            name: "Add-ons",
                            nameKm: "បន្ថែម",
                            required: false,
                            minSelect: 0,
                            maxSelect: 2,
                            options: [
                              {
                                id: `mod_opt_${Date.now()}_0`,
                                name: "Gift wrap",
                                nameKm: "បន្ថែមកាហ្វេ",
                                priceDeltaMinor:
                                  activeStore.currency === "KHR" ? 2000 : 50,
                                active: true,
                              },
                            ],
                          },
                        ])
                        setExtrasDirty(true)
                      }}
                    >
                      Add modifier group
                    </Button>
                  ) : null}
                </div>

                {modifierGroups.length === 0 ? (
                  <p className="text-body-mini-regular text-text-tertiary">
                    No modifier groups added yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {modifierGroups.map((group) => (
                      <div
                        key={group.id}
                        className="flex flex-col gap-3 rounded-lg bg-bg-secondary p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-body-small-medium text-text-primary">
                            {group.name || "Untitled modifier group"}
                          </span>
                          {canEditCatalog ? (
                            <Button
                              type="button"
                              mode="ghost"
                              size="micro"
                              iconStart={<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />}
                              onClick={() => {
                                setModifierGroups((prev) =>
                                  prev.filter((item) => item.id !== group.id)
                                )
                                setExtrasDirty(true)
                              }}
                            >
                              Remove group
                            </Button>
                          ) : null}
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <span className="text-body-small-medium text-text-primary">
                            Group name
                          </span>
                          <div className="grid items-start gap-2.5 sm:grid-cols-2">
                            <Input
                              size="small"
                              label={
                                <span className="text-body-mini-medium text-text-secondary">
                                  English
                                </span>
                              }
                              disabled={isReadOnly}
                              value={group.name}
                              onChange={(event) => {
                                setModifierGroups((prev) =>
                                  prev.map((item) =>
                                    item.id === group.id
                                      ? { ...item, name: event.target.value }
                                      : item
                                  )
                                )
                                setExtrasDirty(true)
                              }}
                            />
                            <Input
                              size="small"
                              label={
                                <span className="text-body-mini-medium text-text-secondary">
                                  Khmer
                                </span>
                              }
                              disabled={isReadOnly}
                              value={group.nameKm}
                              onChange={(event) => {
                                setModifierGroups((prev) =>
                                  prev.map((item) =>
                                    item.id === group.id
                                      ? { ...item, nameKm: event.target.value }
                                      : item
                                  )
                                )
                                setExtrasDirty(true)
                              }}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-end gap-4">
                          <div className="flex items-center gap-2 pb-1.5">
                            <Switch
                              size="sm"
                              checked={group.required}
                              disabled={isReadOnly}
                              aria-label={`Require ${group.name}`}
                              onCheckedChange={(checked) => {
                                setModifierGroups((prev) =>
                                  prev.map((item) =>
                                    item.id === group.id
                                      ? {
                                          ...item,
                                          required: checked,
                                          minSelect: checked
                                            ? Math.max(1, item.minSelect)
                                            : 0,
                                        }
                                      : item
                                  )
                                )
                                setExtrasDirty(true)
                              }}
                            />
                            <span className="text-body-mini-medium text-text-primary">
                              Required selection
                            </span>
                          </div>
                          <Input
                            size="small"
                            label="Min select"
                            type="number"
                            min="0"
                            disabled={isReadOnly}
                            value={String(group.minSelect)}
                            onChange={(event) => {
                              const parsed = Math.max(
                                0,
                                Number.parseInt(event.target.value, 10) || 0
                              )
                              setModifierGroups((prev) =>
                                prev.map((item) =>
                                  item.id === group.id
                                    ? { ...item, minSelect: parsed }
                                    : item
                                )
                              )
                              setExtrasDirty(true)
                            }}
                            className="w-24"
                            inputClassName="font-mono tabular-nums"
                          />
                          <Input
                            size="small"
                            label="Max select"
                            type="number"
                            min="1"
                            disabled={isReadOnly}
                            value={String(group.maxSelect)}
                            onChange={(event) => {
                              const parsed = Math.max(
                                1,
                                Number.parseInt(event.target.value, 10) || 1
                              )
                              setModifierGroups((prev) =>
                                prev.map((item) =>
                                  item.id === group.id
                                    ? { ...item, maxSelect: parsed }
                                    : item
                                )
                              )
                              setExtrasDirty(true)
                            }}
                            className="w-24"
                            inputClassName="font-mono tabular-nums"
                          />
                        </div>

                        <div className="flex flex-col gap-2 border-t border-border-gray pt-3">
                          {group.options.map((opt) => (
                            <div
                              key={opt.id}
                              className="grid items-end gap-2 sm:grid-cols-12"
                            >
                              <Input
                                size="small"
                                label="Option name"
                                disabled={isReadOnly}
                                value={opt.name}
                                onChange={(event) => {
                                  setModifierGroups((prev) =>
                                    prev.map((item) =>
                                      item.id === group.id
                                        ? {
                                            ...item,
                                            options: item.options.map((o) =>
                                              o.id === opt.id
                                                ? {
                                                    ...o,
                                                    name: event.target.value,
                                                  }
                                                : o
                                            ),
                                          }
                                        : item
                                    )
                                  )
                                  setExtrasDirty(true)
                                }}
                                className="sm:col-span-4"
                              />
                              <Input
                                size="small"
                                label="Khmer name"
                                disabled={isReadOnly}
                                value={opt.nameKm}
                                onChange={(event) => {
                                  setModifierGroups((prev) =>
                                    prev.map((item) =>
                                      item.id === group.id
                                        ? {
                                            ...item,
                                            options: item.options.map((o) =>
                                              o.id === opt.id
                                                ? {
                                                    ...o,
                                                    nameKm: event.target.value,
                                                  }
                                                : o
                                            ),
                                          }
                                        : item
                                    )
                                  )
                                  setExtrasDirty(true)
                                }}
                                className="sm:col-span-3"
                              />
                              <Input
                                size="small"
                                label={`Price +(${activeStore.currency})`}
                                type="number"
                                min="0"
                                step={
                                  activeStore.currency === "KHR"
                                    ? "100"
                                    : "0.01"
                                }
                                disabled={isReadOnly}
                                value={formatPriceInput(
                                  opt.priceDeltaMinor,
                                  activeStore.currency
                                )}
                                onChange={(event) => {
                                  const delta = parsePriceInput(
                                    event.target.value,
                                    activeStore.currency
                                  )
                                  setModifierGroups((prev) =>
                                    prev.map((item) =>
                                      item.id === group.id
                                        ? {
                                            ...item,
                                            options: item.options.map((o) =>
                                              o.id === opt.id
                                                ? { ...o, priceDeltaMinor: delta }
                                                : o
                                            ),
                                          }
                                        : item
                                    )
                                  )
                                  setExtrasDirty(true)
                                }}
                                className="sm:col-span-3"
                                inputClassName="font-mono tabular-nums"
                              />
                              <div className="flex items-center justify-end gap-2 pb-1 sm:col-span-2">
                                <Switch
                                  size="sm"
                                  checked={opt.active}
                                  disabled={isReadOnly}
                                  aria-label={`Enable ${opt.name}`}
                                  onCheckedChange={(checked) => {
                                    setModifierGroups((prev) =>
                                      prev.map((item) =>
                                        item.id === group.id
                                          ? {
                                              ...item,
                                              options: item.options.map((o) =>
                                                o.id === opt.id
                                                  ? { ...o, active: checked }
                                                  : o
                                              ),
                                            }
                                          : item
                                      )
                                    )
                                    setExtrasDirty(true)
                                  }}
                                />
                                {canEditCatalog ? (
                                  <Button
                                    type="button"
                                    mode="ghost"
                                    size="micro"
                                    aria-label={`Remove option ${opt.name}`}
                                    onClick={() => {
                                      setModifierGroups((prev) =>
                                        prev.map((item) =>
                                          item.id === group.id
                                            ? {
                                                ...item,
                                                options: item.options.filter(
                                                  (o) => o.id !== opt.id
                                                ),
                                              }
                                            : item
                                        )
                                      )
                                      setExtrasDirty(true)
                                    }}
                                  >
                                    <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                                  </Button>
                                ) : null}
                              </div>
                            </div>
                          ))}

                          {canEditCatalog ? (
                            <div className="pt-1">
                              <Button
                                type="button"
                                mode="ghost"
                                size="micro"
                                iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                                onClick={() => {
                                  setModifierGroups((prev) =>
                                    prev.map((item) =>
                                      item.id === group.id
                                        ? {
                                            ...item,
                                            options: [
                                              ...item.options,
                                              {
                                                id: `mod_opt_${Date.now()}_${item.options.length}`,
                                                name: `Option ${item.options.length + 1}`,
                                                nameKm: "",
                                                priceDeltaMinor: 0,
                                                active: true,
                                              },
                                            ],
                                          }
                                        : item
                                    )
                                  )
                                  setExtrasDirty(true)
                                }}
                              >
                                Add add-on option
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <Separator />

              {/* Pre-order & scheduled launch */}
              <div className="flex flex-col gap-3">
                <h3 className="text-body-small-medium text-text-primary">
                  Pre-order & scheduled launch
                </h3>

                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-body-small-medium text-text-primary">
                      Enable pre-orders
                    </span>
                    <span className="text-body-mini-regular text-text-secondary">
                      Allow buyers to reserve this item before stock arrives.
                    </span>
                  </div>
                  <Switch
                    checked={isPreorder}
                    disabled={isReadOnly}
                    aria-label="Enable pre-orders"
                    onCheckedChange={(checked) => {
                      setIsPreorder(checked)
                      setExtrasDirty(true)
                    }}
                  />
                </div>

                <div className="grid items-start gap-4 sm:grid-cols-2">
                  <Input
                    size="small"
                    label="Pre-order estimated dispatch"
                    placeholder="e.g. Ships within 5 business days"
                    disabled={isReadOnly || !isPreorder}
                    value={preorderEta}
                    onChange={(event) => {
                      setPreorderEta(event.target.value)
                      setExtrasDirty(true)
                    }}
                  />
                  <div className="flex items-end gap-2">
                    <Input
                      size="small"
                      label="Scheduled launch (publish at)"
                      type="datetime-local"
                      disabled={isReadOnly}
                      value={publishAtInput}
                      onChange={(event) => {
                        setPublishAtInput(event.target.value)
                        setExtrasDirty(true)
                      }}
                      className="flex-1"
                    />
                    {publishAtInput && canEditCatalog ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="small"
                        onClick={() => {
                          setPublishAtInput("")
                          setExtrasDirty(true)
                        }}
                      >
                        Clear
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Sidebar column */}
          <div className="flex flex-col gap-6 lg:sticky lg:top-20 lg:col-span-4">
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
                          size="small"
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
                          size="small"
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
                        size="small"
                        iconStart={<HugeiconsIcon icon={SentIcon} strokeWidth={2} aria-hidden="true" />}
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
                      mode="ghost"
                      size="small"
                      className="self-start"
                      disabled={saving || deleting}
                      iconStart={<HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" />}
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
    </>
  )
}
