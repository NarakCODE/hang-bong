"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import type { StoreMediaAssetDto, StoreMediaFilter } from "@hangbong/contracts"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Delete02Icon,
  Image02Icon,
  Loading03Icon,
  Tick02Icon,
  Upload04Icon,
} from "@hugeicons/core-free-icons"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Skeleton } from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import {
  useDeleteStoreMedia,
  useStoreMedia,
  useUploadStoreMedia,
} from "@/hooks"
import type { Locale } from "@/lib/hangbong-types"
import {
  formatStorageBytes,
  getMediaQuotaTone,
} from "@/lib/media-library"
import { toSafeMediaUrl } from "@/lib/media-url"
import { prepareValidatedImageUpload } from "@/lib/upload-image"
import { cn } from "@/lib/utils"

export interface MediaPickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  storeId: string
  locale?: Locale
  existingUrls?: readonly string[]
  maxSelect: number
  canUpload?: boolean
  canDelete?: boolean
  overlayZIndex?: "dialog" | "drawer"
  onSelect: (urls: string[]) => void
}

export function MediaPickerDialog({
  open,
  onOpenChange,
  storeId,
  locale = "en",
  existingUrls = [],
  maxSelect,
  canUpload = true,
  canDelete = false,
  overlayZIndex = "dialog",
  onSelect,
}: MediaPickerDialogProps) {
  const isKm = locale === "km"
  const [searchInput, setSearchInput] = React.useState("")
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  const [filter, setFilter] = React.useState<StoreMediaFilter>("all")
  const [selectedUrls, setSelectedUrls] = React.useState<string[]>([])
  const [uploading, setUploading] = React.useState(false)
  const [deletingId, setDeletingId] = React.useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] =
    React.useState<StoreMediaAssetDto | null>(null)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const uploadingRef = React.useRef(false)

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim())
    }, 220)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const handleDialogOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        setSelectedUrls([])
        setSearchInput("")
        setDebouncedQuery("")
        setFilter("all")
        setDeleteTarget(null)
      }
      onOpenChange(nextOpen)
    },
    [onOpenChange]
  )

  const {
    items,
    quota,
    loading,
    loadingMore,
    hasMore,
    error,
    loadMore,
    refetch,
  } = useStoreMedia(storeId, {
    q: debouncedQuery || undefined,
    filter,
    limit: 24,
    enabled: open && Boolean(storeId),
  })

  const uploadMutation = useUploadStoreMedia(storeId)
  const deleteMutation = useDeleteStoreMedia(storeId)

  const existingSet = React.useMemo(
    () => new Set(existingUrls.map((u) => u.trim()).filter(Boolean)),
    [existingUrls]
  )

  const quotaTone = quota
    ? getMediaQuotaTone(
        quota.usedBytes,
        quota.limitBytes,
        quota.assetCount,
        quota.maxAssets
      )
    : "neutral"
  const isQuotaFull = quotaTone === "red"

  const toggleUrl = (url: string) => {
    if (existingSet.has(url)) return
    setSelectedUrls((prev) => {
      if (prev.includes(url)) {
        return prev.filter((item) => item !== url)
      }
      if (prev.length >= maxSelect) {
        toast.warning({
          heading: isKm
            ? `អាចជ្រើសរើសបានច្រើនបំផុត ${maxSelect} រូបភាព`
            : `You can add up to ${maxSelect} more ${maxSelect === 1 ? "photo" : "photos"}`,
        })
        return prev
      }
      return [...prev, url]
    })
  }

  const handleUploadFiles = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ""
    if (files.length === 0 || uploadingRef.current || !canUpload) return
    uploadingRef.current = true
    setUploading(true)
    try {
      const addedUrls: string[] = []
      for (const file of files) {
        const prepared = await prepareValidatedImageUpload(file)
        if (!prepared) continue
        const normalizedMime =
          prepared.contentType === "image/png" ||
          prepared.contentType === "image/webp"
            ? prepared.contentType
            : "image/jpeg"
        const res = await uploadMutation.mutate({
          imageBase64: prepared.imageBase64,
          contentType: normalizedMime,
          filename: file.name,
          source: "product",
        })
        if (!res.ok) {
          toast.warning({ heading: res.message })
          if (res.code === "STORAGE_QUOTA_EXCEEDED") break
          continue
        }
        addedUrls.push(res.data.url)
      }

      if (addedUrls.length > 0) {
        setSelectedUrls((prev) => {
          const next = [...prev]
          for (const url of addedUrls) {
            if (existingSet.has(url) || next.includes(url)) continue
            if (next.length >= maxSelect) break
            next.push(url)
          }
          return next
        })
        toast.success({
          heading: isKm
            ? `បានផ្ទុកឡើង ${addedUrls.length} រូបភាព`
            : addedUrls.length === 1
              ? "Photo uploaded"
              : `Uploaded ${addedUrls.length} photos`,
        })
      }
    } finally {
      uploadingRef.current = false
      setUploading(false)
    }
  }

  const handleRequestDeleteAsset = (
    event: React.MouseEvent,
    asset: StoreMediaAssetDto
  ) => {
    event.stopPropagation()
    if (!canDelete || asset.usageCount > 0 || deletingId !== null) return
    setDeleteTarget(asset)
  }

  const handleConfirmDeleteAsset = async () => {
    if (!deleteTarget || !canDelete || deletingId !== null) return
    const asset = deleteTarget
    setDeletingId(asset.id)
    try {
      const res = await deleteMutation.mutate({ assetId: asset.id })
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      setSelectedUrls((prev) => prev.filter((url) => url !== asset.url))
      setDeleteTarget(null)
      toast.success({
        heading: isKm ? "បានលុបរូបភាព" : "Photo deleted",
      })
    } finally {
      setDeletingId(null)
    }
  }

  const handleConfirm = () => {
    if (selectedUrls.length === 0) return
    onSelect(selectedUrls)
    handleDialogOpenChange(false)
  }

  const totalCount = quota?.assetCount ?? items.length

  return (
    <>
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        overlayZIndex={overlayZIndex}
        className="flex max-h-[85dvh] w-full sm:w-full max-w-3xl flex-col overflow-hidden p-0"
      >
        <DialogHeader className="border-b border-border-gray px-6 py-5">
          <div className="flex min-w-0 flex-col gap-1 pr-8">
            <DialogTitle className={cn(isKm && "leading-relaxed")}>
              {isKm ? "បន្ថែមរូបភាព" : "Add media"}
            </DialogTitle>
            <DialogDescription className={cn(isKm && "leading-relaxed")}>
              {isKm
                ? "ជ្រើសរើសពីបណ្ណាល័យរូបភាពរបស់ហាង ឬផ្ទុករូបភាពថ្មីឡើង។"
                : "Pick from store photos, or upload new ones."}
            </DialogDescription>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <div className="min-w-0 flex-1">
              <SearchField
                value={searchInput}
                onValueChange={setSearchInput}
                placeholder={isKm ? "ស្វែងរករូបភាព" : "Search photos"}
                aria-label={isKm ? "ស្វែងរករូបភាព" : "Search photos"}
              />
            </div>

            <div
              role="group"
              aria-label={isKm ? "តម្រងរូបភាព" : "Filter photos"}
              className="inline-flex h-8 shrink-0 items-center rounded-md border border-border-gray bg-bg-secondary p-0.5"
            >
              {(["all", "unused"] as const).map((nextFilter) => {
                const active = filter === nextFilter
                return (
                  <button
                    key={nextFilter}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(nextFilter)}
                    className={cn(
                      "inline-flex h-full items-center rounded-sm px-3 text-body-small-medium transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      active
                        ? "bg-bg-primary text-text-primary"
                        : "text-text-secondary hover:text-text-primary"
                    )}
                  >
                    {nextFilter === "all"
                      ? isKm
                        ? "ទាំងអស់"
                        : "All"
                      : isKm
                        ? "មិនទាន់ប្រើ"
                        : "Unused"}
                  </button>
                )
              })}
            </div>

            {canUpload ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                  className="hidden"
                  onChange={(event) => void handleUploadFiles(event)}
                />
                <Button
                  type="button"
                  mode="secondary"
                  disabled={uploading || isQuotaFull}
                  loading={{ isLoading: uploading }}
                  iconStart={
                    <HugeiconsIcon
                      icon={Upload04Icon}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  }
                  onClick={() => fileInputRef.current?.click()}
                  className="shrink-0"
                >
                  {isKm ? "ផ្ទុកឡើង" : "Upload"}
                </Button>
              </>
            ) : null}
          </div>

          {quota ? (
            <div
              className={cn(
                "mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3.5 py-2 text-body-small-regular",
                quotaTone === "red"
                  ? "bg-red-muted-fill text-red-emphasis"
                  : quotaTone === "amber"
                    ? "bg-amber-muted-fill text-amber-emphasis"
                    : "bg-bg-secondary text-text-secondary"
              )}
            >
              <span className="tabular-nums">
                {formatStorageBytes(quota.usedBytes, locale)} /{" "}
                {formatStorageBytes(quota.limitBytes, locale)} ·{" "}
                {totalCount.toLocaleString("en-US")} /{" "}
                {quota.maxAssets.toLocaleString("en-US")}{" "}
                {isKm ? "រូបភាព" : "photos"}
              </span>
              {quotaTone !== "neutral" ? (
                <Link
                  href="/settings/billing"
                  onClick={() => handleDialogOpenChange(false)}
                  className="text-body-small-medium underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {isKm ? "ដំឡើងគម្រោង" : "Upgrade plan"}
                </Link>
              ) : null}
            </div>
          ) : null}
        </DialogHeader>

        <DialogBody className="min-h-72 flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
              {Array.from({ length: 10 }, (_, idx) => (
                <Skeleton key={idx} className="aspect-square w-full rounded-lg" />
              ))}
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <p className="text-body-small-regular text-text-secondary">
                {error}
              </p>
              <Button
                type="button"
                mode="secondary"
                onClick={() => void refetch()}
              >
                {isKm ? "សាកល្បងម្តងទៀត" : "Retry"}
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="py-8">
              <EmptyState
                size="section"
                icon={
                  debouncedQuery || filter !== "all" ? "no-results" : "no-files"
                }
                title={
                  debouncedQuery
                    ? isKm
                      ? "រកមិនឃើញរូបភាពទេ"
                      : "No matching photos"
                    : filter === "unused"
                      ? isKm
                        ? "មិនមានរូបភាពមិនទាន់ប្រើទេ"
                        : "No unused photos"
                      : isKm
                        ? "មិនទាន់មានរូបភាពក្នុងហាងទេ"
                        : "No store photos yet"
                }
                description={
                  debouncedQuery
                    ? isKm
                      ? "សាកល្បងពាក្យស្វែងរកផ្សេង ឬសម្អាតតម្រង។"
                      : "Try another search term or clear filters."
                    : isKm
                      ? "ផ្ទុករូបភាពឡើងដើម្បីប្រើឡើងវិញលើផលិតផលនានា។"
                      : "Upload photos to reuse them across products."
                }
                action={
                  debouncedQuery || filter !== "all" ? (
                    <Button
                      type="button"
                      mode="secondary"
                      onClick={() => {
                        setSearchInput("")
                        setDebouncedQuery("")
                        setFilter("all")
                      }}
                    >
                      {isKm ? "សម្អាតតម្រង" : "Clear filters"}
                    </Button>
                  ) : canUpload && !isQuotaFull ? (
                    <Button
                      type="button"
                      mode="primary"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {isKm ? "ផ្ទុករូបភាពឡើង" : "Upload photos"}
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
                {items.map((asset) => {
                  const safeUrl = toSafeMediaUrl(asset.url)
                  const alreadyAttached = existingSet.has(asset.url)
                  const selectedIdx = selectedUrls.indexOf(asset.url)
                  const isSelected = selectedIdx >= 0
                  const isInUse = asset.usageCount > 0
                  const isDeleting = deletingId === asset.id

                  return (
                    <div
                      key={asset.id}
                      className="group relative aspect-square"
                    >
                      <button
                        type="button"
                        disabled={alreadyAttached}
                        aria-pressed={isSelected}
                        aria-label={
                          alreadyAttached
                            ? `${asset.filename || "Photo"} (already added)`
                            : isSelected
                              ? `Deselect ${asset.filename || "photo"}`
                              : `Select ${asset.filename || "photo"}`
                        }
                        onClick={() => toggleUrl(asset.url)}
                        className={cn(
                          "relative block size-full overflow-hidden rounded-lg bg-bg-tertiary/60 ring-1 ring-inset transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          alreadyAttached
                            ? "cursor-not-allowed opacity-55 ring-border"
                            : isSelected
                              ? "ring-2 ring-brand-solid"
                              : "cursor-pointer ring-border hover:ring-text-tertiary"
                        )}
                      >
                        {safeUrl ? (
                          <Image
                            src={safeUrl}
                            alt={asset.altText || asset.filename || "Store photo"}
                            fill
                            sizes="(max-width: 640px) 33vw, 128px"
                            unoptimized
                            className="block object-cover"
                          />
                        ) : (
                          <div className="flex size-full items-center justify-center text-text-tertiary">
                            <HugeiconsIcon
                              icon={Image02Icon}
                              strokeWidth={1.5}
                              aria-hidden="true"
                              className="size-5"
                            />
                          </div>
                        )}

                        {isSelected ? (
                          <span className="absolute top-2 left-2 inline-flex size-6 items-center justify-center rounded-full bg-brand-solid text-body-mini-medium text-text-white tabular-nums">
                            {selectedIdx + 1}
                          </span>
                        ) : alreadyAttached ? (
                          <span className="absolute top-2 left-2 inline-flex size-6 items-center justify-center rounded-full bg-bg-primary/90 text-text-secondary">
                            <HugeiconsIcon
                              icon={Tick02Icon}
                              strokeWidth={2}
                              aria-hidden="true"
                              className="size-3.5"
                            />
                          </span>
                        ) : null}

                        {isInUse ? (
                          <span className="pointer-events-none absolute bottom-2 left-2">
                            <Badge
                              type="gray"
                              title={isKm ? "កំពុងប្រើ" : "In use"}
                              className="bg-bg-primary/90"
                            />
                          </span>
                        ) : null}
                      </button>

                      {canDelete ? (
                        <button
                          type="button"
                          disabled={isInUse || isDeleting}
                          title={
                            isInUse
                              ? isKm
                                ? "មិនអាចលុបរូបភាពដែលកំពុងប្រើបានទេ"
                                : "Cannot delete a photo currently in use"
                              : isKm
                                ? "លុបរូបភាព"
                                : "Delete photo"
                          }
                          aria-label={
                            isInUse
                              ? `Cannot delete ${asset.filename || "photo"} while in use`
                              : `Delete ${asset.filename || "photo"}`
                          }
                          onClick={(event) =>
                            handleRequestDeleteAsset(event, asset)
                          }
                          className={cn(
                            "absolute top-2 right-2 inline-flex size-7 items-center justify-center rounded-md border border-border-gray bg-bg-primary/90 text-text-secondary transition-opacity duration-150 ease-out focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                            isInUse
                              ? "cursor-not-allowed opacity-40"
                              : "cursor-pointer opacity-100 hover:text-red-emphasis sm:opacity-0 sm:group-hover:opacity-100"
                          )}
                        >
                          <HugeiconsIcon
                            icon={isDeleting ? Loading03Icon : Delete02Icon}
                            strokeWidth={1.75}
                            aria-hidden="true"
                            className={cn(
                              "size-4",
                              isDeleting && "motion-safe:animate-[spin_0.6s_linear_infinite] motion-reduce:animate-none"
                            )}
                          />
                        </button>
                      ) : null}
                    </div>
                  )
                })}
              </div>

              {hasMore ? (
                <div className="flex justify-center pt-1">
                  <Button
                    type="button"
                    mode="secondary"
                    loading={{ isLoading: loadingMore }}
                    onClick={() => void loadMore()}
                  >
                    {isKm ? "បង្ហាញបន្ថែម" : "Load more"}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </DialogBody>

        <DialogFooter className="border-t border-border-gray px-6 py-4">
          <Button
            type="button"
            mode="secondary"
            onClick={() => handleDialogOpenChange(false)}
          >
            {isKm ? "បោះបង់" : "Cancel"}
          </Button>
          <Button
            type="button"
            mode="primary"
            disabled={selectedUrls.length === 0}
            onClick={handleConfirm}
          >
            {selectedUrls.length === 0
              ? isKm
                ? "បន្ថែមរូបភាព"
                : "Add photos"
              : isKm
                ? `បន្ថែម ${selectedUrls.length} រូបភាព`
                : selectedUrls.length === 1
                  ? "Add 1 photo"
                  : `Add ${selectedUrls.length} photos`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <ConfirmDialog
      open={Boolean(deleteTarget)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && deletingId === null) {
          setDeleteTarget(null)
        }
      }}
      variant="destructive"
      overlayZIndex="drawer"
      isLoading={deletingId !== null}
      title={
        deleteTarget
          ? isKm
            ? `លុបរូបភាព «${deleteTarget.filename || "រូបភាព"}» ឬ?`
            : `Delete "${deleteTarget.filename || "photo"}"?`
          : isKm
            ? "លុបរូបភាពឬ?"
            : "Delete photo?"
      }
      description={
        deleteTarget
          ? isKm
            ? `ការលុបនេះនឹងដករូបភាពចេញពីបណ្ណាល័យហាងជាអចិន្ត្រៃយ៍ និងបន្ថយទំហំផ្ទុក ${formatStorageBytes(deleteTarget.byteSize, locale)}។ មិនអាចត្រឡប់វិញបានទេ។`
            : `This permanently deletes the photo from your store media library and frees ${formatStorageBytes(deleteTarget.byteSize, locale)}. You can't undo this.`
          : ""
      }
      cancelText={isKm ? "បោះបង់" : "Cancel"}
      confirmText={isKm ? "លុបរូបភាព" : "Delete photo"}
      onConfirm={() => void handleConfirmDeleteAsset()}
    />
    </>
  )
}
