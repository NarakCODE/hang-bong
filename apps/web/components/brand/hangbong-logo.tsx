import * as React from "react"

import {
  HANG_BONG_MARK_BORDER_RX,
  HANG_BONG_MARK_PATH,
  HANG_BONG_MARK_TILE_RX,
  HANG_BONG_MARK_VARIANTS,
  type HangBongMarkVariant,
} from "@/lib/brand-icon"
import { cn } from "@/lib/utils"

export type { HangBongMarkVariant }

export interface HangBongMarkProps extends React.SVGProps<SVGSVGElement> {
  variant?: HangBongMarkVariant
  showLocalBadge?: boolean
}

export function HangBongMark({
  className,
  variant = "cobalt",
  showLocalBadge,
  ...props
}: HangBongMarkProps) {
  const clipId = `hangbong-mark-${React.useId().replace(/:/g, "")}`
  const spec = HANG_BONG_MARK_VARIANTS[variant]
  const renderBadge = showLocalBadge ?? variant === "local"

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      fill="none"
      aria-hidden="true"
      data-variant={variant}
      className={cn("shrink-0", className)}
      {...props}
    >
      <defs>
        <clipPath id={clipId}>
          <rect width="256" height="256" rx={HANG_BONG_MARK_TILE_RX} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect
          width="256"
          height="256"
          rx={HANG_BONG_MARK_TILE_RX}
          className={spec.tileClass}
        />
        {spec.borderClass ? (
          <rect
            x="4"
            y="4"
            width="248"
            height="248"
            rx={HANG_BONG_MARK_BORDER_RX}
            fill="none"
            strokeWidth={spec.borderWidth ?? 8}
            className={spec.borderClass}
          />
        ) : null}
        <path
          className={spec.markClass}
          fillRule="evenodd"
          d={HANG_BONG_MARK_PATH}
        />
        {renderBadge ? (
          <>
            <circle
              cx="208"
              cy="48"
              r="32"
              className={spec.badgeHaloClass ?? spec.tileClass}
            />
            <circle
              cx="208"
              cy="48"
              r="20"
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
  variant?: HangBongMarkVariant
}

export function HangBongLogo({
  className,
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
      <HangBongMark variant={variant} className="h-full w-auto shrink-0" />
      <HangBongWordmark className="text-current" />
    </span>
  )
}
