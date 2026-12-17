"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ImageCropperDialog } from "@/components/ui/image-cropper-dialog"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  ChevronDownIcon,
  ImageOffIcon,
  ScanBarcodeIcon,
  SlidersHorizontalIcon,
} from "lucide-react"
import { BarcodeScannerDialog } from "@/components/pos/barcode-scanner-dialog"
import { containsKhmer } from "@/components/inbox/inbox-utils"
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
import { MediaPickerDialog } from "@/components/media/media-picker-dialog"
import { notifyNavigationStart } from "@/components/navigation-progress-bar"
import { useUploadProductImage } from "@/hooks"
import {
  formatStoreMinor,
  hasStorePermission,
  type ProductRecord,
  type ProductVariant,
} from "@/lib/hangbong-types"
import { DEFAULT_IMAGE_CROP_PRESETS } from "@/lib/image-crop"
import { mergeSelectedMediaUrls } from "@/lib/media-library"
import { toSafeMediaUrl } from "@/lib/media-url"
import {
  buildProductFormDraft,
  clearProductDraft,
  countRestoredExtraPhotos,
  formatDraftSavedTime,
  getProductDraftStorageKey,
  readProductDraft,
  reconcileEditDraftVariants,
  writeProductDraft,
  type ProductVariantDraft,
} from "@/lib/product-draft"
import {
  getInterceptableAnchorHref,
  registerNavigationGuard,
} from "@/lib/unsaved-navigation-guard"
import { inferImageMimeType, uploadValidatedImages } from "@/lib/upload-image"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Add01Icon,
  ArrowLeft02Icon,
  Cancel01Icon,
  Copy01Icon,
  Delete02Icon,
  Loading03Icon,
  PreferenceHorizontalIcon,
  SentIcon,
  Upload04Icon,
} from "@hugeicons/core-free-icons"

const MAX_PRODUCT_NAME = 120
const MAX_IMAGE_LABEL = 80
const MAX_DESCRIPTION = 4000
const MAX_VARIANTS = 30
const MAX_VARIANT_TITLE = 80
const MAX_SKU = 64
const MAX_BARCODE = 64
const MAX_LIVE_CODE = 32
const MAX_PRICE_MINOR = 100_000_000_000
const MAX_STOCK_QTY = 1_000_000
const ALPHANUMERIC_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

const AUTO_SKU_RE = /^HB-\d{4}$/
const DRAFT_DEBOUNCE_MS = 400

type VariantDraft = ProductVariantDraft

function buildBaselineImages(product: ProductRecord | undefined): string[] {
  if (!product) return []
  const initial = [
    ...(product.imageUrl ? [product.imageUrl] : []),
    ...(product.galleryUrls ?? []),
  ]
  return [...new Set(initial.filter(Boolean))]
}

function computeIsFormDirty(params: {
  isCreate: boolean
  product: ProductRecord | undefined
  storeCurrency: "USD" | "KHR"
  defaultCategoryId: string
  initialCreateVariant: VariantDraft | undefined
  baselineImages: readonly string[]
  name: string
  nameKm: string
  effectiveCategoryId: string
  description: string
  hasMultiVariants: boolean
  images: readonly string[]
  variantDrafts: readonly VariantDraft[]
}): boolean {
  if (params.isCreate) {
    const firstVariant = params.variantDrafts[0]
    const baseVariant = params.initialCreateVariant
    return Boolean(
      params.name.trim() ||
        params.nameKm.trim() ||
        params.description.trim() ||
        params.images.length > 0 ||
        params.effectiveCategoryId !== params.defaultCategoryId ||
        params.hasMultiVariants ||
        params.variantDrafts.length > 1 ||
        (baseVariant &&
          firstVariant &&
          (firstVariant.priceInput !== baseVariant.priceInput ||
            firstVariant.initialStock !== baseVariant.initialStock ||
            firstVariant.title !== baseVariant.title ||
            firstVariant.sku !== baseVariant.sku ||
            firstVariant.barcode !== "" ||
            firstVariant.liveCode !== ""))
    )
  }
  const prod = params.product
  if (!prod) return false
  const fieldsChanged =
    params.name !== prod.name ||
    params.nameKm !== prod.nameKm ||
    params.effectiveCategoryId !==
      (prod.categoryId ?? params.defaultCategoryId) ||
    params.description !== prod.description ||
    params.images.length !== params.baselineImages.length ||
    params.images.some((url, idx) => url !== params.baselineImages[idx])
  if (fieldsChanged) return true
  if (
    params.variantDrafts.some((draft) => draft.isNew) ||
    params.variantDrafts.length !== prod.variants.length
  ) {
    return true
  }
  return params.variantDrafts.some((draft, index) => {
    const orig = prod.variants[index]
    if (!orig) return true
    return (
      draft.title !== orig.title ||
      draft.sku !== orig.sku ||
      parsePriceInput(draft.priceInput, params.storeCurrency) !==
        orig.priceMinor ||
      Number.parseInt(draft.lowStockThreshold, 10) !==
        orig.lowStockThreshold ||
      draft.barcode !== (orig.barcode ?? "") ||
      draft.liveCode !== (orig.liveCode ?? "")
    )
  })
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
    categories,
    addCategory,
    addProduct,
    updateProduct,
    deleteProduct,
    postProductToChannel,
    adjustStock,
  } = useHangBong()

  const canEditCatalog = hasStorePermission(role, "catalog:edit")
  const canDeleteMedia = hasStorePermission(role, "media:delete")
  const canAdjustStock = hasStorePermission(role, "inventory:adjust")
  const isCreate = mode === "create"
  const isReadOnly = !canEditCatalog
  const [mediaPickerOpen, setMediaPickerOpen] = React.useState(false)

  const sortedCategories = React.useMemo(
    () => [...categories].sort((a, b) => a.order - b.order),
    [categories]
  )

  const draftKey = getProductDraftStorageKey(
    activeStore.id,
    product?.id ?? null
  )
  const defaultCategoryId = sortedCategories[0]?.id ?? ""
  const baselineImages = React.useMemo(
    () => buildBaselineImages(product),
    [product]
  )

  const [name, setName] = React.useState(product?.name ?? "")
  const [nameKm, setNameKm] = React.useState(product?.nameKm ?? "")
  const [categoryIdState, setCategoryIdState] = React.useState<string | null>(
    product?.categoryId ?? null
  )
  const effectiveCategoryId =
    categoryIdState ?? (isCreate ? defaultCategoryId : "")
  const [description, setDescription] = React.useState(
    product?.description ?? ""
  )
  const [postToChannel, setPostToChannel] = React.useState(false)
  const [hasMultiVariants, setHasMultiVariants] = React.useState(
    () => (product?.variants.length ?? 0) > 1
  )
  const [images, setImages] = React.useState<string[]>(() =>
    buildBaselineImages(product)
  )
  const [variantDrafts, setVariantDrafts] = React.useState<VariantDraft[]>(() =>
    buildInitialVariantDrafts(product, activeStore.currency)
  )
  const [initialCreateVariant, setInitialCreateVariant] = React.useState<
    VariantDraft | undefined
  >(() => (isCreate ? variantDrafts[0] : undefined))
  const [expandedVariantIds, setExpandedVariantIds] = React.useState<
    Set<string>
  >(() =>
    variantDrafts.length <= 3
      ? new Set(variantDrafts.map((v) => v.id))
      : new Set(variantDrafts[0] ? [variantDrafts[0].id] : [])
  )
  const [variantFilter, setVariantFilter] = React.useState("")
  const variantRowRefs = React.useRef<Record<string, HTMLDivElement | null>>({})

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
  const [restoredDraft, setRestoredDraft] = React.useState<{
    savedAt: number
    restoredPhotoCount: number
  } | null>(null)
  const [pendingNavAction, setPendingNavAction] = React.useState<
    (() => void) | null
  >(null)

  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const mediaDragDepthRef = React.useRef(0)
  const uploadingRef = React.useRef(false)
  const savingRef = React.useRef(false)
  const postingChannelRef = React.useRef(false)
  const deletingRef = React.useRef(false)
  const formRef = React.useRef<HTMLFormElement | null>(null)
  const draftReadyRef = React.useRef(false)
  const rehydratedKeyRef = React.useRef<string | null>(null)
  const skipNextPersistRef = React.useRef(false)
  const pendingFlushRef = React.useRef(false)
  const debounceTimerRef = React.useRef<number | null>(null)
  const persistDraftNowRef = React.useRef<() => void>(() => undefined)
  const bypassGuardRef = React.useRef(false)
  const bypassResetTimerRef = React.useRef<number | null>(null)
  const savedUrlRef = React.useRef("")
  const savedHistoryStateRef = React.useRef<unknown>(null)
  const uploadImageMutation = useUploadProductImage(activeStore.id)

  const isDirty = React.useMemo(
    () =>
      computeIsFormDirty({
        isCreate,
        product,
        storeCurrency: activeStore.currency,
        defaultCategoryId,
        initialCreateVariant,
        baselineImages,
        name,
        nameKm,
        effectiveCategoryId,
        description,
        hasMultiVariants,
        images,
        variantDrafts,
      }),
    [
      activeStore.currency,
      baselineImages,
      defaultCategoryId,
      description,
      effectiveCategoryId,
      hasMultiVariants,
      images,
      initialCreateVariant,
      isCreate,
      name,
      nameKm,
      product,
      variantDrafts,
    ]
  )

  const shouldGuardNavigation =
    !isReadOnly && (isDirty || uploadingImage) && !saving && !deleting

  const latestRef = React.useRef({
    name,
    nameKm,
    categoryIdState,
    effectiveCategoryId,
    description,
    postToChannel,
    hasMultiVariants,
    images,
    variantDrafts,
    initialCreateVariant,
    defaultCategoryId,
    baselineImages,
    isDirty,
    shouldGuardNavigation,
  })

  React.useEffect(() => {
    latestRef.current = {
      name,
      nameKm,
      categoryIdState,
      effectiveCategoryId,
      description,
      postToChannel,
      hasMultiVariants,
      images,
      variantDrafts,
      initialCreateVariant,
      defaultCategoryId,
      baselineImages,
      isDirty,
      shouldGuardNavigation,
    }
  }, [
    baselineImages,
    categoryIdState,
    defaultCategoryId,
    description,
    effectiveCategoryId,
    hasMultiVariants,
    images,
    initialCreateVariant,
    isDirty,
    name,
    nameKm,
    postToChannel,
    shouldGuardNavigation,
    variantDrafts,
  ])

  const cancelPendingDraftWrite = React.useCallback(() => {
    pendingFlushRef.current = false
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
  }, [])

  const persistDraftNow = React.useCallback(
    (overrides?: { images?: string[] }) => {
      cancelPendingDraftWrite()
      if (isReadOnly || savingRef.current || deletingRef.current) return
      const current = latestRef.current
      const nextImages = overrides?.images ?? current.images
      const nextDirty = computeIsFormDirty({
        isCreate,
        product,
        storeCurrency: activeStore.currency,
        defaultCategoryId: current.defaultCategoryId,
        initialCreateVariant: current.initialCreateVariant,
        baselineImages: current.baselineImages,
        name: current.name,
        nameKm: current.nameKm,
        effectiveCategoryId: current.effectiveCategoryId,
        description: current.description,
        hasMultiVariants: current.hasMultiVariants,
        images: nextImages,
        variantDrafts: current.variantDrafts,
      })
      if (!nextDirty) {
        clearProductDraft(draftKey)
        setRestoredDraft(null)
        return
      }
      writeProductDraft(
        draftKey,
        buildProductFormDraft({
          name: current.name,
          nameKm: current.nameKm,
          categoryId: current.categoryIdState,
          description: current.description,
          postToChannel: current.postToChannel,
          hasMultiVariants: current.hasMultiVariants,
          images: nextImages,
          variantDrafts: current.variantDrafts,
        })
      )
    },
    [
      activeStore.currency,
      cancelPendingDraftWrite,
      draftKey,
      isCreate,
      isReadOnly,
      product,
    ]
  )

  const openLeavePrompt = React.useCallback(
    (proceed: () => void) => {
      persistDraftNow()
      setPendingNavAction(() => proceed)
    },
    [persistDraftNow]
  )

  const handleConfirmLeave = React.useCallback(() => {
    const proceed = pendingNavAction
    setPendingNavAction(null)
    if (!proceed) return
    persistDraftNow()
    bypassGuardRef.current = true
    if (bypassResetTimerRef.current !== null) {
      window.clearTimeout(bypassResetTimerRef.current)
    }
    bypassResetTimerRef.current = window.setTimeout(() => {
      bypassGuardRef.current = false
      bypassResetTimerRef.current = null
    }, 500)
    proceed()
  }, [pendingNavAction, persistDraftNow])

  const handleDiscardDraft = React.useCallback(() => {
    cancelPendingDraftWrite()
    clearProductDraft(draftKey)
    skipNextPersistRef.current = true
    const freshVariants = buildInitialVariantDrafts(
      product,
      activeStore.currency
    )
    const freshImages = buildBaselineImages(product)
    setName(product?.name ?? "")
    setNameKm(product?.nameKm ?? "")
    setCategoryIdState(product?.categoryId ?? null)
    setDescription(product?.description ?? "")
    setPostToChannel(false)
    setHasMultiVariants((product?.variants.length ?? 0) > 1)
    setImages(freshImages)
    setVariantDrafts(freshVariants)
    if (isCreate) {
      setInitialCreateVariant(freshVariants[0])
    }
    setExpandedVariantIds(
      freshVariants.length <= 3
        ? new Set(freshVariants.map((v) => v.id))
        : new Set(freshVariants[0] ? [freshVariants[0].id] : [])
    )
    setVariantFilter("")
    setRestoredDraft(null)
    toast.info({ heading: "Draft discarded" })
  }, [activeStore.currency, cancelPendingDraftWrite, draftKey, isCreate, product])

  // Rehydrate saved draft from localStorage on mount (after SSR hydration).
  React.useEffect(() => {
    if (isReadOnly) {
      draftReadyRef.current = true
      return
    }
    if (rehydratedKeyRef.current === draftKey) return
    rehydratedKeyRef.current = draftKey

    const saved = readProductDraft(draftKey)
    if (!saved) {
      draftReadyRef.current = true
      return
    }

    const validCategoryIds = new Set(sortedCategories.map((c) => c.id))
    const resolvedCategoryId =
      saved.categoryId && validCategoryIds.has(saved.categoryId)
        ? saved.categoryId
        : saved.categoryId === null || saved.categoryId === ""
          ? saved.categoryId
          : (product?.categoryId ?? null)
    const resolvedEffectiveCategoryId =
      resolvedCategoryId ?? (isCreate ? defaultCategoryId : "")

    const restoredVariants = isCreate
      ? saved.variantDrafts.length > 0
        ? saved.variantDrafts
        : buildInitialVariantDrafts(undefined, activeStore.currency)
      : (() => {
          const reconciled = product
            ? reconcileEditDraftVariants(saved.variantDrafts, product.variants)
            : saved.variantDrafts
          return reconciled.length > 0
            ? reconciled
            : buildInitialVariantDrafts(product, activeStore.currency)
        })()

    const currentBaseVariant = latestRef.current.initialCreateVariant
    const adoptedBaseVariant =
      isCreate &&
      currentBaseVariant &&
      restoredVariants[0] &&
      AUTO_SKU_RE.test(restoredVariants[0].sku)
        ? { ...currentBaseVariant, sku: restoredVariants[0].sku }
        : currentBaseVariant

    const restoredHasChanges = computeIsFormDirty({
      isCreate,
      product,
      storeCurrency: activeStore.currency,
      defaultCategoryId,
      initialCreateVariant: adoptedBaseVariant,
      baselineImages,
      name: saved.name,
      nameKm: saved.nameKm,
      effectiveCategoryId: resolvedEffectiveCategoryId,
      description: saved.description,
      hasMultiVariants: saved.hasMultiVariants,
      images: saved.galleryUrls,
      variantDrafts: restoredVariants,
    })

    if (!restoredHasChanges) {
      clearProductDraft(draftKey)
      draftReadyRef.current = true
      return
    }

    skipNextPersistRef.current = true
    setName(saved.name)
    setNameKm(saved.nameKm)
    setCategoryIdState(resolvedCategoryId)
    setDescription(saved.description)
    setPostToChannel(saved.postToChannel)
    setHasMultiVariants(saved.hasMultiVariants)
    setImages(saved.galleryUrls)
    setVariantDrafts(restoredVariants)
    if (isCreate && adoptedBaseVariant) {
      setInitialCreateVariant(adoptedBaseVariant)
    }
    setExpandedVariantIds(
      restoredVariants.length <= 3
        ? new Set(restoredVariants.map((v) => v.id))
        : new Set(restoredVariants[0] ? [restoredVariants[0].id] : [])
    )
    setRestoredDraft({
      savedAt: saved.savedAt,
      restoredPhotoCount: countRestoredExtraPhotos(
        saved.galleryUrls,
        baselineImages
      ),
    })
    draftReadyRef.current = true
  }, [
    activeStore.currency,
    baselineImages,
    defaultCategoryId,
    draftKey,
    isCreate,
    isReadOnly,
    product,
    sortedCategories,
  ])

  // Debounced draft persistence for form edits; clears draft when reverted to clean state.
  React.useEffect(() => {
    if (isReadOnly || !draftReadyRef.current || saving || deleting) return
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false
      return
    }
    cancelPendingDraftWrite()
    if (!isDirty) {
      clearProductDraft(draftKey)
      setRestoredDraft(null)
      return
    }
    pendingFlushRef.current = true
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null
      pendingFlushRef.current = false
      persistDraftNow()
    }, DRAFT_DEBOUNCE_MS)
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current)
        debounceTimerRef.current = null
      }
    }
  }, [
    cancelPendingDraftWrite,
    categoryIdState,
    deleting,
    description,
    draftKey,
    hasMultiVariants,
    images,
    isDirty,
    isReadOnly,
    name,
    nameKm,
    persistDraftNow,
    postToChannel,
    saving,
    variantDrafts,
  ])

  React.useEffect(() => {
    persistDraftNowRef.current = persistDraftNow
  }, [persistDraftNow])

  // Cleanup timers on unmount and flush any pending debounced write.
  React.useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current)
        debounceTimerRef.current = null
      }
      if (pendingFlushRef.current) {
        pendingFlushRef.current = false
        persistDraftNowRef.current()
      }
      if (bypassResetTimerRef.current !== null) {
        window.clearTimeout(bypassResetTimerRef.current)
        bypassResetTimerRef.current = null
      }
    }
  }, [])

  const [scanVariantId, setScanVariantId] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!shouldGuardNavigation) return
    savedUrlRef.current = window.location.href
    savedHistoryStateRef.current = window.history.state

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (bypassGuardRef.current) return
      persistDraftNow()
      event.preventDefault()
      event.returnValue = ""
    }

    const handleDocumentClick = (event: MouseEvent) => {
      if (!latestRef.current.shouldGuardNavigation || bypassGuardRef.current) {
        return
      }
      const href = getInterceptableAnchorHref(event, window.location.href)
      if (!href) return
      event.preventDefault()
      event.stopImmediatePropagation()
      openLeavePrompt(() => {
        notifyNavigationStart(href)
        router.push(href)
      })
    }

    const handlePopState = (event: PopStateEvent) => {
      if (!latestRef.current.shouldGuardNavigation || bypassGuardRef.current) {
        return
      }
      // Capture-phase listener runs before Next.js App Router's bubble popstate listener.
      event.stopImmediatePropagation()
      window.history.pushState(
        savedHistoryStateRef.current,
        "",
        savedUrlRef.current
      )
      openLeavePrompt(() => {
        window.history.back()
      })
    }

    const unregisterProgrammaticGuard = registerNavigationGuard(
      (_href, proceed) => {
        if (!latestRef.current.shouldGuardNavigation || bypassGuardRef.current) {
          return false
        }
        openLeavePrompt(proceed)
        return true
      }
    )

    window.addEventListener("beforeunload", handleBeforeUnload)
    document.addEventListener("click", handleDocumentClick, true)
    window.addEventListener("popstate", handlePopState, true)
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload)
      document.removeEventListener("click", handleDocumentClick, true)
      window.removeEventListener("popstate", handlePopState, true)
      unregisterProgrammaticGuard()
    }
  }, [openLeavePrompt, persistDraftNow, router, shouldGuardNavigation])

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
        const nextImages = [...latestRef.current.images, ...uploaded].slice(
          0,
          10
        )
        latestRef.current = { ...latestRef.current, images: nextImages }
        skipNextPersistRef.current = true
        setImages(nextImages)
        persistDraftNow({ images: nextImages })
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

  const handleSelectLibraryPhotos = React.useCallback(
    (selectedUrls: string[]) => {
      if (selectedUrls.length === 0) return
      const nextImages = mergeSelectedMediaUrls(
        latestRef.current.images,
        selectedUrls,
        10
      )
      const addedCount = nextImages.length - latestRef.current.images.length
      if (addedCount <= 0) return
      latestRef.current = { ...latestRef.current, images: nextImages }
      skipNextPersistRef.current = true
      setImages(nextImages)
      persistDraftNow({ images: nextImages })
      toast.success({
        heading:
          addedCount === 1
            ? "Added 1 photo from library"
            : `Added ${addedCount} photos from library`,
      })
    },
    [persistDraftNow]
  )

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

  const hasFileDrag = (event: React.DragEvent<HTMLElement>): boolean =>
    Array.from(event.dataTransfer.types ?? []).includes("Files")

  const handleMediaDragEnter = (event: React.DragEvent<HTMLElement>) => {
    if (!canEditCatalog || !hasFileDrag(event)) return
    event.preventDefault()
    event.stopPropagation()
    if (uploadingImage || images.length >= 10) return
    mediaDragDepthRef.current += 1
    setIsDraggingMedia(true)
  }

  const handleMediaDragOver = (event: React.DragEvent<HTMLElement>) => {
    if (!canEditCatalog || !hasFileDrag(event)) return
    event.preventDefault()
    event.stopPropagation()
    if (uploadingImage || images.length >= 10) {
      event.dataTransfer.dropEffect = "none"
      return
    }
    event.dataTransfer.dropEffect = "copy"
    if (!isDraggingMedia) setIsDraggingMedia(true)
  }

  const handleMediaDragLeave = (event: React.DragEvent<HTMLElement>) => {
    if (!canEditCatalog || !isDraggingMedia) return
    event.preventDefault()
    event.stopPropagation()
    mediaDragDepthRef.current = Math.max(0, mediaDragDepthRef.current - 1)
    if (mediaDragDepthRef.current === 0) {
      setIsDraggingMedia(false)
    }
  }

  const handleMediaDrop = (event: React.DragEvent<HTMLElement>) => {
    if (!canEditCatalog || !hasFileDrag(event)) return
    event.preventDefault()
    event.stopPropagation()
    mediaDragDepthRef.current = 0
    setIsDraggingMedia(false)
    if (uploadingImage || images.length >= 10) return
    const files = Array.from(event.dataTransfer.files ?? [])
    void processSelectedImageFiles(files)
  }

  React.useEffect(() => {
    if (!isDraggingMedia) return
    const resetDrag = () => {
      mediaDragDepthRef.current = 0
      setIsDraggingMedia(false)
    }
    window.addEventListener("dragend", resetDrag)
    window.addEventListener("drop", resetDrag)
    return () => {
      window.removeEventListener("dragend", resetDrag)
      window.removeEventListener("drop", resetDrag)
    }
  }, [isDraggingMedia])

  const handleVariantModeChange = (nextMode: string) => {
    if (nextMode !== "single" && nextMode !== "multi") return
    const multi = nextMode === "multi"
    setHasMultiVariants(multi)
    if (multi && variantDrafts.length < 2) {
      const base =
        variantDrafts[0] ??
        buildInitialVariantDrafts(undefined, activeStore.currency)[0]!
      const suffix = Date.now().toString().slice(-4)
      const secondId = `var-new-${Date.now()}-1`
      setVariantDrafts([
        {
          ...base,
          title: base.title === "Standard" ? "Regular" : base.title,
        },
        {
          id: secondId,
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
      setExpandedVariantIds(new Set([base.id, secondId]))
    }
  }

  const handleAddVariant = () => {
    if (variantDrafts.length >= MAX_VARIANTS) {
      toast.warning({
        heading: `Maximum ${MAX_VARIANTS} variants per product`,
      })
      return
    }
    const nextIndex = variantDrafts.length + 1
    const nextId = `${isCreate ? "var-new" : "new"}-${Date.now()}-${variantDrafts.length}`
    setVariantFilter("")
    setVariantDrafts((prev) => [
      ...prev,
      {
        id: nextId,
        isNew: true,
        title: `Option ${nextIndex}`,
        sku: `HB-${Date.now().toString().slice(-4)}-${nextIndex}`,
        priceInput: defaultPriceInput(activeStore.currency),
        lowStockThreshold: "5",
        barcode: "",
        liveCode: "",
        initialStock: "10",
        onHand: 10,
        reserved: 0,
      },
    ])
    setExpandedVariantIds((prev) => new Set(prev).add(nextId))
    requestAnimationFrame(() => {
      variantRowRefs.current[nextId]?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      })
    })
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
    if (cleanedVariants.length > MAX_VARIANTS) {
      toast.warning({
        heading: `Maximum ${MAX_VARIANTS} variants per product`,
      })
      return
    }

    const trimmedName = name.trim()
    const trimmedNameKm = nameKm.trim()
    const trimmedDescription = description.trim()
    if (
      trimmedName.length > MAX_PRODUCT_NAME ||
      trimmedNameKm.length > MAX_PRODUCT_NAME
    ) {
      toast.warning({
        heading: `Product name must be ${MAX_PRODUCT_NAME} characters or fewer`,
      })
      return
    }
    if (trimmedDescription.length > MAX_DESCRIPTION) {
      toast.warning({
        heading: `Description must be ${MAX_DESCRIPTION.toLocaleString("en-US")} characters or fewer`,
      })
      return
    }

    const seenSkus = new Set<string>()
    for (const variant of cleanedVariants) {
      const focusInvalid = () => {
        setVariantFilter("")
        setExpandedVariantIds((prev) => new Set(prev).add(variant.id))
      }
      if (variant.title.length > MAX_VARIANT_TITLE) {
        focusInvalid()
        toast.warning({
          heading: `Option title must be ${MAX_VARIANT_TITLE} characters or fewer`,
          description: variant.title.slice(0, 60),
        })
        return
      }
      if (
        variant.sku.length > MAX_SKU ||
        !ALPHANUMERIC_CODE_RE.test(variant.sku)
      ) {
        focusInvalid()
        toast.warning({
          heading: "Invalid SKU format",
          description: `Use up to ${MAX_SKU} letters, numbers, dots, underscores, or hyphens starting with a letter or number.`,
        })
        return
      }
      const normalizedSku = variant.sku.toLowerCase()
      if (seenSkus.has(normalizedSku)) {
        focusInvalid()
        toast.warning({
          heading: "Duplicate SKU in variants",
          description: `SKU “${variant.sku}” is used by more than one variant.`,
        })
        return
      }
      seenSkus.add(normalizedSku)
      if (variant.priceMinor > MAX_PRICE_MINOR) {
        focusInvalid()
        toast.warning({
          heading: "Price exceeds maximum allowed",
          description: `Maximum price is ${formatStoreMinor(MAX_PRICE_MINOR, activeStore.currency)}.`,
        })
        return
      }
      if (
        variant.onHand > MAX_STOCK_QTY ||
        variant.lowStockThreshold > MAX_STOCK_QTY
      ) {
        focusInvalid()
        toast.warning({
          heading: `Stock and alert thresholds must be ${MAX_STOCK_QTY.toLocaleString("en-US")} or fewer`,
        })
        return
      }
      if (variant.barcode && variant.barcode.length > MAX_BARCODE) {
        focusInvalid()
        toast.warning({
          heading: `Barcode must be ${MAX_BARCODE} characters or fewer`,
        })
        return
      }
      if (
        variant.liveCode &&
        (variant.liveCode.length > MAX_LIVE_CODE ||
          !ALPHANUMERIC_CODE_RE.test(variant.liveCode))
      ) {
        focusInvalid()
        toast.warning({
          heading: "Invalid live sale code",
          description: `Use up to ${MAX_LIVE_CODE} letters, numbers, dots, underscores, or hyphens starting with a letter or number.`,
        })
        return
      }
    }

    const safeImages = images.filter((url) => Boolean(toSafeMediaUrl(url)))

    savingRef.current = true
    setSavingAction(targetActive ? "publish" : "draft")
    try {
      if (isCreate) {
        const ok = await addProduct({
          name: trimmedName,
          nameKm: trimmedNameKm || trimmedName,
          categoryId: effectiveCategoryId,
          description: trimmedDescription || "Freshly stocked in HangBong.",
          active: targetActive,
          imageLabel: trimmedName.slice(0, MAX_IMAGE_LABEL),
          imageUrl: safeImages[0] ?? null,
          galleryUrls: safeImages,
          postToChannel: targetActive && postToChannel,
          variants: cleanedVariants,
        })
        if (ok) {
          cancelPendingDraftWrite()
          clearProductDraft(draftKey)
          setRestoredDraft(null)
          bypassGuardRef.current = true
          router.push("/dashboard/products")
        }
      } else if (product) {
        const ok = await updateProduct(product.id, {
          name: trimmedName,
          nameKm: trimmedNameKm || trimmedName,
          categoryId: effectiveCategoryId,
          description: trimmedDescription,
          active: targetActive,
          imageUrl: safeImages[0] ?? null,
          galleryUrls: safeImages,
          variants: cleanedVariants,
        })
        if (ok) {
          cancelPendingDraftWrite()
          clearProductDraft(draftKey)
          setRestoredDraft(null)
          bypassGuardRef.current = true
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
        cancelPendingDraftWrite()
        clearProductDraft(draftKey)
        setRestoredDraft(null)
        bypassGuardRef.current = true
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
    if (prices.length === 0) return formatStoreMinor(0, activeStore.currency)
    const min = Math.min(...prices)
    const max = Math.max(...prices)
    return min === max
      ? formatStoreMinor(min, activeStore.currency)
      : `${formatStoreMinor(min, activeStore.currency)} – ${formatStoreMinor(max, activeStore.currency)}`
  }, [activeStore.currency, displayedDrafts])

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

  const normalizedVariantFilter = variantFilter.trim().toLowerCase()
  const visibleVariantEntries = React.useMemo(
    () =>
      variantDrafts
        .map((draft, idx) => ({ draft, idx }))
        .filter(({ draft }) => {
          if (!normalizedVariantFilter) return true
          return (
            draft.title.toLowerCase().includes(normalizedVariantFilter) ||
            draft.sku.toLowerCase().includes(normalizedVariantFilter) ||
            draft.barcode.toLowerCase().includes(normalizedVariantFilter) ||
            draft.liveCode.toLowerCase().includes(normalizedVariantFilter)
          )
        }),
    [normalizedVariantFilter, variantDrafts]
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

  const allVariantsExpanded =
    variantDrafts.length > 0 &&
    variantDrafts.every((draft) => expandedVariantIds.has(draft.id))
  const priceMaxAttr =
    activeStore.currency === "KHR"
      ? String(MAX_PRICE_MINOR)
      : String(MAX_PRICE_MINOR / 100)

  return (
    <>
      <form
        ref={formRef}
        onSubmit={(event) => {
          event.preventDefault()
          void submitProduct(true)
        }}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 pb-24 md:p-6 md:pb-24"
      >
        {/* Page header */}
        <div className="flex flex-col gap-2">
          <Button
            mode="ghost"
            href="/dashboard/products"
            disabled={saving || deleting}
            iconStart={
              <HugeiconsIcon
                icon={ArrowLeft02Icon}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            }
            className="-ml-2 self-start text-text-secondary hover:text-text-primary"
          >
            {locale === "km" ? "ផលិតផល" : "Products"}
          </Button>
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1
              title={pageTitle}
              className={cn(
                "truncate text-title-small-medium text-text-primary",
                (locale === "km" || containsKhmer(pageTitle)) &&
                  "leading-relaxed"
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

        {/* Restored draft banner */}
        {restoredDraft && canEditCatalog ? (
          <div
            role="status"
            className="flex flex-col gap-2.5 rounded-xl border border-border-gray bg-bg-secondary px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-body-small-medium text-text-primary">
                Restored unsaved draft
              </span>
              <span className="text-body-mini-regular text-text-secondary">
                Saved {formatDraftSavedTime(restoredDraft.savedAt)}
                {restoredDraft.restoredPhotoCount > 0
                  ? ` · ${restoredDraft.restoredPhotoCount} uploaded ${restoredDraft.restoredPhotoCount === 1 ? "photo" : "photos"}`
                  : ""}
              </span>
            </div>
            <Button
              type="button"
              mode="secondary"
              size="small"
              disabled={saving || deleting || uploadingImage}
              className="shrink-0 self-start sm:self-auto"
              onClick={handleDiscardDraft}
            >
              Discard draft
            </Button>
          </div>
        ) : null}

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
                    maxLength={MAX_PRODUCT_NAME}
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
                    maxLength={MAX_PRODUCT_NAME}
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
                  maxLength={MAX_DESCRIPTION}
                  contentClassName="max-h-64 overflow-y-auto"
                  endLabel={
                    <span className="tabular-nums">
                      {description.length.toLocaleString("en-US")} /{" "}
                      {MAX_DESCRIPTION.toLocaleString("en-US")}
                    </span>
                  }
                  disabled={isReadOnly}
                  value={description}
                  placeholder="Short description shown on your Telegram product sheet and Mini App."
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
            </section>

            {/* Media gallery */}
            <section
              aria-labelledby="product-media-heading"
              onDragEnter={handleMediaDragEnter}
              onDragOver={handleMediaDragOver}
              onDragLeave={handleMediaDragLeave}
              onDrop={handleMediaDrop}
              className={cn(
                "relative flex flex-col gap-4 rounded-xl border bg-bg-primary p-5 transition-[border-color] duration-150 ease-out motion-reduce:transition-none",
                isDraggingMedia && images.length > 0
                  ? "border-brand-solid"
                  : "border-border-gray"
              )}
            >
              <div role="status" className="sr-only">
                {uploadingImage
                  ? "Uploading product photos"
                  : isDraggingMedia
                    ? "Drop photos to upload"
                    : ""}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <h2
                    id="product-media-heading"
                    className="text-body-regular-medium text-text-primary"
                  >
                    Upload photos
                  </h2>
                  <p className="text-body-mini-regular text-text-secondary">
                    {images.length > 0 && canEditCatalog
                      ? "Adding 2 or more photos sends a Telegram album. Drop files here to add more."
                      : "Adding 2 or more photos sends a Telegram album."}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {canEditCatalog && images.length > 0 ? (
                    <Button
                      type="button"
                      mode="secondary"
                      disabled={uploadingImage || images.length >= 10}
                      loading={{ isLoading: uploadingImage }}
                      iconStart={
                        <HugeiconsIcon
                          icon={Upload04Icon}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      }
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {locale === "km" ? "ផ្ទុកឡើង" : "Upload"}
                    </Button>
                  ) : null}
                  {canEditCatalog ? (
                    <Button
                      type="button"
                      mode="secondary"
                      disabled={uploadingImage || images.length >= 10}
                      onClick={() => setMediaPickerOpen(true)}
                    >
                      {locale === "km" ? "ជ្រើសពីបណ្ណាល័យ" : "Add media"}
                    </Button>
                  ) : null}
                  <span className="shrink-0 text-body-mini-medium text-text-tertiary tabular-nums">
                    {images.length} / 10
                  </span>
                </div>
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

                  {images.length === 0 ? (
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => fileInputRef.current?.click()}
                      className={cn(
                        "group flex min-h-44 w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-8 text-center",
                        "transition-[border-color,background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
                        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        "motion-reduce:transition-none",
                        isDraggingMedia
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
                            : isDraggingMedia
                              ? "Drop photos to upload"
                              : "Drag & drop or choose files to upload"}
                        </span>
                        <span className="text-body-mini-regular text-text-secondary">
                          Max 10 files · Up to 3.2MB
                        </span>
                      </div>
                    </button>
                  ) : null}

                  {images.length > 0 && isDraggingMedia ? (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-brand-solid bg-bg-primary/90 p-6 text-center"
                    >
                      <HugeiconsIcon
                        icon={Upload04Icon}
                        strokeWidth={1.6}
                        aria-hidden="true"
                        className="size-7 text-blue-base"
                      />
                      <span className="text-body-regular-medium text-text-primary">
                        Drop photos to upload
                      </span>
                      <span className="text-body-mini-regular text-text-secondary">
                        Up to {10 - images.length} more{" "}
                        {10 - images.length === 1 ? "photo" : "photos"} · Max 3.2MB
                      </span>
                    </div>
                  ) : null}
                </>
              ) : null}

              {images.length > 0 ? (
                (() => {
                  const gallery: { src: string; alt: string }[] = []
                  const photoItems = images.map((raw, idx) => {
                    const safeUrl = toSafeMediaUrl(raw)
                    let galleryIndex = -1
                    if (safeUrl) {
                      galleryIndex = gallery.length
                      gallery.push({
                        src: safeUrl,
                        alt: `${pageTitle} photo ${idx + 1}`,
                      })
                    }
                    return { raw, idx, safeUrl, galleryIndex }
                  })
                  const firstValidIdx = photoItems.find(
                    (item) => item.safeUrl !== null
                  )?.idx

                  return (
                    <div className="grid grid-cols-2 gap-3.5 pt-1 sm:grid-cols-4">
                      {photoItems.map(({ raw, idx, safeUrl, galleryIndex }) => {
                        const isCover =
                          safeUrl !== null && idx === firstValidIdx
                        return (
                          <div
                            key={`${raw}-${idx}`}
                            className="group relative aspect-square"
                          >
                            <div className="size-full overflow-hidden rounded-xl bg-bg-tertiary/60 ring-1 ring-border-gray ring-inset">
                              {safeUrl ? (
                                <LightboxImage
                                  src={safeUrl}
                                  alt={`${pageTitle} photo ${idx + 1}`}
                                  width={240}
                                  height={240}
                                  gallery={gallery}
                                  initialIndex={galleryIndex}
                                  buttonClassName="size-full"
                                  className="size-full object-cover"
                                />
                              ) : (
                                <div className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-text-tertiary">
                                  <ImageOffIcon
                                    aria-hidden="true"
                                    className="size-5 shrink-0"
                                  />
                                  <span className="max-w-full truncate text-body-micro-regular">
                                    Unsupported URL
                                  </span>
                                </div>
                              )}
                            </div>

                            {canEditCatalog ? (
                              <>
                                {isCover ? (
                                  <span className="pointer-events-none absolute bottom-2 left-2 z-10 rounded-md bg-bg-primary/95 px-2 py-0.5 text-body-micro-medium text-text-secondary ring-1 ring-border ring-inset">
                                    Cover
                                  </span>
                                ) : safeUrl ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const picked = images[idx]
                                      if (!picked) return
                                      const nextImages = [
                                        picked,
                                        ...images.filter((_, i) => i !== idx),
                                      ]
                                      latestRef.current = {
                                        ...latestRef.current,
                                        images: nextImages,
                                      }
                                      skipNextPersistRef.current = true
                                      setImages(nextImages)
                                      persistDraftNow({ images: nextImages })
                                    }}
                                    className="absolute bottom-2 left-2 z-10 cursor-pointer rounded-md bg-bg-primary/95 px-2 py-0.5 text-body-micro-medium text-text-primary ring-1 ring-border transition-[opacity,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ring-inset focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-bg-primary"
                                  >
                                    Make cover
                                  </button>
                                ) : null}

                                <button
                                  type="button"
                                  aria-label={`Remove photo ${idx + 1}`}
                                  onClick={() => {
                                    const nextImages = images.filter(
                                      (_, i) => i !== idx
                                    )
                                    latestRef.current = {
                                      ...latestRef.current,
                                      images: nextImages,
                                    }
                                    skipNextPersistRef.current = true
                                    setImages(nextImages)
                                    persistDraftNow({ images: nextImages })
                                  }}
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
                  <div className="flex items-baseline gap-2">
                    <h2 className="text-body-regular-medium text-text-primary">
                      Pricing and variants
                    </h2>
                    {!isCreate || hasMultiVariants ? (
                      <span className="shrink-0 text-body-mini-medium text-text-tertiary tabular-nums">
                        {variantDrafts.length} / {MAX_VARIANTS}
                      </span>
                    ) : null}
                  </div>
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
                    disabled={variantDrafts.length >= MAX_VARIANTS}
                    iconStart={
                      <HugeiconsIcon
                        icon={Add01Icon}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    }
                    onClick={handleAddVariant}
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
                    max={priceMaxAttr}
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
                    max={String(MAX_STOCK_QTY)}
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
                <div className="flex flex-col gap-3">
                  {variantDrafts.length >= 4 ? (
                    <div className="flex flex-col gap-2 @sm:flex-row @sm:items-center">
                      <div className="min-w-0 flex-1">
                        <Input
                          aria-label="Filter variants"
                          iconStart="search"
                          placeholder="Filter by title, SKU, barcode, or live code..."
                          value={variantFilter}
                          onChange={(event) =>
                            setVariantFilter(event.target.value)
                          }
                        />
                      </div>
                      <Button
                        type="button"
                        mode="ghost"
                        size="small"
                        className="shrink-0 self-start @sm:self-auto"
                        onClick={() =>
                          setExpandedVariantIds(
                            allVariantsExpanded
                              ? new Set()
                              : new Set(variantDrafts.map((v) => v.id))
                          )
                        }
                      >
                        {allVariantsExpanded ? "Collapse all" : "Expand all"}
                      </Button>
                    </div>
                  ) : null}

                  <div className="flex flex-col divide-y divide-border-gray">
                    {visibleVariantEntries.length === 0 ? (
                      <p className="py-4 text-body-small-regular text-text-tertiary">
                        No matching variants.
                      </p>
                    ) : null}

                    {visibleVariantEntries.map(({ draft, idx }) => {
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
                      const isCollapsible = variantDrafts.length >= 4
                      const isExpanded =
                        !isCollapsible || expandedVariantIds.has(draft.id)
                      const displayTitle =
                        draft.title.trim() ||
                        (draft.isNew ? `Option ${idx + 1}` : `Variant ${idx + 1}`)
                      const formattedVariantPrice = formatStoreMinor(
                        parsePriceInput(draft.priceInput, activeStore.currency),
                        activeStore.currency
                      )

                      return (
                        <div
                          key={draft.id}
                          ref={(node) => {
                            variantRowRefs.current[draft.id] = node
                          }}
                          className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0"
                        >
                          <div className="flex flex-col gap-2.5 @sm:flex-row @sm:items-start @sm:justify-between">
                            <div className="flex min-w-0 flex-1 items-start gap-2">
                              {isCollapsible ? (
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  aria-label={
                                    isExpanded
                                      ? `Collapse ${displayTitle}`
                                      : `Expand ${displayTitle}`
                                  }
                                  onClick={() =>
                                    setExpandedVariantIds((prev) => {
                                      const next = new Set(prev)
                                      if (next.has(draft.id)) {
                                        next.delete(draft.id)
                                      } else {
                                        next.add(draft.id)
                                      }
                                      return next
                                    })
                                  }
                                  className="mt-0.5 inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-text-secondary transition-colors duration-150 ease-out hover:bg-control-hover hover:text-text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
                                >
                                  <ChevronDownIcon
                                    aria-hidden="true"
                                    className={cn(
                                      "size-3.5 transition-transform duration-150 ease-out motion-reduce:transition-none",
                                      !isExpanded && "-rotate-90"
                                    )}
                                  />
                                </button>
                              ) : null}

                              <div className="flex min-w-0 flex-1 flex-col gap-1">
                                <span
                                  className={cn(
                                    "min-w-0 wrap-anywhere text-body-small-medium text-text-primary",
                                    (locale === "km" ||
                                      containsKhmer(displayTitle)) &&
                                      "leading-relaxed"
                                  )}
                                >
                                  {displayTitle}
                                </span>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  {!isExpanded ? (
                                    <>
                                      <span className="max-w-full truncate font-mono text-body-mini-regular text-text-secondary">
                                        {draft.sku || "No SKU"}
                                      </span>
                                      <span className="shrink-0 text-body-mini-medium text-text-primary tabular-nums">
                                        {formattedVariantPrice}
                                      </span>
                                    </>
                                  ) : null}
                                  {!draft.isNew ? (
                                    <Badge
                                      title={
                                        isOut
                                          ? "Out of stock"
                                          : `${available.toLocaleString("en-US")} available`
                                      }
                                      type={
                                        isOut ? "red" : isLow ? "amber" : "green"
                                      }
                                      size="micro"
                                    />
                                  ) : null}
                                  {!draft.isNew && isExpanded ? (
                                    <span className="text-body-mini-regular text-text-tertiary tabular-nums">
                                      {liveOnHand.toLocaleString("en-US")} on
                                      hand ·{" "}
                                      {liveReserved.toLocaleString("en-US")}{" "}
                                      reserved
                                    </span>
                                  ) : null}
                                </div>
                              </div>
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
                                  aria-label={`Remove ${displayTitle}`}
                                  iconStart={
                                    <HugeiconsIcon
                                      icon={Cancel01Icon}
                                      strokeWidth={2}
                                      aria-hidden="true"
                                    />
                                  }
                                  onClick={() => {
                                    setVariantDrafts((prev) =>
                                      prev.filter((item) => item.id !== draft.id)
                                    )
                                    setExpandedVariantIds((prev) => {
                                      const next = new Set(prev)
                                      next.delete(draft.id)
                                      return next
                                    })
                                  }}
                                >
                                  Remove
                                </Button>
                              ) : null}
                            </div>
                          </div>

                          {isExpanded ? (
                            <div className="grid grid-cols-1 items-start gap-4 @sm:grid-cols-2 @2xl:grid-cols-3">
                              <Input
                                label="Option title"
                                maxLength={MAX_VARIANT_TITLE}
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
                                maxLength={MAX_SKU}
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
                                  activeStore.currency === "KHR"
                                    ? "100"
                                    : "0.01"
                                }
                                min="0"
                                max={priceMaxAttr}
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
                                  max={String(MAX_STOCK_QTY)}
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
                                  max={String(MAX_STOCK_QTY)}
                                  value={draft.lowStockThreshold}
                                  disabled={isReadOnly}
                                  onChange={(event) =>
                                    setVariantDrafts((prev) =>
                                      prev.map((item) =>
                                        item.id === draft.id
                                          ? {
                                              ...item,
                                              lowStockThreshold:
                                                event.target.value,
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
                                    maxLength={MAX_BARCODE}
                                    value={draft.barcode}
                                    disabled={isReadOnly}
                                    onChange={(event) =>
                                      setVariantDrafts((prev) =>
                                        prev.map((item) =>
                                          item.id === draft.id
                                            ? {
                                                ...item,
                                                barcode: event.target.value,
                                              }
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
                                      <ScanBarcodeIcon
                                        className="size-4"
                                        aria-hidden="true"
                                      />
                                    }
                                  />
                                ) : null}
                              </div>
                              <Input
                                label="Live sale code"
                                placeholder="e.g. A01"
                                maxLength={MAX_LIVE_CODE}
                                value={draft.liveCode}
                                disabled={isReadOnly}
                                onChange={(event) =>
                                  setVariantDrafts((prev) =>
                                    prev.map((item) =>
                                      item.id === draft.id
                                        ? {
                                            ...item,
                                            liveCode:
                                              event.target.value.toUpperCase(),
                                          }
                                        : item
                                    )
                                  )
                                }
                              />
                            </div>
                          ) : null}
                        </div>
                      )
                    })}

                    {isCreate && canEditCatalog ? (
                      <div className="pt-4">
                        <Button
                          type="button"
                          mode="ghost"
                          disabled={variantDrafts.length >= MAX_VARIANTS}
                          iconStart={
                            <HugeiconsIcon
                              icon={Add01Icon}
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                          }
                          onClick={handleAddVariant}
                        >
                          Add option
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Sidebar column */}
          <div className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-20 lg:col-span-4 lg:max-h-[calc(100dvh-6rem)] lg:overflow-x-hidden lg:overflow-y-auto">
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
                      <div className="flex min-w-0 items-center gap-2">
                        <div className="min-w-0 flex-1">
                          <Input
                            readOnly
                            value={buildProductDeepLink(
                              activeStore.botUsername,
                              product.id
                            )}
                            aria-label="Telegram product deep link"
                            inputClassName="font-mono text-body-mini-regular"
                          />
                        </div>
                        <Button
                          type="button"
                          mode="secondary"
                          className="shrink-0"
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
                            void navigator.clipboard
                              .writeText(url)
                              .then(() => {
                                toast.success({
                                  heading: "Product link copied",
                                })
                              })
                              .catch(() => {
                                toast.warning({
                                  heading: "Could not copy link",
                                })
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
                        className="h-auto min-h-8 max-w-full whitespace-normal py-1.5"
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
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-text-secondary">
                    Price range
                  </span>
                  <span className="min-w-0 wrap-anywhere text-right font-medium text-text-primary tabular-nums">
                    {priceSummary}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-text-secondary">Variants</span>
                  <span className="font-medium text-text-primary tabular-nums">
                    {displayedDrafts.length.toLocaleString("en-US")}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-text-secondary">
                    Available stock
                  </span>
                  <span className="font-medium text-text-primary tabular-nums">
                    {totalStock.toLocaleString("en-US")}
                  </span>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="shrink-0 text-text-secondary">Photos</span>
                  <span className="font-medium text-text-primary tabular-nums">
                    {images.length} / 10
                  </span>
                </div>
              </div>
            </section>
          </div>
        </div>

        {canEditCatalog ? (
          <div className="pointer-events-none sticky bottom-20 z-30 mt-2 flex w-full justify-center md:bottom-4">
            <div
              role="region"
              aria-label="Product form actions"
              className="pointer-events-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border-gray bg-bg-primary/95 px-4 py-3 backdrop-blur-sm"
            >
              <div className="flex min-w-0 items-center gap-2">
                {!isCreate && product ? (
                  <Button
                    type="button"
                    mode="ghost"
                    className="text-red-emphasis hover:bg-red-muted-fill hover:text-red-emphasis"
                    disabled={saving || deleting}
                    iconStart={
                      <HugeiconsIcon
                        icon={Delete02Icon}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    }
                    onClick={() => setDeleteConfirmOpen(true)}
                  >
                    Delete product
                  </Button>
                ) : (
                  <div className="hidden min-w-0 items-center gap-2 text-body-small-regular text-text-secondary sm:flex">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        isDirty ? "bg-amber-base" : "bg-text-tertiary/50"
                      )}
                    />
                    <span className="truncate">
                      {uploadingImage
                        ? "Uploading photos..."
                        : isDirty
                          ? "Unsaved changes"
                          : "Ready to publish"}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-initial">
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
            </div>
          </div>
        ) : null}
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

      <ConfirmDialog
        open={Boolean(pendingNavAction)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingNavAction(null)
        }}
        title="Leave without saving?"
        description={
          uploadingImage
            ? "A photo upload is still in progress. Leaving now may cancel the upload, though any completed photos and edits stay saved as a local draft on this browser."
            : "Your unsaved edits and uploaded photos stay saved as a local draft on this browser and will be restored when you return."
        }
        cancelText="Stay"
        confirmText="Leave page"
        onConfirm={handleConfirmLeave}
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
        onSelect={handleSelectLibraryPhotos}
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
