"use client"

import { toast } from "@/lib/toast"
import type { ApiResult } from "@/lib/api/result"

export const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
] as const

export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number]

const MAX_UPLOAD_RAW_BYTES = 3_200_000
const COMPRESS_THRESHOLD_BYTES = 2_400_000
const MAX_DIMENSION_PX = 1600

const EXT_TO_MIME: Record<string, AllowedImageType> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
}

export function isAllowedImageType(type: string): type is AllowedImageType {
  return (ALLOWED_IMAGE_TYPES as readonly string[]).includes(type)
}

export function inferImageMimeType(file: File): AllowedImageType | null {
  const rawType = file.type.trim().toLowerCase()
  const normalizedType = rawType === "image/jpg" ? "image/jpeg" : rawType
  if (isAllowedImageType(normalizedType)) {
    return normalizedType
  }
  const ext = file.name.split(".").pop()?.trim().toLowerCase() ?? ""
  return EXT_TO_MIME[ext] ?? null
}

function readBlobAsBase64(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        resolve(null)
        return
      }
      const commaIdx = reader.result.indexOf(",")
      resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result)
    }
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(blob)
  })
}

async function transcodeViaCanvas(
  file: File,
  targetType: "image/png" | "image/jpeg"
): Promise<Blob | null> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") {
    return null
  }
  let bitmap: ImageBitmap | null = null
  try {
    bitmap = await createImageBitmap(file)
    const longest = Math.max(bitmap.width, bitmap.height)
    const scale = longest > MAX_DIMENSION_PX ? MAX_DIMENSION_PX / longest : 1
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) return null
    ctx.drawImage(bitmap, 0, 0, width, height)
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (blob) => resolve(blob),
        targetType,
        targetType === "image/jpeg" ? 0.86 : undefined
      )
    })
  } catch {
    return null
  } finally {
    bitmap?.close()
  }
}

async function prepareImageForUpload(
  file: File,
  mimeType: AllowedImageType
): Promise<{ imageBase64: string; contentType: AllowedImageType } | null> {
  const needsCanvas =
    file.size > COMPRESS_THRESHOLD_BYTES ||
    mimeType === "image/avif" ||
    mimeType === "image/gif"

  let uploadBlob: Blob = file
  let uploadType: AllowedImageType = mimeType

  if (needsCanvas) {
    const targetType = mimeType === "image/png" ? "image/png" : "image/jpeg"
    const transcoded = await transcodeViaCanvas(file, targetType)
    if (transcoded && transcoded.size > 0) {
      uploadBlob = transcoded
      uploadType = targetType
    }
  }

  if (uploadBlob.size > MAX_UPLOAD_RAW_BYTES) {
    toast.warning(`Skipped ${file.name} (exceeds 3.2 MB upload limit)`)
    return null
  }

  const imageBase64 = await readBlobAsBase64(uploadBlob)
  if (!imageBase64) {
    toast.warning(`Could not read ${file.name}`)
    return null
  }
  return { imageBase64, contentType: uploadType }
}

export async function prepareValidatedImageUpload(
  file: File
): Promise<{ imageBase64: string; contentType: AllowedImageType } | null> {
  const mimeType = inferImageMimeType(file)
  if (!mimeType) {
    toast.warning(`Skipped ${file.name} (use JPG, PNG, WebP, GIF, or AVIF)`)
    return null
  }
  return prepareImageForUpload(file, mimeType)
}

export async function uploadValidatedImages(options: {
  files: File[]
  maxRemaining: number
  maxReachedMessage: string
  onProgress?: (percent: number) => void
  upload: (input: {
    imageBase64: string
    contentType: AllowedImageType
  }) => Promise<ApiResult<{ url: string }>>
}): Promise<string[]> {
  const { files, maxRemaining, maxReachedMessage, onProgress, upload } = options
  if (files.length === 0) return []
  const batch = files.slice(0, Math.max(0, maxRemaining))
  if (batch.length === 0) {
    toast.warning(maxReachedMessage)
    return []
  }

  const uploaded: string[] = []
  for (let i = 0; i < batch.length; i += 1) {
    const file = batch[i]!
    onProgress?.(Math.round(((i + 0.15) / batch.length) * 100))
    const mimeType = inferImageMimeType(file)
    if (!mimeType) {
      toast.warning(`Skipped ${file.name} (use JPG, PNG, WebP, GIF, or AVIF)`)
      continue
    }
    const prepared = await prepareImageForUpload(file, mimeType)
    if (!prepared) continue

    onProgress?.(Math.round(((i + 0.5) / batch.length) * 100))
    const result = await upload(prepared)
    if (!result.ok) {
      toast.warning(result.message)
      continue
    }
    uploaded.push(result.data.url)
    onProgress?.(Math.round(((i + 1) / batch.length) * 100))
  }
  return uploaded
}
