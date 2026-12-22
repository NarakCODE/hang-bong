"use client"

import * as React from "react"

import {
  hexToHsv,
  hsvToHex,
  normalizeHex,
  type HexColor,
  type Hsv,
} from "@workspace/ui/lib/color"
import { cn } from "@workspace/ui/lib/utils"

const clamp = (value: number, max = 1) => Math.min(max, Math.max(0, value))
const percent = (value: number) => `${Math.round(value * 100)}%`

/** Soft hues, so the wheel sits next to theme swatches without shouting. */
const WHEEL_BACKGROUND =
  "conic-gradient(oklch(0.7 0.19 25), oklch(0.82 0.16 90), oklch(0.75 0.17 150), oklch(0.75 0.12 215), oklch(0.65 0.19 265), oklch(0.68 0.22 330), oklch(0.7 0.19 25))"

const HUE_BACKGROUND =
  "linear-gradient(to bottom, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)"

const THUMB_CLASS =
  "pointer-events-none absolute border-2 border-white shadow-sm ring-1 ring-black/20 outline-none"

const FOCUS_CLASS =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-primary"

export interface ColorPickerLabels {
  hex: string
  saturation: string
  brightness: string
  hue: string
}

const DEFAULT_LABELS: ColorPickerLabels = {
  hex: "Hex color",
  saturation: "Saturation",
  brightness: "Brightness",
  hue: "Hue",
}

export interface ColorPickerProps {
  value: HexColor
  onValueChange: (value: HexColor) => void
  /** Called with the final color when Enter confirms the hex field. */
  onSubmit?: (value: HexColor) => void
  labels?: ColorPickerLabels
  className?: string
}

/** Tracks a primary pointer 1:1 and reports its position as 0–1 fractions. */
function usePointerFraction(onMove: (x: number, y: number) => void) {
  const report = (event: React.PointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    onMove(
      clamp((event.clientX - rect.left) / rect.width),
      clamp((event.clientY - rect.top) / rect.height)
    )
  }
  return {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (!event.isPrimary || event.button !== 0) return
      // Keep dragging when the pointer leaves the control.
      event.currentTarget.setPointerCapture(event.pointerId)
      report(event)
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) report(event)
    },
  }
}

/** Hex field, saturation and brightness area, and hue strip. */
function ColorPicker({
  value,
  onValueChange,
  onSubmit,
  labels = DEFAULT_LABELS,
  className,
}: ColorPickerProps) {
  // Kept as HSV because black, white, and grays have no hue of their own;
  // reading it back from hex would throw the hue strip to red.
  const [hsv, setHsv] = React.useState<Hsv>(() => hexToHsv(value))
  const [draft, setDraft] = React.useState<string | null>(null)

  const [prevValue, setPrevValue] = React.useState(value)
  if (value !== prevValue) {
    setPrevValue(value)
    if (hsvToHex(hsv) !== value) setHsv(hexToHsv(value))
  }

  const update = (next: Hsv) => {
    setHsv(next)
    setDraft(null)
    const hex = hsvToHex(next)
    if (hex !== value) onValueChange(hex)
  }

  const applyHex = (hex: HexColor) => {
    const next = hexToHsv(hex)
    setHsv(next.s === 0 ? { ...next, h: hsv.h } : next)
    if (hex !== value) onValueChange(hex)
  }

  const commitDraft = () => {
    const hex = draft === null ? null : normalizeHex(draft)
    if (hex) applyHex(hex)
    setDraft(null)
    return hex ?? value
  }

  const areaPointer = usePointerFraction((x, y) =>
    update({ ...hsv, s: x, v: 1 - y })
  )
  const huePointer = usePointerFraction((_x, y) =>
    update({ ...hsv, h: y * 360 })
  )

  const handleAreaKeyDown = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 0.1 : 0.01
    const next = {
      ArrowLeft: { ...hsv, s: clamp(hsv.s - step) },
      ArrowRight: { ...hsv, s: clamp(hsv.s + step) },
      ArrowUp: { ...hsv, v: clamp(hsv.v + step) },
      ArrowDown: { ...hsv, v: clamp(hsv.v - step) },
    }[event.key]
    if (!next) return
    event.preventDefault()
    update(next)
  }

  const handleHueKeyDown = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 10 : 1
    const next = {
      ArrowUp: hsv.h - step,
      ArrowLeft: hsv.h - step,
      ArrowDown: hsv.h + step,
      ArrowRight: hsv.h + step,
      Home: 0,
      End: 360,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    update({ ...hsv, h: clamp(next, 360) })
  }

  const hueColor = hsvToHex({ h: hsv.h, s: 1, v: 1 })

  return (
    <div
      data-slot="color-picker"
      className={cn("flex w-full flex-col gap-2.5", className)}
    >
      <label className="flex h-7 items-center gap-2.5 px-0.5">
        <span
          aria-hidden="true"
          className="size-5 shrink-0 rounded-full ring-1 ring-border-gray ring-inset"
          style={{ backgroundColor: value }}
        />
        <span
          aria-hidden="true"
          className="text-body-small-regular text-text-tertiary"
        >
          HEX
        </span>
        <input
          type="text"
          aria-label={labels.hex}
          value={draft ?? value}
          onChange={(event) => {
            const text = event.target.value
            setDraft(text)
            // Short forms wait for blur or Enter, so typing "#eb5" doesn't jump.
            const hex = normalizeHex(text)
            if (hex && text.trim().replace("#", "").length === 6) applyHex(hex)
          }}
          onFocus={(event) => event.currentTarget.select()}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            event.preventDefault()
            onSubmit?.(commitDraft())
          }}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="none"
          className="h-7 min-w-0 flex-1 bg-transparent font-mono text-base text-text-primary outline-none sm:text-body-small-regular"
        />
      </label>

      <div className="flex h-32 gap-3">
        <div
          {...areaPointer}
          className="relative min-w-0 flex-1 cursor-crosshair touch-none rounded-lg ring-1 ring-border-gray select-none ring-inset"
          style={{
            backgroundImage: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hueColor})`,
          }}
        >
          <div
            role="slider"
            tabIndex={0}
            aria-label={`${labels.saturation}, ${labels.brightness}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(hsv.s * 100)}
            aria-valuetext={`${labels.saturation} ${percent(hsv.s)}, ${labels.brightness} ${percent(hsv.v)}`}
            onKeyDown={handleAreaKeyDown}
            className={cn(
              THUMB_CLASS,
              FOCUS_CLASS,
              "size-4 -translate-x-1/2 -translate-y-1/2 rounded-full"
            )}
            style={{
              left: `${hsv.s * 100}%`,
              top: `${(1 - hsv.v) * 100}%`,
              backgroundColor: value,
            }}
          />
        </div>

        {/* Wider than it looks, so the thin strip is easy to grab. */}
        <div
          {...huePointer}
          className="relative w-5 shrink-0 cursor-pointer touch-none select-none"
        >
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-1/2 w-2.5 -translate-x-1/2 rounded-full"
            style={{ backgroundImage: HUE_BACKGROUND }}
          />
          <div
            role="slider"
            tabIndex={0}
            aria-label={labels.hue}
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={360}
            aria-valuenow={Math.round(hsv.h)}
            onKeyDown={handleHueKeyDown}
            className={cn(
              THUMB_CLASS,
              FOCUS_CLASS,
              "left-1/2 h-2 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full"
            )}
            style={{
              top: `${(hsv.h / 360) * 100}%`,
              backgroundColor: hueColor,
            }}
          />
        </div>
      </div>
    </div>
  )
}

/** Wheel that opens a custom color; shows the chosen color in its center. */
function ColorWheel({
  color,
  className,
}: {
  color?: HexColor
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex size-4 shrink-0 items-center justify-center rounded-full",
        className
      )}
      style={{ backgroundImage: WHEEL_BACKGROUND }}
    >
      {color ? (
        <span
          className="size-3/5 rounded-full ring-1 ring-bg-primary"
          style={{ backgroundColor: color }}
        />
      ) : null}
    </span>
  )
}

export { ColorPicker, ColorWheel }
