"use client"

import * as React from "react"
import Image from "next/image"
import { RiTruckLine } from "@remixicon/react"

import { cx } from "@workspace/ui/utils/cx"
import { getDeliveryProviderLogoUrl } from "@/lib/delivery-logos"

export type DeliveryProviderLogoSize = "xs" | "sm" | "md"

const SIZE_CLASSES: Record<
  DeliveryProviderLogoSize,
  { frame: string; box: string; icon: string; px: number }
> = {
  xs: { frame: "size-4 rounded-xs", box: "size-4", icon: "size-3.5", px: 16 },
  sm: { frame: "size-5 rounded-sm", box: "size-5", icon: "size-4", px: 20 },
  md: { frame: "size-8 rounded-md", box: "size-8", icon: "size-4", px: 32 },
}

export interface DeliveryProviderLogoProps {
  code?: string | null
  name?: string | null
  size?: DeliveryProviderLogoSize
  decorative?: boolean
  className?: string
}

/** Framed square carrier mark with hairline inset ring, or unboxed truck icon fallback for custom/unknown providers. */
export function DeliveryProviderLogo({
  code,
  name,
  size = "sm",
  decorative = true,
  className,
}: DeliveryProviderLogoProps) {
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null)
  const logoUrl = getDeliveryProviderLogoUrl(code)
  const showImage = Boolean(logoUrl) && failedUrl !== logoUrl
  const spec = SIZE_CLASSES[size]
  const label = name?.trim() || "Delivery carrier"

  if (showImage && logoUrl) {
    return (
      <span
        className={cx(
          "relative inline-flex shrink-0 overflow-hidden bg-background-secondary-default ring-1 ring-border-button-default ring-inset",
          spec.frame,
          className
        )}
      >
        <Image
          src={logoUrl}
          alt={decorative ? "" : label}
          aria-hidden={decorative ? true : undefined}
          width={spec.px}
          height={spec.px}
          unoptimized
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(logoUrl)}
          className="block size-full object-cover"
        />
      </span>
    )
  }

  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
      className={cx(
        "inline-flex shrink-0 items-center justify-center text-text-secondary",
        spec.box,
        className
      )}
    >
      <RiTruckLine aria-hidden="true" className={cx("shrink-0", spec.icon)} />
    </span>
  )
}
