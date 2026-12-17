"use client"

import { inferImageMimeType, type AllowedImageType } from "@/lib/upload-image"

export type ImageCropShape = "circle" | "square" | "rect"
export type ImageCropAspectId =
  | "square"
  | "portrait"
  | "landscape"
  | "banner"
  | "widescreen"
  | "original"

export interface ImageCropAspectPreset {
  id: ImageCropAspectId
  label: string
  ratio: number | null
}

export const DEFAULT_IMAGE_CROP_PRESETS: readonly ImageCropAspectPreset[] = [
  { id: "square", label: "1:1", ratio: 1 },
  { id: "portrait", label: "4:5", ratio: 4 / 5 },
  { id: "landscape", label: "4:3", ratio: 4 / 3 },
  { id: "original", label: "Original", ratio: null },
]

export const COVER_IMAGE_CROP_PRESETS: readonly ImageCropAspectPreset[] = [
  { id: "banner", label: "3:1", ratio: 3 },
  { id: "widescreen", label: "16:9", ratio: 16 / 9 },
]

export const CROP_MIN_ZOOM = 1
export const CROP_MAX_ZOOM = 3
export const CROP_ZOOM_STEP = 0.05

export interface CropPoint {
  x: number
  y: number
}

export interface CropDimensions {
  width: number
  height: number
}

export interface CropOffsetBounds {
  maxX: number
  maxY: number
}

export function clampCropZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return CROP_MIN_ZOOM
  return Math.min(CROP_MAX_ZOOM, Math.max(CROP_MIN_ZOOM, zoom))
}

export function normalizeCropRotation(rotation: number): 0 | 90 | 180 | 270 {
  const normalized = ((Math.round(rotation / 90) * 90) % 360 + 360) % 360
  if (normalized === 90 || normalized === 180 || normalized === 270) {
    return normalized
  }
  return 0
}

export function getRotatedDimensions(
  width: number,
  height: number,
  rotation: number
): CropDimensions {
  const norm = normalizeCropRotation(rotation)
  if (norm === 90 || norm === 270) {
    return { width: height, height: width }
  }
  return { width, height }
}

export function resolveCropAspectRatio(
  preset: ImageCropAspectPreset | undefined,
  naturalWidth: number,
  naturalHeight: number,
  rotation: number
): number {
  if (preset?.ratio && preset.ratio > 0) return preset.ratio
  const rotated = getRotatedDimensions(naturalWidth, naturalHeight, rotation)
  if (rotated.width > 0 && rotated.height > 0) {
    return rotated.width / rotated.height
  }
  return 1
}

export function computeCropViewportSize(
  stageWidth: number,
  stageHeight: number,
  aspect: number,
  padding = 24
): CropDimensions {
  const safeW = Math.max(64, stageWidth - padding * 2)
  const safeH = Math.max(64, stageHeight - padding * 2)
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1

  if (safeW / safeH > safeAspect) {
    const height = Math.round(safeH)
    const width = Math.max(1, Math.round(height * safeAspect))
    return { width, height }
  }
  const width = Math.round(safeW)
  const height = Math.max(1, Math.round(width / safeAspect))
  return { width, height }
}

export function computeCropCoverMetrics(options: {
  naturalWidth: number
  naturalHeight: number
  rotation: number
  cropWidth: number
  cropHeight: number
  zoom: number
}): {
  baseScale: number
  scale: number
  displayWidth: number
  displayHeight: number
  bounds: CropOffsetBounds
} {
  const rotated = getRotatedDimensions(
    Math.max(1, options.naturalWidth),
    Math.max(1, options.naturalHeight),
    options.rotation
  )
  const cropW = Math.max(1, options.cropWidth)
  const cropH = Math.max(1, options.cropHeight)
  const safeZoom = clampCropZoom(options.zoom)

  const baseScale = Math.max(cropW / rotated.width, cropH / rotated.height)
  const scale = baseScale * safeZoom
  const displayWidth = rotated.width * scale
  const displayHeight = rotated.height * scale

  return {
    baseScale,
    scale,
    displayWidth,
    displayHeight,
    bounds: {
      maxX: Math.max(0, (displayWidth - cropW) / 2),
      maxY: Math.max(0, (displayHeight - cropH) / 2),
    },
  }
}

export function clampCropOffset(
  offset: CropPoint,
  bounds: CropOffsetBounds
): CropPoint {
  return {
    x: Math.min(bounds.maxX, Math.max(-bounds.maxX, offset.x)) + 0,
    y: Math.min(bounds.maxY, Math.max(-bounds.maxY, offset.y)) + 0,
  }
}

export function applyRubberBand(
  value: number,
  min: number,
  max: number,
  resistance = 0.22
): number {
  if (value < min) {
    return min + (value - min) * resistance
  }
  if (value > max) {
    return max + (value - max) * resistance
  }
  return value
}

export function zoomCropOffsetAroundPoint(options: {
  offset: CropPoint
  point: CropPoint
  prevScale: number
  nextScale: number
  nextBounds: CropOffsetBounds
}): CropPoint {
  const { offset, point, prevScale, nextScale, nextBounds } = options
  if (prevScale <= 0 || !Number.isFinite(prevScale)) {
    return clampCropOffset(offset, nextBounds)
  }
  const ratio = nextScale / prevScale
  const rawX = point.x - (point.x - offset.x) * ratio
  const rawY = point.y - (point.y - offset.y) * ratio
  return clampCropOffset({ x: rawX, y: rawY }, nextBounds)
}

export function computeCropOutputDimensions(options: {
  cropWidth: number
  cropHeight: number
  scale: number
  maxOutputDimension?: number
}): CropDimensions {
  const maxDim = options.maxOutputDimension ?? 1200
  const safeScale = options.scale > 0 ? options.scale : 1
  const sourceW = Math.max(1, Math.round(options.cropWidth / safeScale))
  const sourceH = Math.max(1, Math.round(options.cropHeight / safeScale))
  const longest = Math.max(sourceW, sourceH)
  if (longest <= maxDim) {
    return { width: sourceW, height: sourceH }
  }
  const ratio = maxDim / longest
  return {
    width: Math.max(1, Math.round(sourceW * ratio)),
    height: Math.max(1, Math.round(sourceH * ratio)),
  }
}

function replaceFileExtension(fileName: string, mime: AllowedImageType): string {
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg"
  const stem = fileName.replace(/\.[^/.]+$/, "").trim() || "image"
  return `${stem}.${ext}`
}

async function decodeImageForCrop(
  file: File
): Promise<{
  drawSource: CanvasImageSource
  width: number
  height: number
  cleanup: () => void
}> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file)
    return {
      drawSource: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    }
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result)
      else reject(new Error("Could not read image"))
    }
    reader.onerror = () => reject(new Error("Could not read image"))
    reader.readAsDataURL(file)
  })

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error("Could not decode image"))
    el.src = dataUrl
  })

  return {
    drawSource: img,
    width: img.naturalWidth,
    height: img.naturalHeight,
    cleanup: () => {},
  }
}

export async function renderCroppedImageFile(options: {
  file: File
  cropWidth: number
  cropHeight: number
  offset: CropPoint
  zoom: number
  rotation: number
  maxOutputDimension?: number
}): Promise<File> {
  const { file, cropWidth, cropHeight, offset, zoom, rotation, maxOutputDimension } =
    options

  const decoded = await decodeImageForCrop(file)
  try {
    const { scale, bounds } = computeCropCoverMetrics({
      naturalWidth: decoded.width,
      naturalHeight: decoded.height,
      rotation,
      cropWidth,
      cropHeight,
      zoom,
    })
    const clampedOffset = clampCropOffset(offset, bounds)
    const outDims = computeCropOutputDimensions({
      cropWidth,
      cropHeight,
      scale,
      maxOutputDimension,
    })

    const canvas = document.createElement("canvas")
    canvas.width = outDims.width
    canvas.height = outDims.height
    const ctx = canvas.getContext("2d")
    if (!ctx) {
      throw new Error("Could not initialize image canvas")
    }

    const detectedMime = inferImageMimeType(file)
    const targetMime: AllowedImageType =
      detectedMime === "image/png"
        ? "image/png"
        : detectedMime === "image/webp"
          ? "image/webp"
          : "image/jpeg"

    if (targetMime === "image/jpeg") {
      ctx.fillStyle = "#ffffff"
      ctx.fillRect(0, 0, outDims.width, outDims.height)
    }

    const outRatio = outDims.width / Math.max(1, cropWidth)
    const normRot = normalizeCropRotation(rotation)

    ctx.save()
    ctx.translate(
      outDims.width / 2 + clampedOffset.x * outRatio,
      outDims.height / 2 + clampedOffset.y * outRatio
    )
    ctx.rotate((normRot * Math.PI) / 180)
    ctx.scale(scale * outRatio, scale * outRatio)
    ctx.drawImage(
      decoded.drawSource,
      -decoded.width / 2,
      -decoded.height / 2,
      decoded.width,
      decoded.height
    )
    ctx.restore()

    const quality = targetMime === "image/jpeg" || targetMime === "image/webp" ? 0.92 : undefined
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), targetMime, quality)
    })
    if (!blob) {
      throw new Error("Could not export cropped image")
    }

    return new File([blob], replaceFileExtension(file.name, targetMime), {
      type: targetMime,
      lastModified: Date.now(),
    })
  } finally {
    decoded.cleanup()
  }
}
