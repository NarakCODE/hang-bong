"use client"

import { RiStore2Line } from "@remixicon/react"

import { cx } from "@workspace/ui/utils/cx"
import { useAvatarPhoto } from "@/components/ui/person-avatar"
import { toSafeMediaUrl } from "@/lib/media-url"

export type StoreLogoSize = "xs" | "sm" | "md" | "lg" | "xl"

const SIZE_CLASSES: Record<StoreLogoSize, { box: string; icon: string }> = {
  xs: { box: "size-4 rounded-xs", icon: "size-3" },
  sm: { box: "size-5 rounded-sm", icon: "size-3.5" },
  md: { box: "size-8 rounded-md", icon: "size-4" },
  lg: { box: "size-10 rounded-lg", icon: "size-5" },
  xl: { box: "size-14 rounded-xl", icon: "size-6" },
}

export interface StoreLogoProps {
  src?: string | null
  name: string
  size?: StoreLogoSize
  className?: string
}

/** Store logo tile, with a shop icon when the image is missing or fails to load. */
export function StoreLogo({
  src,
  name,
  size = "md",
  className,
}: StoreLogoProps) {
  const spec = SIZE_CLASSES[size]
  const {
    src: photo,
    alt,
    ...props
  } = useAvatarPhoto(toSafeMediaUrl(src), name)
  return (
    <span
      {...props}
      className={cx(
        "inline-flex shrink-0 items-center justify-center overflow-hidden bg-avatar-neutral-background text-text-secondary select-none",
        spec.box,
        className
      )}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
        />
      ) : (
        <RiStore2Line
          aria-hidden="true"
          className={cx("shrink-0", spec.icon)}
        />
      )}
    </span>
  )
}
