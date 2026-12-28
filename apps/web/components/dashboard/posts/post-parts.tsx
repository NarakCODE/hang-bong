"use client"

import * as React from "react"
import {
  RiFacebookCircleLine,
  RiInstagramLine,
  RiTelegram2Line,
  RiTiktokLine,
  type RemixiconComponentType,
} from "@remixicon/react"
import type { PlannedPostNetwork, PlannedPostStatus } from "@hangbong/contracts"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { cx } from "@workspace/ui/utils/cx"
import { BroadcastPhoto } from "@/components/dashboard/broadcast-preview"
import { chipColor } from "@/lib/chip-color"
import { POST_STATUS } from "@/lib/content-calendar"
import type { ProductRecord } from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"

export const NETWORK_ICONS: Record<PlannedPostNetwork, RemixiconComponentType> =
  {
    telegram: RiTelegram2Line,
    facebook: RiFacebookCircleLine,
    instagram: RiInstagramLine,
    tiktok: RiTiktokLine,
  }

export function productPhoto(
  product: Pick<ProductRecord, "imageUrl" | "galleryUrls"> | undefined
): string | null {
  return toSafeMediaUrl(product?.imageUrl ?? product?.galleryUrls?.[0]) ?? null
}

export function PostThumb({
  src,
  className,
}: {
  src: string | null
  className?: string
}) {
  return (
    <BroadcastPhoto
      compact
      src={src}
      className={cx("size-10 shrink-0 rounded-lg", className)}
    />
  )
}

export function PostStatusChip({
  status,
  isKm,
  className,
}: {
  status: PlannedPostStatus
  isKm: boolean
  className?: string
}) {
  const { tone, en, km } = POST_STATUS[status]
  return (
    <Chip
      variant="bold"
      color={chipColor(tone)}
      className={cx("shrink-0", isKm && "leading-relaxed", className)}
    >
      {isKm ? km : en}
    </Chip>
  )
}

/** The post's photo, words and one more line, the same in every list. */
export function PostSummary({
  photo,
  title,
  detail,
}: {
  photo: string | null
  title: string
  detail: React.ReactNode
}) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      <PostThumb src={photo} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body-medium leading-relaxed text-text-primary">
          {title}
        </span>
        <span className="truncate text-body-2-regular leading-relaxed text-text-secondary tabular-nums">
          {detail}
        </span>
      </span>
    </span>
  )
}
