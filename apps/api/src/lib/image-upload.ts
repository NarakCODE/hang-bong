import { createHash } from "node:crypto"
import sharp from "sharp"

import { ERROR_CODES } from "@hangbong/contracts"

import { AppError } from "./errors.js"

export async function normalizeUploadedImage(input: {
  imageBase64: string
  contentType: string
  maxDimension?: number
}): Promise<{
  buffer: Buffer
  ext: "png" | "jpg"
  contentType: string
  sha256: string
}> {
  const raw = Buffer.from(input.imageBase64, "base64")
  if (raw.length < 32) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, "Image file is empty")
  }
  if (raw.length > 5_000_000) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Image must be 5 MB or smaller"
    )
  }

  let keepPng = input.contentType === "image/png"
  try {
    const metadata = await sharp(raw, {
      limitInputPixels: 40_000_000,
    }).metadata()
    if (!metadata.width || !metadata.height) {
      throw new Error("Missing image dimensions")
    }
    if (metadata.hasAlpha) {
      keepPng = true
    }
  } catch {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Unsupported or corrupted image file"
    )
  }

  const maxDim = input.maxDimension ?? 1600
  const pipeline = sharp(raw, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(maxDim, maxDim, { fit: "inside", withoutEnlargement: true })
  const normalized = keepPng
    ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
    : await pipeline.jpeg({ quality: 86, mozjpeg: true }).toBuffer()

  return {
    buffer: normalized,
    ext: keepPng ? "png" : "jpg",
    contentType: keepPng ? "image/png" : "image/jpeg",
    sha256: createHash("sha256").update(normalized).digest("hex"),
  }
}
