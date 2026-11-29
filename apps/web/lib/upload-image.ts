"use client"

import { toast } from "@workspace/ui/components/ui/toast"
import type { ApiResult } from "@/lib/api/result"

export const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const

export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number]

const MAX_IMAGE_BYTES = 5_000_000

export function isAllowedImageType(type: string): type is AllowedImageType {
  return (ALLOWED_IMAGE_TYPES as readonly string[]).includes(type)
}

function readFileAsBase64(file: File): Promise<string | null> {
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
    reader.readAsDataURL(file)
  })
}

export async function uploadValidatedImages(options: {
  files: File[]
  maxRemaining: number
  maxReachedMessage: string
  upload: (input: {
    imageBase64: string
    contentType: AllowedImageType
  }) => Promise<ApiResult<{ url: string }>>
}): Promise<string[]> {
  const { files, maxRemaining, maxReachedMessage, upload } = options
  if (files.length === 0) return []
  const batch = files.slice(0, Math.max(0, maxRemaining))
  if (batch.length === 0) {
    toast.warning({ heading: maxReachedMessage })
    return []
  }

  const uploaded: string[] = []
  for (const file of batch) {
    if (!isAllowedImageType(file.type)) {
      toast.warning({
        heading: `Skipped ${file.name} (use JPG, PNG, or WebP)`,
      })
      continue
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.warning({ heading: `Skipped ${file.name} (max 5 MB)` })
      continue
    }
    const imageBase64 = await readFileAsBase64(file)
    if (!imageBase64) {
      toast.warning({ heading: `Could not read ${file.name}` })
      continue
    }
    const result = await upload({
      imageBase64,
      contentType: file.type,
    })
    if (!result.ok) {
      toast.warning({ heading: result.message })
      continue
    }
    uploaded.push(result.data.url)
  }
  return uploaded
}
