import type { ReactNode } from "react"

export type RGBTuple = readonly [number, number, number]

export interface ASCIIShaderPalette {
  deepNavy: string
  midnightBlue: string
  steelBlue: string
  luminousLime: string
  mutedAmber: string
  softWhite: string
}

export type ASCIIShaderAppearance = "dark" | "light" | "auto"

export type ASCIIShaderReducedMotion = boolean | "auto"

export interface ASCIIShaderBackgroundProps {
  imageSrc?: string | null
  imageAlt?: string
  palette?: Partial<ASCIIShaderPalette>
  asciiCharset?: string
  characterSize?: number
  asciiIntensity?: number
  imageBlur?: number
  animationSpeed?: number
  noiseIntensity?: number
  bloomIntensity?: number
  distortionStrength?: number
  parallaxStrength?: number
  showGrid?: boolean
  gridOpacity?: number
  appearance?: ASCIIShaderAppearance
  reducedMotion?: ASCIIShaderReducedMotion
  maxDpr?: number
  className?: string
  canvasClassName?: string
  contentClassName?: string
  children?: ReactNode
  onWebGLFallback?: () => void
}

export interface ResolvedShaderPaletteRGB {
  deepNavy: RGBTuple
  midnightBlue: RGBTuple
  steelBlue: RGBTuple
  luminousLime: RGBTuple
  mutedAmber: RGBTuple
  softWhite: RGBTuple
}

export interface ResolvedShaderConfig {
  asciiCharset: string
  characterSize: number
  asciiIntensity: number
  imageBlur: number
  animationSpeed: number
  noiseIntensity: number
  bloomIntensity: number
  distortionStrength: number
  parallaxStrength: number
  showGrid: boolean
  gridOpacity: number
  appearance: "dark" | "light"
  reducedMotion: boolean
  maxDpr: number
  palette: ASCIIShaderPalette
  paletteRgb: ResolvedShaderPaletteRGB
}

export const DEFAULT_ASCII_CHARSET = " .:-=+*#%@"

export const ASCII_SHADER_DARK_PALETTE: ASCIIShaderPalette = {
  deepNavy: "#030617",
  midnightBlue: "#0B213B",
  steelBlue: "#315878",
  luminousLime: "#C6E870",
  mutedAmber: "#D49A67",
  softWhite: "#E8EDF5",
}

export const ASCII_SHADER_HANGBONG_PALETTE: ASCIIShaderPalette = {
  deepNavy: "#050714",
  midnightBlue: "#0E1B38",
  steelBlue: "#2B467D",
  luminousLime: "#7EA6F8",
  mutedAmber: "#C4A48E",
  softWhite: "#EBF0FA",
}

export const ASCII_SHADER_LIGHT_PALETTE: ASCIIShaderPalette = {
  deepNavy: "#EEF2F7",
  midnightBlue: "#DCE5F0",
  steelBlue: "#6C8CA8",
  luminousLime: "#6A8E34",
  mutedAmber: "#B37444",
  softWhite: "#142033",
}

export const ASCII_SHADER_DEFAULTS = {
  asciiCharset: DEFAULT_ASCII_CHARSET,
  characterSize: 16,
  asciiIntensity: 0.86,
  imageBlur: 0.65,
  animationSpeed: 1,
  noiseIntensity: 0.08,
  bloomIntensity: 0.55,
  distortionStrength: 0.42,
  parallaxStrength: 0.35,
  showGrid: true,
  gridOpacity: 0.16,
  appearance: "dark" as ASCIIShaderAppearance,
  reducedMotion: "auto" as ASCIIShaderReducedMotion,
  maxDpr: 2,
} as const

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

export function hexToNormalizedRgb(
  hex: string | undefined,
  fallback: RGBTuple
): RGBTuple {
  if (!hex || typeof hex !== "string") return fallback
  const trimmed = hex.trim()
  const raw = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed

  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    const r = Number.parseInt(raw[0]! + raw[0]!, 16) / 255
    const g = Number.parseInt(raw[1]! + raw[1]!, 16) / 255
    const b = Number.parseInt(raw[2]! + raw[2]!, 16) / 255
    return [r, g, b]
  }

  if (/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(raw)) {
    const r = Number.parseInt(raw.slice(0, 2), 16) / 255
    const g = Number.parseInt(raw.slice(2, 4), 16) / 255
    const b = Number.parseInt(raw.slice(4, 6), 16) / 255
    return [r, g, b]
  }

  return fallback
}

export function sanitizeAsciiCharset(charset?: string): string {
  if (!charset || typeof charset !== "string") return DEFAULT_ASCII_CHARSET
  const chars = Array.from(charset).slice(0, 64)
  return chars.length >= 2 ? chars.join("") : DEFAULT_ASCII_CHARSET
}

export function resolvePalette(
  appearance: "dark" | "light",
  overrides?: Partial<ASCIIShaderPalette>
): ASCIIShaderPalette {
  const base =
    appearance === "light"
      ? ASCII_SHADER_LIGHT_PALETTE
      : ASCII_SHADER_DARK_PALETTE

  if (!overrides) return { ...base }

  return {
    deepNavy: overrides.deepNavy ?? base.deepNavy,
    midnightBlue: overrides.midnightBlue ?? base.midnightBlue,
    steelBlue: overrides.steelBlue ?? base.steelBlue,
    luminousLime: overrides.luminousLime ?? base.luminousLime,
    mutedAmber: overrides.mutedAmber ?? base.mutedAmber,
    softWhite: overrides.softWhite ?? base.softWhite,
  }
}

export function resolveShaderConfig(
  props: ASCIIShaderBackgroundProps,
  resolvedAppearance: "dark" | "light",
  isReducedMotion: boolean
): ResolvedShaderConfig {
  const palette = resolvePalette(resolvedAppearance, props.palette)
  const fallbackBase =
    resolvedAppearance === "light"
      ? ASCII_SHADER_LIGHT_PALETTE
      : ASCII_SHADER_DARK_PALETTE

  return {
    asciiCharset: sanitizeAsciiCharset(props.asciiCharset),
    characterSize: clampNumber(
      props.characterSize ?? ASCII_SHADER_DEFAULTS.characterSize,
      6,
      36
    ),
    asciiIntensity: clampNumber(
      props.asciiIntensity ?? ASCII_SHADER_DEFAULTS.asciiIntensity,
      0,
      1
    ),
    imageBlur: clampNumber(
      props.imageBlur ?? ASCII_SHADER_DEFAULTS.imageBlur,
      0,
      1
    ),
    animationSpeed: clampNumber(
      props.animationSpeed ?? ASCII_SHADER_DEFAULTS.animationSpeed,
      0,
      3
    ),
    noiseIntensity: clampNumber(
      props.noiseIntensity ?? ASCII_SHADER_DEFAULTS.noiseIntensity,
      0,
      0.35
    ),
    bloomIntensity: clampNumber(
      props.bloomIntensity ?? ASCII_SHADER_DEFAULTS.bloomIntensity,
      0,
      1
    ),
    distortionStrength: clampNumber(
      props.distortionStrength ?? ASCII_SHADER_DEFAULTS.distortionStrength,
      0,
      1
    ),
    parallaxStrength: isReducedMotion
      ? 0
      : clampNumber(
          props.parallaxStrength ?? ASCII_SHADER_DEFAULTS.parallaxStrength,
          0,
          1
        ),
    showGrid: props.showGrid ?? ASCII_SHADER_DEFAULTS.showGrid,
    gridOpacity: clampNumber(
      props.gridOpacity ?? ASCII_SHADER_DEFAULTS.gridOpacity,
      0,
      1
    ),
    appearance: resolvedAppearance,
    reducedMotion: isReducedMotion,
    maxDpr: clampNumber(props.maxDpr ?? ASCII_SHADER_DEFAULTS.maxDpr, 1, 2.5),
    palette,
    paletteRgb: {
      deepNavy: hexToNormalizedRgb(
        palette.deepNavy,
        hexToNormalizedRgb(fallbackBase.deepNavy, [0.012, 0.024, 0.09])
      ),
      midnightBlue: hexToNormalizedRgb(
        palette.midnightBlue,
        hexToNormalizedRgb(fallbackBase.midnightBlue, [0.043, 0.129, 0.231])
      ),
      steelBlue: hexToNormalizedRgb(
        palette.steelBlue,
        hexToNormalizedRgb(fallbackBase.steelBlue, [0.192, 0.345, 0.471])
      ),
      luminousLime: hexToNormalizedRgb(
        palette.luminousLime,
        hexToNormalizedRgb(fallbackBase.luminousLime, [0.776, 0.91, 0.439])
      ),
      mutedAmber: hexToNormalizedRgb(
        palette.mutedAmber,
        hexToNormalizedRgb(fallbackBase.mutedAmber, [0.831, 0.604, 0.404])
      ),
      softWhite: hexToNormalizedRgb(
        palette.softWhite,
        hexToNormalizedRgb(fallbackBase.softWhite, [0.91, 0.929, 0.961])
      ),
    },
  }
}
