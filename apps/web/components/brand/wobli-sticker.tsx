"use client"

import { useSyncExternalStore, type CSSProperties } from "react"
import { brand, type Icon, type Palette, type PlayOptions } from "wobli"
import { Sticker } from "wobli/react"

import { cn } from "@/lib/utils"

function byteToHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, "0")
}

export function normalizeHexColor(value: string): string | null {
  const trimmed = value.trim()
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase()
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase()
  }
  const rgbMatch = trimmed.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)/i
  )
  if (!rgbMatch) return null
  return `#${byteToHex(Number(rgbMatch[1]))}${byteToHex(Number(rgbMatch[2]))}${byteToHex(Number(rgbMatch[3]))}`
}

let colorCanvasCtx: CanvasRenderingContext2D | null | undefined

function resolveCssTokenHex(styles: CSSStyleDeclaration, token: string): string | null {
  const raw = styles.getPropertyValue(token).trim()
  if (!raw) return null
  const direct = normalizeHexColor(raw)
  if (direct) return direct
  if (typeof document === "undefined") return null
  if (colorCanvasCtx === undefined) {
    const canvas = document.createElement("canvas")
    canvas.width = 1
    canvas.height = 1
    colorCanvasCtx = canvas.getContext("2d", { willReadFrequently: true })
  }
  if (!colorCanvasCtx) return null
  colorCanvasCtx.clearRect(0, 0, 1, 1)
  colorCanvasCtx.fillStyle = raw
  colorCanvasCtx.fillRect(0, 0, 1, 1)
  const [r, g, b] = colorCanvasCtx.getImageData(0, 0, 1, 1).data
  return `#${byteToHex(r)}${byteToHex(g)}${byteToHex(b)}`
}

let cachedKey = ""
let cachedPalette: Palette | null = null

function subscribeThemeTokens(callback: () => void) {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
    return () => {}
  }
  const observer = new MutationObserver(callback)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "data-theme", "data-theme-preset"],
  })
  return () => observer.disconnect()
}

function getClientHangBongPalette(): Palette | null {
  if (typeof document === "undefined") return null
  const root = document.documentElement
  const key = `${root.className}|${root.getAttribute("data-theme") ?? ""}|${root.getAttribute("data-theme-preset") ?? ""}`
  if (cachedPalette && cachedKey === key) return cachedPalette
  const styles = getComputedStyle(root)
  const primary = resolveCssTokenHex(styles, "--brand-blue-600")
  if (!primary) return null
  const white = resolveCssTokenHex(styles, "--text-white")
  const ink = resolveCssTokenHex(styles, "--text-black")
  const grey = resolveCssTokenHex(styles, "--border-control")
  const ok = resolveCssTokenHex(styles, "--green-base")
  const hot = resolveCssTokenHex(styles, "--red-base")
  const gold = resolveCssTokenHex(styles, "--amber-base")
  const base = brand(primary)
  cachedKey = key
  cachedPalette = {
    ...base,
    ...(white ? { white } : null),
    ...(ink ? { ink } : null),
    ...(grey ? { grey } : null),
    ...(ok ? { ok } : null),
    ...(hot ? { hot } : null),
    ...(gold ? { gold } : null),
  }
  return cachedPalette
}

function getServerPalette(): Palette | null {
  return null
}

export interface WobliStickerProps extends Omit<PlayOptions, "palette"> {
  icon: Icon
  palette?: Partial<Palette>
  replayOnHover?: boolean
  label?: string
  className?: string
  style?: CSSProperties
}

export function WobliSticker({
  icon,
  palette,
  line = 1,
  depth = 1,
  loop = true,
  offset,
  enter,
  replayOnHover,
  label,
  className,
  style,
}: WobliStickerProps) {
  const tokenPalette = useSyncExternalStore(
    subscribeThemeTokens,
    getClientHangBongPalette,
    getServerPalette
  )

  if (!tokenPalette) {
    return (
      <div
        role="img"
        aria-label={label ?? icon.name}
        className={cn("aspect-square w-full shrink-0", className)}
        style={style}
      />
    )
  }

  return (
    <div className={cn("aspect-square w-full shrink-0", className)} style={style}>
      <Sticker
        icon={icon}
        palette={{ ...tokenPalette, ...palette }}
        line={line}
        depth={depth}
        loop={loop}
        offset={offset}
        enter={enter}
        replayOnHover={replayOnHover}
        label={label}
        className="block size-full"
      />
    </div>
  )
}
