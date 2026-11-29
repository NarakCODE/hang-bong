"use client"

import { useId, type CSSProperties } from "react"

import { cn } from "@/lib/utils"

const WAVE =
  "M-200 -60H1480V250C1380 215 1150 200 1040 250C960 290 940 330 860 350C700 395 560 400 420 360C280 320 120 300 -200 340Z"
const FOAM =
  "M-200 -60H1480V282C1380 247 1150 232 1040 282C960 322 940 362 860 382C700 427 560 432 420 392C280 352 120 332 -200 372Z"
const SOLID =
  "M-200 -60H1480V140C1380 105 1150 90 1040 140C960 180 940 220 860 240C700 285 560 290 420 250C280 210 120 190 -200 230Z"

interface DitherWaveProps {
  color?: string
  className?: string
}

export function DitherWave({
  color = "var(--hangbong-primary)",
  className,
}: DitherWaveProps) {
  const uid = useId().replace(/:/g, "")
  const ids = {
    sea: `${uid}-sea`,
    dots: `${uid}-dots`,
    dither: `${uid}-dither`,
    soft: `${uid}-soft`,
    grid: `${uid}-grid`,
    seaMask: `${uid}-sea-mask`,
    foamMask: `${uid}-foam-mask`,
  }

  return (
    <svg
      style={{ "--wave-color": color } as CSSProperties}
      className={cn(
        "pointer-events-none absolute inset-x-0 top-0 h-full w-full text-text-primary",
        className
      )}
      viewBox="0 0 1280 620"
      preserveAspectRatio="xMidYMin slice"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={ids.sea}
          x1="0"
          y1="0"
          x2="0"
          y2="600"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" className="dither-wave-stop-top" />
          <stop offset="0.55" className="dither-wave-stop-mid" />
          <stop offset="1" className="dither-wave-stop-bottom" />
        </linearGradient>

        <pattern
          id={ids.dots}
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
        >
          <rect width="3.6" height="3.6" fill="currentColor" />
        </pattern>

        <filter
          id={ids.dither}
          x="-10%"
          y="-20%"
          width="120%"
          height="160%"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur in="SourceAlpha" stdDeviation="30" result="blur" />
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.21"
            numOctaves="1"
            seed="11"
            result="noise"
          />
          <feColorMatrix
            in="noise"
            type="matrix"
            values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.7 0 0 0 -0.35"
            result="grain"
          />
          <feComposite
            in="blur"
            in2="grain"
            operator="arithmetic"
            k1="0"
            k2="1"
            k3="1"
            k4="-1"
            result="sum"
          />
          <feComponentTransfer in="sum">
            <feFuncA type="linear" slope="60" intercept="0" />
          </feComponentTransfer>
        </filter>

        <filter id={ids.soft} x="-10%" y="-20%" width="120%" height="160%">
          <feGaussianBlur stdDeviation="22" />
        </filter>

        <mask
          id={ids.grid}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="1280"
          height="520"
        >
          <rect width="1280" height="520" fill={`url(#${ids.dots})`} />
        </mask>

        <mask
          id={ids.seaMask}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="1280"
          height="520"
          style={{ maskType: "alpha" }}
        >
          <g mask={`url(#${ids.grid})`}>
            <path
              filter={`url(#${ids.dither})`}
              fill="currentColor"
              d={WAVE}
            />
          </g>
        </mask>

        <mask
          id={ids.foamMask}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="1280"
          height="520"
          style={{ maskType: "alpha" }}
        >
          <g mask={`url(#${ids.grid})`}>
            <path
              filter={`url(#${ids.dither})`}
              fill="currentColor"
              d={FOAM}
            />
          </g>
        </mask>
      </defs>

      <rect width="1280" height="200" className="dither-wave-sky" />

      <g transform="translate(0 100)">
        <rect
          width="1280"
          height="520"
          mask={`url(#${ids.foamMask})`}
          className="dither-wave-tide-slow dither-wave-foam"
        />
        <rect
          width="1280"
          height="520"
          fill={`url(#${ids.sea})`}
          mask={`url(#${ids.seaMask})`}
          className="dither-wave-tide"
        />
        <path
          filter={`url(#${ids.soft})`}
          fill={`url(#${ids.sea})`}
          d={SOLID}
          className="dither-wave-tide"
        />
      </g>
    </svg>
  )
}
