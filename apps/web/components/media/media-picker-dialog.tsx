"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import type { StoreMediaAssetDto, StoreMediaFilter } from "@hangbong/contracts"
import {
  RiCheckLine,
  RiDeleteBinLine,
  RiImageLine,
  RiUpload2Line,
} from "@remixicon/react"

import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { SearchField } from "@workspace/ui/components/base/search-field/search-field"
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@workspace/ui/components/base/segmented-control/segmented-control"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import {
  useDeleteStoreMedia,
  useStoreMedia,
  useUploadStoreMedia,
} from "@/hooks"
import type { Locale } from "@/lib/hangbong-types"
import { formatStorageBytes, getMediaQuotaTone } from "@/lib/media-library"
import { toSafeMediaUrl } from "@/lib/media-url"
import { prepareValidatedImageUpload } from "@/lib/upload-image"

export interface MediaPickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  storeId: string
  locale?: Locale
  existingUrls?: readonly string[]
  maxSelect: number
  canUpload?: boolean
  canDelete?: boolean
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
      if (!nextOpen && uploadingRef.current) return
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
        toast.warning(
          isKm
            ? `អាចជ្រើសរើសបានច្រើនបំផុត ${maxSelect} រូបភាព`
            : `You can add up to ${maxSelect} more ${maxSelect === 1 ? "photo" : "photos"}`
        )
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
          toast.warning(res.message)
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
        toast.success(
          isKm
            ? `បានផ្ទុកឡើង ${addedUrls.length} រូបភាព`
            : addedUrls.length === 1
              ? "Photo uploaded"
              : `Uploaded ${addedUrls.length} photos`
        )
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
        toast.warning(res.message)
        return
      }
      setSelectedUrls((prev) => prev.filter((url) => url !== asset.url))
      setDeleteTarget(null)
      toast.success(isKm ? "បានលុបរូបភាព" : "Photo deleted")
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
      <Modal
        size="xl"
        isOpen={open}
        onOpenChange={handleDialogOpenChange}
        isDismissable={!uploading}
        isKeyboardDismissDisabled={uploading}
      >
        {({ close }) => (
          <>
            <ModalHeader
              title={isKm ? "បន្ថែមរូបភាព" : "Add media"}
              description={
                isKm
                  ? "ជ្រើសរើសពីបណ្ណាល័យរូបភាពរបស់ហាង ឬផ្ទុករូបភាពថ្មីឡើង។"
                  : "Pick from store photos, or upload new ones."
              }
              closeLabel={isKm ? "បិទ" : "Close"}
            >
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <SearchField
                  value={searchInput}
                  onChange={setSearchInput}
                  placeholder={isKm ? "ស្វែងរករូបភាព" : "Search photos"}
                  aria-label={isKm ? "ស្វែងរករូបភាព" : "Search photos"}
                  className="min-w-40 flex-1"
                />
                <SegmentedControl
                  aria-label={isKm ? "តម្រងរូបភាព" : "Filter photos"}
                  selectedKeys={[filter]}
                  onSelectionChange={(keys) => {
                    const [next] = keys
                    if (next != null) setFilter(next as "all" | "unused")
                  }}
                >
                  <SegmentedControlItem id="all">
                    {isKm ? "ទាំងអស់" : "All"}
                  </SegmentedControlItem>
                  <SegmentedControlItem id="unused">
                    {isKm ? "មិនទាន់ប្រើ" : "Unused"}
                  </SegmentedControlItem>
                </SegmentedControl>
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
                    <LoadingButton
                      variant="secondary"
                      leadingIcon={RiUpload2Line}
                      isLoading={uploading}
                      disabled={isQuotaFull}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {isKm ? "ផ្ទុកឡើង" : "Upload"}
                    </LoadingButton>
                  </>
                ) : null}
              </div>

              {quota ? (
                <div
                  className={cx(
                    "mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2lg px-3 py-2 text-body-2-regular",
                    isKm && "leading-relaxed",
                    quotaTone === "red"
                      ? "bg-status-rose-background text-text-error-primary"
                      : quotaTone === "amber"
                        ? "bg-status-yellow-background text-status-yellow-text"
                        : "bg-background-secondary-default text-text-secondary"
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
                      onClick={close}
                      className="rounded-sm text-body-2-medium text-accent-600 underline-offset-3 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring active:text-accent-800"
                    >
                      {isKm ? "ដំឡើងគម្រោង" : "Upgrade plan"}
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </ModalHeader>

            <ModalBody className="min-h-72">
              {loading ? (
                <div
                  role="status"
                  aria-busy="true"
                  aria-label={isKm ? "កំពុងផ្ទុករូបភាព" : "Loading photos"}
                  className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5"
                >
                  {Array.from({ length: 10 }, (_, idx) => (
                    <Skeleton
                      key={idx}
                      className="aspect-square w-full rounded-2lg"
                    />
                  ))}
                </div>
              ) : error ? (
                <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
                  <p className="text-body-regular text-text-secondary">
                    {error}
                  </p>
                  <Button
                    variant="secondary"
                    size="small"
                    type="button"
                    onClick={() => void refetch()}
                  >
                    {isKm ? "សាកល្បងម្តងទៀត" : "Retry"}
                  </Button>
                </div>
              ) : items.length === 0 ? (
                <div className="py-8">
                  <EmptyState
                    figure={debouncedQuery ? "no-results" : "no-files"}
                    size="section"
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
                    actions={
                      debouncedQuery || filter !== "all" ? (
                        <Button
                          variant="secondary"
                          size="small"
                          type="button"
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
                          size="small"
                          type="button"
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
                            className={cx(
                              "relative block size-full overflow-hidden rounded-2lg bg-background-secondary-default ring-1 ring-inset",
                              "transition-[transform,opacity,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                              "focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none",
                              alreadyAttached
                                ? "cursor-not-allowed opacity-55 ring-border-button-default"
                                : isSelected
                                  ? "cursor-pointer ring-2 ring-accent-500 enabled:active:scale-[0.97]"
                                  : "cursor-pointer ring-border-button-default hover:ring-border-button-hover enabled:active:scale-[0.97]"
                            )}
                          >
                            {safeUrl ? (
                              <Image
                                src={safeUrl}
                                alt={
                                  asset.altText ||
                                  asset.filename ||
                                  "Store photo"
                                }
                                fill
                                sizes="(max-width: 640px) 33vw, 128px"
                                unoptimized
                                className="block object-cover"
                              />
                            ) : (
                              <div className="flex size-full items-center justify-center text-foreground-icon-tertiary">
                                <RiImageLine
                                  aria-hidden="true"
                                  className="size-5"
                                />
                              </div>
                            )}

                            {isSelected ? (
                              <span className="absolute start-2 top-2 inline-flex size-6 items-center justify-center rounded-full bg-accent-500 text-body-2-medium text-text-white tabular-nums shadow-xs">
                                {selectedIdx + 1}
                              </span>
                            ) : alreadyAttached ? (
                              <span className="absolute start-2 top-2 inline-flex size-6 items-center justify-center rounded-full bg-background-full text-text-secondary shadow-xs">
                                <RiCheckLine
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                              </span>
                            ) : null}

                            {isInUse ? (
                              <span className="pointer-events-none absolute start-2 bottom-2">
                                <Chip
                                  variant="caption"
                                  color="soft"
                                  className="shadow-xs"
                                >
                                  {isKm ? "កំពុងប្រើ" : "In use"}
                                </Chip>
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
                              className={cx(
                                "absolute end-2 top-2 inline-flex size-7 items-center justify-center rounded-md border border-border-button-default bg-background-primary-default text-text-secondary shadow-xs",
                                "transition-[opacity,color,background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                                "focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none",
                                isInUse
                                  ? "cursor-not-allowed opacity-40"
                                  : "cursor-pointer opacity-100 hover:bg-status-rose-background hover:text-text-error-primary enabled:active:scale-[0.96] [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-focus-within:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100"
                              )}
                            >
                              {isDeleting ? (
                                <Spinner aria-hidden size="sm" />
                              ) : (
                                <RiDeleteBinLine
                                  aria-hidden="true"
                                  className="size-4"
                                />
                              )}
                            </button>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>

                  {hasMore ? (
                    <div className="flex justify-center pt-1">
                      <LoadingButton
                        variant="secondary"
                        size="small"
                        isLoading={loadingMore}
                        type="button"
                        onClick={() => void loadMore()}
                      >
                        {isKm ? "បង្ហាញបន្ថែម" : "Load more"}
                      </LoadingButton>
                    </div>
                  ) : null}
                </div>
              )}
            </ModalBody>

            <ModalFooter>
              <Button
                variant="secondary"
                type="button"
                disabled={uploading}
                onClick={close}
              >
                {isKm ? "បោះបង់" : "Cancel"}
              </Button>
              <Button
                type="button"
                disabled={selectedUrls.length === 0 || uploading}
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
            </ModalFooter>
          </>
        )}
      </Modal>

      <ConfirmModal
        variant="danger"
        isOpen={Boolean(deleteTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && deletingId === null) {
            setDeleteTarget(null)
          }
        }}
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
        cancelLabel={isKm ? "បោះបង់" : "Cancel"}
        confirmLabel={isKm ? "លុបរូបភាព" : "Delete photo"}
        onConfirm={() => void handleConfirmDeleteAsset()}
      />
    </>
  )
}
