"use client"

import * as React from "react"
import {
  MinusIcon,
  PlusIcon,
  RotateCcwIcon,
  RotateCwIcon,
} from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Skeleton } from "@workspace/ui/components/ui/skeleton"
import {
  applyRubberBand,
  clampCropOffset,
  clampCropZoom,
  computeCropCoverMetrics,
  computeCropOutputDimensions,
  computeCropViewportSize,
  CROP_MAX_ZOOM,
  CROP_MIN_ZOOM,
  CROP_ZOOM_STEP,
  DEFAULT_IMAGE_CROP_PRESETS,
  normalizeCropRotation,
  renderCroppedImageFile,
  resolveCropAspectRatio,
  zoomCropOffsetAroundPoint,
  type CropPoint,
  type ImageCropAspectId,
  type ImageCropAspectPreset,
  type ImageCropShape,
} from "@/lib/image-crop"
import { cn } from "@/lib/utils"

const DEFAULT_STAGE_SIZE = { width: 440, height: 320 }
const SNAP_BACK_TRANSITION = "transform 180ms cubic-bezier(0.23, 1, 0.32, 1)"

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function readLiveTranslate(el: HTMLElement | null, fallback: CropPoint): CropPoint {
  if (!el || typeof window === "undefined") return fallback
  const transform = window.getComputedStyle(el).transform
  if (!transform || transform === "none") return fallback
  if (typeof DOMMatrixReadOnly === "function") {
    const matrix = new DOMMatrixReadOnly(transform)
    if (Number.isFinite(matrix.m41) && Number.isFinite(matrix.m42)) {
      return { x: matrix.m41, y: matrix.m42 }
    }
  }
  return fallback
}

function buildScrimPath(
  stageW: number,
  stageH: number,
  cropW: number,
  cropH: number,
  shape: ImageCropShape
): string {
  const outer = `M 0 0 H ${stageW} V ${stageH} H 0 Z`
  if (shape === "circle") {
    const r = Math.min(cropW, cropH) / 2
    const cx = stageW / 2
    const cy = stageH / 2
    return `${outer} M ${cx} ${cy - r} A ${r} ${r} 0 1 0 ${cx} ${cy + r} A ${r} ${r} 0 1 0 ${cx} ${cy - r} Z`
  }

  const rx = Math.min(12, cropW / 4, cropH / 4)
  const left = (stageW - cropW) / 2
  const top = (stageH - cropH) / 2
  const right = left + cropW
  const bottom = top + cropH
  return [
    outer,
    `M ${left + rx} ${top}`,
    `H ${right - rx}`,
    `A ${rx} ${rx} 0 0 1 ${right} ${top + rx}`,
    `V ${bottom - rx}`,
    `A ${rx} ${rx} 0 0 1 ${right - rx} ${bottom}`,
    `H ${left + rx}`,
    `A ${rx} ${rx} 0 0 1 ${left} ${bottom - rx}`,
    `V ${top + rx}`,
    `A ${rx} ${rx} 0 0 1 ${left + rx} ${top}`,
    "Z",
  ].join(" ")
}

export interface ImageCropperDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  file: File | null
  title?: string
  description?: string
  shape?: ImageCropShape
  aspectPresets?: readonly ImageCropAspectPreset[]
  initialAspectId?: ImageCropAspectId
  maxOutputDimension?: number
  confirmLabel?: string
  overlayZIndex?: "dialog" | "drawer"
  onConfirm: (croppedFile: File) => void | Promise<void>
}

interface ImageCropperEditorProps {
  file: File
  imageSrc: string
  shape: ImageCropShape
  aspectPresets: readonly ImageCropAspectPreset[]
  initialAspectId: ImageCropAspectId
  maxOutputDimension: number
  confirmLabel: string
  submitting: boolean
  onCancel: () => void
  onSubmitCrop: (croppedFile: File) => Promise<void>
}

function ImageCropperEditor({
  file,
  imageSrc,
  shape,
  aspectPresets,
  initialAspectId,
  maxOutputDimension,
  confirmLabel,
  submitting,
  onCancel,
  onSubmitCrop,
}: ImageCropperEditorProps) {
  const stageRef = React.useRef<HTMLDivElement | null>(null)
  const panLayerRef = React.useRef<HTMLDivElement | null>(null)
  const sliderRef = React.useRef<HTMLDivElement | null>(null)

  const [stageSize, setStageSize] = React.useState(DEFAULT_STAGE_SIZE)
  const [naturalSize, setNaturalSize] = React.useState<{
    width: number
    height: number
  } | null>(null)
  const [aspectId, setAspectId] = React.useState<ImageCropAspectId>(
    () => initialAspectId
  )
  const [zoom, setZoom] = React.useState(1)
  const [rotation, setRotation] = React.useState<0 | 90 | 180 | 270>(0)
  const [offset, setOffset] = React.useState<CropPoint>({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = React.useState(false)
  const [isInteracting, setIsInteracting] = React.useState(false)
  const [preparing, setPreparing] = React.useState(false)

  const dragRef = React.useRef<{
    pointerId: number | null
    startX: number
    startY: number
    baseX: number
    baseY: number
    rawX: number
    rawY: number
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    baseX: 0,
    baseY: 0,
    rawX: 0,
    rawY: 0,
  })
  const sliderPointerRef = React.useRef<number | null>(null)
  const interactTimerRef = React.useRef<number | null>(null)
  const wheelHandlerRef = React.useRef<((event: WheelEvent) => void) | null>(
    null
  )

  const busy = submitting || preparing

  const showGuidesBriefly = React.useCallback(() => {
    setIsInteracting(true)
    if (interactTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(interactTimerRef.current)
    }
    if (typeof window !== "undefined") {
      interactTimerRef.current = window.setTimeout(() => {
        setIsInteracting(false)
        interactTimerRef.current = null
      }, 240)
    }
  }, [])

  React.useEffect(() => {
    return () => {
      if (interactTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(interactTimerRef.current)
      }
    }
  }, [])

  React.useEffect(() => {
    const el = stageRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    const update = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height })
      }
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const activePreset = React.useMemo(
    () => aspectPresets.find((p) => p.id === aspectId) ?? aspectPresets[0],
    [aspectId, aspectPresets]
  )

  const effectiveShape: ImageCropShape =
    shape === "circle"
      ? "circle"
      : activePreset?.ratio === 1
        ? "square"
        : "rect"

  const resolvedAspect = React.useMemo(
    () =>
      resolveCropAspectRatio(
        activePreset,
        naturalSize?.width ?? 1,
        naturalSize?.height ?? 1,
        rotation
      ),
    [activePreset, naturalSize, rotation]
  )

  const cropBox = React.useMemo(
    () => computeCropViewportSize(stageSize.width, stageSize.height, resolvedAspect, 24),
    [stageSize.width, stageSize.height, resolvedAspect]
  )

  const metrics = React.useMemo(
    () =>
      computeCropCoverMetrics({
        naturalWidth: naturalSize?.width ?? 1,
        naturalHeight: naturalSize?.height ?? 1,
        rotation,
        cropWidth: cropBox.width,
        cropHeight: cropBox.height,
        zoom,
      }),
    [naturalSize, rotation, cropBox.width, cropBox.height, zoom]
  )

  const outputDims = React.useMemo(
    () =>
      computeCropOutputDimensions({
        cropWidth: cropBox.width,
        cropHeight: cropBox.height,
        scale: metrics.scale,
        maxOutputDimension,
      }),
    [cropBox.width, cropBox.height, metrics.scale, maxOutputDimension]
  )

  const scrimPath = React.useMemo(
    () =>
      buildScrimPath(
        stageSize.width,
        stageSize.height,
        cropBox.width,
        cropBox.height,
        effectiveShape
      ),
    [stageSize.width, stageSize.height, cropBox.width, cropBox.height, effectiveShape]
  )

  const isDirty =
    Math.abs(zoom - 1) > 0.001 ||
    rotation !== 0 ||
    Math.abs(offset.x) > 0.5 ||
    Math.abs(offset.y) > 0.5 ||
    aspectId !== initialAspectId

  const applyZoomWithAnchor = React.useCallback(
    (nextZoomRaw: number, anchorPoint: CropPoint = { x: 0, y: 0 }) => {
      const nextZoom = clampCropZoom(nextZoomRaw)
      if (!naturalSize) {
        setZoom(nextZoom)
        return
      }
      const nextMetrics = computeCropCoverMetrics({
        naturalWidth: naturalSize.width,
        naturalHeight: naturalSize.height,
        rotation,
        cropWidth: cropBox.width,
        cropHeight: cropBox.height,
        zoom: nextZoom,
      })
      const nextOffset = zoomCropOffsetAroundPoint({
        offset,
        point: anchorPoint,
        prevScale: metrics.scale,
        nextScale: nextMetrics.scale,
        nextBounds: nextMetrics.bounds,
      })
      if (panLayerRef.current) {
        panLayerRef.current.style.transition = "none"
        panLayerRef.current.style.transform = `translate3d(${nextOffset.x}px, ${nextOffset.y}px, 0)`
      }
      setZoom(nextZoom)
      setOffset(nextOffset)
    },
    [
      cropBox.height,
      cropBox.width,
      metrics.scale,
      naturalSize,
      offset,
      rotation,
    ]
  )

  React.useEffect(() => {
    wheelHandlerRef.current = (event: WheelEvent) => {
      if (busy || !naturalSize) return
      event.preventDefault()
      const el = stageRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const point = {
        x: event.clientX - rect.left - rect.width / 2,
        y: event.clientY - rect.top - rect.height / 2,
      }
      const delta = -event.deltaY * 0.0025
      applyZoomWithAnchor(zoom + delta, point)
      showGuidesBriefly()
    }
  }, [applyZoomWithAnchor, busy, naturalSize, showGuidesBriefly, zoom])

  React.useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => wheelHandlerRef.current?.(event)
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [])

  const handleStagePointerDown = (
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    if (busy || !naturalSize || event.button !== 0) return
    if (dragRef.current.pointerId !== null) return

    event.currentTarget.setPointerCapture(event.pointerId)
    const live = readLiveTranslate(panLayerRef.current, offset)
    if (panLayerRef.current) {
      panLayerRef.current.style.transition = "none"
      panLayerRef.current.style.transform = `translate3d(${live.x}px, ${live.y}px, 0)`
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      baseX: live.x,
      baseY: live.y,
      rawX: live.x,
      rawY: live.y,
    }
    if (interactTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(interactTimerRef.current)
      interactTimerRef.current = null
    }
    setIsDragging(true)
    setIsInteracting(true)
  }

  const handleStagePointerMove = (
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    if (dragRef.current.pointerId !== event.pointerId) return
    const rawX = dragRef.current.baseX + (event.clientX - dragRef.current.startX)
    const rawY = dragRef.current.baseY + (event.clientY - dragRef.current.startY)
    dragRef.current.rawX = rawX
    dragRef.current.rawY = rawY

    const dampedX = applyRubberBand(
      rawX,
      -metrics.bounds.maxX,
      metrics.bounds.maxX
    )
    const dampedY = applyRubberBand(
      rawY,
      -metrics.bounds.maxY,
      metrics.bounds.maxY
    )
    if (panLayerRef.current) {
      panLayerRef.current.style.transform = `translate3d(${dampedX}px, ${dampedY}px, 0)`
    }
  }

  const finishStageDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.pointerId !== event.pointerId) return
    dragRef.current.pointerId = null
    const snapped = clampCropOffset(
      { x: dragRef.current.rawX, y: dragRef.current.rawY },
      metrics.bounds
    )
    if (panLayerRef.current) {
      panLayerRef.current.style.transition = prefersReducedMotion()
        ? "none"
        : SNAP_BACK_TRANSITION
      panLayerRef.current.style.transform = `translate3d(${snapped.x}px, ${snapped.y}px, 0)`
    }
    setOffset(snapped)
    setIsDragging(false)
    setIsInteracting(false)
  }

  const handleRotate = () => {
    if (busy || !naturalSize) return
    const nextRot = normalizeCropRotation(rotation + 90)
    const nextAspect = resolveCropAspectRatio(
      activePreset,
      naturalSize.width,
      naturalSize.height,
      nextRot
    )
    const nextCropBox = computeCropViewportSize(
      stageSize.width,
      stageSize.height,
      nextAspect,
      24
    )
    const nextMetrics = computeCropCoverMetrics({
      naturalWidth: naturalSize.width,
      naturalHeight: naturalSize.height,
      rotation: nextRot,
      cropWidth: nextCropBox.width,
      cropHeight: nextCropBox.height,
      zoom,
    })
    const clamped = clampCropOffset(offset, nextMetrics.bounds)
    if (panLayerRef.current) {
      panLayerRef.current.style.transition = prefersReducedMotion()
        ? "none"
        : SNAP_BACK_TRANSITION
      panLayerRef.current.style.transform = `translate3d(${clamped.x}px, ${clamped.y}px, 0)`
    }
    setRotation(nextRot)
    setOffset(clamped)
    showGuidesBriefly()
  }

  const handleReset = () => {
    if (busy) return
    if (panLayerRef.current) {
      panLayerRef.current.style.transition = prefersReducedMotion()
        ? "none"
        : SNAP_BACK_TRANSITION
      panLayerRef.current.style.transform = "translate3d(0px, 0px, 0)"
    }
    setAspectId(initialAspectId)
    setZoom(1)
    setRotation(0)
    setOffset({ x: 0, y: 0 })
  }

  const handleAspectChange = (nextId: string) => {
    if (busy) return
    const preset = aspectPresets.find((p) => p.id === nextId)
    if (!preset) return
    setAspectId(preset.id)
    if (!naturalSize) return
    const nextAspect = resolveCropAspectRatio(
      preset,
      naturalSize.width,
      naturalSize.height,
      rotation
    )
    const nextCropBox = computeCropViewportSize(
      stageSize.width,
      stageSize.height,
      nextAspect,
      24
    )
    const nextMetrics = computeCropCoverMetrics({
      naturalWidth: naturalSize.width,
      naturalHeight: naturalSize.height,
      rotation,
      cropWidth: nextCropBox.width,
      cropHeight: nextCropBox.height,
      zoom,
    })
    const clamped = clampCropOffset(offset, nextMetrics.bounds)
    if (panLayerRef.current) {
      panLayerRef.current.style.transition = prefersReducedMotion()
        ? "none"
        : SNAP_BACK_TRANSITION
      panLayerRef.current.style.transform = `translate3d(${clamped.x}px, ${clamped.y}px, 0)`
    }
    setOffset(clamped)
  }

  const updateZoomFromSliderClientX = (clientX: number) => {
    const el = sliderRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    const pct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    const nextZoom = CROP_MIN_ZOOM + pct * (CROP_MAX_ZOOM - CROP_MIN_ZOOM)
    applyZoomWithAnchor(nextZoom)
    showGuidesBriefly()
  }

  const handleStageKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (busy || !naturalSize) return
    const step = event.shiftKey ? 24 : 8
    let dx = 0
    let dy = 0
    if (event.key === "ArrowLeft") dx = -step
    else if (event.key === "ArrowRight") dx = step
    else if (event.key === "ArrowUp") dy = -step
    else if (event.key === "ArrowDown") dy = step
    else if (event.key === "=" || event.key === "+") {
      event.preventDefault()
      applyZoomWithAnchor(zoom + CROP_ZOOM_STEP * 2)
      showGuidesBriefly()
      return
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault()
      applyZoomWithAnchor(zoom - CROP_ZOOM_STEP * 2)
      showGuidesBriefly()
      return
    } else if (event.key.toLowerCase() === "r") {
      event.preventDefault()
      handleRotate()
      return
    }

    if (dx !== 0 || dy !== 0) {
      event.preventDefault()
      const next = clampCropOffset(
        { x: offset.x + dx, y: offset.y + dy },
        metrics.bounds
      )
      if (panLayerRef.current) {
        panLayerRef.current.style.transition = "none"
        panLayerRef.current.style.transform = `translate3d(${next.x}px, ${next.y}px, 0)`
      }
      setOffset(next)
    }
  }

  const handleConfirmClick = async () => {
    if (busy || !naturalSize) return
    setPreparing(true)
    try {
      const croppedFile = await renderCroppedImageFile({
        file,
        cropWidth: cropBox.width,
        cropHeight: cropBox.height,
        offset,
        zoom,
        rotation,
        maxOutputDimension,
      })
      setPreparing(false)
      await onSubmitCrop(croppedFile)
    } finally {
      setPreparing(false)
    }
  }

  const zoomPercent =
    ((zoom - CROP_MIN_ZOOM) / (CROP_MAX_ZOOM - CROP_MIN_ZOOM)) * 100

  return (
    <>
      <Dialog.Body focusRingInset={false} className="p-0">
        <div
          ref={stageRef}
          tabIndex={0}
          role="application"
          aria-label="Image crop canvas"
          onKeyDown={handleStageKeyDown}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={finishStageDrag}
          onPointerCancel={finishStageDrag}
          className={cn(
            "relative flex h-80 max-h-[42dvh] min-h-36 w-full touch-none items-center justify-center overflow-hidden bg-bg-tertiary select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            busy
              ? "cursor-wait"
              : isDragging
                ? "cursor-grabbing"
                : "cursor-grab"
          )}
        >
          {!naturalSize ? (
            <Skeleton className="size-full rounded-none" />
          ) : null}

          <div
            ref={panLayerRef}
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
            }}
            className="pointer-events-none absolute top-1/2 left-1/2"
          >
            <div
              style={{
                transform: `translate(-50%, -50%) scale(${metrics.scale}) rotate(${rotation}deg)`,
              }}
              className={cn(
                isDragging
                  ? "transition-none"
                  : "transition-transform duration-150 ease-out motion-reduce:transition-none"
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageSrc}
                alt={file.name}
                draggable={false}
                onLoad={(event) => {
                  const img = event.currentTarget
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    setNaturalSize({
                      width: img.naturalWidth,
                      height: img.naturalHeight,
                    })
                  }
                }}
                style={
                  naturalSize
                    ? { width: naturalSize.width, height: naturalSize.height }
                    : undefined
                }
                className={cn(
                  "pointer-events-none block max-h-none max-w-none select-none",
                  naturalSize ? "opacity-100" : "opacity-0"
                )}
              />
            </div>
          </div>

          {naturalSize ? (
            <>
              <svg
                aria-hidden="true"
                viewBox={`0 0 ${stageSize.width} ${stageSize.height}`}
                className="pointer-events-none absolute inset-0 size-full text-text-black opacity-55"
              >
                <path fillRule="evenodd" fill="currentColor" d={scrimPath} />
              </svg>

              <div
                aria-hidden="true"
                style={{ width: cropBox.width, height: cropBox.height }}
                className={cn(
                  "pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden border border-text-white opacity-40 transition-opacity duration-150 ease-out motion-reduce:transition-none",
                  effectiveShape === "circle" ? "rounded-full" : "rounded-xl"
                )}
              />

              <div
                aria-hidden="true"
                style={{ width: cropBox.width, height: cropBox.height }}
                className={cn(
                  "pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden transition-opacity duration-150 ease-out motion-reduce:transition-none",
                  effectiveShape === "circle" ? "rounded-full" : "rounded-xl",
                  isInteracting ? "opacity-100" : "opacity-0"
                )}
              >
                <span className="absolute top-0 bottom-0 left-1/3 w-px bg-text-white opacity-25" />
                <span className="absolute top-0 bottom-0 left-2/3 w-px bg-text-white opacity-25" />
                <span className="absolute top-1/3 right-0 left-0 h-px bg-text-white opacity-25" />
                <span className="absolute top-2/3 right-0 left-0 h-px bg-text-white opacity-25" />
              </div>
            </>
          ) : null}
        </div>

        <div className="flex flex-col gap-2.5 border-t border-border-gray bg-bg-primary px-4 py-3 sm:px-5">
          {aspectPresets.length > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="shrink-0 text-body-mini-medium text-text-secondary">
                Ratio
              </span>
              <SegmentedToggleGroup.Root
                size="micro"
                value={aspectId}
                onValueChange={handleAspectChange}
                aria-label="Aspect ratio"
                className="max-w-full"
              >
                {aspectPresets.map((preset) => (
                  <SegmentedToggleGroup.Item
                    key={preset.id}
                    value={preset.id}
                    disabled={busy}
                  >
                    {preset.label}
                  </SegmentedToggleGroup.Item>
                ))}
              </SegmentedToggleGroup.Root>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-44 flex-1 items-center gap-1.5">
              <Button
                type="button"
                mode="ghost"
                size="icon-xs"
                aria-label="Zoom out"
                disabled={busy || zoom <= CROP_MIN_ZOOM}
                onClick={() => {
                  applyZoomWithAnchor(zoom - CROP_ZOOM_STEP * 3)
                  showGuidesBriefly()
                }}
              >
                <MinusIcon aria-hidden="true" className="size-3.5" />
              </Button>

              <div
                ref={sliderRef}
                role="slider"
                tabIndex={0}
                aria-label="Zoom"
                aria-valuemin={CROP_MIN_ZOOM}
                aria-valuemax={CROP_MAX_ZOOM}
                aria-valuenow={Number(zoom.toFixed(2))}
                onKeyDown={(event) => {
                  if (busy) return
                  if (event.key === "ArrowRight" || event.key === "ArrowUp") {
                    event.preventDefault()
                    applyZoomWithAnchor(zoom + CROP_ZOOM_STEP)
                    showGuidesBriefly()
                  } else if (
                    event.key === "ArrowLeft" ||
                    event.key === "ArrowDown"
                  ) {
                    event.preventDefault()
                    applyZoomWithAnchor(zoom - CROP_ZOOM_STEP)
                    showGuidesBriefly()
                  }
                }}
                onPointerDown={(event) => {
                  if (busy || event.button !== 0) return
                  event.currentTarget.setPointerCapture(event.pointerId)
                  sliderPointerRef.current = event.pointerId
                  updateZoomFromSliderClientX(event.clientX)
                }}
                onPointerMove={(event) => {
                  if (sliderPointerRef.current !== event.pointerId) return
                  updateZoomFromSliderClientX(event.clientX)
                }}
                onPointerUp={(event) => {
                  if (sliderPointerRef.current === event.pointerId) {
                    sliderPointerRef.current = null
                  }
                }}
                onPointerCancel={(event) => {
                  if (sliderPointerRef.current === event.pointerId) {
                    sliderPointerRef.current = null
                  }
                }}
                className="group relative flex h-6 flex-1 cursor-pointer touch-none items-center rounded-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="relative h-1 w-full overflow-hidden rounded-full bg-border-gray">
                  <div
                    style={{ width: `${zoomPercent}%` }}
                    className="h-full rounded-full bg-text-primary"
                  />
                </div>
                <span
                  aria-hidden="true"
                  style={{ left: `${zoomPercent}%` }}
                  className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text-primary ring-2 ring-bg-primary transition-transform duration-150 ease-out group-hover:scale-110 motion-reduce:transition-none"
                />
              </div>

              <Button
                type="button"
                mode="ghost"
                size="icon-xs"
                aria-label="Zoom in"
                disabled={busy || zoom >= CROP_MAX_ZOOM}
                onClick={() => {
                  applyZoomWithAnchor(zoom + CROP_ZOOM_STEP * 3)
                  showGuidesBriefly()
                }}
              >
                <PlusIcon aria-hidden="true" className="size-3.5" />
              </Button>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <span
                aria-hidden="true"
                className="mx-0.5 hidden h-4 w-px bg-border-gray sm:inline-block"
              />

              <Button
                type="button"
                mode="ghost"
                size="icon-xs"
                aria-label="Rotate 90 degrees"
                disabled={busy}
                onClick={handleRotate}
              >
                <RotateCwIcon aria-hidden="true" className="size-3.5" />
              </Button>

              <Button
                type="button"
                mode="ghost"
                size="xs"
                aria-label="Reset crop"
                iconStart={
                  <RotateCcwIcon aria-hidden="true" className="size-3.5" />
                }
                disabled={busy || !isDirty}
                onClick={handleReset}
              >
                Reset
              </Button>
            </div>
          </div>
        </div>
      </Dialog.Body>

      <Dialog.Footer
        divider
        className="flex-row flex-wrap items-center justify-between gap-2 px-4 sm:px-5"
      >
        <span className="shrink-0 whitespace-nowrap font-mono text-body-mini-regular text-text-tertiary tabular-nums">
          {naturalSize
            ? `${outputDims.width} × ${outputDims.height} px`
            : "Loading image..."}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Button
            type="button"
            mode="ghost"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            type="button"
            mode="primary"
            iconStart="check"
            disabled={!naturalSize}
            loading={{ isLoading: busy }}
            onClick={() => void handleConfirmClick()}
          >
            {confirmLabel}
          </Button>
        </div>
      </Dialog.Footer>
    </>
  )
}

export function ImageCropperDialog({
  open,
  onOpenChange,
  file,
  title = "Crop image",
  description = "Drag to reposition, scroll or slide to zoom.",
  shape = "square",
  aspectPresets,
  initialAspectId = "square",
  maxOutputDimension = 1200,
  confirmLabel = "Apply crop",
  overlayZIndex = "dialog",
  onConfirm,
}: ImageCropperDialogProps) {
  const [loaded, setLoaded] = React.useState<{ file: File; src: string } | null>(
    null
  )
  const [submitting, setSubmitting] = React.useState(false)
  const submittingRef = React.useRef(false)

  React.useEffect(() => {
    if (!open || !file) return
    let cancelled = false
    const reader = new FileReader()
    reader.onload = () => {
      if (!cancelled && typeof reader.result === "string") {
        setLoaded({ file, src: reader.result })
      }
    }
    reader.readAsDataURL(file)
    return () => {
      cancelled = true
      reader.abort()
    }
  }, [file, open])

  const resolvedPresets: readonly ImageCropAspectPreset[] = React.useMemo(() => {
    if (aspectPresets) return aspectPresets
    if (shape === "circle" || shape === "square") {
      return [DEFAULT_IMAGE_CROP_PRESETS[0]!]
    }
    return DEFAULT_IMAGE_CROP_PRESETS
  }, [aspectPresets, shape])

  const activeSrc = loaded && loaded.file === file ? loaded.src : null

  const handleConfirm = async (croppedFile: File) => {
    if (submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    try {
      await onConfirm(croppedFile)
      onOpenChange(false)
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open && Boolean(file)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !submittingRef.current) {
          onOpenChange(false)
        }
      }}
    >
      <Dialog.Content
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
        overlayZIndex={overlayZIndex}
        className="overflow-hidden"
      >
        <Dialog.Header
          divider
          className="flex-row items-start justify-between gap-4"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <Dialog.Title className="text-title-mini-medium text-text-primary">
              {title}
            </Dialog.Title>
            <Dialog.Description className="text-body-mini-regular text-text-secondary">
              {description}
            </Dialog.Description>
          </div>
          <Dialog.CloseButton disabled={submitting} />
        </Dialog.Header>

        {file && activeSrc ? (
          <ImageCropperEditor
            key={`${file.name}-${file.size}-${file.lastModified}`}
            file={file}
            imageSrc={activeSrc}
            shape={shape}
            aspectPresets={resolvedPresets}
            initialAspectId={initialAspectId}
            maxOutputDimension={maxOutputDimension}
            confirmLabel={confirmLabel}
            submitting={submitting}
            onCancel={() => {
              if (!submittingRef.current) onOpenChange(false)
            }}
            onSubmitCrop={handleConfirm}
          />
        ) : (
          <>
            <Dialog.Body focusRingInset={false} className="p-0">
              <div className="h-80 max-h-[42dvh] min-h-36 w-full bg-bg-tertiary">
                <Skeleton className="size-full rounded-none" />
              </div>
            </Dialog.Body>
            <Dialog.Footer divider className="flex-row justify-end gap-2">
              <Button
                type="button"
                mode="ghost"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
            </Dialog.Footer>
          </>
        )}
      </Dialog.Content>
    </Dialog>
  )
}
