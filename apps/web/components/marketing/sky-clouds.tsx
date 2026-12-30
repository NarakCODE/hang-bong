"use client"

import * as React from "react"

const CLOUD_SHAPES: readonly (readonly [number, number, number])[][] = [
  [
    [0.015, 0.48, 0.05],
    [0.092, 0.49, 0.1],
    [0.13, 0.41, 0.18],
    [0.19, 0.44, 0.13],
    [0.245, 0.53, 0.12],
    [0.313, 0.55, 0.4],
    [0.414, 0.49, 0.28],
    [0.49, 0.525, 0.28],
    [0.56, 0.51, 0.23],
    [0.63, 0.49, 0.16],
    [0.72, 0.545, 0.095],
    [0.775, 0.62, 0.13],
    [0.88, 0.73, 0.075],
    [0.92, 0.764, 0.04],
  ],
  [
    [0.18, 0.64, 0.14],
    [0.29, 0.53, 0.17],
    [0.41, 0.57, 0.36],
    [0.54, 0.57, 0.25],
    [0.65, 0.56, 0.15],
    [0.73, 0.65, 0.18],
    [0.84, 0.66, 0.08],
  ],
  [
    [0.2, 0.67, 0.06],
    [0.35, 0.59, 0.18],
    [0.48, 0.55, 0.2],
    [0.64, 0.6, 0.12],
    [0.69, 0.65, 0.06],
  ],
  [
    [0.07, 0.815, 0.035],
    [0.157, 0.78, 0.16],
    [0.249, 0.68, 0.16],
    [0.32, 0.58, 0.2],
    [0.41, 0.56, 0.24],
    [0.48, 0.51, 0.29],
    [0.615, 0.435, 0.33],
    [0.72, 0.447, 0.29],
    [0.78, 0.59, 0.22],
    [0.867, 0.6, 0.14],
    [0.94, 0.67, 0.158],
    [0.98, 0.7, 0.12],
  ],
  [
    [0.064, 0.72, 0.04],
    [0.16, 0.63, 0.17],
    [0.25, 0.54, 0.18],
    [0.33, 0.51, 0.22],
    [0.43, 0.52, 0.345],
    [0.51, 0.55, 0.31],
    [0.61, 0.58, 0.16],
    [0.694, 0.61, 0.23],
    [0.797, 0.64, 0.15],
    [0.91, 0.7, 0.105],
  ],
  [
    [0.2, 0.67, 0.11],
    [0.39, 0.545, 0.2],
    [0.55, 0.59, 0.32],
    [0.72, 0.62, 0.17],
    [0.81, 0.68, 0.1],
  ],
]

const CLOUD_SIZES: readonly [number, number][] = [
  [80, 35],
  [28, 12],
  [32, 16],
  [70, 44],
  [60, 19],
  [25, 11],
]

const CLOUD_SLOPES: readonly [number, number, number][] = [
  [0.29, 0.53, 0.68],
  [0.43, 0.48, 0.4],
  [0.48, 0.53, 0.38],
  [0.66, 0.64, 0.5],
  [0.43, 0.49, 0.45],
  [0.49, 0.51, 0.4],
]

function paintCloud(canvas: HTMLCanvasElement, index: number) {
  const shape = CLOUD_SHAPES[index]
  const size = CLOUD_SIZES[index]
  const slope = CLOUD_SLOPES[index]
  if (!shape || !size || !slope) return

  const [w, h] = size
  const [peak, range, base] = slope
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext("2d")
  if (!ctx) return

  let seed = 1331 + index * 183
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }

  for (let x = 0; x < w; x++) {
    let top = 0.93
    for (const [u, v, r] of shape) {
      const dist = ((x / w - u) * w) / h
      if (Math.abs(dist) < r) {
        top = Math.min(top, v - Math.sqrt(r * r - dist * dist))
      }
    }
    const span = x / w
    top = Math.min(top, base + Math.abs(span - peak) * range)
    if (index === 3 && span <= 0.46) top = Math.min(top, 0.81 - span * 0.8)
    if (index === 3 && span > 0.45) {
      top = Math.max(0.12 + Math.pow((span - 0.62) * 1.65, 2), top)
    }
    if (index === 0 && span > 0.72) top = Math.max(top, 0.5 + (span - 0.72) * 1.4)
    if (index !== 0 && index !== 3) {
      top = Math.max(top, 0.31 + Math.pow((span - 0.49) * 1.55, 2))
    }
    const from = Math.round(top * h + (rand() - 0.5) * 1.36)
    const bottom = h * (0.836 + 0.026 * Math.sin(0.35 * x) + 0.07 * rand())
    for (let y = from; y < bottom; y++) {
      const a = (y - from) / Math.max(1, bottom - from)
      const level = a * 0.5 + (y / h) * 0.5 + 0.065 * Math.sin(x * 0.42 + y * 0.43) + rand() * 0.11
      const shade =
        level < 0.45
          ? 0.98
          : level < 0.53
            ? 0.86
            : level < 0.6
              ? 0.74
              : level < 0.73
                ? 0.55
                : level < 0.84
                  ? 0.37
                  : level < 0.92
                    ? 0.23
                    : 0.1
      const r = level < 0.45 ? 255 : level < 0.63 ? 248 : 226
      const g = level < 0.45 ? 255 : level < 0.63 ? 252 : 239
      ctx.fillStyle = `rgba(${r},${g},255,${shade})`
      ctx.fillRect(x, y, 1, 1)
    }
  }
}

export function SkyClouds({ count = 6 }: { count?: number }) {
  const refs = React.useRef<(HTMLCanvasElement | null)[]>([])

  React.useEffect(() => {
    for (let i = 0; i < count; i++) {
      const canvas = refs.current[i]
      if (canvas) paintCloud(canvas, i)
    }
  }, [count])

  return (
    <div className="clouds" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <canvas
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          className={`puff c${i}`}
        />
      ))}
    </div>
  )
}
