"use client"

import * as React from "react"
import Image from "next/image"
import { StoreIcon } from "lucide-react"

import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"

export type StoreLogoSize = "xs" | "sm" | "md" | "lg"

const SIZE_CLASSES: Record<
  StoreLogoSize,
  { frame: string; icon: string; px: number }
> = {
  xs: { frame: "size-4 rounded-xs", icon: "size-4", px: 16 },
  sm: { frame: "size-5 rounded-sm", icon: "size-4", px: 20 },
  md: { frame: "size-8 rounded-md", icon: "size-4", px: 32 },
  lg: { frame: "size-10 rounded-lg", icon: "size-5", px: 40 },
}

export interface StoreLogoProps {
  src?: string | null
  name: string
  size?: StoreLogoSize
  className?: string
}

/** Framed square store logo with inset hairline ring and unboxed StoreIcon fallback on missing or failed image. */
export function StoreLogo({
  src,
  name,
  size = "md",
  className,
}: StoreLogoProps) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null)
  const resolved = toSafeMediaUrl(src)
  const showImage = Boolean(resolved) && failedSrc !== resolved
  const spec = SIZE_CLASSES[size]

  if (showImage && resolved) {
    return (
      <span
        className={cn(
          "relative inline-flex shrink-0 overflow-hidden bg-bg-secondary ring-1 ring-inset ring-border",
          spec.frame,
          className
        )}
      >
        <Image
          src={resolved}
          alt={name}
          width={spec.px}
          height={spec.px}
          unoptimized
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(resolved)}
          className="size-full object-cover"
        />
      </span>
    )
  }

  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        "inline-flex shrink-0 items-center justify-center text-text-secondary",
        spec.frame,
        className
      )}
    >
      <StoreIcon aria-hidden="true" className={cn("shrink-0", spec.icon)} />
    </span>
  )
}
