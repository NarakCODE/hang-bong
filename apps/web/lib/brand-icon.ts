/** Legacy rounded-square h, kept for `generation="legacy"`. */
export const HANG_BONG_LEGACY_ISOTYPE_PATH =
  "M0 28H20A60 60 0 0 1 80 88V168A12 12 0 0 0 104 168V148A60 60 0 0 1 224 148V256H176V148A12 12 0 0 0 152 148V168A60 60 0 0 1 32 168V88A12 12 0 0 0 20 76H0Z"

/** @deprecated Use `HANG_BONG_LEGACY_ISOTYPE_PATH`. The live mark is `HANG_BONG_MARK_PATH`. */
export const HANG_BONG_ISOTYPE_PATH = HANG_BONG_LEGACY_ISOTYPE_PATH

/** New square mark from `new-brand`, drawn in a 100×100 box. */
export const HANG_BONG_MARK_PATH =
  "M4 0H16Q20 0 20 4V36Q20 40 24 40H40V4Q40 0 44 0H80A20 20 0 0 1 100 20V38A14 14 0 0 1 90 50A14 14 0 0 1 100 62V80A20 20 0 0 1 80 100H44Q40 100 40 96V64Q40 60 44 60H56Q60 60 60 64V76Q60 80 64 80H76Q80 80 80 76V64Q80 60 76 60H64Q60 60 60 56V40H76Q80 40 80 36V24Q80 20 76 20H64Q60 20 60 24V40H40V56Q40 60 36 60H24Q20 60 20 64V96Q20 100 16 100H4Q0 100 0 96V4Q0 0 4 0Z"

/** Places the 100×100 mark in the 256 canvas the same way as the new-brand icon files. */
export const HANG_BONG_MARK_TRANSFORM = "translate(62, 62) scale(1.32)"

export const HANG_BONG_MARK_TILE_RX = 44
export const HANG_BONG_MARK_BORDER_RX = 40
export const HANG_BONG_LEGACY_TILE_RX = 56
export const HANG_BONG_LEGACY_BORDER_RX = 52

export const HANG_BONG_MARK_BLUE = "#2563FF"
export const HANG_BONG_MARK_INK = "#090D16"

export type HangBongMarkGeneration = "current" | "legacy"

export type HangBongMarkVariant = "cobalt" | "dark" | "outline" | "local"

export type BrandFaviconVariant =
  | "cobalt"
  | "cobalt-dark"
  | "local"
  | "local-dark"

export interface HangBongMarkStyleSpec {
  tileClass: string
  markClass: string
  borderClass?: string
  borderWidth?: number
  badgeHaloClass?: string
  badgeDotClass?: string
}

export const HANG_BONG_MARK_VARIANTS: Record<
  HangBongMarkVariant,
  HangBongMarkStyleSpec
> = {
  cobalt: {
    tileClass: "fill-brand-mark",
    markClass: "fill-text-white",
  },
  dark: {
    tileClass: "fill-brand-mark-ink",
    markClass: "fill-brand-mark",
  },
  outline: {
    tileClass: "fill-text-white",
    markClass: "fill-brand-mark",
  },
  local: {
    tileClass: "fill-amber-base dark:fill-bg-tertiary",
    markClass: "fill-text-black dark:fill-text-white",
    borderClass: "stroke-transparent dark:stroke-border-gray",
    borderWidth: 8,
    badgeHaloClass: "fill-amber-base dark:fill-bg-tertiary",
    badgeDotClass: "fill-brand-cobalt dark:fill-amber-base",
  },
}

export const HANG_BONG_LEGACY_MARK_VARIANTS: Record<
  HangBongMarkVariant,
  HangBongMarkStyleSpec
> = {
  cobalt: {
    tileClass: "fill-brand-cobalt",
    markClass: "fill-text-white",
  },
  dark: {
    tileClass: "fill-text-black dark:fill-bg-tertiary",
    markClass: "fill-text-white",
    borderClass: "stroke-border-gray",
    borderWidth: 8,
  },
  outline: {
    tileClass: "fill-bg-primary",
    markClass: "fill-text-primary",
    borderClass: "stroke-border-gray",
    borderWidth: 10,
  },
  local: {
    tileClass: "fill-amber-base dark:fill-bg-tertiary",
    markClass: "fill-text-black dark:fill-text-white",
    borderClass: "stroke-transparent dark:stroke-border-gray",
    borderWidth: 8,
    badgeHaloClass: "fill-amber-base dark:fill-bg-tertiary",
    badgeDotClass: "fill-brand-cobalt dark:fill-amber-base",
  },
}

interface FaviconSvgSpec {
  title: string
  tileFill: string
  markFill: string
  borderStroke?: string
  borderWidth?: number
  badgeHaloFill?: string
  badgeDotFill?: string
}

const FAVICON_SVG_SPECS: Record<BrandFaviconVariant, FaviconSvgSpec> = {
  cobalt: {
    title: "HangBong",
    tileFill: HANG_BONG_MARK_BLUE,
    markFill: "#FFFFFF",
  },
  "cobalt-dark": {
    title: "HangBong",
    tileFill: HANG_BONG_MARK_INK,
    markFill: HANG_BONG_MARK_BLUE,
  },
  local: {
    title: "HangBong (Local)",
    tileFill: "#F59E0B",
    markFill: "#18181A",
    badgeHaloFill: "#F59E0B",
    badgeDotFill: HANG_BONG_MARK_BLUE,
  },
  "local-dark": {
    title: "HangBong (Local)",
    tileFill: "#18181A",
    markFill: "#FFFFFF",
    borderStroke: "#2E2D2B",
    borderWidth: 8,
    badgeHaloFill: "#18181A",
    badgeDotFill: "#F59E0B",
  },
}

const LEGACY_FAVICON_SVG_SPECS: Record<BrandFaviconVariant, FaviconSvgSpec> = {
  cobalt: {
    title: "HangBong",
    tileFill: "#1647FF",
    markFill: "#FFFFFF",
  },
  "cobalt-dark": {
    title: "HangBong",
    tileFill: "#2563FF",
    markFill: "#FFFFFF",
  },
  local: {
    title: "HangBong (Local)",
    tileFill: "#F59E0B",
    markFill: "#18181A",
    badgeHaloFill: "#F59E0B",
    badgeDotFill: "#1647FF",
  },
  "local-dark": {
    title: "HangBong (Local)",
    tileFill: "#18181A",
    markFill: "#FFFFFF",
    borderStroke: "#2E2D2B",
    borderWidth: 8,
    badgeHaloFill: "#18181A",
    badgeDotFill: "#F59E0B",
  },
}

function renderBadgeOverlay(spec: FaviconSvgSpec): string {
  if (!spec.badgeHaloFill || !spec.badgeDotFill) return ""
  return `\n    <circle cx="204" cy="52" r="36" fill="${spec.badgeHaloFill}" />\n    <circle cx="204" cy="52" r="24" fill="${spec.badgeDotFill}" />`
}

export function renderBrandFaviconSvg(variant: BrandFaviconVariant): string {
  const spec = FAVICON_SVG_SPECS[variant]
  const clipId = `hangbong-icon-clip-${variant}`
  const borderRect = spec.borderStroke
    ? `\n    <rect x="4" y="4" width="248" height="248" rx="${HANG_BONG_MARK_BORDER_RX}" fill="none" stroke="${spec.borderStroke}" stroke-width="${spec.borderWidth ?? 8}" />`
    : ""
  const badgeOverlay = renderBadgeOverlay(spec)

  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" role="img" aria-label="${spec.title}">
  <title>${spec.title}</title>
  <defs>
    <clipPath id="${clipId}">
      <rect width="256" height="256" rx="${HANG_BONG_MARK_TILE_RX}" />
    </clipPath>
  </defs>
  <g clip-path="url(#${clipId})">
    <rect width="256" height="256" rx="${HANG_BONG_MARK_TILE_RX}" fill="${spec.tileFill}" />${borderRect}
    <g transform="${HANG_BONG_MARK_TRANSFORM}">
      <path fill="${spec.markFill}" d="${HANG_BONG_MARK_PATH}" />
    </g>${badgeOverlay}
  </g>
</svg>
`
}

export function renderLegacyBrandFaviconSvg(
  variant: BrandFaviconVariant
): string {
  const spec = LEGACY_FAVICON_SVG_SPECS[variant]
  const clipId = `hangbong-icon-clip-${variant}`
  const borderRect = spec.borderStroke
    ? `\n    <rect x="4" y="4" width="248" height="248" rx="52" fill="none" stroke="${spec.borderStroke}" stroke-width="${spec.borderWidth ?? 8}" />`
    : ""
  const badgeOverlay = renderBadgeOverlay(spec)

  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" role="img" aria-label="${spec.title}">
  <title>${spec.title}</title>
  <defs>
    <clipPath id="${clipId}">
      <rect width="256" height="256" rx="56" />
    </clipPath>
  </defs>
  <g clip-path="url(#${clipId})">
    <rect width="256" height="256" fill="${spec.tileFill}" />${borderRect}
    <path fill="${spec.markFill}" d="${HANG_BONG_LEGACY_ISOTYPE_PATH}" />${badgeOverlay}
  </g>
</svg>
`
}
