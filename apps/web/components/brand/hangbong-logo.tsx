import * as React from "react"

import {
  HANG_BONG_LEGACY_BORDER_RX,
  HANG_BONG_LEGACY_ISOTYPE_PATH,
  HANG_BONG_LEGACY_MARK_VARIANTS,
  HANG_BONG_LEGACY_TILE_RX,
  HANG_BONG_MARK_BORDER_RX,
  HANG_BONG_MARK_PATH,
  HANG_BONG_MARK_TILE_RX,
  HANG_BONG_MARK_TRANSFORM,
  HANG_BONG_MARK_VARIANTS,
  type HangBongMarkGeneration,
  type HangBongMarkVariant,
} from "@/lib/brand-icon"
import { cn } from "@/lib/utils"

export type { HangBongMarkGeneration, HangBongMarkVariant }

export interface HangBongMarkProps extends React.SVGProps<SVGSVGElement> {
  /** `current` is the new-brand square mark. `legacy` is the rounded cobalt h. */
  generation?: HangBongMarkGeneration
  variant?: HangBongMarkVariant
  showLocalBadge?: boolean
}

export function HangBongMark({
  className,
  generation = "current",
  variant = "cobalt",
  showLocalBadge,
  ...props
}: HangBongMarkProps) {
  const clipId = `hangbong-mark-${React.useId().replace(/:/g, "")}`
  const isLegacy = generation === "legacy"
  const tileRx = isLegacy ? HANG_BONG_LEGACY_TILE_RX : HANG_BONG_MARK_TILE_RX
  const borderRx = isLegacy
    ? HANG_BONG_LEGACY_BORDER_RX
    : HANG_BONG_MARK_BORDER_RX
  const spec =
    isLegacy
      ? HANG_BONG_LEGACY_MARK_VARIANTS[variant]
      : HANG_BONG_MARK_VARIANTS[variant]
  const renderBadge = showLocalBadge ?? variant === "local"

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      fill="none"
      aria-hidden="true"
      data-variant={variant}
      data-generation={generation}
      className={cn("shrink-0", className)}
      {...props}
    >
      <defs>
        <clipPath id={clipId}>
          <rect width="256" height="256" rx={tileRx} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="256" height="256" rx={tileRx} className={spec.tileClass} />
        {spec.borderClass ? (
          <rect
            x="4"
            y="4"
            width="248"
            height="248"
            rx={borderRx}
            fill="none"
            strokeWidth={spec.borderWidth ?? 8}
            className={spec.borderClass}
          />
        ) : null}
        {isLegacy ? (
          <path className={spec.markClass} d={HANG_BONG_LEGACY_ISOTYPE_PATH} />
        ) : (
          <g transform={HANG_BONG_MARK_TRANSFORM}>
            <path className={spec.markClass} d={HANG_BONG_MARK_PATH} />
          </g>
        )}
        {renderBadge ? (
          <>
            <circle
              cx="204"
              cy="52"
              r="36"
              className={spec.badgeHaloClass ?? spec.tileClass}
            />
            <circle
              cx="204"
              cy="52"
              r="24"
              className={spec.badgeDotClass ?? "fill-amber-base"}
            />
          </>
        ) : null}
      </g>
    </svg>
  )
}

export function HangBongWordmark({
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        "font-brand text-title-mini-medium leading-none font-medium tracking-tight text-brand-cobalt select-none",
        className
      )}
      {...props}
    >
      HangBong
    </span>
  )
}

export interface HangBongLogoProps extends React.HTMLAttributes<HTMLSpanElement> {
  generation?: HangBongMarkGeneration
  variant?: HangBongMarkVariant
}

export function HangBongLogo({
  className,
  generation = "current",
  variant = "cobalt",
  ...props
}: HangBongLogoProps) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-2 text-brand-cobalt select-none",
        className
      )}
      {...props}
    >
      <HangBongMark
        generation={generation}
        variant={variant}
        className="h-full w-auto shrink-0"
      />
      <HangBongWordmark className="text-current" />
    </span>
  )
}
