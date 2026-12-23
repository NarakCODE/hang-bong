"use client"

import * as React from "react"
import Image from "next/image"
import {
  RiUpload2Line,
  RiImageAddLine,
  RiDeleteBinLine,
} from "@remixicon/react"

import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { cx } from "@workspace/ui/utils/cx"
import { Spinner } from "@workspace/ui/components/base/spinner/spinner"
import { toast } from "@/lib/toast"
import { StoreLogo } from "@/components/brand/store-logo"
import { ImageCropperDialog } from "@/components/ui/image-cropper-dialog"
import { COVER_IMAGE_CROP_PRESETS } from "@/lib/image-crop"
import { toSafeMediaUrl } from "@/lib/media-url"
import { inferImageMimeType } from "@/lib/upload-image"

export interface StorefrontCoverEditorProps {
  coverImageUrl?: string | null
  logoUrl?: string | null
  storeName: string
  subtitle?: string
  canEdit: boolean
  busy?: boolean
  overlayZIndex?: "dialog" | "drawer"
  compact?: boolean
  className?: string
  onUploadCroppedFile: (file: File) => Promise<boolean>
  onRemoveCover: () => Promise<boolean>
}

export function StorefrontCoverEditor({
  coverImageUrl,
  logoUrl,
  storeName,
  subtitle,
  canEdit,
  busy = false,
  overlayZIndex = "dialog",
  compact = false,
  className,
  onUploadCroppedFile,
  onRemoveCover,
}: StorefrontCoverEditorProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)
  const dragDepthRef = React.useRef(0)
  const uploadingRef = React.useRef(false)
  const removingRef = React.useRef(false)

  const [cropFile, setCropFile] = React.useState<File | null>(null)
  const [optimisticUrl, setOptimisticUrl] = React.useState<string | null>(null)
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)
  const [loadedSrc, setLoadedSrc] = React.useState<string | null>(null)
  const [isDragging, setIsDragging] = React.useState(false)
  const [uploading, setUploading] = React.useState(false)
  const [removeConfirmOpen, setRemoveConfirmOpen] = React.useState(false)
  const [removing, setRemoving] = React.useState(false)

  const resolvedRemote = toSafeMediaUrl(coverImageUrl)
  const displayUrl = optimisticUrl ?? resolvedRemote
  const hasVisibleCover = Boolean(displayUrl) && failedSrc !== displayUrl
  const isWorking = busy || uploading || removing

  React.useEffect(() => {
    return () => {
      if (optimisticUrl) {
        URL.revokeObjectURL(optimisticUrl)
      }
    }
  }, [optimisticUrl])

  const acceptFile = (file: File | undefined) => {
    if (!file || !canEdit || isWorking) return
    if (!inferImageMimeType(file)) {
      toast.warning(`Skipped ${file.name} (use JPG, PNG, WebP, GIF, or AVIF)`)
      return
    }
    setCropFile(file)
  }

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    acceptFile(file)
  }

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    if (!canEdit || isWorking) return
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current += 1
    setIsDragging(true)
  }

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (!canEdit || isWorking) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = "copy"
    if (!isDragging) setIsDragging(true)
  }

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (!canEdit) return
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDragging(false)
    }
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = 0
    setIsDragging(false)
    if (!canEdit || isWorking) return
    acceptFile(event.dataTransfer.files?.[0])
  }

  const handleConfirmCrop = async (croppedFile: File) => {
    if (uploadingRef.current) return
    uploadingRef.current = true
    setUploading(true)
    const previewUrl = URL.createObjectURL(croppedFile)
    setOptimisticUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return previewUrl
    })
    setFailedSrc(null)
    try {
      await onUploadCroppedFile(croppedFile)
    } finally {
      uploadingRef.current = false
      setUploading(false)
      setOptimisticUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return null
      })
    }
  }

  const handleConfirmRemove = async () => {
    if (removingRef.current) return
    removingRef.current = true
    setRemoving(true)
    try {
      const ok = await onRemoveCover()
      if (ok) setRemoveConfirmOpen(false)
    } finally {
      removingRef.current = false
      setRemoving(false)
    }
  }

  return (
    <>
      <div className={cx("flex flex-col", className)}>
        {canEdit ? (
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            className="hidden"
            onChange={handleFileChange}
          />
        ) : null}

        {/* Wide 3:1 cover banner surface */}
        <div
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cx(
            "group relative min-h-36 w-full overflow-hidden border-b border-border-button-default bg-background-secondary-default sm:aspect-3/1 sm:min-h-0",
            compact && "rounded-xl border",
            isDragging && "bg-background-secondary-default"
          )}
        >
          {hasVisibleCover && displayUrl ? (
            <>
              <Image
                src={displayUrl}
                alt={`${storeName} storefront cover`}
                fill
                sizes="(max-width: 768px) 100vw, 640px"
                unoptimized
                decoding="async"
                onLoad={() => setLoadedSrc(displayUrl)}
                onError={() => setFailedSrc(displayUrl)}
                className={cx(
                  "object-cover transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                  loadedSrc === displayUrl || displayUrl === optimisticUrl
                    ? "opacity-100"
                    : "opacity-0"
                )}
              />

              {isDragging ? (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background-full/85">
                  <div className="flex items-center gap-2 rounded-full bg-background-full px-3.5 py-1.5 text-body-medium text-text-primary ring-1 ring-border-button-default">
                    <RiUpload2Line
                      aria-hidden="true"
                      className="size-4 -translate-y-0.5 text-accent-600 transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:translate-y-0 motion-reduce:transition-none"
                    />
                    <span>Drop photo to replace cover</span>
                  </div>
                </div>
              ) : null}

              {canEdit ? (
                <div className="absolute end-3 top-3 z-10 flex items-center gap-1.5">
                  {uploading ? (
                    <div className="inline-flex h-7 items-center gap-1.5 rounded-md bg-background-full/95 px-2.5 text-body-2-medium text-text-primary ring-1 ring-border-button-default">
                      <Spinner size="sm" />
                      <span>Saving cover…</span>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={isWorking}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-background-full/95 px-2.5 text-body-2-medium text-text-primary ring-1 ring-border-button-default transition-[background-color,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-full"
                      >
                        <RiImageAddLine
                          aria-hidden="true"
                          className="size-3.5 text-text-secondary"
                        />
                        <span>Change cover</span>
                      </button>
                      <button
                        type="button"
                        disabled={isWorking}
                        aria-label="Remove storefront cover"
                        onClick={() => setRemoveConfirmOpen(true)}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md bg-background-full/95 text-text-secondary ring-1 ring-border-button-default transition-[background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-full [@media(hover:hover)_and_(pointer:fine)]:hover:text-text-error-primary"
                      >
                        <RiDeleteBinLine
                          aria-hidden="true"
                          className="size-3.5"
                        />
                      </button>
                    </>
                  )}
                </div>
              ) : null}
            </>
          ) : canEdit ? (
            <button
              type="button"
              disabled={isWorking}
              onClick={() => fileInputRef.current?.click()}
              className={cx(
                "flex min-h-36 w-full cursor-pointer flex-col items-center justify-center gap-1.5 px-4 pt-3 pb-10 text-center transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none sm:size-full sm:py-4",
                isDragging
                  ? "bg-background-secondary-default"
                  : "bg-background-secondary-default/60 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-secondary-default"
              )}
            >
              {uploading ? (
                <Spinner size="sm" />
              ) : (
                <RiImageAddLine
                  aria-hidden="true"
                  className={cx(
                    "size-5 text-text-secondary transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                    isDragging
                      ? "-translate-y-0.5 text-accent-600 motion-reduce:translate-y-0"
                      : "[@media(hover:hover)_and_(pointer:fine)]:group-hover:text-text-primary"
                  )}
                />
              )}
              <span className="text-body-medium text-text-primary">
                {uploading
                  ? "Uploading cover…"
                  : isDragging
                    ? "Drop photo to set cover"
                    : "Upload storefront cover"}
              </span>
              <span className="max-w-xs text-body-2-regular text-text-tertiary">
                Recommended 1500 × 500 (3:1) · JPG, PNG, WebP up to 5 MB
              </span>
            </button>
          ) : (
            <div className="flex size-full items-center justify-center px-4 text-center">
              <span className="text-body-2-regular text-text-tertiary">
                No storefront cover photo set
              </span>
            </div>
          )}
        </div>

        {/* Storefront identity lockup overlapping bottom seam */}
        {!compact ? (
          <div className="flex min-w-0 items-start justify-between gap-3 px-4 pt-0 pb-4 sm:px-5">
            <div className="flex min-w-0 flex-1 items-start gap-3.5">
              <div className="relative z-10 -mt-7 shrink-0 rounded-xl">
                <StoreLogo src={logoUrl} name={storeName} size="xl" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-2">
                <span className="text-body-medium wrap-anywhere text-text-primary">
                  {storeName}
                </span>
                {subtitle ? (
                  <span className="font-mono text-body-2-regular wrap-anywhere text-text-secondary">
                    {subtitle}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <ImageCropperDialog
        open={Boolean(cropFile)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setCropFile(null)
        }}
        file={cropFile}
        title="Crop storefront cover"
        description="Drag to frame your cover photo. A 3:1 wide banner displays cleanly at the top of your Telegram Mini App."
        shape="rect"
        aspectPresets={COVER_IMAGE_CROP_PRESETS}
        initialAspectId="banner"
        maxOutputDimension={1600}
        confirmLabel="Save cover"
        overlayZIndex={overlayZIndex}
        onConfirm={handleConfirmCrop}
      />

      <ConfirmModal
        variant="danger"
        isOpen={removeConfirmOpen}
        onOpenChange={(nextOpen) => {
          if (!removingRef.current) setRemoveConfirmOpen(nextOpen)
        }}
        title="Remove storefront cover?"
        description="Your storefront will switch back to the compact header without a cover banner. You can upload a new photo any time."
        confirmLabel="Remove cover"
        isLoading={removing}
        onConfirm={() => void handleConfirmRemove()}
      />
    </>
  )
}
