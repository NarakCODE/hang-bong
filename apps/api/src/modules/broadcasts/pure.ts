import {
  ERROR_CODES,
  type BroadcastDto,
  type UpdateBroadcastBody,
} from "@hangbong/contracts"

import { AppError } from "../../lib/errors.js"

function sameUuidSet(a: readonly string[], b: readonly string[]): boolean {
  const norm = (list: readonly string[]) => Array.from(new Set(list)).sort()
  const left = norm(a)
  const right = norm(b)
  return left.length === right.length && left.every((id, i) => id === right[i])
}

export type ExistingBroadcastFields = {
  title: string
  messageText: string
  photoUrl: string | null
  attachmentObjectKey: string | null
  ctaLabel: string | null
  ctaUrl: string | null
  audienceMode: string
  includeLabelIds: string[]
  excludeLabelIds: string[]
  scheduledAt: Date | null
}

export function mergeAndValidateBroadcastUpdate(input: {
  existing: ExistingBroadcastFields
  patch: UpdateBroadcastBody
  now?: Date
}): {
  merged: {
    title: string
    messageText: string
    photoUrl: string | null
    attachmentObjectKey: string | null
    ctaLabel: string | null
    ctaUrl: string | null
    audienceMode: BroadcastDto["audienceMode"]
    includeLabelIds: string[]
    excludeLabelIds: string[]
    scheduledAt: Date | null
  }
  audienceChanged: boolean
} {
  const { existing, patch } = input
  const now = input.now ?? new Date()

  const title = patch.title ?? existing.title
  const messageText = patch.messageText ?? existing.messageText
  const photoUrl =
    patch.photoUrl !== undefined ? patch.photoUrl : existing.photoUrl
  const attachmentObjectKey =
    patch.attachmentObjectKey !== undefined
      ? patch.attachmentObjectKey
      : (existing.attachmentObjectKey ?? null)
  const ctaLabel =
    patch.ctaLabel !== undefined
      ? patch.ctaLabel?.trim() || null
      : existing.ctaLabel?.trim() || null
  const ctaUrl =
    patch.ctaUrl !== undefined
      ? patch.ctaUrl?.trim() || null
      : existing.ctaUrl?.trim() || null
  const audienceMode =
    patch.audienceMode ?? (existing.audienceMode as BroadcastDto["audienceMode"])
  const includeLabelIds = patch.includeLabelIds ?? existing.includeLabelIds
  const excludeLabelIds = patch.excludeLabelIds ?? existing.excludeLabelIds

  let scheduledAt = existing.scheduledAt
  if (patch.scheduledAt !== undefined) {
    const parsed = new Date(patch.scheduledAt)
    if (Number.isNaN(parsed.getTime())) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Invalid scheduledAt timestamp"
      )
    }
    if (parsed.getTime() <= now.getTime() + 10_000) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        400,
        "Scheduled time must be in the future"
      )
    }
    scheduledAt = parsed
  }

  const hasPhoto = Boolean(photoUrl || attachmentObjectKey)
  if (hasPhoto && messageText.length > 1000) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Photo broadcasts support up to 1,000 caption characters"
    )
  }

  if (Boolean(ctaLabel) !== Boolean(ctaUrl)) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Button label and button URL must both be provided together"
    )
  }

  if (audienceMode === "labels" && includeLabelIds.length === 0) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      400,
      "Select at least one label when targeting by labels"
    )
  }

  const audienceChanged =
    audienceMode !== existing.audienceMode ||
    !sameUuidSet(includeLabelIds, existing.includeLabelIds) ||
    !sameUuidSet(excludeLabelIds, existing.excludeLabelIds)

  return {
    merged: {
      title,
      messageText,
      photoUrl,
      attachmentObjectKey,
      ctaLabel,
      ctaUrl,
      audienceMode,
      includeLabelIds,
      excludeLabelIds,
      scheduledAt,
    },
    audienceChanged,
  }
}
