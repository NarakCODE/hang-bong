import * as React from "react"

import {
  HANG_BONG_LETTER_STOPS,
  HANG_BONG_MARK_B_PATH,
  HANG_BONG_MARK_H_PATH,
  HANG_BONG_TILE_STOPS,
} from "@/lib/brand-icon"
import { cx } from "@workspace/ui/utils/cx"

/** The app icon: the HB mark on its blue tile. */
export function HangBongMark({
  className,
  ...props
}: React.SVGProps<SVGSVGElement>) {
  const id = React.useId().replace(/:/g, "")
  const tileId = `hb-bg-${id}`
  const letterId = `hb-fg-${id}`

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      className={cx("shrink-0", className)}
      {...props}
    >
      <defs>
        <linearGradient
          id={tileId}
          x1="0"
          y1="0"
          x2="0"
          y2="128"
          gradientUnits="userSpaceOnUse"
        >
          {HANG_BONG_TILE_STOPS.map((stop) => (
            <stop
              key={stop.offset}
              offset={stop.offset}
              stopColor={stop.color}
            />
          ))}
        </linearGradient>
        <linearGradient
          id={letterId}
          x1="0"
          y1="30"
          x2="0"
          y2="98"
          gradientUnits="userSpaceOnUse"
        >
          {HANG_BONG_LETTER_STOPS.map((stop) => (
            <stop
              key={stop.offset}
              offset={stop.offset}
              stopColor={stop.color}
            />
          ))}
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="32" fill={`url(#${tileId})`} />
      <rect
        x="0.75"
        y="0.75"
        width="126.5"
        height="126.5"
        rx="31.25"
        stroke="white"
        strokeWidth="1.5"
        className="[stroke-opacity:0.16] dark:[stroke-opacity:0.24]"
      />
      <g fill={`url(#${letterId})`}>
        <path d={HANG_BONG_MARK_H_PATH} />
        <path d={HANG_BONG_MARK_B_PATH} />
      </g>
    </svg>
  )
}

/** The mark alone in the text color, cropped to its edges. For receipts and other one-color print. */
export function HangBongMarkMono({
  className,
  ...props
}: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="22 22 84 84"
      fill="currentColor"
      aria-hidden="true"
      className={cx("shrink-0", className)}
      {...props}
    >
      <path d={HANG_BONG_MARK_H_PATH} />
      <path d={HANG_BONG_MARK_B_PATH} />
    </svg>
  )
}

export function HangBongWordmark({
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cx(
        "font-brand leading-none font-semibold tracking-[-0.035em] text-brand-ink select-none dark:text-brand-frost",
        className
      )}
      {...props}
    >
      HangBong
    </span>
  )
}

/**
 * The horizontal lockup. The mark and the gap follow the font size in the
 * brand kit's proportions, so set a `text-*` size to scale the whole logo.
 */
export function HangBongLogo({
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-[0.36em] text-lg leading-none text-brand-ink select-none dark:text-brand-frost",
        className
      )}
      {...props}
    >
      <HangBongMark className="size-[1.28em]" />
      <HangBongWordmark className="text-current dark:text-current" />
    </span>
  )
}
