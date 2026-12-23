"use client"

import type { CSSProperties } from "react"
import { brand, type Icon, type Palette, type PlayOptions } from "wobli"
import { Sticker } from "wobli/react"

import { cx } from "@workspace/ui/utils/cx"

/** HangBong's cobalt with BoardUI's green, red and amber. */
const HANG_BONG_PALETTE: Palette = {
  ...brand("#2563ff"),
  white: "#ffffff",
  ink: "#0f172a",
  grey: "#8892a0",
  ok: "#00a63e",
  hot: "#fb2c36",
  gold: "#fe9a00",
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
  return (
    <div className={cx("aspect-square w-full shrink-0", className)} style={style}>
      <Sticker
        icon={icon}
        palette={{ ...HANG_BONG_PALETTE, ...palette }}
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
