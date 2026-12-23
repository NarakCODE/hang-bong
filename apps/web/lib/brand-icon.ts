/** The HB mark from the brand kit, drawn on a 128×128 canvas. */
export const HANG_BONG_MARK_H_PATH =
  "M27,30 H32 A4,4 0 0 1 36,34 V58 H47 V34 A4,4 0 0 1 51,30 H56 A4,4 0 0 1 60,34 V94 A4,4 0 0 1 56,98 H51 A4,4 0 0 1 47,94 V70 H36 V94 A4,4 0 0 1 32,98 H27 A4,4 0 0 1 23,94 V34 A4,4 0 0 1 27,30 Z"
export const HANG_BONG_MARK_B_PATH =
  "M70,30 H86 A19,19 0 0 1 97.66,64 A19,19 0 0 1 86,98 H70 A4,4 0 0 1 66,94 V89 A4,4 0 0 1 70,85 H85 A7.5,7.5 0 0 0 85,70 H70 A4,4 0 0 1 66,66 V62 A4,4 0 0 1 70,58 H85 A7.5,7.5 0 0 0 85,43 H70 A4,4 0 0 1 66,39 V34 A4,4 0 0 1 70,30 Z"

interface GradientStop {
  offset: string
  color: string
}

/** Top to bottom across the tile. */
export const HANG_BONG_TILE_STOPS: GradientStop[] = [
  { offset: "0%", color: "#0047FF" },
  { offset: "50%", color: "#146EFF" },
  { offset: "100%", color: "#0EA5E9" },
]

/** Top to bottom across the letters. */
export const HANG_BONG_LETTER_STOPS: GradientStop[] = [
  { offset: "0%", color: "#FFFFFF" },
  { offset: "55%", color: "#EFF8FF" },
  { offset: "100%", color: "#BAE6FD" },
]

function renderStops(stops: GradientStop[]): string {
  return stops
    .map(
      ({ offset, color }) =>
        `      <stop offset="${offset}" stop-color="${color}"/>`
    )
    .join("\n")
}

/** `public/icon.svg`, the same file as `hangbong-icon.svg` in the brand kit. */
export function renderBrandIconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" fill="none">
  <defs>
    <linearGradient id="hb-bg" x1="0" y1="0" x2="0" y2="128" gradientUnits="userSpaceOnUse">
${renderStops(HANG_BONG_TILE_STOPS)}
    </linearGradient>
    <linearGradient id="hb-fg" x1="0" y1="30" x2="0" y2="98" gradientUnits="userSpaceOnUse">
${renderStops(HANG_BONG_LETTER_STOPS)}
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="32" fill="url(#hb-bg)"/>
  <rect x="0.75" y="0.75" width="126.5" height="126.5" rx="31.25" fill="none" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="1.5"/>
  <g fill="url(#hb-fg)">
    <path d="${HANG_BONG_MARK_H_PATH}"/>
    <path d="${HANG_BONG_MARK_B_PATH}"/>
  </g>
</svg>
`
}

export type LocalIconVariant = "local" | "local-dark"

const LOCAL_ICON_COLORS: Record<
  LocalIconVariant,
  { tile: string; letters: string; dot: string }
> = {
  local: { tile: "#F59E0B", letters: "#18181A", dot: "#0047FF" },
  "local-dark": { tile: "#18181A", letters: "#FFFFFF", dot: "#F59E0B" },
}

/** Tab icon for a local server, amber with a dot so it isn't mistaken for the live site. */
export function renderLocalIconSvg(variant: LocalIconVariant): string {
  const { tile, letters, dot } = LOCAL_ICON_COLORS[variant]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" fill="none">
  <rect width="128" height="128" rx="32" fill="${tile}"/>
  <g fill="${letters}">
    <path d="${HANG_BONG_MARK_H_PATH}"/>
    <path d="${HANG_BONG_MARK_B_PATH}"/>
  </g>
  <circle cx="106" cy="22" r="16" fill="${tile}"/>
  <circle cx="106" cy="22" r="10" fill="${dot}"/>
</svg>
`
}
