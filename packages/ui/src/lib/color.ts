export type HexColor = `#${string}`

export interface Hsv {
  /** 0–360 */
  h: number
  /** 0–1 */
  s: number
  /** 0–1 */
  v: number
}

/** Accepts `#rgb`, `rgb`, `#rrggbb`, or `rrggbb`; returns lowercase `#rrggbb`, or null. */
export function normalizeHex(input: string): HexColor | null {
  const digits = input.trim().replace(/^#/, "").toLowerCase()
  if (/^[0-9a-f]{6}$/.test(digits)) return `#${digits}`
  if (/^[0-9a-f]{3}$/.test(digits)) {
    return `#${[...digits].map((digit) => digit + digit).join("")}`
  }
  return null
}

export function hexToHsv(hex: HexColor): Hsv {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(
    (start) => parseInt(hex.slice(start, start + 2), 16) / 255
  )
  const max = Math.max(r, g, b)
  const delta = max - Math.min(r, g, b)
  let h = 0
  if (delta > 0) {
    if (max === r) h = ((g - b) / delta) % 6
    else if (max === g) h = (b - r) / delta + 2
    else h = (r - g) / delta + 4
  }
  return { h: (h * 60 + 360) % 360, s: max === 0 ? 0 : delta / max, v: max }
}

export function hsvToHex({ h, s, v }: Hsv): HexColor {
  const channel = (offset: number) => {
    const k = (offset + h / 60) % 6
    const value = v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0")
  }
  return `#${channel(5)}${channel(3)}${channel(1)}`
}

/** Resolves any CSS color, such as a theme token's computed value, to hex. Browser only. */
export function cssColorToHex(cssColor: string): HexColor | null {
  const canvas = document.createElement("canvas")
  canvas.width = 1
  canvas.height = 1
  const context = canvas.getContext("2d")
  if (!context) return null
  context.fillStyle = cssColor
  context.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data
  return normalizeHex(
    [r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")
  )
}
