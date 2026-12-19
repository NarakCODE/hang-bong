"use client"

import { StoreIcon } from "lucide-react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { toSafeMediaUrl } from "@/lib/media-url"
import { cn } from "@/lib/utils"

export type StoreLogoSize = "xs" | "sm" | "md" | "lg" | "xl"

const SIZE_CLASSES: Record<
  StoreLogoSize,
  { radius: string; icon: string; px: number }
> = {
  xs: { radius: "rounded-xs", icon: "size-3", px: 16 },
  sm: { radius: "rounded-sm", icon: "size-3.5", px: 20 },
  md: { radius: "rounded-md", icon: "size-4", px: 32 },
  lg: { radius: "rounded-lg", icon: "size-5", px: 40 },
  xl: { radius: "rounded-xl", icon: "size-6", px: 56 },
}

export interface StoreLogoProps {
  src?: string | null
  name: string
  size?: StoreLogoSize
  className?: string
}

/** Store avatar logo built on NarakUI Avatar with a StoreIcon fallback on missing or failed image. */
export function StoreLogo({
  src,
  name,
  size = "md",
  className,
}: StoreLogoProps) {
  const spec = SIZE_CLASSES[size]
  return (
    <Avatar
      src={toSafeMediaUrl(src) ?? undefined}
      fallbackText={name}
      imageAlt={name}
      size={spec.px}
      fallback={
        <StoreIcon aria-hidden="true" className={cn("shrink-0", spec.icon)} />
      }
      className={cn(spec.radius, "after:hidden", className)}
    />
  )
}
