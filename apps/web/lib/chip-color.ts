import type { ChipColor } from "@workspace/ui/components/base/badges/chip"

/** Status tones used in the app's data, mapped to BoardUI Chip colors. */
const TONE_COLORS = {
  gray: "soft",
  default: "soft",
  blue: "blue",
  green: "lime",
  amber: "yellow",
  yellow: "yellow",
  warning: "yellow",
  red: "rose",
  purple: "purple",
  orange: "orange",
  cyan: "cyan",
} as const satisfies Record<string, ChipColor>

export type ChipTone = keyof typeof TONE_COLORS

export function chipColor(tone: ChipTone = "gray"): ChipColor {
  return TONE_COLORS[tone]
}
