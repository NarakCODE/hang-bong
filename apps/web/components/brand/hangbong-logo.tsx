import * as React from "react"

import { cn } from "@/lib/utils"

const ISOTYPE_PATH =
  "M0 28H20A60 60 0 0 1 80 88V168A12 12 0 0 0 104 168V148A60 60 0 0 1 224 148V256H176V148A12 12 0 0 0 152 148V168A60 60 0 0 1 32 168V88A12 12 0 0 0 20 76H0Z"

export function HangBongMark({
  className,
  ...props
}: React.SVGProps<SVGSVGElement>) {
  const clipId = `hangbong-mark-${React.useId().replace(/:/g, "")}`

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0", className)}
      {...props}
    >
      <defs>
        <clipPath id={clipId}>
          <rect width="256" height="256" rx="56" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="256" height="256" fill="#1647FF" />
        <path fill="#FFFFFF" d={ISOTYPE_PATH} />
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

export function HangBongLogo({
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-2 text-brand-cobalt select-none",
        className
      )}
      {...props}
    >
      <HangBongMark className="h-full w-auto shrink-0" />
      <HangBongWordmark className="text-current" />
    </span>
  )
}
