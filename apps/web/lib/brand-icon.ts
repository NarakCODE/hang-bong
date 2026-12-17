/** Bold Crown split HB mark drawn directly on a 256×256 canvas (`fill-rule="evenodd"`). */
export const HANG_BONG_MARK_PATH =
  "M112 48H174A32 32 0 0 1 206 80V91A32 32 0 0 1 174 123H112A8 8 0 0 1 104 115V56A8 8 0 0 1 112 48ZM136 73H169A9 9 0 0 1 178 82V89A9 9 0 0 1 169 98H136A4 4 0 0 1 132 94V77A4 4 0 0 1 136 73ZM58 48H70A8 8 0 0 1 78 56V133H174A32 32 0 0 1 206 165V176A32 32 0 0 1 174 208H112A8 8 0 0 1 104 200V158H78V200A8 8 0 0 1 70 208H58A8 8 0 0 1 50 200V56A8 8 0 0 1 58 48ZM136 158H169A9 9 0 0 1 178 167V174A9 9 0 0 1 169 183H136A4 4 0 0 1 132 179V162A4 4 0 0 1 136 158Z"

export const HANG_BONG_MARK_TILE_RX = 56
export const HANG_BONG_MARK_BORDER_RX = 52

export const HANG_BONG_MARK_BLUE = "#2563FF"
export const HANG_BONG_MARK_INK = "#090D16"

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

function renderBadgeOverlay(spec: FaviconSvgSpec): string {
  if (!spec.badgeHaloFill || !spec.badgeDotFill) return ""
  return `\n    <circle cx="208" cy="48" r="32" fill="${spec.badgeHaloFill}" />\n    <circle cx="208" cy="48" r="20" fill="${spec.badgeDotFill}" />`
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
    <path fill="${spec.markFill}" fill-rule="evenodd" d="${HANG_BONG_MARK_PATH}" />${badgeOverlay}
  </g>
</svg>
`
}
